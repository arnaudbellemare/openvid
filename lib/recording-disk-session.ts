import type { CameraConfig } from "@/types/camera.types";

export type RecordingTrackKind = "screen" | "camera";

export interface RecordingDiskMetadata {
  version: 1;
  sessionId: string;
  // "imported" marks a journal whose blob is already referenced by a stored
  // video. Its files must outlive the import, because the stored Blob reads
  // through to them, so it is retained rather than deleted.
  state: "recording" | "finalizing" | "imported";
  createdAt: number;
  updatedAt: number;
  startedAt: number;
  screenMimeType: string;
  cameraMimeType?: string;
  cameraConfig?: CameraConfig;
  width?: number;
  height?: number;
  frameRate?: number;
  screenBytes: number;
  cameraBytes: number;
}

export interface RecoverableDiskRecording {
  directoryName: string;
  metadata: RecordingDiskMetadata;
  screenBlob: Blob;
  cameraBlob: Blob | null;
  releaseLease: () => void;
}

export interface RecoverableCameraTrack {
  directoryName: string;
  cameraBlob: Blob;
  cameraConfig: CameraConfig | null;
}

const ROOT_DIRECTORY = "openvid-recordings";
const METADATA_FILE = "session.json";
// Legacy single-file journals, still read so a recording captured before the
// segmented format can be recovered after an upgrade.
const SCREEN_FILE = "screen.bin";
const CAMERA_FILE = "camera.bin";
const SCREEN_PREFIX = "screen-";
const CAMERA_PREFIX = "camera-";
const SEGMENT_SUFFIX = ".bin";
const STALE_SESSION_MS = 15_000;
const LEASE_PREFIX = "openvid-recording:";

type LockManagerWithIfAvailable = LockManager & {
  request<T>(name: string, options: LockOptions & { ifAvailable: true }, callback: (lock: Lock | null) => Promise<T>): Promise<T>;
};

async function acquireLease(directoryName: string): Promise<(() => void) | null> {
  const locks = typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & { locks?: LockManagerWithIfAvailable }).locks;
  if (!locks) return () => undefined;

  let releaseHold: (() => void) | undefined;
  let resolveAcquired: ((value: boolean) => void) | undefined;
  const acquired = new Promise<boolean>((resolve) => { resolveAcquired = resolve; });
  const hold = new Promise<void>((resolve) => { releaseHold = resolve; });
  // A rejected lock request must still settle `acquired`, otherwise every caller
  // awaiting a lease would hang for the lifetime of the page.
  try {
    void locks.request(`${LEASE_PREFIX}${directoryName}`, { mode: "exclusive", ifAvailable: true }, async (lock) => {
      resolveAcquired?.(!!lock);
      if (lock) await hold;
    }).catch(() => resolveAcquired?.(false));
  } catch {
    resolveAcquired?.(false);
  }
  return await acquired ? () => releaseHold?.() : null;
}

type StorageManagerWithOPFS = StorageManager & {
  getDirectory?: () => Promise<FileSystemDirectoryHandle>;
};

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
};

async function getRootDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === "undefined") return null;
  const storage = navigator.storage as StorageManagerWithOPFS | undefined;
  if (!storage?.getDirectory) return null;
  const opfsRoot = await storage.getDirectory();
  return opfsRoot.getDirectoryHandle(ROOT_DIRECTORY, { create: true });
}

async function writeJson(
  directory: FileSystemDirectoryHandle,
  value: RecordingDiskMetadata
): Promise<void> {
  const handle = await directory.getFileHandle(METADATA_FILE, { create: true });
  const writable = await handle.createWritable();
  await writable.write(JSON.stringify(value));
  await writable.close();
}

async function readJson(
  directory: FileSystemDirectoryHandle
): Promise<RecordingDiskMetadata | null> {
  try {
    const handle = await directory.getFileHandle(METADATA_FILE);
    const file = await handle.getFile();
    return JSON.parse(await file.text()) as RecordingDiskMetadata;
  } catch {
    return null;
  }
}

function segmentName(prefix: string, index: number): string {
  return `${prefix}${String(index).padStart(6, "0")}${SEGMENT_SUFFIX}`;
}

function segmentIndex(name: string, prefix: string): number {
  if (!name.startsWith(prefix) || !name.endsWith(SEGMENT_SUFFIX)) return Number.NaN;
  const raw = name.slice(prefix.length, name.length - SEGMENT_SUFFIX.length);
  const value = Number(raw);
  return raw.length > 0 && Number.isInteger(value) && value >= 0 ? value : Number.NaN;
}

// Each chunk lives in its own file, so writing one costs the chunk's own size
// rather than a rewrite of everything captured so far. Reassembly is a lazy
// Blob over the segment files, which never loads the recording into memory.
async function collectSegments(
  directory: FileSystemDirectoryHandle,
  prefix: string,
  legacyName: string,
): Promise<File[]> {
  const indexes: number[] = [];
  let legacy: File | null = null;
  for await (const [name, handle] of (directory as IterableDirectoryHandle).entries()) {
    if (handle.kind !== "file") continue;
    if (name === legacyName) {
      legacy = await (handle as FileSystemFileHandle).getFile();
      continue;
    }
    const index = segmentIndex(name, prefix);
    if (Number.isInteger(index)) indexes.push(index);
  }
  indexes.sort((a, b) => a - b);

  const files: File[] = [];
  if (legacy && legacy.size > 0) files.push(legacy);
  for (const index of indexes) {
    const handle = await directory.getFileHandle(segmentName(prefix, index));
    const file = await handle.getFile();
    if (file.size > 0) files.push(file);
  }
  return files;
}

export class RecordingDiskSession {
  private screenWrite: Promise<void> = Promise.resolve();
  private cameraWrite: Promise<void> = Promise.resolve();
  private metadataWrite: Promise<void> = Promise.resolve();
  private screenSegments = 0;
  private cameraSegments = 0;
  // Set once the lease has been handed back: no further chunks may be written.
  private closed = false;
  private removed = false;
  private readonly releaseLease: () => void;
  private heartbeat: ReturnType<typeof setInterval>;
  private readonly root: FileSystemDirectoryHandle;
  private readonly directory: FileSystemDirectoryHandle;
  readonly directoryName: string;
  private readonly hasCamera: boolean;
  private metadata: RecordingDiskMetadata;

  private constructor(
    root: FileSystemDirectoryHandle,
    directory: FileSystemDirectoryHandle,
    directoryName: string,
    hasCamera: boolean,
    metadata: RecordingDiskMetadata,
    releaseLease: () => void,
  ) {
    this.root = root;
    this.directory = directory;
    this.directoryName = directoryName;
    this.hasCamera = hasCamera;
    this.metadata = metadata;
    this.releaseLease = releaseLease;
    this.heartbeat = setInterval(() => {
      if (this.closed) return;
      this.metadata.updatedAt = Date.now();
      this.metadataWrite = this.metadataWrite
        .then(() => writeJson(this.directory, this.metadata))
        .catch(() => undefined);
    }, 5_000);
  }

  static async create(
    sessionId: string,
    options: {
      hasCamera: boolean;
      screenMimeType: string;
      cameraMimeType?: string;
      cameraConfig?: CameraConfig | null;
      width?: number;
      height?: number;
      frameRate?: number;
    }
  ): Promise<RecordingDiskSession | null> {
    const root = await getRootDirectory();
    if (!root) return null;

    const directoryName = `session-${sessionId}-${Date.now()}`;
    const releaseLease = await acquireLease(directoryName);
    if (!releaseLease) return null;
    const directory = await root.getDirectoryHandle(directoryName, { create: true });
    const now = Date.now();
    const metadata: RecordingDiskMetadata = {
      version: 1,
      sessionId,
      state: "recording",
      createdAt: now,
      updatedAt: now,
      startedAt: now,
      screenMimeType: options.screenMimeType,
      cameraMimeType: options.cameraMimeType,
      cameraConfig: options.cameraConfig ?? undefined,
      width: options.width,
      height: options.height,
      frameRate: options.frameRate,
      screenBytes: 0,
      cameraBytes: 0,
    };
    await writeJson(directory, metadata);
    return new RecordingDiskSession(
      root,
      directory,
      directoryName,
      options.hasCamera,
      metadata,
      releaseLease,
    );
  }

  append(kind: RecordingTrackKind, chunk: Blob): Promise<void> {
    if (this.removed) return Promise.reject(new Error("Recording disk session was removed."));
    if (this.closed) return Promise.reject(new Error("Recording disk session was closed."));
    if (kind === "camera" && !this.hasCamera) return Promise.resolve();

    const prefix = kind === "screen" ? SCREEN_PREFIX : CAMERA_PREFIX;
    const append = async () => {
      const index = kind === "screen" ? this.screenSegments++ : this.cameraSegments++;
      const handle = await this.directory.getFileHandle(segmentName(prefix, index), { create: true });
      const writable = await handle.createWritable();
      await writable.write(chunk);
      await writable.close();
      if (kind === "screen") this.metadata.screenBytes += chunk.size;
      else this.metadata.cameraBytes += chunk.size;
      this.metadata.updatedAt = Date.now();
      this.metadataWrite = this.metadataWrite.then(() => writeJson(this.directory, this.metadata));
      await this.metadataWrite;
    };

    if (kind === "screen") {
      this.screenWrite = this.screenWrite.then(append);
      return this.screenWrite;
    }
    this.cameraWrite = this.cameraWrite.then(append);
    return this.cameraWrite;
  }

  async finalize(): Promise<{ screenBlob: Blob; cameraBlob: Blob | null }> {
    this.metadata.state = "finalizing";
    this.metadata.updatedAt = Date.now();
    clearInterval(this.heartbeat);
    await Promise.all([this.screenWrite, this.cameraWrite, this.metadataWrite]);
    await writeJson(this.directory, this.metadata);

    const screenFiles = await collectSegments(this.directory, SCREEN_PREFIX, SCREEN_FILE);
    const cameraFiles = this.hasCamera
      ? await collectSegments(this.directory, CAMERA_PREFIX, CAMERA_FILE)
      : [];
    return {
      screenBlob: new Blob(screenFiles, { type: this.metadata.screenMimeType }),
      cameraBlob: this.hasCamera
        ? new Blob(cameraFiles, { type: this.metadata.cameraMimeType || "video/webm" })
        : null,
    };
  }

  // Hand the journal over to a stored video: stop writing and release the lease,
  // but keep the files, because the Blob handed to the caller reads through to
  // them. Deleting here would leave the stored video pointing at nothing.
  async retain(): Promise<void> {
    if (this.removed || this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeat);
    await Promise.allSettled([this.screenWrite, this.cameraWrite, this.metadataWrite]);
    this.metadata.state = "imported";
    this.metadata.updatedAt = Date.now();
    await writeJson(this.directory, this.metadata).catch(() => undefined);
    this.releaseLease();
  }

  async abandon(): Promise<void> {
    if (this.removed || this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeat);
    await Promise.allSettled([this.screenWrite, this.cameraWrite, this.metadataWrite]);
    this.metadata.updatedAt = Date.now();
    await writeJson(this.directory, this.metadata).catch(() => undefined);
    this.releaseLease();
  }

  async remove(): Promise<void> {
    if (this.removed) return;
    this.removed = true;
    this.closed = true;
    clearInterval(this.heartbeat);
    await Promise.allSettled([this.screenWrite, this.cameraWrite, this.metadataWrite]);
    try {
      await this.root.removeEntry(this.directoryName, { recursive: true });
    } finally {
      this.releaseLease();
    }
  }
}

export async function findRecoverableDiskRecording(
  staleAfterMs = STALE_SESSION_MS
): Promise<RecoverableDiskRecording | null> {
  const root = await getRootDirectory();
  if (!root) return null;

  const candidates: Array<{
    directoryName: string;
    directory: FileSystemDirectoryHandle;
    metadata: RecordingDiskMetadata;
  }> = [];

  for await (const [name, handle] of (root as IterableDirectoryHandle).entries()) {
    if (handle.kind !== "directory") continue;
    const directory = handle as FileSystemDirectoryHandle;
    const metadata = await readJson(directory);
    if (!metadata || Date.now() - metadata.updatedAt < staleAfterMs) continue;
    // An imported journal is already backing a stored video; re-importing it
    // would duplicate the recording.
    if (metadata.state === "imported") continue;
    if (metadata.screenBytes <= 0) continue;
    candidates.push({ directoryName: name, directory, metadata });
  }

  candidates.sort((a, b) => b.metadata.updatedAt - a.metadata.updatedAt);
  let latest: (typeof candidates)[number] | undefined;
  let releaseLease: (() => void) | null = null;
  for (const candidate of candidates) {
    releaseLease = await acquireLease(candidate.directoryName);
    if (releaseLease) {
      latest = candidate;
      break;
    }
  }
  if (!latest || !releaseLease) return null;

  try {
    const screenFiles = await collectSegments(latest.directory, SCREEN_PREFIX, SCREEN_FILE);
    if (screenFiles.length === 0) {
      releaseLease();
      return null;
    }
    const cameraFiles = await collectSegments(latest.directory, CAMERA_PREFIX, CAMERA_FILE);
    return {
      directoryName: latest.directoryName,
      metadata: latest.metadata,
      screenBlob: new Blob(screenFiles, { type: latest.metadata.screenMimeType }),
      cameraBlob: cameraFiles.length > 0
        ? new Blob(cameraFiles, { type: latest.metadata.cameraMimeType || "video/webm" })
        : null,
      releaseLease,
    };
  } catch (error) {
    releaseLease();
    throw error;
  }
}

export async function removeRecoverableDiskRecording(directoryName: string): Promise<void> {
  const root = await getRootDirectory();
  if (!root) return;
  await root.removeEntry(directoryName, { recursive: true });
}

// The recovery path imports a journal it never owned a session for, so it marks
// the journal directly instead of going through RecordingDiskSession.retain().
export async function markRecordingJournalImported(directoryName: string): Promise<void> {
  const root = await getRootDirectory();
  if (!root) return;
  const directory = await root.getDirectoryHandle(directoryName).catch(() => null);
  if (!directory) return;
  const metadata = await readJson(directory);
  if (!metadata) return;
  metadata.state = "imported";
  metadata.updatedAt = Date.now();
  await writeJson(directory, metadata).catch(() => undefined);
}

// Reclaims journals that were imported by a video that is no longer stored.
// Only "imported" journals are eligible: anything still recording, or crashed
// and not yet recovered, is left for the recovery path to deal with.
export async function pruneImportedJournals(keepDirectoryName: string | null): Promise<string[]> {
  const root = await getRootDirectory();
  if (!root) return [];
  const stale: string[] = [];
  for await (const [name, handle] of (root as IterableDirectoryHandle).entries()) {
    if (handle.kind !== "directory" || name === keepDirectoryName) continue;
    const metadata = await readJson(handle as FileSystemDirectoryHandle);
    if (metadata?.state === "imported") stale.push(name);
  }

  const removed: string[] = [];
  for (const name of stale) {
    // A lease we cannot take means another tab is still using that journal.
    const release = await acquireLease(name);
    if (!release) continue;
    try {
      await root.removeEntry(name, { recursive: true });
      removed.push(name);
    } catch {
      // Leave it for the next sweep.
    } finally {
      release();
    }
  }
  return removed;
}

export async function findRecoverableCameraTrack(
  nativeSessionId: string
): Promise<RecoverableCameraTrack | null> {
  const root = await getRootDirectory();
  if (!root) return null;
  const expectedSessionId = `native-camera-${nativeSessionId}`;
  let latest: {
    directoryName: string;
    directory: FileSystemDirectoryHandle;
    metadata: RecordingDiskMetadata;
  } | null = null;

  for await (const [name, handle] of (root as IterableDirectoryHandle).entries()) {
    if (handle.kind !== "directory") continue;
    const directory = handle as FileSystemDirectoryHandle;
    const metadata = await readJson(directory);
    if (!metadata || metadata.sessionId !== expectedSessionId || metadata.cameraBytes <= 0) continue;
    if (!latest || metadata.updatedAt > latest.metadata.updatedAt) {
      latest = { directoryName: name, directory, metadata };
    }
  }
  if (!latest) return null;
  try {
    const cameraFiles = await collectSegments(latest.directory, CAMERA_PREFIX, CAMERA_FILE);
    if (cameraFiles.length === 0) return null;
    return {
      directoryName: latest.directoryName,
      cameraBlob: new Blob(cameraFiles, { type: latest.metadata.cameraMimeType || "video/webm" }),
      cameraConfig: latest.metadata.cameraConfig ?? null,
    };
  } catch {
    return null;
  }
}
