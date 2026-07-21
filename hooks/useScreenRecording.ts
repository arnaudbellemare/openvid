"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useRouter, usePathname } from "@/navigation";
import { useTranslations } from "next-intl";
import type { RecordingState, RecordingResult, VideoData } from "@/types";
import type { CameraConfig, RecordingSetupConfig } from "@/types/camera.types";
import type { RecordingInteraction } from "@/types/interaction.types";
import {
  DEFAULT_RECORDING_SETUP,
  requestCameraStream,
  requestMicrophoneStream,
} from "@/types/camera.types";
import { clearAllThumbnailCache } from "@/lib/thumbnail-cache";
import {
  findRecoverableDiskRecording,
  findRecoverableCameraTrack,
  markRecordingJournalImported,
  pruneImportedJournals,
  RecordingDiskSession,
  removeRecoverableDiskRecording,
} from "@/lib/recording-disk-session";
import { InteractionTelemetryClient } from "@/lib/interaction-telemetry-client";
import {
  cancelNativeCapture,
  cleanupNativeCapture,
  fetchNativeCaptureFile,
  getNativeCaptureAvailability,
  getNativeCaptureFileInfo,
  getNativeCaptureStatus,
  pauseNativeCapture,
  resumeNativeCapture,
  startNativeCapture,
  stopNativeCapture,
} from "@/lib/native-capture-client";
import { readNativeRecordingSidecar } from "@/lib/native-recording-manifest";
import { saveUploadedVideo } from "@/lib/video-upload-cache";
import type { NativeCaptureOptions, NativeCaptureStatus } from "@/types/native-capture.types";

export type { RecordingState, RecordingResult, VideoData };

const MAX_BUFFERED_RECORDING_BYTES = 512 * 1024 * 1024;
const MAX_PENDING_DISK_BYTES = 64 * 1024 * 1024;
const MIN_STORAGE_HEADROOM_BYTES = 128 * 1024 * 1024;
const MAX_RECORDING_SECONDS = 4 * 60 * 60;
const NATIVE_SESSION_STORAGE_KEY = "openvid:nativeCaptureSession";
const MAX_NATIVE_IMPORT_BYTES = 4 * 1024 * 1024 * 1024;
const MAX_NATIVE_CAMERA_MEMORY_BYTES = 256 * 1024 * 1024;

function generateVideoId(): string {
  return `vid_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

function generateTelemetrySessionId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function cleanupOldRecording(db: IDBDatabase): Promise<void> {
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const cutoff = Date.now() - SEVEN_DAYS_MS;
  return new Promise((resolve) => {
    try {
      const transaction = db.transaction("videos", "readwrite");
      const store = transaction.objectStore("videos");
      const getReq = store.get("currentVideo");
      getReq.onsuccess = () => {
        const record = getReq.result as { timestamp?: number } | undefined;
        if (record && record.timestamp && record.timestamp < cutoff) {
          store.delete("currentVideo");
        }
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
    } catch { resolve(); }
  });
}

async function getDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const dbName = "openvidDB";
    const storeName = "videos";
    const request = indexedDB.open(dbName);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName);
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.close();
        const retryRequest = indexedDB.open(dbName, db.version + 1);
        retryRequest.onupgradeneeded = (e) => {
          const retryDb = (e.target as IDBOpenDBRequest).result;
          if (!retryDb.objectStoreNames.contains(storeName)) {
            retryDb.createObjectStore(storeName);
          }
        };
        retryRequest.onsuccess = () => {
          cleanupOldRecording(retryRequest.result).catch(() => {});
          resolve(retryRequest.result);
        };
        retryRequest.onerror = () => reject(retryRequest.error);
      } else {
        cleanupOldRecording(db).catch(() => {});
        resolve(db);
      }
    };
    request.onerror = () => reject(request.error);
  });
}

async function getStoredRecordingTimestamp(): Promise<number | null> {
  const db = await getDB();
  return new Promise((resolve) => {
    const transaction = db.transaction(["videos"], "readonly");
    const request = transaction.objectStore("videos").get("currentVideo");
    request.onsuccess = () => {
      const timestamp = request.result?.timestamp;
      db.close();
      resolve(typeof timestamp === "number" ? timestamp : null);
    };
    request.onerror = () => {
      db.close();
      resolve(null);
    };
  });
}

// A stored recording's Blob reads through to its OPFS journal, so the journal
// backing the current video must never be reclaimed.
async function getStoredJournalDirectory(): Promise<string | null> {
  const db = await getDB();
  return new Promise((resolve) => {
    const transaction = db.transaction(["videos"], "readonly");
    const request = transaction.objectStore("videos").get("currentVideo");
    request.onsuccess = () => {
      const directory = request.result?.journalDirectory;
      db.close();
      resolve(typeof directory === "string" ? directory : null);
    };
    request.onerror = () => {
      db.close();
      resolve(null);
    };
  });
}

async function saveVideoToIndexedDB(
  blob: Blob,
  duration: number,
  extras: {
    cameraBlob?: Blob | null;
    cameraConfig?: CameraConfig | null;
    mimeType?: string;
    width?: number;
    height?: number;
    frameRate?: number;
    interactions?: RecordingInteraction[];
    journalDirectory?: string | null;
  } = {}
): Promise<string> {
  try {
    await clearAllThumbnailCache();
  } catch (e) {
    console.warn("Failed to clear thumbnail cache:", e);
  }

  const videoId = generateVideoId();
  const db = await getDB();

  return new Promise((resolve, reject) => {
    const storeName = "videos";
    const transaction = db.transaction([storeName], "readwrite");
    const store = transaction.objectStore(storeName);

    const videoData = {
      blob,
      duration,
      videoId,
      timestamp: Date.now(),
      isRecordedVideo: true,
      cameraBlob: extras.cameraBlob ?? null,
      cameraConfig: extras.cameraConfig ?? null,
      mimeType: extras.mimeType || blob.type || "video/webm",
      width: extras.width,
      height: extras.height,
      frameRate: extras.frameRate,
      interactions: extras.interactions ?? [],
      // Names the OPFS journal this Blob reads through to, so startup cleanup
      // can tell the live journal apart from reclaimable ones.
      journalDirectory: extras.journalDirectory ?? null,
    };

    let settled = false;
    store.put(videoData, "currentVideo");

    transaction.oncomplete = () => {
      if (settled) return;
      settled = true;
      db.close();
      resolve(videoId);
    };

    transaction.onerror = () => {
      if (settled) return;
      settled = true;
      db.close();
      reject(transaction.error || new Error("The recording could not be committed to storage."));
    };
    transaction.onabort = () => {
      if (settled) return;
      settled = true;
      db.close();
      reject(transaction.error || new Error("The recording storage transaction was aborted."));
    };
  });
}

export async function loadVideoFromIndexedDB(): Promise<{
  blob: Blob;
  duration: number;
  url: string;
  videoId: string;
  timestamp: number;
  isRecordedVideo?: boolean;
  cameraBlob?: Blob | null;
  cameraUrl?: string | null;
  cameraConfig?: CameraConfig | null;
  mimeType?: string;
  width?: number;
  height?: number;
  frameRate?: number;
  interactions?: RecordingInteraction[];
} | null> {
  try {
    const db = await getDB();
    const storeName = "videos";

    if (!db.objectStoreNames.contains(storeName)) {
      db.close();
      return null;
    }

    return new Promise((resolve, reject) => {
      const transaction = db.transaction([storeName], "readonly");
      const store = transaction.objectStore(storeName);
      const getRequest = store.get("currentVideo");

      getRequest.onsuccess = () => {
        db.close();
        const data = getRequest.result;

        if (data) {
          const url = URL.createObjectURL(data.blob);
          const videoId = data.videoId || `vid_${data.timestamp || Date.now()}`;
          const timestamp = data.timestamp || Date.now();
          const cameraBlob: Blob | null = data.cameraBlob ?? null;
          const cameraUrl = cameraBlob ? URL.createObjectURL(cameraBlob) : null;
          resolve({
            blob: data.blob,
            duration: data.duration,
            url,
            videoId,
            timestamp,
            isRecordedVideo: data.isRecordedVideo || false,
            cameraBlob,
            cameraUrl,
            cameraConfig: data.cameraConfig ?? null,
            mimeType: data.mimeType || data.blob.type || "video/webm",
            width: data.width,
            height: data.height,
            frameRate: data.frameRate,
            interactions: Array.isArray(data.interactions) ? data.interactions : [],
          });
        } else {
          resolve(null);
        }
      };

      getRequest.onerror = () => {
        db.close();
        reject(getRequest.error);
      };
    });
  } catch (error) {
    console.error("Could not load video from IndexedDB:", error);
    return null;
  }
}

export async function deleteRecordedVideo(): Promise<void> {
  try {
    const db = await getDB();
    const storeName = "videos";

    if (!db.objectStoreNames.contains(storeName)) {
      db.close();
      return;
    }

    return new Promise((resolve, reject) => {
      const transaction = db.transaction([storeName], "readwrite");
      const store = transaction.objectStore(storeName);
      const deleteRequest = store.delete("currentVideo");

      deleteRequest.onsuccess = () => {
        db.close();
        resolve();
      };
      deleteRequest.onerror = () => {
        db.close();
        reject(deleteRequest.error);
      };
    });
  } catch (error) {
    throw error;
  }
}

function pickSupportedMimeType(preferred: string[]): string | undefined {
  for (const mimeType of preferred) {
    try {
      if (MediaRecorder.isTypeSupported(mimeType)) return mimeType;
    } catch {
      // continue
    }
  }
  return undefined;
}

export function useScreenRecording() {
  const titleT = useTranslations("recordingTitles");
  const [state, setState] = useState<RecordingState>("idle");
  const [countdown, setCountdown] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [recordingTime, setRecordingTime] = useState<number>(0);
  const [isPaused, setIsPaused] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraConfig, setCameraConfig] = useState<CameraConfig | null>(null);

  const router = useRouter();
  const pathname = usePathname();

  const screenRecorderRef = useRef<MediaRecorder | null>(null);
  const cameraRecorderRef = useRef<MediaRecorder | null>(null);

  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const startTimeRef = useRef<number>(0);
  const originalTitleRef = useRef<string>("");
  const stateRef = useRef<RecordingState>("idle");
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recorderStartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraConfigRef = useRef<CameraConfig | null>(null);
  const cancelledRef = useRef(false);
  const finalizedRef = useRef(false);
  const pausedAtRef = useRef<number | null>(null);
  const totalPausedMsRef = useRef(0);
  const sessionIdRef = useRef(0);
  const startInFlightRef = useRef(false);
  const stoppingRef = useRef(false);
  const pausedRef = useRef(false);
  const recordingLimitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRequestedRef = useRef<WeakSet<MediaRecorder>>(new WeakSet());
  const diskSessionRef = useRef<RecordingDiskSession | null>(null);
  const telemetryClientRef = useRef<InteractionTelemetryClient | null>(null);
  const activeBackendRef = useRef<"browser" | "native">("browser");
  const nativeSessionIdRef = useRef<string | null>(null);
  const nativePollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nativeFinalizingRef = useRef(false);
  const nativeStatusHandlerRef = useRef<(status: NativeCaptureStatus) => Promise<void>>(async () => undefined);
  const nativeCameraDiskSessionRef = useRef<RecordingDiskSession | null>(null);
  const nativeCameraTrackPromiseRef = useRef<Promise<Blob | null> | null>(null);
  const nativeCameraTrackResolveRef = useRef<((blob: Blob | null) => void) | null>(null);
  const nativeCameraTrackRejectRef = useRef<((cause: unknown) => void) | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const transitionTo = useCallback((nextState: RecordingState) => {
    stateRef.current = nextState;
    setState(nextState);
  }, []);

  useEffect(() => {
    const client = new InteractionTelemetryClient();
    telemetryClientRef.current = client;
    return () => {
      client.dispose();
      if (telemetryClientRef.current === client) telemetryClientRef.current = null;
    };
  }, []);

  useEffect(() => {
    cameraConfigRef.current = cameraConfig;
  }, [cameraConfig]);

  const setTitle = useCallback((title: string) => {
    if (typeof document === "undefined") return;
    document.title = title;
  }, []);

  const restoreOriginals = useCallback(() => {
    setTitle(originalTitleRef.current || titleT("idle"));
  }, [setTitle, titleT]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      originalTitleRef.current = document.title;
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    const recoverInterruptedRecording = async () => {
      let releaseLease: (() => void) | undefined;
      try {
        const recovery = await findRecoverableDiskRecording();
        if (!recovery) return;
        releaseLease = recovery.releaseLease;
        if (disposed) return;

        const storedTimestamp = await getStoredRecordingTimestamp();
        if (disposed) return;
        if (storedTimestamp && storedTimestamp >= recovery.metadata.updatedAt) {
          // Already superseded by a newer stored recording. Mark rather than
          // delete: this journal may be the one that recording reads through to.
          await markRecordingJournalImported(recovery.directoryName);
          return;
        }

        const duration = Math.max(
          0.1,
          (recovery.metadata.updatedAt - recovery.metadata.startedAt) / 1000
        );
        await saveVideoToIndexedDB(recovery.screenBlob, duration, {
          cameraBlob: recovery.cameraBlob,
          cameraConfig: recovery.metadata.cameraConfig ?? null,
          mimeType: recovery.metadata.screenMimeType,
          width: recovery.metadata.width,
          height: recovery.metadata.height,
          frameRate: recovery.metadata.frameRate,
          journalDirectory: recovery.directoryName,
        });
        // The stored Blob reads through to this journal, so it is retained.
        await markRecordingJournalImported(recovery.directoryName);
        if (!disposed) {
          setError("Recorder recovered an interrupted recording from local disk. It is ready in the editor.");
        }
      } catch (error) {
        console.warn("Interrupted recording recovery was unavailable:", error);
      } finally {
        releaseLease?.();
      }
    };

    // Reclaim journals whose video is no longer the stored one. Runs after
    // recovery so a journal imported on this pass is already the live one.
    const reclaimSupersededJournals = async () => {
      try {
        await pruneImportedJournals(await getStoredJournalDirectory());
      } catch (error) {
        console.warn("Recording journal cleanup was unavailable:", error);
      }
    };
    recoverInterruptedRecording().then(reclaimSupersededJournals);
    const recoveryTimer = setInterval(recoverInterruptedRecording, 20_000);
    return () => {
      disposed = true;
      clearInterval(recoveryTimer);
    };
  }, []);

  useEffect(() => {
    if (state === "idle") {
      restoreOriginals();
    } else if (state === "countdown") {
      setTitle(titleT("countdown", { count: countdown }));
    } else if (state === "recording") {
      const timeStr = recordingTime.toString().padStart(2, "0");
      setTitle(titleT("recording", { time: timeStr }));
    } else if (state === "processing") {
      setTitle(titleT("processing"));
    }
  }, [state, countdown, recordingTime, setTitle, restoreOriginals, titleT]);

  useEffect(() => {
    if (state !== "recording" || isPaused) return;
    const interval = setInterval(() => {
      setRecordingTime((prev) => prev + 1);
    }, 1000);
    recordingTimerRef.current = interval;
    return () => {
      clearInterval(interval);
      recordingTimerRef.current = null;
    };
  }, [state, isPaused]);

  const clearPendingTimers = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (recorderStartTimerRef.current) {
      clearTimeout(recorderStartTimerRef.current);
      recorderStartTimerRef.current = null;
    }
    if (recordingLimitTimerRef.current) {
      clearTimeout(recordingLimitTimerRef.current);
      recordingLimitTimerRef.current = null;
    }
  }, []);

  const cleanupStreams = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setCameraStream(null);
  }, []);

  const clearNativePoll = useCallback(() => {
    if (nativePollTimerRef.current) {
      clearTimeout(nativePollTimerRef.current);
      nativePollTimerRef.current = null;
    }
  }, []);

  const scheduleNativePoll = useCallback((sessionId: string, delay = 400) => {
    clearNativePoll();
    nativePollTimerRef.current = setTimeout(async () => {
      nativePollTimerRef.current = null;
      if (nativeSessionIdRef.current !== sessionId) return;
      try {
        const status = await getNativeCaptureStatus(sessionId);
        await nativeStatusHandlerRef.current(status);
      } catch (cause) {
        if (nativeSessionIdRef.current !== sessionId) return;
        setError(cause instanceof Error ? cause.message : "The native recorder could not be reached.");
        scheduleNativePoll(sessionId, 1_500);
      }
    }, delay);
  }, [clearNativePoll]);

  const startNativeCameraTrack = useCallback(async (nativeSessionId: string) => {
    const stream = cameraStreamRef.current;
    if (!stream || cameraRecorderRef.current || nativeCameraTrackPromiseRef.current) return;
    if (typeof MediaRecorder === "undefined") {
      throw new Error("This browser cannot record an independent presenter camera track.");
    }

    const mimeType = pickSupportedMimeType([
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
      "video/mp4;codecs=h264",
      "video/mp4",
    ]);
    const recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: 4_000_000,
    });
    const blobType = recorder.mimeType || mimeType || "video/webm";
    const chunks: Blob[] = [];
    let bufferedBytes = 0;
    let pendingDiskBytes = 0;
    let failed = false;
    let settled = false;

    try {
      nativeCameraDiskSessionRef.current = await RecordingDiskSession.create(
        `native-camera-${nativeSessionId}`,
        {
          hasCamera: true,
          screenMimeType: "application/octet-stream",
          cameraMimeType: blobType,
          cameraConfig: cameraConfigRef.current,
        }
      );
    } catch (cause) {
      console.warn("Presenter camera disk streaming is unavailable; using bounded memory capture.", cause);
      nativeCameraDiskSessionRef.current = null;
    }

    nativeCameraTrackPromiseRef.current = new Promise<Blob | null>((resolveTrack, rejectTrack) => {
      nativeCameraTrackResolveRef.current = resolveTrack;
      nativeCameraTrackRejectRef.current = rejectTrack;
    });

    const stopNativeAfterCameraFailure = (message: string, cause?: unknown) => {
      if (failed) return;
      failed = true;
      console.error(message, cause);
      setError(message);
      if (recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* recorder is already closing */ }
      }
      stopNativeCapture(nativeSessionId).catch(() => undefined);
    };

    recorder.ondataavailable = (event) => {
      if (event.data.size <= 0 || failed) return;
      const diskSession = nativeCameraDiskSessionRef.current;
      if (diskSession) {
        pendingDiskBytes += event.data.size;
        if (pendingDiskBytes > MAX_PENDING_DISK_BYTES) {
          stopNativeAfterCameraFailure("Presenter camera disk writes could not keep up, so Recorder stopped the recording safely.");
          return;
        }
        diskSession.append("camera", event.data)
          .catch((cause) => stopNativeAfterCameraFailure("Presenter camera disk streaming failed, so Recorder stopped the recording safely.", cause))
          .finally(() => { pendingDiskBytes = Math.max(0, pendingDiskBytes - event.data.size); });
      } else {
        chunks.push(event.data);
        bufferedBytes += event.data.size;
        if (bufferedBytes > MAX_NATIVE_CAMERA_MEMORY_BYTES) {
          stopNativeAfterCameraFailure("The presenter camera reached its safe memory limit, so Recorder stopped the recording.");
        }
      }
    };
    recorder.onerror = (event) => {
      stopNativeAfterCameraFailure("The presenter camera recorder failed, so Recorder stopped the recording safely.", event);
    };
    recorder.onstop = async () => {
      if (settled) return;
      settled = true;
      try {
        const diskSession = nativeCameraDiskSessionRef.current;
        const cameraBlob = diskSession
          ? (await diskSession.finalize()).cameraBlob
          : new Blob(chunks, { type: blobType });
        nativeCameraTrackResolveRef.current?.(cameraBlob && cameraBlob.size > 0 ? cameraBlob : null);
      } catch (cause) {
        nativeCameraTrackRejectRef.current?.(cause);
      } finally {
        nativeCameraTrackResolveRef.current = null;
        nativeCameraTrackRejectRef.current = null;
        cameraRecorderRef.current = null;
        cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
        setCameraStream(null);
      }
    };

    cameraRecorderRef.current = recorder;
    try {
      recorder.start(1_000);
    } catch (cause) {
      cameraRecorderRef.current = null;
      nativeCameraTrackResolveRef.current?.(null);
      nativeCameraTrackResolveRef.current = null;
      nativeCameraTrackRejectRef.current = null;
      nativeCameraTrackPromiseRef.current = null;
      await nativeCameraDiskSessionRef.current?.remove().catch(() => undefined);
      nativeCameraDiskSessionRef.current = null;
      throw cause;
    }
  }, []);

  const stopNativeCameraTrack = useCallback(async (): Promise<Blob | null> => {
    const recorder = cameraRecorderRef.current;
    const result = nativeCameraTrackPromiseRef.current;
    if (!recorder && !result) return null;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch { /* recorder is already closing */ }
    }
    return result ? result.catch((cause) => {
      throw cause instanceof Error ? cause : new Error("The presenter camera track could not be finalized.");
    }) : null;
  }, []);

  const discardNativeCameraTrack = useCallback(async () => {
    await stopNativeCameraTrack().catch(() => null);
    await nativeCameraDiskSessionRef.current?.remove().catch(() => undefined);
    nativeCameraDiskSessionRef.current = null;
    nativeCameraTrackPromiseRef.current = null;
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    cameraRecorderRef.current = null;
    setCameraStream(null);
  }, [stopNativeCameraTrack]);

  const finalizeNativeSession = useCallback(async (sessionId: string) => {
    if (nativeFinalizingRef.current || nativeSessionIdRef.current !== sessionId) return;
    nativeFinalizingRef.current = true;
    clearNativePoll();
    transitionTo("processing");
    try {
      let cameraBlob = await stopNativeCameraTrack();
      let recoveredCameraDirectory: string | null = null;
      if (!cameraBlob) {
        const recoveredCamera = await findRecoverableCameraTrack(sessionId);
        if (recoveredCamera) {
          cameraBlob = recoveredCamera.cameraBlob;
          recoveredCameraDirectory = recoveredCamera.directoryName;
          if (!cameraConfigRef.current && recoveredCamera.cameraConfig) {
            cameraConfigRef.current = recoveredCamera.cameraConfig;
            setCameraConfig(recoveredCamera.cameraConfig);
          }
        }
      }
      const sidecarFile = await fetchNativeCaptureFile(sessionId, "manifest");
      const manifest = await readNativeRecordingSidecar(sidecarFile);
      const { size: videoSize } = await getNativeCaptureFileInfo(sessionId, "video");
      if (videoSize > MAX_NATIVE_IMPORT_BYTES) {
        throw new Error("The native recording is larger than Recorder's 4 GB local import limit. The original remains safely in temporary storage.");
      }
      if (navigator.storage?.estimate) {
        const estimate = await navigator.storage.estimate();
        const available = Math.max(0, (estimate.quota ?? 0) - (estimate.usage ?? 0));
        const requiredImportBytes = (videoSize + (cameraBlob?.size ?? 0)) * 1.2;
        if (estimate.quota && available < requiredImportBytes) {
          throw new Error("There is not enough browser storage to import the native recording. Free some space and reload Recorder to retry; the original remains safe.");
        }
      }
      const videoFile = await fetchNativeCaptureFile(sessionId, "video");
      if (manifest.videoFile !== videoFile.name) {
        throw new Error(`The native sidecar belongs to ${manifest.videoFile}, not ${videoFile.name}.`);
      }
      // The presenter track may still read through to an OPFS journal that is
      // removed a few lines below, which would leave the stored record pointing
      // at deleted files. The screen video is already a materialised download,
      // and this secondary track is small enough to copy outright.
      if (cameraBlob) {
        cameraBlob = new Blob([await cameraBlob.arrayBuffer()], { type: cameraBlob.type || "video/webm" });
      }
      await saveUploadedVideo(
        videoFile,
        manifest.interactions,
        manifest.cursorSamples,
        manifest.keystrokes,
        cameraBlob,
        cameraConfigRef.current
      );
      try { localStorage.removeItem(NATIVE_SESSION_STORAGE_KEY); } catch { /* storage unavailable */ }
      await cleanupNativeCapture(sessionId).catch((cause) => {
        console.warn("The imported native capture could not be removed from temporary storage:", cause);
      });
      await nativeCameraDiskSessionRef.current?.remove().catch((cause) => {
        console.warn("The imported presenter camera journal could not be removed:", cause);
      });
      nativeCameraDiskSessionRef.current = null;
      nativeCameraTrackPromiseRef.current = null;
      if (recoveredCameraDirectory) {
        await removeRecoverableDiskRecording(recoveredCameraDirectory).catch(() => undefined);
      }
      nativeSessionIdRef.current = null;
      activeBackendRef.current = "browser";
      stoppingRef.current = false;
      pausedRef.current = false;
      setIsPaused(false);
      if (pathname === "/editor") window.location.reload();
      else router.push("/editor");
    } catch (cause) {
      console.error("Failed to import native recording:", cause);
      setError(cause instanceof Error ? cause.message : "The native recording could not be imported.");
      stoppingRef.current = false;
      transitionTo("idle");
      restoreOriginals();
      // Keep the session id and server files so a reload can retry the import.
    } finally {
      nativeFinalizingRef.current = false;
    }
  }, [clearNativePoll, pathname, restoreOriginals, router, stopNativeCameraTrack, transitionTo]);

  const handleNativeStatus = useCallback(async (status: NativeCaptureStatus) => {
    const sessionId = status.sessionId;
    if (!sessionId || nativeSessionIdRef.current !== sessionId) return;
    switch (status.phase) {
      case "starting":
        transitionTo("starting");
        scheduleNativePoll(sessionId);
        break;
      case "recording":
        if (cameraStreamRef.current && !cameraRecorderRef.current && !nativeCameraTrackPromiseRef.current) {
          try {
            await startNativeCameraTrack(sessionId);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "The presenter camera could not start.");
            stopNativeCapture(sessionId).catch(() => undefined);
            scheduleNativePoll(sessionId, 200);
            return;
          }
        }
        startInFlightRef.current = false;
        stoppingRef.current = false;
        pausedRef.current = false;
        setIsPaused(false);
        transitionTo("recording");
        scheduleNativePoll(sessionId);
        break;
      case "paused":
        startInFlightRef.current = false;
        pausedRef.current = true;
        setIsPaused(true);
        transitionTo("recording");
        scheduleNativePoll(sessionId);
        break;
      case "stopping":
        stoppingRef.current = true;
        transitionTo("stopping");
        scheduleNativePoll(sessionId);
        break;
      case "completed":
        if (status.error) {
          setError(`Recorder recovered a usable recording after native capture ended unexpectedly: ${status.error}`);
        }
        await finalizeNativeSession(sessionId);
        break;
      case "error":
        clearNativePoll();
        startInFlightRef.current = false;
        stoppingRef.current = false;
        pausedRef.current = false;
        setIsPaused(false);
        setError(status.error || "Native screen capture failed.");
        transitionTo("idle");
        restoreOriginals();
        break;
      case "idle":
        clearNativePoll();
        nativeSessionIdRef.current = null;
        activeBackendRef.current = "browser";
        try { localStorage.removeItem(NATIVE_SESSION_STORAGE_KEY); } catch { /* storage unavailable */ }
        transitionTo("idle");
        break;
    }
  }, [clearNativePoll, finalizeNativeSession, restoreOriginals, scheduleNativePoll, startNativeCameraTrack, transitionTo]);

  useEffect(() => {
    nativeStatusHandlerRef.current = handleNativeStatus;
  }, [handleNativeStatus]);

  const startNativeRecording = useCallback(async (options: NativeCaptureOptions, sessionId: number) => {
    if (sessionIdRef.current !== sessionId || cancelledRef.current) return;
    transitionTo("starting");
    try {
      const status = await startNativeCapture(options);
      if (sessionIdRef.current !== sessionId || cancelledRef.current) {
        if (status.sessionId) cancelNativeCapture(status.sessionId).catch(() => undefined);
        return;
      }
      if (!status.sessionId) throw new Error("The native recorder did not create a session.");
      nativeSessionIdRef.current = status.sessionId;
      try { localStorage.setItem(NATIVE_SESSION_STORAGE_KEY, status.sessionId); } catch { /* storage unavailable */ }
      await handleNativeStatus(status);
    } catch (cause) {
      if (sessionIdRef.current !== sessionId) return;
      await discardNativeCameraTrack();
      startInFlightRef.current = false;
      activeBackendRef.current = "browser";
      setError(cause instanceof Error ? cause.message : "Native capture could not start.");
      transitionTo("idle");
      restoreOriginals();
    }
  }, [discardNativeCameraTrack, handleNativeStatus, restoreOriginals, transitionTo]);

  const stopRecorderOnce = useCallback((recorder: MediaRecorder | null) => {
    if (!recorder || recorder.state === "inactive" || stopRequestedRef.current.has(recorder)) return;
    stopRequestedRef.current.add(recorder);
    try {
      recorder.stop();
    } catch (error) {
      stopRequestedRef.current.delete(recorder);
      console.warn("Failed to stop media recorder:", error);
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (stoppingRef.current) return;
    clearPendingTimers();
    if (activeBackendRef.current === "native") {
      const nativeSessionId = nativeSessionIdRef.current;
      if (!nativeSessionId) {
        cancelledRef.current = true;
        startInFlightRef.current = false;
        transitionTo("idle");
        return;
      }
      stoppingRef.current = true;
      transitionTo("stopping");
      stopNativeCameraTrack().catch((cause) => {
        setError(cause instanceof Error ? cause.message : "The presenter camera could not be finalized.");
      });
      stopNativeCapture(nativeSessionId)
        .then((status) => handleNativeStatus(status))
        .catch((cause) => {
          stoppingRef.current = false;
          setError(cause instanceof Error ? cause.message : "The native recorder could not be stopped.");
          scheduleNativePoll(nativeSessionId, 800);
        });
      return;
    }
    const hasActiveRecorder =
      (screenRecorderRef.current?.state ?? "inactive") !== "inactive" ||
      (cameraRecorderRef.current?.state ?? "inactive") !== "inactive";

    if (!hasActiveRecorder) {
      cancelledRef.current = true;
      startInFlightRef.current = false;
      pausedRef.current = false;
      cleanupStreams();
      setIsPaused(false);
      transitionTo("idle");
      restoreOriginals();
      return;
    }
    stoppingRef.current = true;
    transitionTo("stopping");
    if (
      screenRecorderRef.current &&
      screenRecorderRef.current.state !== "inactive"
    ) {
      try {
        stopRecorderOnce(screenRecorderRef.current);
      } catch (error) {
        console.warn("Failed to stop screen recorder cleanly:", error);
      }
    }
    if (
      cameraRecorderRef.current &&
      cameraRecorderRef.current.state !== "inactive"
    ) {
      try {
        stopRecorderOnce(cameraRecorderRef.current);
      } catch (error) {
        console.warn("Failed to stop camera recorder cleanly:", error);
      }
    }
  }, [clearPendingTimers, cleanupStreams, handleNativeStatus, restoreOriginals, scheduleNativePoll, stopNativeCameraTrack, stopRecorderOnce, transitionTo]);

  const pauseRecording = useCallback(() => {
    if (activeBackendRef.current === "native") {
      const nativeSessionId = nativeSessionIdRef.current;
      if (!nativeSessionId || pausedRef.current || stoppingRef.current) return;
      pauseNativeCapture(nativeSessionId)
        .then(() => {
          if (cameraRecorderRef.current?.state === "recording") cameraRecorderRef.current.pause();
          pausedRef.current = true;
          setIsPaused(true);
          scheduleNativePoll(nativeSessionId, 100);
        })
        .catch((cause) => setError(cause instanceof Error ? cause.message : "The native recording could not be paused."));
      return;
    }
    const screenRecorder = screenRecorderRef.current;
    if (!screenRecorder || screenRecorder.state !== "recording" || pausedRef.current || stoppingRef.current) return;

    pausedRef.current = true;
    try {
      screenRecorder.pause();
      if (cameraRecorderRef.current?.state === "recording") {
        cameraRecorderRef.current.pause();
      }
      pausedAtRef.current = Date.now();
      setIsPaused(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : "The recording could not be paused.");
      stopRecording();
    }
  }, [scheduleNativePoll, stopRecording]);

  const resumeRecording = useCallback(() => {
    if (activeBackendRef.current === "native") {
      const nativeSessionId = nativeSessionIdRef.current;
      if (!nativeSessionId || !pausedRef.current || stoppingRef.current) return;
      resumeNativeCapture(nativeSessionId)
        .then(() => {
          if (cameraRecorderRef.current?.state === "paused") cameraRecorderRef.current.resume();
          pausedRef.current = false;
          setIsPaused(false);
          scheduleNativePoll(nativeSessionId, 100);
        })
        .catch((cause) => setError(cause instanceof Error ? cause.message : "The native recording could not be resumed."));
      return;
    }
    const screenRecorder = screenRecorderRef.current;
    if (!screenRecorder || screenRecorder.state !== "paused" || !pausedRef.current || stoppingRef.current) return;

    try {
      screenRecorder.resume();
      if (cameraRecorderRef.current?.state === "paused") {
        cameraRecorderRef.current.resume();
      }
      if (pausedAtRef.current !== null) {
        totalPausedMsRef.current += Date.now() - pausedAtRef.current;
        pausedAtRef.current = null;
      }
      pausedRef.current = false;
      setIsPaused(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "The recording could not be resumed.");
      stopRecording();
    }
  }, [scheduleNativePoll, stopRecording]);

  const updateCameraConfig = useCallback((partial: Partial<CameraConfig>) => {
    setCameraConfig((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...partial };
      cameraConfigRef.current = next;
      return next;
    });
  }, []);

  const startRecording = useCallback(
    async (
      screenStream: MediaStream,
      camStream: MediaStream | null,
      sessionId: number,
      maxBufferedBytes: number
    ) => {
      if (sessionIdRef.current !== sessionId) return;
      let diskSession: RecordingDiskSession | null = null;
      try {
        cancelledRef.current = false;
        finalizedRef.current = false;
        stoppingRef.current = false;
        pausedRef.current = false;
        pausedAtRef.current = null;
        totalPausedMsRef.current = 0;
        const screenChunks: Blob[] = [];
        const cameraChunks: Blob[] = [];
        let bufferedBytes = 0;
        let pendingDiskBytes = 0;
        let sizeLimitReached = false;
        startTimeRef.current = Date.now();
        const isCurrentSession = () => sessionIdRef.current === sessionId;
        const captureSettings = screenStream.getVideoTracks()[0]?.getSettings();
        const stopAtSizeLimit = () => {
          if (stoppingRef.current) return;
          const hasActiveRecorder =
            (screenRecorderRef.current?.state ?? "inactive") !== "inactive" ||
            (cameraRecorderRef.current?.state ?? "inactive") !== "inactive";
          if (hasActiveRecorder) stopRecording();
        };

        const screenMime =
          pickSupportedMimeType([
            "video/webm;codecs=vp9,opus",
            "video/webm;codecs=vp8,opus",
            "video/webm;codecs=vp9",
            "video/webm;codecs=vp8",
            "video/webm",
            "video/mp4;codecs=h264,aac",
            "video/mp4",
          ]) || undefined;

        const screenRecorder = new MediaRecorder(
          screenStream,
          {
            ...(screenMime ? { mimeType: screenMime } : {}),
            videoBitsPerSecond: 12_000_000,
            audioBitsPerSecond: 192_000,
          }
        );
        screenRecorderRef.current = screenRecorder;
        const screenBlobType = screenRecorder.mimeType || screenMime || "video/webm";

        screenRecorder.ondataavailable = (event) => {
          if (!isCurrentSession()) return;
          if (event.data.size > 0) {
            if (diskSession) {
              pendingDiskBytes += event.data.size;
              if (pendingDiskBytes >= MAX_PENDING_DISK_BYTES && !sizeLimitReached) {
                sizeLimitReached = true;
                setError("Disk writes could not keep up with capture. The recording was stopped safely.");
                stopAtSizeLimit();
              }
              diskSession.append("screen", event.data)
                .catch((error) => {
                  if (!isCurrentSession()) return;
                  console.error("Failed to persist screen recording chunk:", error);
                  setError("Disk streaming failed. The recording was stopped to protect the captured data.");
                  stopRecording();
                })
                .finally(() => {
                  pendingDiskBytes = Math.max(0, pendingDiskBytes - event.data.size);
                });
              return;
            }
            screenChunks.push(event.data);
            bufferedBytes += event.data.size;
            if (bufferedBytes >= maxBufferedBytes && !sizeLimitReached) {
              sizeLimitReached = true;
              setError("The recording reached its safe memory limit and was stopped automatically.");
              stopAtSizeLimit();
            }
          }
        };
        screenRecorder.onerror = (event) => {
          if (!isCurrentSession()) return;
          console.error("Error del MediaRecorder (pantalla):", event);
          sessionIdRef.current += 1;
          cancelledRef.current = true;
          finalizedRef.current = true;
          startInFlightRef.current = false;
          stoppingRef.current = false;
          pausedRef.current = false;
          clearPendingTimers();
          setError("The recording stopped because the browser reported an error.");
          telemetryClientRef.current?.cancel();
          diskSession?.abandon().catch(() => undefined);
          if (diskSessionRef.current === diskSession) diskSessionRef.current = null;
          screenRecorderRef.current = null;
          cameraRecorderRef.current = null;
          transitionTo("idle");
          cleanupStreams();
          restoreOriginals();
        };

        let cameraRecorder: MediaRecorder | null = null;
        let cameraBlobType = "video/webm";
        if (camStream) {
          const camMime =
            pickSupportedMimeType([
              "video/webm;codecs=vp9",
              "video/webm;codecs=vp8",
              "video/webm",
              "video/mp4;codecs=h264",
              "video/mp4",
            ]) || undefined;

          cameraRecorder = new MediaRecorder(
            camStream,
            {
              ...(camMime ? { mimeType: camMime } : {}),
              videoBitsPerSecond: 4_000_000,
            }
          );
          cameraRecorderRef.current = cameraRecorder;
          cameraBlobType = cameraRecorder.mimeType || camMime || "video/webm";

          cameraRecorder.ondataavailable = (event) => {
            if (!isCurrentSession()) return;
            if (event.data.size > 0) {
              if (diskSession) {
                pendingDiskBytes += event.data.size;
                if (pendingDiskBytes >= MAX_PENDING_DISK_BYTES && !sizeLimitReached) {
                  sizeLimitReached = true;
                  setError("Disk writes could not keep up with capture. The recording was stopped safely.");
                  stopAtSizeLimit();
                }
                diskSession.append("camera", event.data)
                  .catch((error) => {
                    if (!isCurrentSession()) return;
                    console.error("Failed to persist camera recording chunk:", error);
                    setError("Camera disk streaming failed. The recording was stopped to protect the captured data.");
                    stopRecording();
                  })
                  .finally(() => {
                    pendingDiskBytes = Math.max(0, pendingDiskBytes - event.data.size);
                  });
                return;
              }
              cameraChunks.push(event.data);
              bufferedBytes += event.data.size;
              if (bufferedBytes >= maxBufferedBytes && !sizeLimitReached) {
                sizeLimitReached = true;
                setError("The recording reached its safe memory limit and was stopped automatically.");
                stopAtSizeLimit();
              }
            }
          };
          cameraRecorder.onerror = (event) => {
            if (!isCurrentSession()) return;
            console.error("Camera MediaRecorder error:", event);
            sessionIdRef.current += 1;
            cancelledRef.current = true;
            finalizedRef.current = true;
            startInFlightRef.current = false;
            stoppingRef.current = false;
            pausedRef.current = false;
            clearPendingTimers();
            setError("The camera recorder failed, so the recording was stopped to prevent an incomplete result.");
            telemetryClientRef.current?.cancel();
            diskSession?.abandon().catch(() => undefined);
            if (diskSessionRef.current === diskSession) diskSessionRef.current = null;
            try {
              stopRecorderOnce(screenRecorder);
            } catch { /* recorder already stopped */ }
            screenRecorderRef.current = null;
            cameraRecorderRef.current = null;
            transitionTo("idle");
            cleanupStreams();
            restoreOriginals();
          };
        }

        try {
          diskSession = await RecordingDiskSession.create(String(sessionId), {
            hasCamera: !!cameraRecorder,
            screenMimeType: screenBlobType,
            cameraMimeType: cameraBlobType,
            cameraConfig: cameraConfigRef.current,
            width: captureSettings?.width,
            height: captureSettings?.height,
            frameRate: captureSettings?.frameRate,
          });
          if (!isCurrentSession()) {
            await diskSession?.remove().catch(() => undefined);
            return;
          }
          diskSessionRef.current = diskSession;
        } catch (error) {
          console.warn("OPFS disk streaming is unavailable; using bounded memory capture.", error);
          diskSession = null;
          diskSessionRef.current = null;
        }

        let pendingCount = cameraRecorder ? 2 : 1;
        let screenBlob: Blob | null = null;
        let cameraBlob: Blob | null = null;

        const finalize = async () => {
          if (!isCurrentSession() || finalizedRef.current || cancelledRef.current) return;
          finalizedRef.current = true;
          stoppingRef.current = false;
          pausedRef.current = false;
          setIsPaused(false);
          transitionTo("processing");
          const currentPauseMs = pausedAtRef.current === null
            ? 0
            : Date.now() - pausedAtRef.current;
          const duration = Math.max(
            0,
            (Date.now() - startTimeRef.current - totalPausedMsRef.current - currentPauseMs) / 1000
          );
          cleanupStreams();

          try {
            const telemetryPromise = telemetryClientRef.current?.stop() ?? Promise.resolve([]);
            if (diskSession) {
              const diskBlobs = await diskSession.finalize();
              screenBlob = diskBlobs.screenBlob;
              cameraBlob = diskBlobs.cameraBlob;
            }
            if (!screenBlob || screenBlob.size === 0) {
              throw new Error("The browser did not produce any video data.");
            }
            const interactions = await telemetryPromise;
            await saveVideoToIndexedDB(
              screenBlob,
              duration,
              {
                cameraBlob,
                cameraConfig: cameraConfigRef.current,
                mimeType: screenBlob.type,
                width: captureSettings?.width,
                height: captureSettings?.height,
                frameRate: captureSettings?.frameRate,
                interactions,
                journalDirectory: diskSession?.directoryName ?? null,
              }
            );

            if (!isCurrentSession()) return;
            screenChunks.length = 0;
            cameraChunks.length = 0;
            screenRecorderRef.current = null;
            cameraRecorderRef.current = null;
            if (diskSession) {
              // Retained, not removed: the stored video's Blob reads through to
              // this journal's files. Startup cleanup reclaims it once a later
              // recording replaces the stored video.
              await diskSession.retain().catch((error) => {
                console.warn("Failed to retain completed recording journal:", error);
              });
              if (diskSessionRef.current === diskSession) diskSessionRef.current = null;
            }

            if (pathname === "/editor") {
              window.location.reload();
            } else {
              router.push("/editor");
            }
          } catch (err) {
            if (!isCurrentSession()) return;
            console.error("Could not save video:", err);
            setError(err instanceof Error ? err.message : "The recording could not be saved.");
            screenChunks.length = 0;
            cameraChunks.length = 0;
            screenRecorderRef.current = null;
            cameraRecorderRef.current = null;
            diskSession?.abandon().catch(() => undefined);
            if (diskSessionRef.current === diskSession) diskSessionRef.current = null;
            transitionTo("idle");
            restoreOriginals();
          }
        };

        screenRecorder.onstop = () => {
          if (!isCurrentSession()) return;
          if (!diskSession) screenBlob = new Blob(screenChunks, { type: screenBlobType });
          pendingCount -= 1;
          if (pendingCount <= 0) finalize();
          else if (!stoppingRef.current && cameraRecorder && cameraRecorder.state !== "inactive") {
            stopRecorderOnce(cameraRecorder);
          }
        };

        if (cameraRecorder) {
          cameraRecorder.onstop = () => {
            if (!isCurrentSession()) return;
            if (!diskSession) {
              cameraBlob = new Blob(cameraChunks, {
                type: cameraBlobType,
              });
            }
            pendingCount -= 1;
            if (pendingCount <= 0) finalize();
            else if (
              !stoppingRef.current &&
              screenRecorderRef.current &&
              screenRecorderRef.current.state !== "inactive"
            ) {
              stopRecorderOnce(screenRecorderRef.current);
            }
          };
        }

        transitionTo("starting");

        // Retrasar el inicio de la grabadora para que no aparesca el overlay de la cuenta regresiva

        recorderStartTimerRef.current = setTimeout(() => {
          recorderStartTimerRef.current = null;
          if (!isCurrentSession()) return;
          if (cancelledRef.current || screenStream.getVideoTracks()[0]?.readyState === "ended") {
            startInFlightRef.current = false;
            cleanupStreams();
            transitionTo("idle");
            return;
          }
          try {
            startTimeRef.current = Date.now();
            screenRecorder.start(1000);
            cameraRecorder?.start(1000);
            telemetryClientRef.current?.start(generateTelemetrySessionId());
            startInFlightRef.current = false;
            transitionTo("recording");
            recordingLimitTimerRef.current = setTimeout(() => {
              if (!isCurrentSession()) return;
              setError("The four-hour browser recording safety limit was reached. Your recording was stopped safely.");
              stopRecording();
            }, MAX_RECORDING_SECONDS * 1000);
          } catch (error) {
            sessionIdRef.current += 1;
            cancelledRef.current = true;
            finalizedRef.current = true;
            startInFlightRef.current = false;
            stoppingRef.current = false;
            try {
              stopRecorderOnce(screenRecorder);
            } catch { /* recorder never started or already stopped */ }
            try {
              stopRecorderOnce(cameraRecorder);
            } catch { /* recorder never started or already stopped */ }
            cleanupStreams();
            telemetryClientRef.current?.cancel();
            screenRecorderRef.current = null;
            cameraRecorderRef.current = null;
            if (diskSession) {
              diskSession.remove().catch(() => undefined);
              if (diskSessionRef.current === diskSession) diskSessionRef.current = null;
            }
            setError(error instanceof Error ? error.message : "The recording could not start.");
            transitionTo("idle");
            restoreOriginals();
          }
        }, 300);
      } catch (err) {
        if (sessionIdRef.current !== sessionId) return;
        sessionIdRef.current += 1;
        startInFlightRef.current = false;
        stoppingRef.current = false;
        console.error("Failed to start recording:", err);
        setError(err instanceof Error ? err.message : "The recording could not start.");
        transitionTo("idle");
        cleanupStreams();
        screenRecorderRef.current = null;
        cameraRecorderRef.current = null;
        if (diskSession) {
          await diskSession.remove().catch(() => undefined);
          if (diskSessionRef.current === diskSession) diskSessionRef.current = null;
        }
        restoreOriginals();
      }
    },
    [router, pathname, restoreOriginals, cleanupStreams, clearPendingTimers, stopRecorderOnce, stopRecording, transitionTo]
  );

  const startCountdown = useCallback(
    async (setupArg?: RecordingSetupConfig) => {
      const setup: RecordingSetupConfig = setupArg ?? DEFAULT_RECORDING_SETUP;
      if (startInFlightRef.current || stateRef.current !== "idle") return;

      const backend = setup.backend === "native" ? "native" : "browser";
      if (backend === "native" && !setup.nativeCapture) {
        setError("Choose a native display or window before recording.");
        return;
      }

      const sessionId = sessionIdRef.current + 1;
      sessionIdRef.current = sessionId;
      startInFlightRef.current = true;
      stoppingRef.current = false;
      pausedRef.current = false;
      activeBackendRef.current = backend;
      transitionTo("selecting");

      try {
        clearPendingTimers();
        cancelledRef.current = false;
        finalizedRef.current = false;
        setError(null);
        setRecordingTime(0);
        setCameraConfig(null);
        cameraConfigRef.current = null;

        if (backend === "native" && setup.nativeCapture) {
          if (setup.camera.enabled) {
            if (typeof MediaRecorder === "undefined") {
              throw new Error("This browser cannot record an independent presenter camera track.");
            }
            try {
              const camStream = await requestCameraStream(setup.camera.deviceId);
              if (sessionIdRef.current !== sessionId) {
                camStream.getTracks().forEach((track) => track.stop());
                return;
              }
              cameraStreamRef.current = camStream;
              setCameraStream(camStream);
              setCameraConfig(setup.camera);
              cameraConfigRef.current = setup.camera;
            } catch (cause) {
              throw new Error(`The presenter camera could not be opened: ${cause instanceof Error ? cause.message : "unknown camera error"}`);
            }
          }
          transitionTo("countdown");
          setCountdown(3);
          let count = 3;
          countdownTimerRef.current = setInterval(() => {
            count -= 1;
            setCountdown(count);
            if (count <= 0) {
              clearPendingTimers();
              startNativeRecording(setup.nativeCapture!, sessionId);
            }
          }, 1000);
          return;
        }

        if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === "undefined") {
          throw new Error("Screen recording is not supported in this browser. Try the latest Chrome, Edge, or Firefox.");
        }

        let maxBufferedBytes = MAX_BUFFERED_RECORDING_BYTES;
        if (navigator.storage?.estimate) {
          try {
            const estimate = await navigator.storage.estimate();
            if (sessionIdRef.current !== sessionId) return;
            const availableBytes = Math.max(0, (estimate.quota ?? 0) - (estimate.usage ?? 0));
            if (estimate.quota && availableBytes < MIN_STORAGE_HEADROOM_BYTES) {
              throw new Error("There is not enough browser storage available to start a safe recording.");
            }
            if (estimate.quota) {
              maxBufferedBytes = Math.min(
                MAX_BUFFERED_RECORDING_BYTES,
                Math.max(32 * 1024 * 1024, Math.floor(availableBytes / 3))
              );
            }
            navigator.storage.persist?.().catch(() => false);
          } catch (error) {
            if (error instanceof Error && error.message.includes("not enough browser storage")) {
              throw error;
            }
            console.warn("Storage capacity could not be estimated; using the conservative recording limit.", error);
          }
        }

        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            displaySurface: "browser",
            frameRate: { ideal: 60, max: 60 },
          },
          audio: setup.systemAudio
            ? { echoCancellation: true, noiseSuppression: true }
            : false,
        });
        if (sessionIdRef.current !== sessionId) {
          screenStream.getTracks().forEach((track) => track.stop());
          return;
        }
        screenStreamRef.current = screenStream;

        let camStream: MediaStream | null = null;
        if (setup.camera.enabled) {
          try {
            camStream = await requestCameraStream(setup.camera.deviceId);
            if (sessionIdRef.current !== sessionId) {
              camStream.getTracks().forEach((track) => track.stop());
              return;
            }
            cameraStreamRef.current = camStream;
            setCameraStream(camStream);
            setCameraConfig(setup.camera);
            cameraConfigRef.current = setup.camera;
          } catch (err) {
            throw new Error(
              `The selected camera could not be opened: ${err instanceof Error ? err.message : "unknown camera error"}`
            );
          }
        }

        let micStream: MediaStream | null = null;
        if (setup.microphone.enabled) {
          try {
            micStream = await requestMicrophoneStream(
              setup.microphone.deviceId,
              {
                noiseSuppression: setup.microphone.noiseSuppression,
                echoCancellation: setup.microphone.echoCancellation,
              }
            );
            if (sessionIdRef.current !== sessionId) {
              micStream.getTracks().forEach((track) => track.stop());
              return;
            }
            micStreamRef.current = micStream;
          } catch (err) {
            throw new Error(
              `The selected microphone could not be opened: ${err instanceof Error ? err.message : "unknown microphone error"}`
            );
          }
        }

        const screenAudioTracks = screenStream.getAudioTracks();
        const micAudioTracks = micStream ? micStream.getAudioTracks() : [];
        const needsMixing = micAudioTracks.length > 0;

        if (setup.systemAudio && screenAudioTracks.length === 0) {
          setError("System audio was requested but the selected source did not provide an audio track. Recording will continue without system audio.");
        }

        let finalScreenStream: MediaStream = screenStream;
        if (needsMixing) {
          try {
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext })
                .webkitAudioContext;
            const audioCtx = new AudioCtx();
            audioCtxRef.current = audioCtx;
            if (audioCtx.state === "suspended") await audioCtx.resume();
            if (sessionIdRef.current !== sessionId) {
              await audioCtx.close().catch(() => undefined);
              return;
            }

            const destination = audioCtx.createMediaStreamDestination();

            if (screenAudioTracks.length > 0) {
              const screenSource = audioCtx.createMediaStreamSource(
                new MediaStream(screenAudioTracks)
              );
              screenSource.connect(destination);
            }

            if (micAudioTracks.length > 0) {
              const micSource = audioCtx.createMediaStreamSource(
                new MediaStream(micAudioTracks)
              );
              const micGain = audioCtx.createGain();
              micGain.gain.value = setup.microphone.volume;
              micSource.connect(micGain);
              micGain.connect(destination);
            }

            finalScreenStream = new MediaStream([
              ...screenStream.getVideoTracks(),
              ...destination.stream.getAudioTracks(),
            ]);
          } catch (err) {
            console.warn(
              "Audio mixing failed; using screen audio only:",
              err
            );
            finalScreenStream = screenStream;
          }
        }

        const screenVideoTrack = screenStream.getVideoTracks()[0];
        if (!screenVideoTrack) {
          throw new Error("No video source was selected.");
        }
        screenVideoTrack.onended = () => {
          if (sessionIdRef.current !== sessionId) return;
          clearPendingTimers();
          if (stateRef.current === "recording" || stateRef.current === "starting") {
            stopRecording();
          } else if (stateRef.current === "selecting" || stateRef.current === "countdown") {
            sessionIdRef.current += 1;
            startInFlightRef.current = false;
            transitionTo("idle");
            cleanupStreams();
            restoreOriginals();
          }
        };

        transitionTo("countdown");
        setCountdown(3);

        let count = 3;
        countdownTimerRef.current = setInterval(() => {
          count -= 1;
          setCountdown(count);
          if (count <= 0) {
            clearPendingTimers();
            startRecording(finalScreenStream, camStream, sessionId, maxBufferedBytes);
          }
        }, 1000);
      } catch (err) {
        if (sessionIdRef.current !== sessionId) return;
        sessionIdRef.current += 1;
        startInFlightRef.current = false;
        stoppingRef.current = false;
        pausedRef.current = false;
        console.error("Could not start capture:", err);
        const message = err instanceof Error && err.name === "NotAllowedError"
          ? "Screen sharing was cancelled or blocked."
          : err instanceof Error
            ? err.message
            : "Screen capture could not start.";
        setError(message);
        transitionTo("idle");
        cleanupStreams();
        restoreOriginals();
      }
    },
    [restoreOriginals, stopRecording, startRecording, startNativeRecording, cleanupStreams, clearPendingTimers, transitionTo]
  );

  const cancelRecording = useCallback(() => {
    sessionIdRef.current += 1;
    cancelledRef.current = true;
    finalizedRef.current = true;
    startInFlightRef.current = false;
    stoppingRef.current = false;
    pausedRef.current = false;
    clearPendingTimers();
    clearNativePoll();
    if (activeBackendRef.current === "native") {
      const nativeSessionId = nativeSessionIdRef.current;
      nativeSessionIdRef.current = null;
      activeBackendRef.current = "browser";
      try { localStorage.removeItem(NATIVE_SESSION_STORAGE_KEY); } catch { /* storage unavailable */ }
      if (nativeSessionId) {
        cancelNativeCapture(nativeSessionId).catch((cause) => {
          console.warn("The cancelled native capture could not be cleaned up immediately:", cause);
        });
      }
      discardNativeCameraTrack().catch(() => undefined);
      setRecordingTime(0);
      setIsPaused(false);
      transitionTo("idle");
      setCameraConfig(null);
      restoreOriginals();
      return;
    }
    telemetryClientRef.current?.cancel();
    const diskSession = diskSessionRef.current;
    diskSessionRef.current = null;
    diskSession?.remove().catch((error) => {
      console.warn("Failed to remove cancelled recording journal:", error);
    });
    if (
      screenRecorderRef.current &&
      screenRecorderRef.current.state !== "inactive"
    ) {
      stopRecorderOnce(screenRecorderRef.current);
    }
    if (
      cameraRecorderRef.current &&
      cameraRecorderRef.current.state !== "inactive"
    ) {
      stopRecorderOnce(cameraRecorderRef.current);
    }
    cleanupStreams();
    screenRecorderRef.current = null;
    cameraRecorderRef.current = null;
    setRecordingTime(0);
    setIsPaused(false);
    transitionTo("idle");
    setCameraConfig(null);
    restoreOriginals();
  }, [cleanupStreams, discardNativeCameraTrack, restoreOriginals, clearPendingTimers, clearNativePoll, stopRecorderOnce, transitionTo]);

  const dismissError = useCallback(() => setError(null), []);

  useEffect(() => {
    let disposed = false;
    let storedSessionId: string | null = null;
    try { storedSessionId = localStorage.getItem(NATIVE_SESSION_STORAGE_KEY); } catch { /* storage unavailable */ }
    const restoreSession = storedSessionId
      ? getNativeCaptureStatus(storedSessionId)
      : getNativeCaptureAvailability().then((availability) => availability.activeSession ?? {
          sessionId: null,
          phase: "idle" as const,
          startedAt: null,
          updatedAt: Date.now(),
        });
    restoreSession
      .then((status) => {
        if (disposed || !status.sessionId || status.phase === "idle") return;
        activeBackendRef.current = "native";
        nativeSessionIdRef.current = status.sessionId;
        try { localStorage.setItem(NATIVE_SESSION_STORAGE_KEY, status.sessionId); } catch { /* storage unavailable */ }
        return nativeStatusHandlerRef.current(status);
      })
      .catch((cause) => {
        if (disposed) return;
        if (storedSessionId) console.warn("A previous native capture session could not be restored:", cause);
        nativeSessionIdRef.current = null;
        activeBackendRef.current = "browser";
        try { localStorage.removeItem(NATIVE_SESSION_STORAGE_KEY); } catch { /* storage unavailable */ }
      });
    return () => { disposed = true; };
  }, []);

  useEffect(() => () => {
    sessionIdRef.current += 1;
    cancelledRef.current = true;
    startInFlightRef.current = false;
    clearPendingTimers();
    clearNativePoll();
    if (activeBackendRef.current === "native" && cameraRecorderRef.current?.state !== "inactive") {
      try { cameraRecorderRef.current?.stop(); } catch { /* recorder is already closing */ }
    }
    cleanupStreams();
    nativeCameraDiskSessionRef.current?.abandon().catch(() => undefined);
    diskSessionRef.current?.abandon().catch(() => undefined);
    diskSessionRef.current = null;
  }, [clearPendingTimers, clearNativePoll, cleanupStreams]);

  useEffect(() => {
    if (state === "idle" || state === "processing") return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [state]);

  return {
    state,
    countdown,
    recordingTime,
    error,
    startCountdown,
    stopRecording,
    pauseRecording,
    resumeRecording,
    cancelRecording,
    dismissError,
    isIdle: state === "idle",
    isSelecting: state === "selecting" || state === "starting",
    isCountdown: state === "countdown",
    isRecording: state === "recording",
    isPaused,
    isStopping: state === "stopping",
    isProcessing: state === "stopping" || state === "processing",
    cameraStream,
    cameraConfig,
    updateCameraConfig,
  };
}
