"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@iconify/react";
import * as Dialog from "@radix-ui/react-dialog";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CAMERA_SHAPES,
  CAMERA_ASPECT_RATIOS,
  CORNER_POSITIONS,
  DEFAULT_RECORDING_SETUP,
  enumerateMediaDevices,
  requestCameraStream,
  requestMicrophoneStream,
  RECORDING_SETUP_STORAGE_KEY,
  VALID_CAMERA_SHAPES,
  VALID_CAMERA_CORNERS,
  CORNER_BUTTONS,
  getCameraAspectRatio,
  type AvailableDevices,
  type CameraCorner,
  type CameraShape,
  type RecordingSetupConfig,
} from "@/types/camera.types";
import type {
  NativeCaptureAvailability,
  NativeCaptureSource,
  NativeCaptureSources,
} from "@/types/native-capture.types";
import {
  getNativeCaptureAvailability,
  listNativeCaptureSources,
} from "@/lib/native-capture-client";
import { SliderControl } from "../../../components/ui/SliderControl";
import { Toggle } from "@/components/ui/toggle";
import { BrowserPermissionUI } from "@/components/ui/BrowserPermissionUI";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { SectionToggle } from "@/components/ui/SectionToggle";

interface Props {
  open: boolean;
  onClose: () => void;
  onStart: (config: RecordingSetupConfig) => void;
}

function loadSavedSetup(): RecordingSetupConfig {
  if (typeof window === "undefined") return { ...DEFAULT_RECORDING_SETUP, systemAudio: false };
  try {
    const saved = localStorage.getItem(RECORDING_SETUP_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as RecordingSetupConfig;
      let cameraShape = (parsed.camera?.shape as string) || "";
      if (cameraShape === "rounded") {
        cameraShape = "squircle";
      }
      const resolvedShape: CameraShape = VALID_CAMERA_SHAPES.includes(cameraShape as CameraShape)
        ? (cameraShape as CameraShape)
        : DEFAULT_RECORDING_SETUP.camera.shape;
      const savedCorner = parsed.camera?.corner;
      const resolvedCorner: CameraCorner = VALID_CAMERA_CORNERS.includes(savedCorner)
        ? savedCorner
        : DEFAULT_RECORDING_SETUP.camera.corner;
      const resolvedPosition = (savedCorner === resolvedCorner && parsed.camera?.position)
        ? parsed.camera.position
        : DEFAULT_RECORDING_SETUP.camera.position;
      return {
        ...DEFAULT_RECORDING_SETUP,
        ...parsed,
        systemAudio: parsed.systemAudio ?? false,
        camera: {
          ...DEFAULT_RECORDING_SETUP.camera,
          ...parsed.camera,
          shape: resolvedShape,
          corner: resolvedCorner,
          position: resolvedPosition,
        },
        microphone: {
          ...DEFAULT_RECORDING_SETUP.microphone,
          ...parsed.microphone
        },
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_RECORDING_SETUP, systemAudio: false };
}

export default function RecordingSetupDialog({ open, onClose, onStart }: Props) {
  const t = useTranslations("recordingSetup");
  const [setup, setSetup] = useState<RecordingSetupConfig>(loadSavedSetup);
  const [devices, setDevices] = useState<AvailableDevices>({ cameras: [], microphones: [] });
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [nativeAvailability, setNativeAvailability] = useState<NativeCaptureAvailability | null>(null);
  const [nativeSources, setNativeSources] = useState<NativeCaptureSources>({ displays: [], windows: [] });
  const [nativeSourcesLoading, setNativeSourcesLoading] = useState(false);
  const [nativeSourcesLoaded, setNativeSourcesLoaded] = useState(false);
  const [nativeSourcesError, setNativeSourcesError] = useState<string | null>(null);
  
  // Store error codes instead of hardcoded strings
  const [cameraErrorCode, setCameraErrorCode] = useState<string | null>(null);
  const [micErrorCode, setMicErrorCode] = useState<string | null>(null);
  
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [isDraggingPreview, setIsDraggingPreview] = useState(false);

  const isPermissionDenied = cameraErrorCode === "NotAllowedError";
  const dragPreviewRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPosX: number;
    startPosY: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    enumerateMediaDevices().then(setDevices);
    getNativeCaptureAvailability()
      .then(setNativeAvailability)
      .catch((error) => setNativeAvailability({
        available: false,
        reason: error instanceof Error ? error.message : t("captureMode.unavailable"),
      }));
  }, [open, t]);

  const loadNativeSources = useCallback(async () => {
    setNativeSourcesLoading(true);
    setNativeSourcesError(null);
    try {
      const sources = await listNativeCaptureSources();
      setNativeSources(sources);
      setSetup((current) => {
        const allSources: NativeCaptureSource[] = [...sources.displays, ...sources.windows];
        const selected = current.nativeCapture?.source;
        const source = allSources.find((item) => item.type === selected?.type && item.id === selected.id) ?? allSources[0];
        if (!source) return current;
        return {
          ...current,
          nativeCapture: {
            source,
            fps: current.nativeCapture?.fps ?? 60,
            systemAudio: current.systemAudio,
            microphone: current.microphone.enabled,
            cursorTrack: current.nativeCapture?.cursorTrack ?? true,
            showsClicks: current.nativeCapture?.showsClicks ?? false,
            keystrokes: current.nativeCapture?.keystrokes ?? true,
          },
        };
      });
    } catch (error) {
      setNativeSourcesError(error instanceof Error ? error.message : t("captureMode.sourcesError"));
    } finally {
      setNativeSourcesLoading(false);
      setNativeSourcesLoaded(true);
    }
  }, [t]);

  useEffect(() => {
    if (!open || setup.backend !== "native" || !nativeAvailability?.available) return;
    if (!nativeSourcesLoaded && !nativeSourcesLoading) {
      loadNativeSources();
    }
  }, [loadNativeSources, nativeAvailability?.available, nativeSourcesLoaded, nativeSourcesLoading, open, setup.backend]);

  useEffect(() => {
    if (!open || !setup.camera.enabled) {
      const timer = setTimeout(() => {
        setPreviewStream((prevStream) => {
          if (prevStream) {
            prevStream.getTracks().forEach((track) => track.stop());
          }
          return null;
        });
      }, 0);
      return () => clearTimeout(timer);
    }

    let cancelled = false;
    let acquired: MediaStream | null = null;

    requestCameraStream(setup.camera.deviceId)
      .then(async (stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        acquired = stream;
        setPreviewStream(stream);
        setCameraErrorCode(null);
        const fresh = await enumerateMediaDevices();
        if (!cancelled) setDevices(fresh);
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn("Camera error:", err);
        const isPermissionError = err.name === "NotAllowedError" || err.message?.includes("Permission denied");
        
        if (isPermissionError) {
          setCameraErrorCode("NotAllowedError");
        } else if (err.name === "TimeoutError") {
          setCameraErrorCode("timeout");
        } else {
          setCameraErrorCode("generic");
        }
        
        setSetup((s) => ({ ...s, camera: { ...s.camera, enabled: false } }));
      });

    return () => {
      cancelled = true;
      if (acquired) {
        acquired.getTracks().forEach((track) => track.stop());
      }
    };
  }, [open, setup.camera.enabled, setup.camera.deviceId]);

  useEffect(() => {
    if (!open || setup.backend === "native" || !setup.microphone.enabled) return;

    let cancelled = false;

    requestMicrophoneStream(setup.microphone.deviceId, {
      noiseSuppression: setup.microphone.noiseSuppression,
      echoCancellation: setup.microphone.echoCancellation,
    })
      .then(async (stream) => {
        stream.getTracks().forEach((track) => track.stop());
        if (cancelled) return;
        setMicErrorCode(null);
        const fresh = await enumerateMediaDevices();
        if (!cancelled) setDevices(fresh);
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn("Microphone error:", err);
        setMicErrorCode(err.name === "TimeoutError" ? "timeout" : "generic");
        setSetup((s) => ({
          ...s,
          microphone: { ...s.microphone, enabled: false },
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    setup.backend,
    setup.microphone.enabled,
    setup.microphone.deviceId,
    setup.microphone.noiseSuppression,
    setup.microphone.echoCancellation,
  ]);

  useEffect(() => {
    const el = previewVideoRef.current;
    if (!el) return;
    el.srcObject = previewStream;
    if (previewStream) {
      el.play().catch(() => undefined);
    }
  }, [previewStream]);

  const handleStart = useCallback(() => {
    if (setup.backend === "native" && !setup.nativeCapture?.source) {
      setNativeSourcesError(t("captureMode.chooseSource"));
      return;
    }
    const resolvedSetup = setup.backend === "native" && setup.nativeCapture
      ? {
          ...setup,
          nativeCapture: {
            ...setup.nativeCapture,
            systemAudio: setup.systemAudio,
            microphone: setup.microphone.enabled,
          },
        }
      : setup;
    try {
      localStorage.setItem(RECORDING_SETUP_STORAGE_KEY, JSON.stringify(resolvedSetup));
    } catch {
      // ignore
    }
    onStart(resolvedSetup);
    onClose();
  }, [setup, onStart, onClose, t]);

  const handleCancel = useCallback(() => {
    onClose();
  }, [onClose]);

  const sizeMultiplier = 0.5 + (setup.camera.size * 100 - 20) / 40;
  const shapeRadiusMap: Record<CameraShape, string> = {
    circle: "50%",
    squircle: `${Math.round(20 * sizeMultiplier)}px`,
    square: `${Math.round(6 * sizeMultiplier)}px`,
  };
  const shapeRadius = shapeRadiusMap[setup.camera.shape] ?? shapeRadiusMap.square;

  const previewFrameStyle: React.CSSProperties = {
    borderRadius: shapeRadius,
    transform: setup.camera.mirror ? "scaleX(-1)" : undefined,
  };
  const cameraAspect = getCameraAspectRatio(setup.camera);
  const cameraPreviewWidth = setup.camera.size * 100 * (cameraAspect >= 1 ? cameraAspect : 1);
  const cameraPreviewHeight = setup.camera.size * 100 * (cameraAspect >= 1 ? 1 : 1 / cameraAspect);

  // Resolvemos los mensajes de error usando next-intl
  const cameraErrorMessage = cameraErrorCode === "NotAllowedError" 
    ? t("camera.permissionDenied") 
    : cameraErrorCode === "timeout"
      ? t("camera.permissionTimeout")
    : cameraErrorCode === "generic" 
      ? t("camera.errorGeneric") 
      : null;

  const micErrorMessage = micErrorCode === "timeout"
    ? t("mic.permissionTimeout")
    : micErrorCode === "generic" ? t("mic.errorGeneric") : null;

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-9998 bg-black/70 backdrop-blur-md" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-9999 max-h-[calc(100vh-3rem)] w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-white/10 bg-[#121214] shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <Dialog.Title className="text-lg font-semibold text-white">{t("title")}</Dialog.Title>
            <Dialog.Description className="text-xs text-neutral-400">
              {t("description")}
            </Dialog.Description>
          </div>
          <Dialog.Close asChild><button
            type="button"
            className="size-8 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-colors flex items-center justify-center"
            aria-label={t("close")}
          >
            <Icon icon="material-symbols:close-rounded" className="size-5" />
          </button></Dialog.Close>
        </div>

        <div className="grid gap-0 md:grid-cols-[1.2fr_1fr] h-full">
          <div className="relative flex flex-col h-full bg-[#0A0A0C] p-6 border-b md:border-b-0 md:border-r border-white/10">
            {setup.backend === "native" ? (
              <div className="flex min-h-[22rem] flex-1 flex-col items-center justify-center rounded-xl border border-white/10 bg-[radial-gradient(circle_at_50%_35%,rgba(0,163,255,0.13),transparent_42%),linear-gradient(145deg,#111318,#08090b)] px-8 text-center shadow-inner">
                <div className="relative mb-6 flex size-24 items-center justify-center rounded-3xl border border-[#00A3FF]/25 bg-[#00A3FF]/10 text-[#54BEFA] shadow-[0_0_60px_rgba(0,163,255,0.15)]">
                  {setup.camera.enabled && previewStream ? (
                    <video
                      ref={previewVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="size-full rounded-3xl object-cover"
                      style={{ transform: setup.camera.mirror ? "scaleX(-1)" : undefined }}
                    />
                  ) : (
                    <Icon icon={setup.nativeCapture?.source.type === "window" ? "solar:window-frame-bold" : "solar:monitor-bold"} className="size-11" />
                  )}
                  <span className="absolute -right-2 -top-2 flex size-7 items-center justify-center rounded-full border border-emerald-300/20 bg-emerald-400/15 text-emerald-300">
                    <Icon icon="solar:shield-check-bold" className="size-4" />
                  </span>
                </div>
                <h3 className="max-w-sm text-lg font-semibold text-white">
                  {setup.nativeCapture?.source.type === "window"
                    ? `${setup.nativeCapture.source.application} — ${setup.nativeCapture.source.title}`
                    : setup.nativeCapture?.source.name || t("captureMode.chooseSource")}
                </h3>
                {setup.nativeCapture?.source && (
                  <p className="mt-1 text-xs text-neutral-500">
                    {setup.nativeCapture.source.width}×{setup.nativeCapture.source.height} · {setup.nativeCapture.fps} FPS
                  </p>
                )}
                <p className="mt-4 max-w-sm text-xs leading-5 text-neutral-400">{t("captureMode.nativePreview")}</p>
                <div className="mt-6 flex flex-wrap justify-center gap-2 text-[10px] font-medium text-neutral-300">
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1">H.264 MP4</span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1">{t("captureMode.systemAudioChip")}</span>
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1">{t("captureMode.metadataChip")}</span>
                  {setup.camera.enabled && <span className="rounded-full border border-[#00A3FF]/20 bg-[#00A3FF]/10 px-2.5 py-1 text-[#8dd5ff]">{t("captureMode.presenterChip")}</span>}
                </div>
              </div>
            ) : (
            <>
            <div className="relative flex flex-1 w-full items-center justify-center min-h-0">
              <div className="relative w-full overflow-hidden rounded-[10px] shadow-[0_3px_10px_rgba(0,0,0,0.5)]">
                <div className="w-full aspect-video bg-[#1E1E1E] border border-white/10 flex flex-col overflow-hidden">
                  <div className="bg-[#2D2D2D] flex flex-col justify-center items-center px-4 shrink-0 w-full h-7 rounded-t-[10px] border-b border-white/5">
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center gap-4">
                        <div className="flex gap-1.5">
                          <div className="size-1.5 rounded-full border border-gray-400 bg-gray-400/20"></div>
                          <div className="size-1.5 rounded-full border border-gray-400 bg-gray-400/20"></div>
                          <div className="size-1.5 rounded-full border border-gray-400 bg-gray-400/20"></div>
                        </div>
                        <div className="flex items-center gap-2 text-neutral-400">
                          <Icon icon="lucide:arrow-left" className="size-2 hover:text-neutral-200 transition-colors cursor-pointer" />
                          <Icon icon="lucide:arrow-right" className="size-2 text-neutral-600" />
                          <Icon icon="lucide:rotate-cw" className="size-2 hover:text-neutral-200 transition-colors cursor-pointer" />
                        </div>
                      </div>

                      <div className="flex-1 max-w-xl mx-4">
                        <div className="bg-[#1C1C1C] rounded-lg h-5 w-full flex items-center justify-between px-2 border border-white/5 shadow-inner">
                          <Icon icon="material-symbols:lock" className="size-2.5 text-neutral-500 hover:text-neutral-200 transition-colors cursor-pointer" />
                          <span className="flex-1 text-center text-[9px] tracking-wide truncate px-2 text-neutral-300 leading-none">
                            recorder.local
                          </span>
                          <Icon icon="material-symbols:star-outline" className="size-3 text-neutral-500 hover:text-neutral-200 transition-colors cursor-pointer" />
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-neutral-400">
                        <Icon icon="solar:puzzle-linear" className="size-2 hover:text-neutral-200 transition-colors cursor-pointer" />
                        <Icon icon="lucide:panel-right" className="size-2 hover:text-neutral-200 transition-colors cursor-pointer" />
                      </div>
                    </div>
                  </div>

                  <div ref={previewContainerRef} className="flex-1 flex w-full h-full bg-[#0a0a0a]">
                    <div
                      className="relative w-full h-full bg-[linear-gradient(135deg,#1a1a1e,#0a0a0c)] overflow-hidden"
                      style={{ containerType: "size" }}
                    >
                      <div className="absolute inset-0 grid grid-cols-4 grid-rows-3 opacity-20">
                        {Array.from({ length: 12 }).map((_, i) => (
                          <div key={i} className="border border-white/5" />
                        ))}
                      </div>

                      <div
                        onPointerDown={(e) => {
                          if (!setup.camera.enabled || e.button !== 0) return;
                          const container = previewContainerRef.current;
                          if (!container) return;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          dragPreviewRef.current = {
                            pointerId: e.pointerId,
                            startX: e.clientX,
                            startY: e.clientY,
                            startPosX: setup.camera.position.x,
                            startPosY: setup.camera.position.y,
                          };
                          setIsDraggingPreview(true);
                        }}
                        onPointerMove={(e) => {
                          const drag = dragPreviewRef.current;
                          if (!drag || drag.pointerId !== e.pointerId) return;
                          const container = previewContainerRef.current;
                          if (!container) return;
                          const rect = container.getBoundingClientRect();
                          const dx = (e.clientX - drag.startX) / rect.width;
                          const dy = (e.clientY - drag.startY) / rect.height;
                          const nextX = Math.min(1, Math.max(0, drag.startPosX + dx));
                          const nextY = Math.min(1, Math.max(0, drag.startPosY + dy));
                          setSetup((s) => ({
                            ...s,
                            camera: { ...s.camera, position: { x: nextX, y: nextY }, corner: "custom" },
                          }));
                        }}
                        onPointerUp={(e) => {
                          const drag = dragPreviewRef.current;
                          if (!drag || drag.pointerId !== e.pointerId) return;
                          e.currentTarget.releasePointerCapture(e.pointerId);
                          dragPreviewRef.current = null;
                          setIsDraggingPreview(false);
                        }}
                        onPointerCancel={(e) => {
                          const drag = dragPreviewRef.current;
                          if (!drag || drag.pointerId !== e.pointerId) return;
                          e.currentTarget.releasePointerCapture(e.pointerId);
                          dragPreviewRef.current = null;
                          setIsDraggingPreview(false);
                        }}
                        className={`absolute ${setup.camera.enabled ? (isDraggingPreview ? "cursor-grabbing" : "cursor-grab") : ""}`}
                        style={{
                          width: `${cameraPreviewWidth}cqw`,
                          height: `${cameraPreviewHeight}cqw`,
                          left: `clamp(0px, calc(${setup.camera.position.x * 100}cqw - ${cameraPreviewWidth / 2}cqw), calc(100cqw - ${cameraPreviewWidth}cqw))`,
                          top: `clamp(0px, calc(${setup.camera.position.y * 100}cqh - ${cameraPreviewHeight / 2}cqw), calc(100cqh - ${cameraPreviewHeight}cqw))`,
                          transition: isDraggingPreview ? "none" : "left 120ms ease, top 120ms ease",
                          touchAction: "none",
                        }}
                      >
                        {setup.camera.enabled && previewStream ? (
                          <video
                            ref={previewVideoRef}
                            autoPlay
                            muted
                            playsInline
                            className={`size-full object-cover border-2 border-white/20 shadow-[0_8px_40px_rgba(0,163,255,0.25)] transition-all duration-300 ${setup.camera.shape === "squircle" ? "squircle-element-camera" : ""}`}
                            style={previewFrameStyle}
                          />
                        ) : (
                          <div
                            className={`size-full flex items-center justify-center border-2 border-dashed border-white/20 text-neutral-500 transition-all duration-300 ${setup.camera.shape === "squircle" ? "squircle-element-camera" : ""}`}
                            style={previewFrameStyle}
                          >
                            <Icon icon="solar:videocamera-bold" className="size-8" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 shrink-0">
              <div className="text-xs text-neutral-400 mb-2">{t("preview.initialPosition")}</div>
              <div className="grid grid-cols-4 gap-2">
                {CORNER_BUTTONS.map((c) => {
                  const active = setup.camera.corner === c.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() =>
                        setSetup((s) => ({
                          ...s,
                          camera: { ...s.camera, corner: c.id, position: CORNER_POSITIONS[c.id] },
                        }))
                      }
                      disabled={!setup.camera.enabled}
                      className={`group relative flex items-center justify-center aspect-video rounded-md border text-[11px] transition-all 
                        ${active ? "border-[#00A3FF] bg-[#00A3FF]/10 text-white" : "border-white/10 bg-white/5 text-neutral-400 hover:bg-white/10"}
                        ${!setup.camera.enabled ? "opacity-40 cursor-not-allowed" : ""}`}
                    >
                      <span
                        className={`absolute size-2 rounded-full ${active ? "bg-[#00A3FF]" : "bg-neutral-500"}`}
                        style={{
                          left: c.id.includes("left") ? "10%" : "auto",
                          right: c.id.includes("right") ? "10%" : "auto",
                          top: c.id.includes("top") ? "18%" : "auto",
                          bottom: c.id.includes("bottom") ? "18%" : "auto",
                        }}
                      />
                      <span className="sr-only">{t(`corners.${c.id}`)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            </>
            )}
          </div>

          <div className="p-6 space-y-5 text-sm overflow-y-auto max-h-[60vh] md:max-h-full">
            <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.025] p-3">
              <div>
                <div className="text-sm font-medium text-neutral-200">{t("captureMode.title")}</div>
                <div className="mt-0.5 text-[11px] text-neutral-500">{t("captureMode.description")}</div>
              </div>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("captureMode.title")}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={(setup.backend ?? "browser") === "browser"}
                  onClick={() => setSetup((current) => ({ ...current, backend: "browser" }))}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${(setup.backend ?? "browser") === "browser" ? "border-[#00A3FF] bg-[#00A3FF]/10 text-white" : "border-white/10 bg-white/5 text-neutral-400 hover:bg-white/10"}`}
                >
                  <span className="block text-xs font-medium">{t("captureMode.browser")}</span>
                  <span className="mt-0.5 block text-[10px] text-neutral-500">{t("captureMode.browserHint")}</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={setup.backend === "native"}
                  disabled={nativeAvailability?.available !== true}
                  onClick={() => setSetup((current) => ({
                    ...current,
                    backend: "native",
                  }))}
                  className={`relative rounded-lg border px-3 py-2 text-left transition-colors ${setup.backend === "native" ? "border-[#00A3FF] bg-[#00A3FF]/10 text-white" : "border-white/10 bg-white/5 text-neutral-400 hover:bg-white/10"} disabled:cursor-not-allowed disabled:opacity-45`}
                >
                  <span className="block text-xs font-medium">{t("captureMode.native")}</span>
                  <span className="mt-0.5 block text-[10px] text-neutral-500">{t("captureMode.nativeHint")}</span>
                  {nativeAvailability?.available && (
                    <span className="absolute right-2 top-2 rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-emerald-300">
                      {t("captureMode.recommended")}
                    </span>
                  )}
                </button>
              </div>
              {nativeAvailability && !nativeAvailability.available && (
                <p className="text-[11px] leading-4 text-amber-300/85">{nativeAvailability.reason}</p>
              )}

              {setup.backend === "native" && nativeAvailability?.available && (
                <div className="space-y-3 border-t border-white/10 pt-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[11px] text-neutral-400">
                      <span>{t("captureMode.source")}</span>
                      <button type="button" onClick={loadNativeSources} disabled={nativeSourcesLoading} className="text-[#54BEFA] hover:text-white disabled:opacity-50">
                        {nativeSourcesLoading ? t("captureMode.loading") : t("captureMode.refresh")}
                      </button>
                    </div>
                    <Select
                      value={setup.nativeCapture?.source ? `${setup.nativeCapture.source.type}:${setup.nativeCapture.source.id}` : "__none__"}
                      onValueChange={(value) => {
                        const [type, rawId] = value.split(":");
                        const id = Number(rawId);
                        const source = [...nativeSources.displays, ...nativeSources.windows]
                          .find((item) => item.type === type && item.id === id);
                        if (!source) return;
                        setSetup((current) => ({
                          ...current,
                          nativeCapture: {
                            source,
                            fps: current.nativeCapture?.fps ?? 60,
                            systemAudio: current.systemAudio,
                            microphone: current.microphone.enabled,
                            cursorTrack: current.nativeCapture?.cursorTrack ?? true,
                            showsClicks: current.nativeCapture?.showsClicks ?? false,
                            keystrokes: current.nativeCapture?.keystrokes ?? true,
                          },
                        }));
                      }}
                    >
                      <SelectTrigger className="w-full bg-white/5 border-white/10 text-neutral-200">
                        <SelectValue placeholder={nativeSourcesLoading ? t("captureMode.loading") : t("captureMode.chooseSource")} />
                      </SelectTrigger>
                      <SelectContent className="max-h-72 bg-[#1E1E20] border-white/10 text-neutral-200 z-9999">
                        {!setup.nativeCapture?.source && (
                          <SelectItem value="__none__" disabled>{t("captureMode.chooseSource")}</SelectItem>
                        )}
                        {nativeSources.displays.map((display, index) => (
                          <SelectItem key={`display:${display.id}`} value={`display:${display.id}`}>
                            {display.name || `${t("captureMode.display")} ${index + 1}`} · {display.width}×{display.height}
                          </SelectItem>
                        ))}
                        {nativeSources.windows.map((window) => (
                          <SelectItem key={`window:${window.id}`} value={`window:${window.id}`}>
                            {window.application} — {window.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {nativeSourcesError && <p className="mt-1.5 text-[11px] text-red-400">{nativeSourcesError}</p>}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[30, 60, 120].map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => setSetup((current) => current.nativeCapture ? ({ ...current, nativeCapture: { ...current.nativeCapture, fps } }) : current)}
                        className={`rounded-md border px-2 py-1.5 text-[11px] ${setup.nativeCapture?.fps === fps ? "border-[#00A3FF] bg-[#00A3FF]/10 text-white" : "border-white/10 bg-white/5 text-neutral-400"}`}
                      >
                        {fps} FPS
                      </button>
                    ))}
                  </div>

                  <label className="flex items-center justify-between gap-3 text-xs text-neutral-300">
                    <span>{t("captureMode.editableCursor")}</span>
                    <Toggle checked={setup.nativeCapture?.cursorTrack ?? true} onChange={(value) => setSetup((current) => current.nativeCapture ? ({ ...current, nativeCapture: { ...current.nativeCapture, cursorTrack: value } }) : current)} />
                  </label>
                  <label className="flex items-center justify-between gap-3 text-xs text-neutral-300">
                    <span>{t("captureMode.keystrokes")}</span>
                    <Toggle checked={setup.nativeCapture?.keystrokes ?? true} onChange={(value) => setSetup((current) => current.nativeCapture ? ({ ...current, nativeCapture: { ...current.nativeCapture, keystrokes: value } }) : current)} />
                  </label>
                </div>
              )}
            </div>

            <SectionToggle
              icon="solar:videocamera-record-bold"
              title={t("camera.title")}
              enabled={setup.camera.enabled}
              onToggle={(v) =>
                setSetup((s) => ({ ...s, camera: { ...s.camera, enabled: v } }))
              }
              error={cameraErrorMessage}
              description={
                isPermissionDenied ? (
                  <div className="mt-0.5">
                    <HoverCard openDelay={200} closeDelay={100}>
                      <HoverCardTrigger asChild>
                        <span className="text-red-400 font-medium border-b border-dashed border-red-400/50 cursor-help pb-0.5">
                          {t("camera.permissionDenied")}
                        </span>
                      </HoverCardTrigger>
                      <HoverCardContent
                        side="bottom"
                        align="start"
                        sideOffset={8}
                        className="w-auto p-0 border-none shadow-none bg-transparent z-9999"
                      >
                        <div className="relative">
                          <div className="absolute -top-2 left-10 w-4 h-4 bg-white border-t border-l border-white/10 transform rotate-45" />
                          <BrowserPermissionUI />
                        </div>
                      </HoverCardContent>
                    </HoverCard>
                  </div>
                ) : (
                  setup.backend === "native" ? t("captureMode.presenterCamera") : t("camera.description")
                )
              }
            >
              <div className="space-y-3 pt-1">
                <Select
                  value={setup.camera.deviceId ?? "default"}
                  onValueChange={(v) =>
                    setSetup((s) => ({
                      ...s,
                      camera: { ...s.camera, deviceId: v === "default" ? null : v },
                    }))
                  }
                >
                  <SelectTrigger className="w-full bg-white/5 border-white/10 text-neutral-200">
                    <SelectValue placeholder={t("camera.selectPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent className="bg-[#1E1E20] border-white/10 text-neutral-200 z-9999">
                    <SelectItem value="default">{t("camera.default")}</SelectItem>
                    {devices.cameras
                      .filter((cam) => cam.deviceId !== "")
                      .map((cam) => (
                        <SelectItem key={cam.deviceId} value={cam.deviceId}>
                          {cam.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>

                <div>
                  <div className="text-xs text-neutral-400 mb-1.5">{t("camera.shape")}</div>
                  <div className="grid grid-cols-3 gap-2">
                    {CAMERA_SHAPES.map((shape) => {
                      const active = setup.camera.shape === shape.id;
                      return (
                        <button
                          key={shape.id}
                          onClick={() =>
                            setSetup((s) => ({
                              ...s,
                              camera: {
                                ...s.camera,
                                shape: shape.id,
                                aspectRatio: shape.id === "circle" ? "square" : s.camera.aspectRatio,
                              },
                            }))
                          }
                          className={`flex flex-col items-center gap-1 px-2 py-2.5 squircle-element border text-[11px] transition-all
                            ${active ? "border-[#00A3FF] bg-[#00A3FF]/10 text-white" : "border-white/10 bg-white/5 text-neutral-400 hover:bg-white/10"}
                          `}
                        >
                          <Icon icon={shape.icon} className="size-5" />
                          {t(`shapes.${shape.id}`)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-neutral-400 mb-1.5">{t("camera.layout")}</div>
                  <div className="grid grid-cols-3 gap-2">
                    {CAMERA_ASPECT_RATIOS.map((layout) => {
                      const active = (setup.camera.aspectRatio ?? "square") === layout.id;
                      return (
                        <button
                          key={layout.id}
                          type="button"
                          onClick={() => setSetup((current) => ({
                            ...current,
                            camera: {
                              ...current.camera,
                              aspectRatio: layout.id,
                              shape: layout.id === "square" ? current.camera.shape : "squircle",
                            },
                          }))}
                          className={`flex flex-col items-center gap-1 rounded-md border px-2 py-2 text-[11px] transition-colors ${active ? "border-[#00A3FF] bg-[#00A3FF]/10 text-white" : "border-white/10 bg-white/5 text-neutral-400 hover:bg-white/10"}`}
                          aria-pressed={active}
                        >
                          <Icon icon={layout.icon} className="size-4" />
                          {t(`camera.layouts.${layout.id}`)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-2">
                  <SliderControl
                    label={t("camera.size")}
                    value={Math.round(setup.camera.size * 100)}
                    min={8}
                    max={40}
                    suffix="%"
                    onChange={(val) =>
                      setSetup((s) => ({ ...s, camera: { ...s.camera, size: val / 100 } }))
                    }
                  />
                </div>

                <label className="flex items-center justify-between cursor-pointer pt-2 border-t border-white/5">
                  <span className="text-xs text-neutral-300 flex items-center gap-2">
                    <Icon icon="solar:reflection-horisontal-bold" className="size-4" />
                    {t("camera.mirror")}
                  </span>
                  <Toggle
                    checked={setup.camera.mirror}
                    onChange={(v) =>
                      setSetup((s) => ({ ...s, camera: { ...s.camera, mirror: v } }))
                    }
                  />
                </label>
              </div>
            </SectionToggle>

            <SectionToggle
              icon="solar:microphone-3-bold"
              title={t("mic.title")}
              description={t("mic.description")}
              enabled={setup.microphone.enabled}
              onToggle={(v) =>
                setSetup((s) => ({ ...s, microphone: { ...s.microphone, enabled: v } }))
              }
              error={micErrorMessage}
            >
              {setup.backend !== "native" ? <div className="pt-1">
                <Select
                  value={setup.microphone.deviceId ?? "default"}
                  onValueChange={(v) =>
                    setSetup((s) => ({
                      ...s,
                      microphone: { ...s.microphone, deviceId: v === "default" ? null : v },
                    }))
                  }
                >
                  <SelectTrigger className="w-full bg-white/5 border-white/10 text-neutral-200">
                    <SelectValue placeholder={t("mic.selectPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent className="bg-[#1E1E20] border-white/10 text-neutral-200 z-9999">
                    <SelectItem value="default">{t("mic.default")}</SelectItem>
                    {devices.microphones
                      .filter((mic) => mic.deviceId !== "")
                      .map((mic) => (
                        <SelectItem key={mic.deviceId} value={mic.deviceId}>
                          {mic.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div> : <p className="pt-1 text-[11px] leading-4 text-neutral-500">{t("captureMode.defaultMicHint")}</p>}
            </SectionToggle>

            <label className="flex items-center justify-between cursor-pointer px-1 py-2 rounded-lg">
              <div className="flex items-start gap-2.5">
                <Icon icon="solar:volume-loud-bold" className="size-5 text-neutral-400 mt-0.5" />
                <div>
                  <div className="text-sm text-neutral-200 font-medium">{t("systemAudio.title")}</div>
                  <div className="text-[11px] text-neutral-500">
                    {t("systemAudio.description")}
                  </div>
                </div>
              </div>
              <Toggle
                checked={setup.systemAudio}
                onChange={(v) => setSetup((s) => ({ ...s, systemAudio: v }))}
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-white/10 bg-[#0E0E10]">
          <Button variant="outline" onClick={handleCancel}>
            {t("actions.cancel")}
          </Button>
          <Button variant="primary" onClick={handleStart} className="gap-2" disabled={setup.backend === "native" && (!nativeAvailability?.available || !setup.nativeCapture?.source)}>
            <Icon icon="material-symbols:cast-outline-rounded" className="size-4" />
            {setup.backend === "native" ? t("actions.startNative") : t("actions.shareScreen")}
          </Button>
        </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
