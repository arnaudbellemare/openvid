"use client";

import { useState, useRef, useEffect, useCallback, lazy, Suspense, useMemo } from "react";
import { toBlob } from 'html-to-image';
import { Icon } from "@iconify/react";
import { motion, AnimatePresence } from "framer-motion";
import { loadVideoFromIndexedDB, deleteRecordedVideo } from "@/hooks/useScreenRecording";
import { useVideoUpload } from "@/hooks/useVideoUpload";
import { useImageProjects } from "@/hooks/useImageProjects";
import { getUploadedVideo, deleteUploadedVideo } from "@/lib/video-upload-cache";
import { getUploadedImage, deleteUploadedImage } from "@/lib/image-upload-cache";
import { useEditorMode } from "@/hooks/useEditorMode";
import { useActiveTool } from "@/hooks/useActiveTool";
import { useScreenCapture } from "@/hooks/useScreenCapture";
import { useVideoExport } from "@/hooks/useVideoExport";
import { useVideoThumbnails, type VideoThumbnail } from "@/hooks/useVideoThumbnails";
import { useUndoRedo } from "@/hooks/useUndoRedo";
import { clearAllThumbnailCache } from "@/lib/thumbnail-cache";
import { addVideoToLibrary, addVideoToLibraryWithMetadata, getLibraryVideoCount, getLibraryVideo, findExistingVideo } from "@/lib/videos-library";
import { calculateTotalDuration, findNextClipPosition, getClipAtTime, splitClipAtTime, type VideoTrackClip } from "@/types/video-track.types";
import type { ExportQuality, ExportSettings, BackgroundTab, VideoCanvasHandle, BackgroundColorConfig, AspectRatio, CropArea, ZoomFragment, AudioTrack, ImageExportFormat, CursorConfig, KeystrokeConfig, CaptionCue, CaptionConfig } from "@/types";
import { DEFAULT_CURSOR_CONFIG, DEFAULT_KEYSTROKE_CONFIG, DEFAULT_CAPTION_CONFIG } from "@/types";
import type { TrimRange } from "@/types/timeline.types";
import type { MockupConfig, MenuPage } from "@/types/mockup.types";
import type { EditorState } from "@/types/editor-state.types";
import { createInitialEditorState } from "@/types/editor-state.types";
import { DEFAULT_MOCKUP_CONFIG, getMockupDefaultConfig } from "@/types/mockup.types";
import type { CanvasElement } from "@/types/canvas-elements.types";
import type { CameraConfig } from "@/types/camera.types";
import type { Preview3DConfig, ImageMaskConfig } from "@/types/photo.types";
import { DEFAULT_MASK_CONFIG, PREVIEW_CONFIGS } from "@/types/photo.types";
import { MOCKUPS } from "@/lib/mockup-data";
import { gradientToCss, generateDefaultZoomFragments, createZoomFragment, ASPECT_RATIO_DIMENSIONS } from "@/types";
import { ToolsSidebar } from "@/app/components/ui/editor/ToolsSidebar";
import { MobileToolsMenu } from "@/app/components/ui/editor/MobileToolsMenu";
import { MobileControlPanel } from "@/app/components/ui/editor/MobileControlPanel";
import { EditorTopBar } from "@/app/components/ui/editor/EditorTopBar";
import { VideoCanvas } from "@/app/components/ui/editor/VideoCanvas";
import { PlayerControls } from "@/app/components/ui/editor/PlayerControls";
import { canAddFragmentAt, findValidFragmentPosition } from "@/app/components/ui/editor/ZoomFragmentTrackItem";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { TimelineSkeleton } from "@/app/components/ui/Skeleton";
import { AudioTrimModal } from "@/app/components/ui/editor/AudioTrimModal";
import { useMockup3dContext } from "@/app/contexts/Mockup3dContext";
import { VIDEO_Z_INDEX } from "@/lib/constants";
import Link from "next/link";
import { TooltipAction } from "@/components/ui/tooltip-action";
import { RecorderBrand } from "@/components/ui/RecorderBrand";
import { bgImagesDelete, bgImagesGetAll, bgImagesSave } from "@/lib/bg-images-idb";
import { generateAutomaticZoomFragments } from "@/lib/automatic-zoom-planner";
import { readNativeRecordingSidecar } from "@/lib/native-recording-manifest";
import { normalizeCaptionCues, parseCaptionText } from "@/lib/captions";
import { normalizeAudioEnhancementConfig } from "@/lib/audio-enhancement";
import { DEFAULT_AUDIO_ENHANCEMENT_CONFIG, type AudioEnhancementConfig } from "@/types/audio.types";
import { buildTimelineTranscriptionAudio } from "@/lib/local-transcription";
import { transcribeLocally } from "@/lib/local-transcription-client";
import type { TranscriptionLanguage, TranscriptionProgress } from "@/types/transcription.types";
import type { EditorPreset } from "@/types/preset.types";
import { applyEditorPreset, createEditorPreset } from "@/lib/editor-presets";
import { publishRecordingShare } from "@/lib/recording-shares-client";
import type { PublishShareOptions, PublishShareProgress, RecordingShare } from "@/types/share.types";
import { SmartTrimDialog } from "@/app/components/ui/editor/SmartTrimDialog";
import { useTranslations } from "next-intl";
import {
    buildSmartTrimAudioTracks,
    buildSmartTrimClips,
    mapBoundaryThroughCuts,
    type TimeRange,
} from "@/lib/smart-trim";

const ControlPanel = lazy(() => import("@/app/components/ui/editor/ControlPanel").then(mod => ({ default: mod.ControlPanel })));
const Timeline = lazy(() => import("@/app/components/ui/editor/Timeline").then(mod => ({ default: mod.Timeline })));
const ExportOverlay = lazy(() => import("@/app/components/ui/ExportOverlay").then(mod => ({ default: mod.ExportOverlay })));
const VideoCropperModal = lazy(() => import("@/app/components/ui/editor/VideoCropperModal").then(mod => ({ default: mod.VideoCropperModal })));
const ImageCropperModal = lazy(() => import("@/app/components/ui/editor/ImageCropperModal").then(mod => ({ default: mod.ImageCropperModal })));
const PhotoEditorPlaceholder = lazy(() => import("@/app/components/ui/editor/PhotoEditorPlaceholder").then(mod => ({ default: mod.PhotoEditorPlaceholder })));

export default function Editor() {
    const audioErrorsT = useTranslations("audioMenu.errors");
    // Editor mode (video/photo) from URL params
    const { mode: editorMode, isVideoMode, isPhotoMode } = useEditorMode();

    const {
        imagePhoneActive, setImagePhoneActive,
        imagePhoneX, setImagePhoneX,
        imagePhoneY, setImagePhoneY,
        imagePhoneScale, setImagePhoneScale,
        imagePhoneRotX, setImagePhoneRotX,
        imagePhoneRotY, setImagePhoneRotY,
        imagePhoneRotZ, setImagePhoneRotZ,
        imagePhonePerspective, setImagePhonePerspective,
        imagePhoneDevice, setImagePhoneDevice,
        imagePhonePresetId, setImagePhonePresetId,
        imagePhoneOpening, setImagePhoneOpening,
        imagePhoneShadow, setImagePhoneShadow,
        imagePhoneShadowColor, setImagePhoneShadowColor,
        imagePhoneRefWidth, setImagePhoneRefWidth,
    } = useMockup3dContext();

    // Undo/Redo system - centralized state management
    const {
        state: editorState,
        setState: setEditorState,
        undo,
        redo,
        canUndo,
        canRedo,
        clearHistory,
    } = useUndoRedo<EditorState>(createInitialEditorState());

    const handleUndo = useCallback(() => {
        undo();
        setUndoRedoVersion(v => v + 1);
    }, [undo]);

    const handleRedo = useCallback(() => {
        redo();
        setUndoRedoVersion(v => v + 1);
    }, [redo]);

    const [undoRedoVersion, setUndoRedoVersion] = useState(-1);
    const [wallpaperShowAll, setWallpaperShowAll] = useState(false);

    // Image state for photo mode
    const [imageUrl, setImageUrl] = useState<string | null>(null);
    const imageRef = useRef<HTMLImageElement>(null);
    const [imageExportProgress, setImageExportProgress] = useState<{
        status: "idle" | "preparing" | "rendering" | "complete" | "error";
        progress: number;
        message: string;
    }>({
        status: "idle",
        progress: 0,
        message: "",
    });

    // Screen capture hook
    const { captureScreen, isCapturing } = useScreenCapture();

    // Image projects system (IndexedDB persistence for photo mode)
    const {
        projects: imageProjects,
        currentProject,
        isLoading: isLoadingProjects,
        createProject,
        saveCurrentProject,
        switchToProject,
        removeProject,
    } = useImageProjects();

    // Photo mode 3D preview state
    const [selectedPreviewId, setSelectedPreviewId] = useState<string>("front");
    const [canvasImageUrl, setCanvasImageUrl] = useState<string | null>(null);
    const [imageZoomScale, setImageZoomScale] = useState<number>(1);
    const [imageTransform, setImageTransform] = useState<Preview3DConfig>({
        id: "front",
        label: "Front",
        rotateX: 0,
        rotateY: 0,
        rotateZ: 0,
        translateY: 0,
        scale: 0.9,
        perspective: 600,
    });
    const [apply3DToBackground, setApply3DToBackground] = useState(false);
    const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);
    const [imageMaskConfig, setImageMaskConfig] = useState<ImageMaskConfig>(DEFAULT_MASK_CONFIG);
    const [videoMaskConfig, setVideoMaskConfig] = useState<ImageMaskConfig>(DEFAULT_MASK_CONFIG);

    const [activeTool, setActiveTool] = useActiveTool();
    const [elementsTextTabTrigger] = useState(0);
    const [backgroundTab, setBackgroundTab] = useState<BackgroundTab>("wallpaper");
    const [selectedWallpaper, setSelectedWallpaper] = useState(8);
    const [backgroundBlur, setBackgroundBlur] = useState(0);
    const [padding, setPadding] = useState(10);
    const [roundedCorners, setRoundedCorners] = useState(15);
    const [shadows, setShadows] = useState(10);
    const [isControlPanelOpen, setIsControlPanelOpen] = useState(true);
    const [isMobileControlPanelOpen, setIsMobileControlPanelOpen] = useState(false);
    // Initial page for the MockupMenu when the user clicks a mockup already
    // the menu is collapsed/expanded).
    const [initialMockupMenuPage, setInitialMockupMenuPage] = useState<MenuPage>("home");
    // Increments on every handleMockupClick so the MockupMenu re-navigates
    // MockupMenu would not fire).
    const [mockupMenuNavigationToken, setMockupMenuNavigationToken] = useState(0);

    // Video transform state (rotation and position)
    const [videoTransform, setVideoTransform] = useState<{ rotation: number; translateX: number; translateY: number }>({
        rotation: 0,
        translateX: 0,
        translateY: 0,
    });

    const [uploadedImages, setUploadedImages] = useState<string[]>([]);
    const bgImgUrlToIdRef = useRef<Map<string, string>>(new Map());
    const [selectedImageUrl, setSelectedImageUrl] = useState<string>("");
    const [unsplashBgUrl, setUnsplashBgUrl] = useState<string>("");

    // Background color/gradient state
    const [backgroundColorConfig, setBackgroundColorConfig] = useState<BackgroundColorConfig | null>(null);

    // Aspect ratio, fullscreen, and cropper state
    const [aspectRatio, setAspectRatio] = useState<AspectRatio>("auto");
    const [videoDimensions, setVideoDimensions] = useState<{ width: number; height: number } | null>(null);
    const [customDimensions, setCustomDimensions] = useState<{ width: number; height: number } | null>(null);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isCropperOpen, setIsCropperOpen] = useState(false);
    const [cropArea, setCropArea] = useState<CropArea | undefined>(undefined);

    // Computed: which dimensions to use for the canvas
    const customAspectRatio = useMemo(() => {
        return aspectRatio === "auto"
            ? (isPhotoMode ? imageDimensions : videoDimensions)
            : (aspectRatio === "custom" ? customDimensions : null);
    }, [aspectRatio, isPhotoMode, imageDimensions, videoDimensions, customDimensions]);

    // Refs for fullscreen
    const editorAreaRef = useRef<HTMLDivElement>(null);
    const clipSwitchTimeRef = useRef<number | null>(null);
    const isSeekingToClipRef = useRef<boolean>(false);

    // Video state
    const [videoUrl, setVideoUrl] = useState<string | null>(null);
    const [videoId, setVideoId] = useState<string | null>(null);
    const [videoDuration, setVideoDuration] = useState<number>(0);
    const [currentTime, setCurrentTime] = useState<number>(0);
    const [isPlaying, setIsPlaying] = useState<boolean>(false);
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<VideoCanvasHandle>(null);
    const isSwitchingClipRef = useRef<boolean>(false);

    // Timeline state
    const [timelineZoom, setTimelineZoom] = useState<number>(1);
    const [isDraggingPlayhead, setIsDraggingPlayhead] = useState<boolean>(false);
    const [trimRange, setTrimRange] = useState<TrimRange>({ start: 0, end: 0 });
    const animationFrameRef = useRef<number | null>(null);
    const justEndedRef = useRef<boolean>(false);
    const wasPlayingBeforeDragRef = useRef<boolean>(false);
    const isExportingRef = useRef(false);
    const [scrubTime, setScrubTime] = useState<number>(0);
    // Ref that is always in sync with scrubTime — avoids stale closure in handlePlayheadDragEnd
    const scrubTimeRef = useRef<number>(0);

    // Zoom fragments state
    const [zoomFragments, setZoomFragments] = useState<ZoomFragment[]>([]);
    const [selectedZoomFragmentId, setSelectedZoomFragmentId] = useState<string | null>(null);
    const [cursorConfig, setCursorConfig] = useState<CursorConfig>(DEFAULT_CURSOR_CONFIG);
    const [keystrokeConfig, setKeystrokeConfig] = useState<KeystrokeConfig>(DEFAULT_KEYSTROKE_CONFIG);
    const [captionCues, setCaptionCues] = useState<CaptionCue[]>([]);
    const [captionConfig, setCaptionConfig] = useState<CaptionConfig>(DEFAULT_CAPTION_CONFIG);
    const handleCursorConfigChange = useCallback((updates: Partial<CursorConfig>) => {
        setCursorConfig((current) => ({ ...current, ...updates }));
    }, []);
    const handleKeystrokeConfigChange = useCallback((updates: Partial<KeystrokeConfig>) => {
        setKeystrokeConfig((current) => ({ ...current, ...updates }));
    }, []);
    const handleCaptionConfigChange = useCallback((updates: Partial<CaptionConfig>) => {
        setCaptionConfig((current) => ({ ...current, ...updates }));
    }, []);
    const handleCaptionImport = useCallback(async (file: File) => {
        if (file.size > 2 * 1024 * 1024) throw new Error("Caption file is too large.");
        const cues = parseCaptionText(await file.text(), videoDuration);
        if (cues.length > 0) setCaptionCues(cues);
        return cues.length;
    }, [videoDuration]);
    const handleCaptionAdd = useCallback(() => {
        if (videoDuration <= 0) return;
        const startTime = Math.min(Math.max(0, currentTime), Math.max(0, videoDuration - 0.1));
        const endTime = Math.min(videoDuration, startTime + 2.5);
        setCaptionCues((current) => normalizeCaptionCues([
            ...current,
            { id: crypto.randomUUID(), startTime, endTime, text: "New caption" },
        ], videoDuration));
    }, [currentTime, videoDuration]);
    const handleCaptionUpdate = useCallback((id: string, updates: Partial<CaptionCue>) => {
        setCaptionCues((current) => current.map((cue) => {
            if (cue.id !== id) return cue;
            const next = { ...cue, ...updates };
            if (updates.startTime !== undefined) next.startTime = Math.max(0, Math.min(next.startTime, next.endTime - 0.08));
            if (updates.endTime !== undefined) next.endTime = Math.min(videoDuration, Math.max(next.endTime, next.startTime + 0.08));
            return next;
        }).sort((a, b) => a.startTime - b.startTime));
    }, [videoDuration]);
    const handleCaptionDelete = useCallback((id: string) => {
        setCaptionCues((current) => current.filter((cue) => cue.id !== id));
    }, []);

    // Ref to always have the latest zoomFragments value (prevents stale closures)
    const zoomFragmentsRef = useRef<ZoomFragment[]>([]);
    useEffect(() => {
        zoomFragmentsRef.current = zoomFragments;
    }, [zoomFragments]);

    // Mockup state
    const [mockupId, setMockupId] = useState<string>("none");
    const [mockupConfig, setMockupConfig] = useState<MockupConfig>(DEFAULT_MOCKUP_CONFIG);

    // Canvas elements state
    const [canvasElements, setCanvasElements] = useState<CanvasElement[]>([]);
    const [selectedElementId, setSelectedElementId] = useState<string | null>(null);

    // Audio state
    const [uploadedAudios, setUploadedAudios] = useState<import("@/types/audio.types").UploadedAudio[]>([]);
    const [audioTracks, setAudioTracks] = useState<import("@/types/audio.types").AudioTrack[]>([]);
    const [muteOriginalAudio, setMuteOriginalAudio] = useState<boolean>(false);
    const [masterVolume, setMasterVolume] = useState<number>(1);
    const [audioEnhancement, setAudioEnhancement] = useState<AudioEnhancementConfig>({ ...DEFAULT_AUDIO_ENHANCEMENT_CONFIG });
    const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
    const [globalSpeed, setGlobalSpeed] = useState<number>(1);
    const [selectedAudioTrackId, setSelectedAudioTrackId] = useState<string | null>(null);
    // Whether the currently loaded source video file contains an audio stream
    const [videoHasAudioTrack, setVideoHasAudioTrack] = useState<boolean>(true);

    const handleAudioEnhancementChange = useCallback((updates: Partial<AudioEnhancementConfig>) => {
        setAudioEnhancement((current) => normalizeAudioEnhancementConfig({ ...current, ...updates }));
    }, []);

    // Camera overlay state (from recorded video's camera track, or post-record adjustments)
    const [cameraConfig, setCameraConfig] = useState<CameraConfig | null>(null);
    const [cameraUrl, setCameraUrl] = useState<string | null>(null);

    const handleCameraConfigChange = useCallback((partial: Partial<CameraConfig>) => {
        setCameraConfig((prev) => (prev ? { ...prev, ...partial } : prev));
    }, []);

    const handleCameraClick = useCallback(() => {
        setActiveTool("camera");
    }, [setActiveTool]);

    // Auto-save current image project when configurations change
    const autoSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const isRestoringProjectRef = useRef(false);
    const isLoadingFromCacheRef = useRef(false);
    const lastRestoredProjectIdRef = useRef<string | null>(null);

    const autoSaveCurrentProject = useCallback(async () => {
        if (!isPhotoMode || !imageUrl || !currentProject) return;
        if (isRestoringProjectRef.current) return;

        if (autoSaveTimeoutRef.current) {
            clearTimeout(autoSaveTimeoutRef.current);
        }

        autoSaveTimeoutRef.current = setTimeout(async () => {
            try {
                await saveCurrentProject({
                    backgroundTab,
                    selectedWallpaper,
                    backgroundBlur,
                    selectedImageUrl,
                    backgroundColorConfig,
                    padding,
                    roundedCorners,
                    shadows,
                    aspectRatio,
                    customDimensions,
                    cropArea,
                    mockupId,
                    mockupConfig,
                    canvasElements,
                    imageTransform: {
                        rotation: videoTransform.rotation,
                        translateX: videoTransform.translateX,
                        translateY: videoTransform.translateY,
                    },
                    imagePreview3D: imageTransform,
                    apply3DToBackground,
                    imageMaskConfig,
                    imageZoomScale,
                    imagePhoneActive,
                });
            } catch (error) {
                console.error("Auto-save failed:", error);
            }
        }, 3000); // 3 second debounce
    }, [
        isPhotoMode, imageUrl, currentProject, saveCurrentProject,
        backgroundTab, selectedWallpaper, backgroundBlur, selectedImageUrl,
        backgroundColorConfig, padding, roundedCorners, shadows, aspectRatio,
        customDimensions, cropArea, mockupId, mockupConfig, canvasElements,
        videoTransform, imageTransform, apply3DToBackground, imageMaskConfig, imageZoomScale,
        imagePhoneActive
    ]);

    useEffect(() => {
        if (currentProject && isPhotoMode && !isRestoringProjectRef.current) {
            autoSaveCurrentProject();
        }
    }, [
        backgroundTab, selectedWallpaper, backgroundBlur, selectedImageUrl,
        backgroundColorConfig, padding, roundedCorners, shadows, aspectRatio,
        customDimensions, cropArea, mockupId, mockupConfig, canvasElements,
        videoTransform, imageTransform, apply3DToBackground, imageMaskConfig, imageZoomScale,
        currentProject, isPhotoMode, autoSaveCurrentProject,
    ]);

    // Restore current project when project ID changes (not on every currentProject update)
    useEffect(() => {
        if (!isPhotoMode || !currentProject) return;
        if (lastRestoredProjectIdRef.current === currentProject.id) return;

        isRestoringProjectRef.current = true;
        lastRestoredProjectIdRef.current = currentProject.id;

        const imageDataUrl = currentProject.imageDataUrl;
        if (!imageDataUrl) {
            console.error("Project missing imageDataUrl");
            isRestoringProjectRef.current = false;
            return;
        }

        setImageUrl(imageDataUrl);
        setBackgroundTab(currentProject.backgroundTab);
        setSelectedWallpaper(currentProject.selectedWallpaper);
        setBackgroundBlur(currentProject.backgroundBlur);
        setSelectedImageUrl(currentProject.selectedImageUrl);
        setBackgroundColorConfig(currentProject.backgroundColorConfig);
        setPadding(currentProject.padding);
        setRoundedCorners(currentProject.roundedCorners);
        setShadows(currentProject.shadows);
        setAspectRatio(currentProject.aspectRatio);
        setCustomDimensions(currentProject.customDimensions);
        setCropArea(currentProject.cropArea);
        setMockupId(currentProject.mockupId);
        setMockupConfig(currentProject.mockupConfig);
        setCanvasElements(currentProject.canvasElements);
        setVideoTransform(currentProject.imageTransform);
        setImageTransform(currentProject.imagePreview3D);
        setApply3DToBackground(currentProject.apply3DToBackground);
        setImageMaskConfig(currentProject.imageMaskConfig);
        setImageZoomScale(currentProject.imageZoomScale ?? 1);
        setImageDimensions({
            width: currentProject.imageWidth,
            height: currentProject.imageHeight,
        });

        setTimeout(() => {
            isRestoringProjectRef.current = false;
        }, 500);
    }, [currentProject, isPhotoMode]);

    // Image project handlers
    const handleSelectImageProject = useCallback(async (projectId: string) => {
        if (!isPhotoMode) return;

        // Save current project before switching
        if (currentProject && imageUrl) {
            await autoSaveCurrentProject();
        }

        // Load the selected project
        await switchToProject(projectId);
    }, [isPhotoMode, currentProject, imageUrl, autoSaveCurrentProject, switchToProject]);

    const handleAddImageToCanvas = useCallback(async (projectId: string) => {
        await handleSelectImageProject(projectId);
    }, [handleSelectImageProject]);

    const handleDeleteImageProject = useCallback(async (projectId: string) => {
        // If deleting the current project, cancel auto-save and clear state immediately
        const isDeletingCurrent = currentProject?.id === projectId;

        if (isDeletingCurrent) {
            // Cancel any pending auto-save to prevent race condition
            if (autoSaveTimeoutRef.current) {
                clearTimeout(autoSaveTimeoutRef.current);
                autoSaveTimeoutRef.current = null;
            }
        }

        await removeProject(projectId);

        // Clear canvas if we deleted the current project
        if (isDeletingCurrent) {
            setImageUrl(null);
            setCanvasImageUrl(null);
            setImageDimensions(null);
            // Reset to default state
            setBackgroundTab("wallpaper");
            setSelectedWallpaper(8);
            setBackgroundBlur(0);
            setPadding(10);
            setRoundedCorners(10);
            setShadows(10);
            setAspectRatio("auto");
            setCustomDimensions(null);
            setCropArea(undefined);
            setMockupId("none");
            setMockupConfig(DEFAULT_MOCKUP_CONFIG);
            setCanvasElements([]);
            setImageTransform({ id: "front", label: "Front", rotateX: 0, rotateY: 0, rotateZ: 0, translateY: 0, scale: 0.9, perspective: 600 });
            setApply3DToBackground(false);
            setImageMaskConfig(DEFAULT_MASK_CONFIG);
            setImageZoomScale(1);
        }
    }, [currentProject, removeProject]);

    const handleUploadImageToHistory = useCallback(async (file: File) => {
        try {
            const img = await createImageBitmap(file);
            const project = await createProject(
                file,
                file.name,
                img.width,
                img.height,
                {
                    backgroundTab, selectedWallpaper, backgroundBlur, selectedImageUrl,
                    backgroundColorConfig, padding, roundedCorners, shadows, aspectRatio,
                    customDimensions, cropArea, mockupId, mockupConfig, canvasElements,
                    imageTransform: {
                        rotation: videoTransform.rotation,
                        translateX: videoTransform.translateX,
                        translateY: videoTransform.translateY,
                    },
                    imagePreview3D: imageTransform,
                    apply3DToBackground,
                    imageMaskConfig,
                }
            );
            if (project) {
                setImageUrl(project.imageDataUrl);
                setImageDimensions({ width: img.width, height: img.height });
            }
        } catch (error) {
            console.error("Failed to upload image to history:", error);
        }
    }, [
        createProject, backgroundTab, selectedWallpaper, backgroundBlur, selectedImageUrl,
        backgroundColorConfig, padding, roundedCorners, shadows, aspectRatio,
        customDimensions, cropArea, mockupId, mockupConfig, canvasElements,
        videoTransform, imageTransform, apply3DToBackground, imageMaskConfig
    ]);

    // Screen capture handler - now creates a project
    const handleScreenCapture = useCallback(async () => {
        const blob = await captureScreen();
        if (blob) {
            try {
                const file = new File([blob], `Screenshot ${new Date().toLocaleString()}.png`, { type: "image/png" });
                const img = await createImageBitmap(blob);
                const project = await createProject(
                    file,
                    file.name,
                    img.width,
                    img.height,
                    {
                        backgroundTab, selectedWallpaper, backgroundBlur, selectedImageUrl,
                        backgroundColorConfig, padding, roundedCorners, shadows, aspectRatio,
                        customDimensions, cropArea, mockupId, mockupConfig, canvasElements,
                        imageTransform: {
                            rotation: videoTransform.rotation,
                            translateX: videoTransform.translateX,
                            translateY: videoTransform.translateY,
                        },
                        imagePreview3D: imageTransform,
                        apply3DToBackground,
                        imageMaskConfig,
                    }
                );
                if (project) {
                    setImageUrl(project.imageDataUrl);
                    setImageDimensions({ width: img.width, height: img.height });
                }
            } catch (error) {
                console.error("Failed to create project from screenshot:", error);
            }
        }
    }, [
        captureScreen, createProject, backgroundTab, selectedWallpaper, backgroundBlur, selectedImageUrl,
        backgroundColorConfig, padding, roundedCorners, shadows, aspectRatio,
        customDimensions, cropArea, mockupId, mockupConfig, canvasElements,
        videoTransform, imageTransform, apply3DToBackground, imageMaskConfig
    ]);

    const handleImageUploadToCanvas = useCallback(async (file: File) => {
        try {
            const img = await createImageBitmap(file);
            const project = await createProject(
                file,
                file.name,
                img.width,
                img.height,
                {
                    backgroundTab, selectedWallpaper, backgroundBlur, selectedImageUrl,
                    backgroundColorConfig, padding, roundedCorners, shadows, aspectRatio,
                    customDimensions, cropArea, mockupId, mockupConfig, canvasElements,
                    imageTransform: {
                        rotation: videoTransform.rotation,
                        translateX: videoTransform.translateX,
                        translateY: videoTransform.translateY,
                    },
                    imagePreview3D: imageTransform,
                    apply3DToBackground,
                    imageMaskConfig,
                }
            );
            if (project) {
                setImageUrl(project.imageDataUrl);
                setImageDimensions({ width: img.width, height: img.height });
            }
        } catch (error) {
            console.error("Failed to upload image:", error);
        }
    }, [
        createProject, backgroundTab, selectedWallpaper, backgroundBlur, selectedImageUrl,
        backgroundColorConfig, padding, roundedCorners, shadows, aspectRatio,
        customDimensions, cropArea, mockupId, mockupConfig, canvasElements,
        videoTransform, imageTransform, apply3DToBackground, imageMaskConfig
    ]);

    // Handler for drag & drop images on canvas (photo mode only)
    const handleImageDrop = useCallback(async (files: FileList | File[]) => {
        if (!isPhotoMode) return;

        const fileArray = Array.from(files);
        const imageFile = fileArray.find(f => f.type.startsWith('image/'));

        if (imageFile) {
            await handleImageUploadToCanvas(imageFile);
        }
    }, [isPhotoMode, handleImageUploadToCanvas]);
    const selectCanvasElement = useCallback((id: string | null) => {
        setSelectedElementId(id);
        if (id) {
            setSelectedZoomFragmentId(null);
            setSelectedVideoClipId(null);
            setSelectedAudioTrackId(null);
            setActiveTool("elements");
        }
    }, [setActiveTool]);
    // Image export handler - using html-to-image with fixed dimensions
    const handleImageExport = useCallback(async (
        format: ImageExportFormat,
        quality: number,
        scale: number
    ) => {
        if (!canvasRef.current) return;
        const originalSrcs = new Map<HTMLImageElement, string>();
        let previousSingleSelection: string | null = null;
        let previousSelectionState: ReturnType<NonNullable<VideoCanvasHandle["clearAllSelection"]>> | undefined;

        try {
            setImageExportProgress({ status: "preparing", progress: 0, message: "Preparing export..." });

            const previewContainer = canvasRef.current.getPreviewContainer();
            if (!previewContainer || !imageUrl) {
                throw new Error("Preview container or image not available");
            }

            const imageElements = previewContainer.querySelectorAll('img');
            await Promise.all(Array.from(imageElements).map(async (img) => {
                const src = img.src;
                if (!src.startsWith('blob:') && !src.startsWith('data:')) return;

                try {
                    const response = await fetch(src);
                    const blob = await response.blob();
                    const base64 = await new Promise<string>((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(reader.result as string);
                        reader.onerror = reject;
                        reader.readAsDataURL(blob);
                    });
                    originalSrcs.set(img, src);
                    img.src = base64;
                    if (!img.complete) {
                        await new Promise<void>((resolve) => { img.onload = () => resolve(); });
                    }
                } catch (e) {
                    console.warn("Could not convert image src to base64:", src, e);
                }
            }));

            setImageExportProgress({ status: "rendering", progress: 50, message: "Rendering image..." });

            let exportWidth = 1920;
            let exportHeight = 1080;

            if (customAspectRatio) {
                exportWidth = customAspectRatio.width;
                exportHeight = customAspectRatio.height;
            } else {
                const dims = ASPECT_RATIO_DIMENSIONS[aspectRatio];
                if (dims) { exportWidth = dims.width; exportHeight = dims.height; }
            }

            exportWidth = Math.round(exportWidth * scale);
            exportHeight = Math.round(exportHeight * scale);
            const exportPixels = exportWidth * exportHeight;
            const maxExportPixels = 64 * 1024 * 1024;
            if (!Number.isSafeInteger(exportPixels) || exportPixels <= 0 || exportPixels > maxExportPixels) {
                throw new Error("The requested image is too large to export safely. Reduce the dimensions or quality scale.");
            }

            const hasTransparentBackground = selectedWallpaper === -1;

            // Temporarily clear ALL selection indicators (single, multi, and mockup border)
            // so they don't appear in the html-to-image capture
            previousSingleSelection = selectedElementId;
            selectCanvasElement(null);
            previousSelectionState = canvasRef.current?.clearAllSelection?.();

            await new Promise(resolve => setTimeout(resolve, 80));

            const blob = await toBlob(previewContainer, {
                quality,
                cacheBust: false,
                ...(hasTransparentBackground ? {} : { backgroundColor: '#09090B' }),
                type: `image/${format}`,
                canvasWidth: exportWidth,
                canvasHeight: exportHeight,
                pixelRatio: 1,
            });

            if (!blob) throw new Error("Failed to generate image blob");
            const requestedMimeType = `image/${format}`;
            if (blob.type !== requestedMimeType) {
                throw new Error(`${format.toUpperCase()} export is not supported by this browser.`);
            }

            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.download = `recorder-${Date.now()}.${format}`;
            link.href = url;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 0);

            setImageExportProgress({ status: "complete", progress: 100, message: "Export complete!" });
            setTimeout(() => setImageExportProgress({ status: "idle", progress: 0, message: "" }), 2000);

        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
            setImageExportProgress({ status: "error", progress: 0, message: `Export failed: ${errorMessage}` });
            setTimeout(() => setImageExportProgress({ status: "idle", progress: 0, message: "" }), 4000);
        } finally {
            if (previousSingleSelection) selectCanvasElement(previousSingleSelection);
            if (previousSelectionState) canvasRef.current?.restoreSelectionState?.(previousSelectionState);
            originalSrcs.forEach((originalSrc, img) => { img.src = originalSrc; });
        }
    }, [imageUrl, selectedWallpaper, aspectRatio, customAspectRatio, selectedElementId, selectCanvasElement]);
    useEffect(() => {
        if (!isPhotoMode || !imageUrl || !canvasRef.current) {
            setCanvasImageUrl(null);
            return;
        }

        const generateSnapshot = async () => {
            try {
                await canvasRef.current?.drawFrame(false);
                const exportCanvas = canvasRef.current?.getExportCanvas();
                if (exportCanvas) {
                    const dataUrl = exportCanvas.toDataURL("image/png", 0.8);
                    setCanvasImageUrl(dataUrl);
                }
            } catch (error) {
                console.error("Error generating canvas snapshot:", error);
            }
        };

        const initialTimeout = setTimeout(generateSnapshot, 300);

        return () => {
            clearTimeout(initialTimeout);
        };
    }, [isPhotoMode, imageUrl, backgroundTab, selectedWallpaper, backgroundBlur, padding, roundedCorners, shadows, selectedImageUrl, backgroundColorConfig]);

    // Handle 3D preview selection
    const handleSelectPreview = useCallback((config: Preview3DConfig) => {
        setSelectedPreviewId(config.id);
        setImageTransform(config);
    }, []);

    // Handle 3D background toggle
    const handleToggle3DBackground = useCallback((value: boolean) => {
        setApply3DToBackground(value);
    }, [setApply3DToBackground]);

    // Reset all photo editor visual settings to defaults
    const handleResetPhotoEditor = useCallback(() => {
        const frontConfig = PREVIEW_CONFIGS[0];
        setSelectedPreviewId(frontConfig.id);
        setImageTransform(frontConfig);
        setApply3DToBackground(false);
        setImageMaskConfig(DEFAULT_MASK_CONFIG);
        setVideoTransform({ rotation: 0, translateX: 0, translateY: 0 });
        setImageZoomScale(1);
    }, []);

    // Videos library state
    const [newVideosCount, setNewVideosCount] = useState<number>(0);
    const [videosLibraryRefresh, setVideosLibraryRefresh] = useState<number>(0);
    const newVideosBadgeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // Video track clips state (multi-video support)
    const [videoClips, setVideoClips] = useState<VideoTrackClip[]>([]);
    // Computed from videoClips - array of library video IDs currently in track
    const videosInTrackIds = useMemo(() =>
        videoClips.map(clip => clip.libraryVideoId),
        [videoClips]);
    // Ref para acceder al valor actual de videoClips en callbacks (evitar closure stale)
    const videoClipsRef = useRef<VideoTrackClip[]>([]);
    useEffect(() => {
        videoClipsRef.current = videoClips;
    }, [videoClips]);
    const [selectedVideoClipId, setSelectedVideoClipId] = useState<string | null>(null);
    const [smartTrimTarget, setSmartTrimTarget] = useState<{
        clip: VideoTrackClip;
        blob: Blob;
    } | null>(null);

    // Multi-video playback: store video blobs and URLs indexed by libraryVideoId
    const videoBlobsRef = useRef<Map<string, Blob>>(new Map());
    const videoUrlsRef = useRef<Map<string, string>>(new Map());
    const activeClipIdRef = useRef<string | null>(null);
    const activeClipDataRef = useRef<VideoTrackClip | null>(null);
    const clipAudioStateRef = useRef<Map<string, boolean>>(new Map());
    const muteOriginalAudioRef = useRef<boolean>(false);

    const handleCaptionTranscribe = useCallback(async (
        language: TranscriptionLanguage,
        signal: AbortSignal,
        onProgress: (progress: TranscriptionProgress) => void,
    ) => {
        onProgress({ phase: "decoding", progress: 0 });
        const { samples } = await buildTimelineTranscriptionAudio({
            clips: videoClips,
            clipBlobs: videoBlobsRef.current,
            fallbackBlob: videoBlob,
            speed: globalSpeed,
            signal,
        });
        if (signal.aborted) throw new DOMException("Transcription cancelled", "AbortError");
        onProgress({ phase: "decoding", progress: 1 });
        const cues = await transcribeLocally({ samples, language, signal, onProgress });
        if (cues.length > 0) setCaptionCues(normalizeCaptionCues(cues, videoDuration));
        onProgress({ phase: "complete", progress: 1 });
        return cues.length;
    }, [globalSpeed, videoBlob, videoClips, videoDuration]);

    const lastTimeUpdateRef = useRef(0);
    const REACT_TIME_UPDATE_INTERVAL_MS = 33;

    const setCurrentTimeThrottled = useCallback((time: number) => {
        const now = performance.now();
        if (now - lastTimeUpdateRef.current >= REACT_TIME_UPDATE_INTERVAL_MS) {
            lastTimeUpdateRef.current = now;
            setCurrentTime(time);
        }
    }, []);
    useEffect(() => {
        muteOriginalAudioRef.current = muteOriginalAudio;
    }, [muteOriginalAudio]);
    // Audio trim modal state
    const [autoTrimModalOpen, setAutoTrimModalOpen] = useState(false);
    const [pendingAudioUpload, setPendingAudioUpload] = useState<{
        audio: import("@/types/audio.types").UploadedAudio;
        trackId: string;
    } | null>(null);

    // Audio playback refs - store HTML Audio elements for each track
    const audioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());

    // Initialize audio elements when tracks change
    useEffect(() => {
        const currentElements = audioElementsRef.current;
        const currentTrackIds = new Set(audioTracks.map(t => t.id));

        // Remove audio elements for deleted tracks
        for (const [trackId, audioEl] of currentElements.entries()) {
            if (!currentTrackIds.has(trackId)) {
                audioEl.pause();
                audioEl.src = '';
                currentElements.delete(trackId);
            }
        }

        // Create audio elements for new tracks
        for (const track of audioTracks) {
            if (!currentElements.has(track.id)) {
                const audio = uploadedAudios.find(a => a.id === track.audioId);
                if (audio) {
                    const audioEl = new Audio(audio.url);
                    audioEl.preload = 'auto';
                    audioEl.volume = track.volume * masterVolume;
                    currentElements.set(track.id, audioEl);
                }
            }
        }
    }, [audioTracks, uploadedAudios, masterVolume]);

    // Update audio volumes when master volume or track volumes change
    useEffect(() => {
        const currentElements = audioElementsRef.current;
        for (const track of audioTracks) {
            const audioEl = currentElements.get(track.id);
            if (audioEl) {
                audioEl.volume = track.volume * masterVolume;
            }
        }
    }, [audioTracks, masterVolume]);
    const selectedCanvasElement = useMemo(
        () => canvasElements.find(el => el.id === selectedElementId) ?? null,
        [canvasElements, selectedElementId]
    );
    // Sync audio playback with video current time
    const syncAudioPlayback = useCallback((videoTime: number, playing: boolean) => {
        if (isExportingRef.current) return;
        const currentElements = audioElementsRef.current;

        for (const track of audioTracks) {
            const audioEl = currentElements.get(track.id);
            if (!audioEl) continue;

            const trackStart = track.startTime;
            const trackEnd = track.startTime + track.duration;
            const trimStart = track.trimStart ?? 0;

            if (videoTime >= trackStart && videoTime < trackEnd) {
                const audioTime = trimStart + (videoTime - trackStart);

                if (Math.abs(audioEl.currentTime - audioTime) > 0.1) {
                    audioEl.currentTime = audioTime;
                }

                if (playing && audioEl.paused) {
                    audioEl.play().catch(() => { });
                } else if (!playing && !audioEl.paused) {
                    audioEl.pause();
                }
            } else {
                if (!audioEl.paused) {
                    audioEl.pause();
                }
            }
        }
    }, [audioTracks]);

    useEffect(() => {
        const elementsRef = audioElementsRef.current;
        return () => {
            for (const audioEl of elementsRef.values()) {
                audioEl.pause();
                audioEl.src = '';
            }
            elementsRef.clear();
        };
    }, []);

    const buildCurrentEditorState = useCallback((): EditorState => ({
        backgroundTab, selectedWallpaper, backgroundBlur, padding, roundedCorners, shadows,
        selectedImageUrl, backgroundColorConfig, aspectRatio, customDimensions, cropArea,
        trimRange, zoomFragments, mockupId, mockupConfig, canvasElements, audioTracks,
        muteOriginalAudio, masterVolume, audioEnhancement, cameraConfig, videoTransform, imageTransform,
        apply3DToBackground, imageMaskConfig, videoMaskConfig, imagePhoneActive, imagePhoneX,
        imagePhoneY, imagePhoneScale, imagePhoneRotX, imagePhoneRotY, imagePhoneRotZ,
        imagePhonePerspective, imagePhoneDevice, imagePhonePresetId, imagePhoneOpening,
        imagePhoneShadow, imagePhoneShadowColor, imagePhoneRefWidth, cursorConfig, keystrokeConfig,
        videoClips, captionCues, captionConfig,
    }), [
        backgroundTab, selectedWallpaper, backgroundBlur, padding, roundedCorners, shadows,
        selectedImageUrl, backgroundColorConfig, aspectRatio, customDimensions, cropArea, trimRange,
        zoomFragments, mockupId, mockupConfig, canvasElements, audioTracks, muteOriginalAudio,
        masterVolume, audioEnhancement, cameraConfig, videoTransform, imageTransform, apply3DToBackground,
        imageMaskConfig, videoMaskConfig, imagePhoneActive, imagePhoneX, imagePhoneY, imagePhoneScale,
        imagePhoneRotX, imagePhoneRotY, imagePhoneRotZ, imagePhonePerspective, imagePhoneDevice,
        imagePhonePresetId, imagePhoneOpening, imagePhoneShadow, imagePhoneShadowColor, imagePhoneRefWidth,
        cursorConfig, keystrokeConfig, videoClips, captionCues, captionConfig,
    ]);

    const updateEditorStateDebounced = useRef<NodeJS.Timeout | null>(null);
    useEffect(() => {
        if (updateEditorStateDebounced.current) clearTimeout(updateEditorStateDebounced.current);

        updateEditorStateDebounced.current = setTimeout(() => {
            setEditorState(buildCurrentEditorState());
        }, 300);

        return () => {
            if (updateEditorStateDebounced.current) clearTimeout(updateEditorStateDebounced.current);
        };
    }, [buildCurrentEditorState, setEditorState]);

    const handlePresetCreate = useCallback((name: string) => createEditorPreset(name, buildCurrentEditorState()), [buildCurrentEditorState]);
    const handlePresetApply = useCallback((preset: EditorPreset) => {
        if (updateEditorStateDebounced.current) clearTimeout(updateEditorStateDebounced.current);
        const current = buildCurrentEditorState();
        const next = applyEditorPreset(current, preset);
        setEditorState(current, true);
        setEditorState(next);
        setUndoRedoVersion((version) => version + 1);
    }, [buildCurrentEditorState, setEditorState]);

    const prevUndoRedoVersionRef = useRef(undoRedoVersion);
    useEffect(() => {
        if (prevUndoRedoVersionRef.current === undoRedoVersion) return;
        prevUndoRedoVersionRef.current = undoRedoVersion;

        isRestoringProjectRef.current = true;

        setBackgroundTab(editorState.backgroundTab);
        setSelectedWallpaper(editorState.selectedWallpaper);
        setBackgroundBlur(editorState.backgroundBlur);
        setPadding(editorState.padding);
        setRoundedCorners(editorState.roundedCorners);
        setShadows(editorState.shadows);
        setSelectedImageUrl(editorState.selectedImageUrl);
        setBackgroundColorConfig(editorState.backgroundColorConfig);
        setAspectRatio(editorState.aspectRatio);
        setCustomDimensions(editorState.customDimensions);
        setCropArea(editorState.cropArea);
        setZoomFragments(editorState.zoomFragments);
        setMockupId(editorState.mockupId);
        setMockupConfig(editorState.mockupConfig);
        setCanvasElements(editorState.canvasElements);
        setAudioTracks(editorState.audioTracks);
        setMuteOriginalAudio(editorState.muteOriginalAudio);
        setMasterVolume(editorState.masterVolume);
        setAudioEnhancement(normalizeAudioEnhancementConfig(editorState.audioEnhancement));
        setCameraConfig(editorState.cameraConfig);
        setVideoTransform(editorState.videoTransform);
        setImageTransform(editorState.imageTransform);
        setApply3DToBackground(editorState.apply3DToBackground);
        setImageMaskConfig(editorState.imageMaskConfig);
        setVideoMaskConfig(editorState.videoMaskConfig);
        setImagePhoneActive(editorState.imagePhoneActive);
        setImagePhoneX(editorState.imagePhoneX);
        setImagePhoneY(editorState.imagePhoneY);
        setImagePhoneScale(editorState.imagePhoneScale);
        setImagePhoneRotX(editorState.imagePhoneRotX);
        setImagePhoneRotY(editorState.imagePhoneRotY);
        setImagePhoneRotZ(editorState.imagePhoneRotZ);
        setImagePhonePerspective(editorState.imagePhonePerspective);
        setImagePhoneDevice(editorState.imagePhoneDevice);
        setImagePhonePresetId(editorState.imagePhonePresetId);
        setImagePhoneOpening(editorState.imagePhoneOpening);
        setImagePhoneShadow(editorState.imagePhoneShadow);
        setImagePhoneShadowColor(editorState.imagePhoneShadowColor);
        setImagePhoneRefWidth(editorState.imagePhoneRefWidth ?? 0);
        setCursorConfig(editorState.cursorConfig ?? DEFAULT_CURSOR_CONFIG);
        setKeystrokeConfig(editorState.keystrokeConfig ?? DEFAULT_KEYSTROKE_CONFIG);
        setCaptionCues(editorState.captionCues ?? []);
        setCaptionConfig(editorState.captionConfig ?? DEFAULT_CAPTION_CONFIG);
        const restoredClips = editorState.videoClips ?? [];
        setVideoClips(restoredClips);
        const restoredDuration = calculateTotalDuration(restoredClips);
        setVideoDuration(restoredDuration);
        const restoredTrimStart = Math.min(Math.max(0, editorState.trimRange.start), restoredDuration);
        const restoredTrimEnd = editorState.trimRange.end > 0
            ? Math.min(Math.max(restoredTrimStart, editorState.trimRange.end), restoredDuration)
            : restoredDuration;
        setTrimRange({ start: restoredTrimStart, end: restoredTrimEnd });
        const restoredActiveClip = restoredClips.find((clip) => clip.id === selectedVideoClipId) ?? restoredClips[0] ?? null;
        setSelectedVideoClipId(restoredActiveClip?.id ?? null);
        activeClipIdRef.current = restoredActiveClip?.id ?? null;
        activeClipDataRef.current = restoredActiveClip;

        setTimeout(() => {
            isRestoringProjectRef.current = false;
        }, 500);
    }, [
        undoRedoVersion, editorState, selectedVideoClipId,
        setImagePhoneActive, setImagePhoneX, setImagePhoneY, setImagePhoneScale,
        setImagePhoneRotX, setImagePhoneRotY, setImagePhoneRotZ, setImagePhonePerspective,
        setImagePhoneDevice, setImagePhonePresetId, setImagePhoneOpening, setImagePhoneShadow,
        setImagePhoneShadowColor, setImagePhoneRefWidth,
    ]);

    // Handler para cambiar el mockup
    const handleMockupChange = useCallback((newMockupId: string) => {
        setMockupId(newMockupId);
        const newMockup = MOCKUPS.find(m => m.id === newMockupId);
        setMockupConfig(getMockupDefaultConfig(newMockup));
    }, []);

    // Handler to update mockup configuration
    const handleMockupConfigChange = useCallback((updates: Partial<MockupConfig>) => {
        setMockupConfig(prev => ({ ...prev, ...updates }));
    }, []);

    // Click on a mockup that's already applied on the canvas: open the mockup
    // menu directly on the config page of that frame. Called by VideoCanvas
    // (see onMockupClick in VideoCanvasProps).
    const handleMockupClick = useCallback((kind: "2d" | "3d") => {
        setInitialMockupMenuPage(kind === "2d" ? "detail-2d" : "detail-3d");
        setMockupMenuNavigationToken((t) => t + 1);
        setActiveTool("mockup");
        setIsControlPanelOpen(true);
    }, [setActiveTool]);

    const handleRoundedCornersChange = useCallback((value: number) => {
        setRoundedCorners(value);
        setMockupConfig(prev => ({ ...prev, cornerRadius: value }));
    }, []);

    // Text tool (Figma-style T key) — activates crosshair + canvas click to place text
    const [textToolActive, setTextToolActive] = useState(false);

    // Canvas elements handlers
    const addCanvasElement = useCallback((element: CanvasElement) => {
        setCanvasElements(prev => [...prev, element]);
        setSelectedElementId(element.id);
    }, []);

    const updateCanvasElement = useCallback((id: string, updates: Partial<CanvasElement>) => {
        setCanvasElements(prev => prev.map(el =>
            el.id === id ? { ...el, ...updates } as CanvasElement : el
        ));
    }, []);

    const deleteCanvasElement = useCallback((idOrIds: string | string[]) => {
        const idsToDelete = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
        const idsSet = new Set(idsToDelete);
        setCanvasElements(prev => prev.filter(el => !idsSet.has(el.id)));
        setSelectedElementId(prev => prev && idsSet.has(prev) ? null : prev);
    }, []);

    const [copiedElement, setCopiedElement] = useState<CanvasElement | null>(null);

    const copySelectedElement = useCallback(() => {
        if (!selectedElementId) return;
        const element = canvasElements.find(el => el.id === selectedElementId);
        if (element) {
            setCopiedElement(element);
        }
    }, [selectedElementId, canvasElements]);

    const pasteElement = useCallback(() => {
        if (!copiedElement) return;

        const newElement = {
            ...copiedElement,
            id: `${copiedElement.type}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
            x: copiedElement.x + 5,
            y: copiedElement.y + 5,
            zIndex: VIDEO_Z_INDEX + 1,
        } as CanvasElement;

        setCanvasElements(prev => [...prev, newElement]);
        setSelectedElementId(newElement.id);
        setActiveTool("elements");
    }, [copiedElement, setActiveTool]);

    const bringToFront = useCallback((id: string) => {
        // Get elements that are above the video (zIndex >= VIDEO_Z_INDEX)
        const aboveVideoElements = canvasElements.filter(el => el.zIndex >= VIDEO_Z_INDEX);
        const maxAboveVideo = aboveVideoElements.length > 0
            ? Math.max(...aboveVideoElements.map(el => el.zIndex))
            : VIDEO_Z_INDEX - 1;
        // Ensure the element goes above video and all other above-video elements
        updateCanvasElement(id, { zIndex: Math.max(maxAboveVideo + 1, VIDEO_Z_INDEX) });
    }, [canvasElements, updateCanvasElement]);

    const sendToBack = useCallback((id: string) => {
        const element = canvasElements.find(el => el.id === id);
        if (!element) return;

        // If element is above video (zIndex >= VIDEO_Z_INDEX), send it just behind video
        if (element.zIndex >= VIDEO_Z_INDEX) {
            const behindVideoElements = canvasElements.filter(el => el.zIndex < VIDEO_Z_INDEX);
            const minBehindVideo = behindVideoElements.length > 0
                ? Math.min(...behindVideoElements.map(el => el.zIndex))
                : VIDEO_Z_INDEX - 100;
            updateCanvasElement(id, { zIndex: Math.min(minBehindVideo - 1, VIDEO_Z_INDEX - 1) });
        } else {
            const behindVideoElements = canvasElements.filter(el => el.zIndex < VIDEO_Z_INDEX && el.id !== id);
            const minBehindVideo = behindVideoElements.length > 0
                ? Math.min(...behindVideoElements.map(el => el.zIndex))
                : element.zIndex;
            updateCanvasElement(id, { zIndex: minBehindVideo - 1 });
        }
    }, [canvasElements, updateCanvasElement]);

    // Audio handlers
    const handleAudioUpload = useCallback(async (file: File) => {
        try {
            const MAX_AUDIO_TRACKS = 5;
            if (audioTracks.length >= MAX_AUDIO_TRACKS) {
                alert(audioErrorsT("maxTracks", { count: MAX_AUDIO_TRACKS }));
                return;
            }

            const url = URL.createObjectURL(file);

            const audio = new Audio(url);
            await new Promise<void>((resolve, reject) => {
                audio.addEventListener('loadedmetadata', () => resolve());
                audio.addEventListener('error', () => reject(new Error('Failed to load audio')));
            });

            const newAudio: import("@/types/audio.types").UploadedAudio = {
                id: `audio-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
                name: file.name,
                url,
                duration: audio.duration,
                fileSize: file.size,
                mimeType: file.type,
            };

            setUploadedAudios(prev => [...prev, newAudio]);

            const lastTrackEnd = audioTracks.reduce((max, track) =>
                Math.max(max, track.startTime + track.duration), 0);

            const trackId = `track-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

            if (audio.duration > videoDuration) {
                setPendingAudioUpload({ audio: newAudio, trackId });
                setAutoTrimModalOpen(true);
            } else {
                const newTrack: import("@/types/audio.types").AudioTrack = {
                    id: trackId,
                    audioId: newAudio.id,
                    name: newAudio.name,
                    startTime: lastTrackEnd,
                    duration: newAudio.duration,
                    volume: 1,
                    loop: false,
                };

                setAudioTracks(prev => [...prev, newTrack]);

                if (audioTracks.length === 0) {
                    setMuteOriginalAudio(true);
                }
            }
        } catch (error) {
            console.error('Error uploading audio:', error);
            alert(audioErrorsT("uploadFailed"));
        }
    }, [audioErrorsT, audioTracks, videoDuration]);

    const handleAudioDelete = useCallback((audioId: string) => {
        setUploadedAudios(prev => {
            const audio = prev.find(a => a.id === audioId);
            if (audio) {
                URL.revokeObjectURL(audio.url);
            }
            return prev.filter(a => a.id !== audioId);
        });

        setAudioTracks(prev => prev.filter(track => track.audioId !== audioId));
    }, []);

    const handleAddAudioTrack = useCallback((audioId: string) => {
        const audio = uploadedAudios.find(a => a.id === audioId);
        if (!audio) return;

        const MAX_AUDIO_TRACKS = 5;
        if (audioTracks.length >= MAX_AUDIO_TRACKS) {
            alert(audioErrorsT("maxTracks", { count: MAX_AUDIO_TRACKS }));
            return;
        }

        if (audioTracks.some(track => track.audioId === audioId)) {
            return;
        }

        // Calculate startTime as end of last track to prevent overlapping
        const lastTrackEnd = audioTracks.reduce((max, track) =>
            Math.max(max, track.startTime + track.duration), 0);

        const newTrack: import("@/types/audio.types").AudioTrack = {
            id: `track-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
            audioId,
            name: audio.name,
            startTime: lastTrackEnd,
            duration: audio.duration,
            volume: 1,
            loop: false,
        };

        setAudioTracks(prev => [...prev, newTrack]);
        if (audioTracks.length === 0) {
            setMuteOriginalAudio(true);
        }
    }, [audioErrorsT, uploadedAudios, audioTracks]);

    const handleUpdateAudioTrack = useCallback((trackId: string, updates: Partial<import("@/types/audio.types").AudioTrack>) => {
        setAudioTracks(prev => prev.map(track =>
            track.id === trackId ? { ...track, ...updates } : track
        ));
    }, []);

    const handleDeleteAudioTrack = useCallback((trackId: string) => {
        setAudioTracks(prev => {
            const remaining = prev.filter(track => track.id !== trackId);
            if (remaining.length === 0) {
                setMuteOriginalAudio(false);
            }
            return remaining;
        });
    }, []);

    const handleToggleMuteOriginalAudio = useCallback(() => {
        setMuteOriginalAudio(prev => !prev);
    }, []);

    const handleMasterVolumeChange = useCallback((volume: number) => {
        setMasterVolume(volume);
    }, []);

    const handleSelectAudioTrack = useCallback((trackId: string | null) => {
        setSelectedAudioTrackId(trackId);
        if (trackId) {
            setSelectedZoomFragmentId(null);
            setSelectedVideoClipId(null);
            setSelectedElementId(null);
            setActiveTool("audio");
        }
    }, [setActiveTool]);

    const [thumbnailClipId, setThumbnailClipId] = useState<string | null>(null);

    const thumbnailsCacheRef = useRef<Map<string, VideoThumbnail[]>>(new Map());

    const currentDisplayTime = isDraggingPlayhead ? scrubTime : currentTime;
    useEffect(() => {
        if (videoClips.length <= 1) {
            setThumbnailClipId(null);
            return;
        }
        const clipAtTime = getClipAtTime(videoClips, currentDisplayTime);
        if (clipAtTime) {
            setThumbnailClipId(prev => {
                if (prev !== clipAtTime.libraryVideoId) {
                    return clipAtTime.libraryVideoId;
                }
                return prev;
            });
        }
    }, [currentDisplayTime, videoClips]);

    const thumbnailUrl = useMemo(() => {
        if (videoClips.length <= 1 || !thumbnailClipId) return videoUrl;
        return videoUrlsRef.current.get(thumbnailClipId) || videoUrl;
    }, [videoUrl, videoClips.length, thumbnailClipId]);

    const thumbnailVideoId = useMemo(() => {
        if (videoClips.length <= 1 || !thumbnailClipId) return videoId;
        return thumbnailClipId;
    }, [videoId, videoClips.length, thumbnailClipId]);

    const thumbnailDuration = useMemo(() => {
        if (videoClips.length <= 1 || !thumbnailClipId) return videoDuration;
        const clip = videoClips.find(c => c.libraryVideoId === thumbnailClipId);
        return clip?.duration || videoDuration;
    }, [videoDuration, videoClips, thumbnailClipId]);

    const { getThumbnailForTime: getRawThumbnailForTime, thumbnails: currentThumbnails } = useVideoThumbnails(
        thumbnailUrl,
        thumbnailDuration,
        {
            interval: 0.1,
            quality: "high",
            videoId: thumbnailVideoId || undefined,
        }
    );

    useEffect(() => {
        if (thumbnailVideoId && currentThumbnails.length > 0) {
            thumbnailsCacheRef.current.set(thumbnailVideoId, currentThumbnails);
        }
    }, [thumbnailVideoId, currentThumbnails]);

    const findNearestThumbnail = useCallback((thumbs: VideoThumbnail[], time: number): VideoThumbnail | null => {
        if (thumbs.length === 0) return null;
        let left = 0;
        let right = thumbs.length - 1;
        while (left < right) {
            const mid = Math.floor((left + right) / 2);
            if (thumbs[mid].time < time) left = mid + 1;
            else right = mid;
        }
        if (left > 0) {
            const prevDiff = Math.abs(thumbs[left - 1].time - time);
            const currDiff = Math.abs(thumbs[left].time - time);
            if (prevDiff < currDiff) return thumbs[left - 1];
        }
        return thumbs[left];
    }, []);

    // Clip-aware getThumbnailForTime: looks up any clip's thumbnails from cache
    const getThumbnailForTime = useCallback((timelineTime: number) => {
        const clips = videoClipsRef.current;
        if (clips.length <= 1) {
            return getRawThumbnailForTime(timelineTime);
        }

        const clipAtTime = getClipAtTime(clips, timelineTime);
        if (!clipAtTime) return null;

        const localTime = clipAtTime.trimStart + (timelineTime - clipAtTime.startTime);

        // If this is the currently generating clip, use the hook directly (most up-to-date)
        if (clipAtTime.libraryVideoId === thumbnailVideoId) {
            return getRawThumbnailForTime(localTime);
        }

        // Otherwise, check the persistent cache
        const cached = thumbnailsCacheRef.current.get(clipAtTime.libraryVideoId);
        if (cached && cached.length > 0) {
            return findNearestThumbnail(cached, localTime);
        }

        return null;
    }, [getRawThumbnailForTime, thumbnailVideoId, findNearestThumbnail]);

    // Find which clip is active at a given timeline time - using standardized function
    const findActiveClipAtTime = useCallback((timelineTime: number): VideoTrackClip | null => {
        const clips = videoClipsRef.current;
        return getClipAtTime(clips, timelineTime);
    }, []);

    // Convert timeline time to clip-local time
    const timelineToClipTime = useCallback((timelineTime: number, clip: VideoTrackClip): number => {
        const offsetInClip = timelineTime - clip.startTime;
        return clip.trimStart + offsetInClip;
    }, []);

    // Pre-load video blobs when clips change
    useEffect(() => {
        const loadClipBlobs = async () => {
            const currentBlobs = videoBlobsRef.current;
            const currentUrls = videoUrlsRef.current;
            const neededIds = new Set(videoClips.map(c => c.libraryVideoId));

            for (const [id, url] of currentUrls.entries()) {
                if (!neededIds.has(id)) {
                    URL.revokeObjectURL(url);
                    currentUrls.delete(id);
                    currentBlobs.delete(id);
                }
            }

            for (const clip of videoClips) {
                if (!currentBlobs.has(clip.libraryVideoId)) {
                    try {
                        const libraryVideo = await getLibraryVideo(clip.libraryVideoId);
                        if (libraryVideo) {
                            currentBlobs.set(clip.libraryVideoId, libraryVideo.blob);
                            const url = URL.createObjectURL(libraryVideo.blob);
                            currentUrls.set(clip.libraryVideoId, url);
                        }
                    } catch (e) {
                        console.warn("Failed to load video blob for clip:", clip.id, e);
                    }
                }
            }
        };

        if (videoClips.length > 0) {
            loadClipBlobs();
        }
    }, [videoClips]);

    const { exportVideo, cancelExport, exportProgress } = useVideoExport(videoRef, canvasRef);
    const { uploadVideo, loadUploadedVideo, isUploading } = useVideoUpload();

    const buildVideoExportSettings = useCallback((quality: ExportQuality, onBlobReady?: ExportSettings["onBlobReady"]): ExportSettings => ({
        quality,
        videoBlob: videoBlob ?? undefined,
        transparentBackground: selectedWallpaper === -1,
        trim: trimRange.end > trimRange.start ? { start: trimRange.start, end: trimRange.end } : undefined,
        muteOriginalAudio,
        videoHasAudioTrack,
        audioTracks: audioTracks.map((track) => {
            const audio = uploadedAudios.find((item) => item.id === track.audioId);
            return {
                audioUrl: audio?.url || "",
                startTime: track.startTime,
                duration: track.duration,
                trimStart: track.trimStart ?? 0,
                volume: track.volume,
                loop: track.loop,
            };
        }),
        masterVolume,
        audioEnhancement,
        videoClips: videoClips.length > 0 ? videoClips : undefined,
        videoClipBlobs: videoClips.length > 0 ? videoBlobsRef.current : undefined,
        clipAudioStates: Object.fromEntries(clipAudioStateRef.current),
        speed: globalSpeed,
        onBlobReady,
    }), [
        videoBlob, selectedWallpaper, trimRange.start, trimRange.end, muteOriginalAudio,
        videoHasAudioTrack, audioTracks, uploadedAudios, masterVolume, audioEnhancement,
        videoClips, globalSpeed,
    ]);

    const handleExport = useCallback((quality: ExportQuality) => {
        /* console.log("=== RECIPE JSON PARA BACKEND (PRUEBAS) ===");
         const userId = user?.id ?? "USER-ID-NO-DISPONIBLE";
         const appOrigin = window.location.origin;
          console.log(JSON.stringify({
              quality,
              trim: trimRange.end > trimRange.start
                  ? { start: trimRange.start, end: trimRange.end }
                  : null,
              clips: videoClips.map(clip => ({
                  id: clip.id,
                  libraryVideoId: clip.libraryVideoId,
                  storageKey: `source-videos/${userId}/${clip.libraryVideoId}.mp4`,
                  name: clip.name,
                  startTime: clip.startTime,
                  trimStart: clip.trimStart,
                  trimEnd: clip.trimEnd,
                  duration: clip.trimEnd - clip.trimStart,
                  hasAudio: clipAudioStateRef.current.get(clip.libraryVideoId) !== false,
                  hasCamera: clip.hasCamera ?? false,
              })),
              muteOriginalAudio,
              masterVolume,
              videoHasAudioTrack,
              audioTracks: audioTracks.map(track => {
                  const audio = uploadedAudios.find(a => a.id === track.audioId);
                  return {
                      audioId: track.audioId,
                      audioStorageKey: `source-audios/${userId}/${track.audioId}`,
                      name: audio?.name ?? track.name,
                      startTime: track.startTime,
                      duration: track.duration,
                      trimStart: track.trimStart ?? 0,
                      volume: track.volume,
                      loop: track.loop,
                  };
              }),
              backgroundTab,
              selectedWallpaper,
              // URL completa del wallpaper seleccionado (vacío si no se usa wallpaper)
              wallpaperUrl: backgroundTab === "wallpaper" && selectedWallpaper >= 0
                  ? `${appOrigin}${getWallpaperUrl(selectedWallpaper)}`
                  : null,
              backgroundBlur,
              // dataUrl si el usuario subió imagen propia | URL https si es Unsplash/Pexels | "" si no hay
              selectedImageUrl,
              backgroundColorConfig,
              aspectRatio,
              customDimensions,
              // Native video dimensions — used by the backend to compute output size when aspectRatio is 'auto'
              sourceDimensions: videoDimensions ?? null,
              cropArea,
              padding,
              roundedCorners,
              shadows,
              videoTransform,
              mockupId,
              mockupConfig,
              zoomFragments,
              canvasElements: canvasElements.map(el => {
                  // Resolver imagePath de elementos built-in a URLs completas
                  if (el.type === "image") {
                      const imgEl = el as import("@/types/canvas-elements.types").ImageElement;
                      if (imgEl.imagePath?.startsWith("/")) {
                          return { ...el, imagePath: `${appOrigin}${imgEl.imagePath}` };
                      }
                  }
                  return el;
              }),
              cameraConfig,
              cameraStorageKey: null,
              videoMaskConfig,
          }, null, 2));
         console.log("==========================================");
         // ── FIN BACKEND TESTING ──*/

        isExportingRef.current = true;
        for (const audioEl of audioElementsRef.current.values()) {
            audioEl.pause();
        }

        exportVideo(buildVideoExportSettings(quality)).finally(() => {
            isExportingRef.current = false;
        });
    }, [buildVideoExportSettings, exportVideo]);

    const handlePublishShare = useCallback(async (
        options: PublishShareOptions,
        onProgress: (progress: PublishShareProgress) => void,
    ): Promise<RecordingShare> => {
        onProgress({ phase: "rendering", progress: 0 });
        let renderedBlob: Blob | null = null;
        isExportingRef.current = true;
        for (const audioEl of audioElementsRef.current.values()) audioEl.pause();
        try {
            const settings = buildVideoExportSettings("1080p", (blob) => { renderedBlob = blob; });
            settings.transparentBackground = false;
            await exportVideo(settings);
        } finally {
            isExportingRef.current = false;
        }
        if (!renderedBlob) throw new Error("The final video could not be rendered for sharing.");
        const contentDuration = trimRange.end > trimRange.start ? trimRange.end - trimRange.start : videoDuration;
        return publishRecordingShare({
            blob: renderedBlob,
            durationSeconds: contentDuration > 0 ? contentDuration / Math.max(0.1, globalSpeed) : null,
            options,
            onUploadProgress: (progress) => onProgress({ phase: "uploading", progress }),
            onPublishing: () => onProgress({ phase: "publishing", progress: 0.98 }),
        });
    }, [buildVideoExportSettings, exportVideo, globalSpeed, trimRange.end, trimRange.start, videoDuration]);

    const showNewVideosBadge = useCallback((count: number) => {
        if (newVideosBadgeTimeoutRef.current) {
            clearTimeout(newVideosBadgeTimeoutRef.current);
            newVideosBadgeTimeoutRef.current = null;
        }
        setNewVideosCount(count);
        if (count > 0) {
            newVideosBadgeTimeoutRef.current = setTimeout(() => {
                setNewVideosCount(0);
                newVideosBadgeTimeoutRef.current = null;
            }, 5000);
        }
    }, []);

    const handleVideoUpload = useCallback(async (file: File, sidecar?: File) => {
        const hasExistingClips = videoClipsRef.current.length > 0;
        let nativeInteractions: import("@/types/interaction.types").RecordingInteraction[] = [];
        let nativeCursorSamples: import("@/types/cursor.types").CursorSample[] = [];
        let nativeKeystrokes: import("@/types/keystroke.types").KeystrokeEvent[] = [];
        if (sidecar) {
            try {
                const manifest = await readNativeRecordingSidecar(sidecar);
                if (manifest.videoFile !== file.name) {
                    throw new Error(`This sidecar belongs to ${manifest.videoFile}, not ${file.name}.`);
                }
                nativeInteractions = manifest.interactions;
                nativeCursorSamples = manifest.cursorSamples;
                nativeKeystrokes = manifest.keystrokes;
            } catch (error) {
                console.warn("Failed to import native recording sidecar:", error);
                return;
            }
        }

        // Add video to library first
        let libraryVideo: Awaited<ReturnType<typeof addVideoToLibrary>> | null = null;
        try {
            libraryVideo = await addVideoToLibrary(file, {
                cursorSamples: nativeCursorSamples,
                keystrokes: nativeKeystrokes,
            });
            const count = await getLibraryVideoCount();
            showNewVideosBadge(hasExistingClips ? count : 0);
            setVideosLibraryRefresh(prev => prev + 1);
        } catch (error) {
            console.warn("Failed to add video to library:", error);
            return;
        }

        if (hasExistingClips) {
            setActiveTool("video");
            return;
        }

        // First video - add to track
        for (const [, url] of videoUrlsRef.current.entries()) {
            URL.revokeObjectURL(url);
        }
        videoBlobsRef.current.clear();
        videoUrlsRef.current.clear();
        activeClipIdRef.current = null;
        activeClipDataRef.current = null;
        setVideoBlob(file);
        if (libraryVideo) {
            videoBlobsRef.current.set(libraryVideo.id, file);
            videoUrlsRef.current.set(libraryVideo.id, URL.createObjectURL(file));
            const originalHasAudio = libraryVideo.originalHasAudio !== false;
            setVideoHasAudioTrack(originalHasAudio);
            if (!originalHasAudio) setMuteOriginalAudio(true);
            clipAudioStateRef.current.set(libraryVideo.id, libraryVideo.hasAudio !== false);
        }

        try {
            await clearAllThumbnailCache();
        } catch (error) {
            console.warn("Failed to clear thumbnails:", error);
        }

        const uploadedData = await uploadVideo(file, nativeInteractions, nativeCursorSamples, nativeKeystrokes);
        if (uploadedData && libraryVideo) {
            lastLoadedVideoIdRef.current = uploadedData.videoId;

            setVideoUrl(uploadedData.url);
            setVideoId(uploadedData.videoId);
            setVideoDuration(uploadedData.duration);
            setTrimRange({ start: 0, end: uploadedData.duration });
            setAspectRatio(uploadedData.aspectRatio);
            setVideoDimensions({ width: uploadedData.width, height: uploadedData.height });

            const newClip: VideoTrackClip = {
                id: crypto.randomUUID(),
                libraryVideoId: libraryVideo.id,
                name: file.name,
                startTime: 0,
                duration: uploadedData.duration,
                trimStart: 0,
                trimEnd: uploadedData.duration,
                thumbnailUrl: libraryVideo.thumbnailUrl,
                width: uploadedData.width,
                height: uploadedData.height,
                cursorSamples: uploadedData.cursorSamples,
                keystrokes: uploadedData.keystrokes,
            };
            clipAudioStateRef.current.set(libraryVideo.id, libraryVideo.hasAudio !== false);
            activeClipIdRef.current = newClip.id;
            activeClipDataRef.current = newClip;
            setVideoClips([newClip]);
            setSelectedVideoClipId(newClip.id);

            const automaticFragments = generateAutomaticZoomFragments(
                uploadedData.interactions,
                uploadedData.duration
            );
            setZoomFragments(
                automaticFragments.length > 0
                    ? automaticFragments
                    : generateDefaultZoomFragments(uploadedData.duration)
            );

            setCurrentTime(0);
            setIsPlaying(false);
            setTimeout(() => clearHistory(), 200);
        }
    }, [uploadVideo, clearHistory, showNewVideosBadge, setActiveTool]);

    const handleVideoUploadToLibrary = useCallback(async (file: File) => {
        try {
            await addVideoToLibrary(file);
            const count = await getLibraryVideoCount();
            showNewVideosBadge(count);
            setVideosLibraryRefresh(prev => prev + 1);
        } catch (error) {
            console.warn("Failed to add video to library:", error);
        }
    }, [showNewVideosBadge]);

    useEffect(() => {
        return () => {
            if (newVideosBadgeTimeoutRef.current) clearTimeout(newVideosBadgeTimeoutRef.current);
        };
    }, [setActiveTool]);

    const globalSpeedRef = useRef<number>(1);
    useEffect(() => { globalSpeedRef.current = globalSpeed; }, [globalSpeed]);

    const handleGlobalSpeedChange = useCallback((speed: number) => {
        setGlobalSpeed(speed);
        if (videoRef.current) {
            videoRef.current.playbackRate = speed;
        }
    }, []);

    // Handler to add video from library to the track (concatenate)
    const handleAddVideoToTrack = useCallback(async (videoId: string, blob: Blob, duration: number) => {
        const libraryVideo = await import("@/lib/videos-library").then(m => m.getLibraryVideo(videoId));
        if (!libraryVideo) return;

        clipAudioStateRef.current.set(videoId, libraryVideo.hasAudio !== false);

        if (!videoBlobsRef.current.has(videoId)) {
            videoBlobsRef.current.set(videoId, blob);
            const blobUrl = URL.createObjectURL(blob);
            videoUrlsRef.current.set(videoId, blobUrl);
        }

        const { width: clipWidth, height: clipHeight } = await new Promise<{ width: number; height: number }>((resolve) => {
            const probe = document.createElement('video');
            probe.preload = 'metadata';
            const probeUrl = videoUrlsRef.current.get(videoId)!;
            probe.onloadedmetadata = () => resolve({ width: probe.videoWidth, height: probe.videoHeight });
            probe.onerror = () => resolve({ width: 0, height: 0 });
            probe.src = probeUrl;
        });

        setVideoClips(prevClips => {
            const startTime = findNextClipPosition(prevClips);
            const newClip: VideoTrackClip = {
                id: crypto.randomUUID(),
                libraryVideoId: videoId,
                name: libraryVideo.fileName,
                startTime,
                duration,
                trimStart: 0,
                trimEnd: duration,
                thumbnailUrl: libraryVideo.thumbnailUrl,
                width: clipWidth || undefined,
                height: clipHeight || undefined,
                cursorSamples: libraryVideo.cursorSamples,
                keystrokes: libraryVideo.keystrokes,
            };
            const updatedClips = [...prevClips, newClip];

            setTimeout(() => {
                const newTotalDuration = calculateTotalDuration(updatedClips);
                setVideoDuration(newTotalDuration);
                setTrimRange({ start: 0, end: newTotalDuration });

                if (prevClips.length === 0) {
                    activeClipIdRef.current = newClip.id;
                    activeClipDataRef.current = newClip;
                    const url = videoUrlsRef.current.get(videoId) || URL.createObjectURL(blob);
                    setVideoBlob(blob);
                    setVideoUrl(url);
                    setVideoId(videoId);

                    const video = document.createElement('video');
                    video.preload = 'metadata';
                    const metadataUrl = URL.createObjectURL(blob);
                    video.onloadedmetadata = () => {
                        setVideoDimensions({ width: video.videoWidth, height: video.videoHeight });
                        setAspectRatio("auto");
                        URL.revokeObjectURL(metadataUrl);
                    };
                    video.src = metadataUrl;

                    const defaultFragments = generateDefaultZoomFragments(duration);
                    setZoomFragments(defaultFragments);

                    setCurrentTime(0);
                    setIsPlaying(false);
                }

                showNewVideosBadge(0);
                clearHistory();
            }, 0);

            return updatedClips;
        });
    }, [clearHistory, showNewVideosBadge]);

    // A Remotion title is rendered locally to MP4, then joins the video track as a
    // normal clip — so trimming, reordering and export need no special casing.
    const handleAddTitleClip = useCallback(async (file: File) => {
        const video = await addVideoToLibrary(file);
        const count = await getLibraryVideoCount();
        showNewVideosBadge(count);
        setVideosLibraryRefresh(prev => prev + 1);
        await handleAddVideoToTrack(video.id, video.blob, video.duration);
    }, [handleAddVideoToTrack, showNewVideosBadge]);

    // A Remotion overlay (e.g. a lower third) is rendered to a transparent PNG and
    // added as an image canvas element, so it composites over the video in both the
    // preview and the export, and inherits drag/resize/z-order for free.
    const handleAddTitleOverlay = useCallback(async (
        dataUrl: string,
        durationSeconds: number,
        compositionId: string,
    ) => {
        // Seed with VIDEO_Z_INDEX: anything below it renders BEHIND the video.
        const maxZ = canvasElements.reduce((highest, el) => Math.max(highest, el.zIndex), VIDEO_Z_INDEX);
        // Place it at the playhead, clamped so it always fits inside the timeline.
        const total = videoDuration || durationSeconds;
        const start = Math.max(0, Math.min(currentTime, Math.max(0, total - durationSeconds)));
        addCanvasElement({
            id: `remotion-overlay-${Date.now()}`,
            type: "videoOverlay",
            src: dataUrl,
            compositionId,
            startTime: start,
            endTime: start + durationSeconds,
            // Full-frame composition: centred at 100% so the plate lands where designed.
            x: 50,
            y: 50,
            width: 100,
            height: 100,
            rotation: 0,
            opacity: 1,
            zIndex: maxZ + 1,
            visible: true,
        });
    }, [addCanvasElement, canvasElements, currentTime, videoDuration]);

    const activeClipForDims = useMemo(
        () => (videoClips.length > 0 ? getClipAtTime(videoClips, currentTime) : null),
        [videoClips, currentTime]
    );

    const activeMediaAspect = useMemo(() => {
        if (!activeClipForDims?.width || !activeClipForDims?.height) return null;
        return activeClipForDims.width / activeClipForDims.height;
    }, [activeClipForDims]);

    const activeClipUrl = useMemo(() => {
        if (!activeClipForDims) return videoUrl;
        return videoUrlsRef.current.get(activeClipForDims.libraryVideoId) ?? videoUrl;
    }, [activeClipForDims, videoUrl]);

    // Handlers for video clip management
    const handleSelectVideoClip = useCallback((clipId: string | null) => {
        setSelectedVideoClipId(clipId);
        // Clear other selections when selecting video clip (mutual exclusivity)
        if (clipId) {
            setSelectedZoomFragmentId(null);
            setSelectedAudioTrackId(null);
            setSelectedElementId(null);
            setActiveTool("video");
        }
    }, [setActiveTool]);

    const handleUpdateVideoClip = useCallback((clipId: string, updates: Partial<VideoTrackClip>) => {
        setVideoClips(prev => {
            const newClips = prev.map(clip =>
                clip.id === clipId ? { ...clip, ...updates } : clip
            );
            if (updates.startTime !== undefined || updates.trimEnd !== undefined || updates.trimStart !== undefined) {
                const newDuration = calculateTotalDuration(newClips);
                setVideoDuration(newDuration);
                setTrimRange({ start: 0, end: newDuration });
            }
            return newClips;
        });
    }, []);

    const handleDeleteVideoClip = useCallback((clipId: string) => {
        setVideoClips(prev => {
            const newClips = prev.filter(clip => clip.id !== clipId);
            if (newClips.length > 0) {
                const newDuration = calculateTotalDuration(newClips);
                setVideoDuration(newDuration);
                setTrimRange({ start: 0, end: newDuration });

                if (activeClipIdRef.current === clipId) {
                    const firstClip = [...newClips].sort((a, b) => a.startTime - b.startTime)[0];
                    activeClipIdRef.current = firstClip.id;
                    activeClipDataRef.current = firstClip;
                    const url = videoUrlsRef.current.get(firstClip.libraryVideoId);
                    if (url && videoRef.current) {
                        videoRef.current.src = url;
                        videoRef.current.currentTime = firstClip.trimStart;
                    }
                    if (url) {
                        setVideoUrl(url);
                        setVideoId(firstClip.libraryVideoId);
                    }
                    setCurrentTime(firstClip.startTime);
                }
            } else {
                setVideoUrl(null);
                setVideoId(null);
                setVideoDuration(0);
                setTrimRange({ start: 0, end: 0 });
                activeClipIdRef.current = null;
                activeClipDataRef.current = null;
                if (videoRef.current) {
                    videoRef.current.removeAttribute('src');
                }
            }
            return newClips;
        });
        if (selectedVideoClipId === clipId) {
            setSelectedVideoClipId(null);
        }
    }, [selectedVideoClipId]);

    const handleSplitVideoClip = useCallback(() => {
        const clips = videoClipsRef.current;
        const clipAtPlayhead = getClipAtTime(clips, currentTime);
        if (!clipAtPlayhead) return;

        const result = splitClipAtTime(clipAtPlayhead, currentTime);
        if (!result) return;

        const { updatedClip, newClip } = result;

        setVideoClips(prev => {
            const next = prev.map(c => (c.id === updatedClip.id ? updatedClip : c));
            next.push(newClip);
            return next.sort((a, b) => a.startTime - b.startTime);
        });

        if (activeClipIdRef.current === updatedClip.id) {
            activeClipIdRef.current = newClip.id;
            activeClipDataRef.current = newClip;
        }

        setSelectedVideoClipId(newClip.id);
        setSelectedZoomFragmentId(null);
        setSelectedAudioTrackId(null);
        setSelectedElementId(null);
        setActiveTool("video");
    }, [currentTime, setActiveTool]);

    const activeClipForSplit = getClipAtTime(videoClipsRef.current, currentTime);
    const canSplitClip = !!activeClipForSplit && splitClipAtTime(activeClipForSplit, currentTime) !== null;

    const smartTrimCandidate = useMemo(() => {
        const selected = selectedVideoClipId
            ? videoClips.find((clip) => clip.id === selectedVideoClipId)
            : null;
        return selected ?? getClipAtTime(videoClips, currentTime) ?? videoClips[0] ?? null;
    }, [currentTime, selectedVideoClipId, videoClips]);

    const canSmartTrim = !!smartTrimCandidate &&
        (clipAudioStateRef.current.get(smartTrimCandidate.libraryVideoId) ?? videoHasAudioTrack);

    const handleOpenSmartTrim = useCallback(async () => {
        const clips = videoClipsRef.current;
        const selected = selectedVideoClipId
            ? clips.find((clip) => clip.id === selectedVideoClipId)
            : null;
        const clip = selected ?? getClipAtTime(clips, currentTime) ?? clips[0] ?? null;
        if (!clip) return;

        let blob = videoBlobsRef.current.get(clip.libraryVideoId) ?? null;
        const libraryVideo = await getLibraryVideo(clip.libraryVideoId);
        blob ??= libraryVideo?.blob ?? null;
        const hasAudio = libraryVideo?.originalHasAudio ??
            clipAudioStateRef.current.get(clip.libraryVideoId) ??
            videoHasAudioTrack;
        if (!blob || !hasAudio) return;

        videoBlobsRef.current.set(clip.libraryVideoId, blob);
        videoRef.current?.pause();
        setIsPlaying(false);
        syncAudioPlayback(currentTime, false);
        setSmartTrimTarget({ clip, blob });
    }, [currentTime, selectedVideoClipId, syncAudioPlayback, videoHasAudioTrack]);

    const handleApplySmartTrim = useCallback((keeps: TimeRange[], sourceCuts: TimeRange[]) => {
        const target = smartTrimTarget?.clip;
        if (!target || keeps.length === 0 || sourceCuts.length === 0) return;

        const originalDuration = target.trimEnd - target.trimStart;
        const replacements = buildSmartTrimClips(target, keeps, () => crypto.randomUUID());
        const replacementDuration = replacements.reduce(
            (total, clip) => total + clip.trimEnd - clip.trimStart,
            0
        );
        const removedDuration = originalDuration - replacementDuration;
        if (removedDuration <= 0 || replacements.length === 0) return;

        const targetEnd = target.startTime + originalDuration;
        const timelineCuts = sourceCuts.map((cut) => ({
            start: target.startTime + (cut.start - target.trimStart),
            end: target.startTime + (cut.end - target.trimStart),
        }));
        const updatedClips = videoClipsRef.current
            .flatMap((clip) => {
                if (clip.id === target.id) return replacements;
                if (clip.startTime >= targetEnd) {
                    return [{ ...clip, startTime: clip.startTime - removedDuration }];
                }
                return [clip];
            })
            .sort((a, b) => a.startTime - b.startTime);

        setVideoClips(updatedClips);
        const newDuration = calculateTotalDuration(updatedClips);
        setVideoDuration(newDuration);
        setTrimRange({ start: 0, end: newDuration });
        const remappedZoomFragments = zoomFragmentsRef.current.flatMap((fragment) => {
            const startTime = mapBoundaryThroughCuts(fragment.startTime, timelineCuts);
            const endTime = mapBoundaryThroughCuts(fragment.endTime, timelineCuts);
            if (endTime - startTime < 0.2) return [];
            return [{ ...fragment, startTime, endTime }];
        });
        setZoomFragments(remappedZoomFragments);
        if (selectedZoomFragmentId && !remappedZoomFragments.some((fragment) => fragment.id === selectedZoomFragmentId)) {
            setSelectedZoomFragmentId(null);
        }
        setCaptionCues((current) => current.flatMap((cue) => {
            const startTime = mapBoundaryThroughCuts(cue.startTime, timelineCuts);
            const endTime = mapBoundaryThroughCuts(cue.endTime, timelineCuts);
            if (endTime - startTime < 0.08) return [];
            return [{ ...cue, startTime, endTime }];
        }));
        setAudioTracks((current) => {
            const remapped = buildSmartTrimAudioTracks(current, timelineCuts, () => crypto.randomUUID());
            if (selectedAudioTrackId && !remapped.some((track) => track.id === selectedAudioTrackId)) {
                setSelectedAudioTrackId(null);
            }
            return remapped;
        });

        const firstReplacement = replacements[0];
        setSelectedVideoClipId(firstReplacement.id);
        activeClipIdRef.current = firstReplacement.id;
        activeClipDataRef.current = firstReplacement;
        setCurrentTime(firstReplacement.startTime);
        if (videoRef.current) videoRef.current.currentTime = firstReplacement.trimStart;
        setSmartTrimTarget(null);
    }, [selectedAudioTrackId, selectedZoomFragmentId, smartTrimTarget]);

    // Handler to remove video from track when deleted from library (cascade delete)
    const handleDeleteVideoFromLibrary = useCallback((libraryVideoId: string) => {
        setVideoClips(prev => {
            const newClips = prev.filter(clip => clip.libraryVideoId !== libraryVideoId);
            if (newClips.length > 0) {
                const newDuration = calculateTotalDuration(newClips);
                setVideoDuration(newDuration);
                setTrimRange({ start: 0, end: newDuration });

                const activeClip = prev.find(c => c.id === activeClipIdRef.current);
                if (activeClip && activeClip.libraryVideoId === libraryVideoId) {
                    const firstClip = [...newClips].sort((a, b) => a.startTime - b.startTime)[0];
                    activeClipIdRef.current = firstClip.id;
                    activeClipDataRef.current = firstClip;
                    const url = videoUrlsRef.current.get(firstClip.libraryVideoId);
                    if (url && videoRef.current) {
                        videoRef.current.src = url;
                        videoRef.current.currentTime = firstClip.trimStart;
                    }
                    if (url) {
                        setVideoUrl(url);
                        setVideoId(firstClip.libraryVideoId);
                    }
                    setCurrentTime(firstClip.startTime);
                }
            } else {
                setVideoUrl(null);
                setVideoId(null);
                setVideoDuration(0);
                setTrimRange({ start: 0, end: 0 });
                activeClipIdRef.current = null;
                activeClipDataRef.current = null;
                if (videoRef.current) {
                    videoRef.current.removeAttribute('src');
                    videoRef.current.load();
                }
                lastLoadedVideoIdRef.current = null;
                deleteRecordedVideo().catch(() => { });
                deleteUploadedVideo().catch(() => { });
            }
            return newClips;
        });
        // Clean up blob/URL refs
        if (videoBlobsRef.current.has(libraryVideoId)) {
            videoBlobsRef.current.delete(libraryVideoId);
        }
        if (videoUrlsRef.current.has(libraryVideoId)) {
            const url = videoUrlsRef.current.get(libraryVideoId);
            if (url) URL.revokeObjectURL(url);
            videoUrlsRef.current.delete(libraryVideoId);
        }
    }, []);

    // Handler for per-clip audio toggle from VideosMenu
    const handleVideoAudioToggle = useCallback((videoId: string, hasAudio: boolean) => {
        clipAudioStateRef.current.set(videoId, hasAudio);

        const activeClip = activeClipDataRef.current;
        if (activeClip && activeClip.libraryVideoId === videoId && videoRef.current) {
            videoRef.current.muted = muteOriginalAudioRef.current || !hasAudio;
        }
    }, []);

    // Handler to remove video from track (toggle) - removes clip only, not from library
    const handleRemoveVideoFromTrack = useCallback((libraryVideoId: string) => {
        setVideoClips(prev => {
            const newClips = prev.filter(clip => clip.libraryVideoId !== libraryVideoId);
            if (newClips.length > 0) {
                const newDuration = calculateTotalDuration(newClips);
                setVideoDuration(newDuration);
                setTrimRange({ start: 0, end: newDuration });
                const currentActiveId = activeClipIdRef.current;
                if (currentActiveId && !newClips.find(c => c.id === currentActiveId)) {
                    activeClipIdRef.current = newClips[0].id;
                }
            } else {
                setVideoUrl(null);
                setVideoId(null);
                setVideoDuration(0);
                setTrimRange({ start: 0, end: 0 });
                activeClipIdRef.current = null;
                activeClipDataRef.current = null;
            }
            return newClips;
        });
    }, []);

    const lastLoadedVideoIdRef = useRef<string | null>(null);

    // Load image from cache when in photo mode and create project if not exists
    useEffect(() => {
        if (!isPhotoMode) return;
        if (currentProject) return;
        if (isLoadingFromCacheRef.current) return;
        isLoadingFromCacheRef.current = true;

        const loadImage = async () => {
            try {
                const cachedImage = await getUploadedImage();
                if (cachedImage) {
                    await deleteUploadedImage();

                    const blob = cachedImage.blob;
                    const img = await createImageBitmap(blob);

                    const project = await createProject(
                        blob,
                        cachedImage.fileName || "Uploaded Image",
                        img.width,
                        img.height
                    );

                    if (project) {
                        setImageUrl(project.imageDataUrl);
                        setImageDimensions({ width: img.width, height: img.height });
                    }
                }
            } catch (error) {
                console.error("Error loading image from cache:", error);
            } finally {
                isLoadingFromCacheRef.current = false;
            }
        };

        loadImage();
    }, [isPhotoMode, currentProject, createProject]);

    useEffect(() => {
        if (isPhotoMode) return;
        const loadVideo = async () => {
            try {
                const [uploadedData, recordedData, cachedUpload] = await Promise.all([
                    loadUploadedVideo(),
                    loadVideoFromIndexedDB(),
                    getUploadedVideo(),
                ]);

                let videoToLoad: typeof uploadedData | typeof recordedData = null;
                let videoBlob: Blob | null = null;

                if (uploadedData && recordedData) {
                    videoToLoad = uploadedData.timestamp > recordedData.timestamp ? uploadedData : recordedData;
                    if (uploadedData.timestamp > recordedData.timestamp && cachedUpload) {
                        videoBlob = cachedUpload.blob;
                    } else if ('blob' in recordedData && recordedData.blob) {
                        videoBlob = recordedData.blob;
                    }
                } else if (uploadedData) {
                    videoToLoad = uploadedData;
                    if (cachedUpload) {
                        videoBlob = cachedUpload.blob;
                    }
                } else if (recordedData) {
                    videoToLoad = recordedData;
                    if ('blob' in recordedData && recordedData.blob) {
                        videoBlob = recordedData.blob;
                    }
                }

                if (videoToLoad) {
                    if (lastLoadedVideoIdRef.current !== videoToLoad.videoId && videoClipsRef.current.length === 0) {
                        lastLoadedVideoIdRef.current = videoToLoad.videoId;

                        setVideoUrl(videoToLoad.url);
                        setVideoId(videoToLoad.videoId);
                        if (videoRef.current) {
                            videoRef.current.src = videoToLoad.url;
                        }
                        setVideoDuration(videoToLoad.duration);
                        setTrimRange({ start: 0, end: videoToLoad.duration });
                        const automaticFragments = 'interactions' in videoToLoad && Array.isArray(videoToLoad.interactions)
                            ? generateAutomaticZoomFragments(videoToLoad.interactions, videoToLoad.duration)
                            : [];
                        setZoomFragments(
                            automaticFragments.length > 0
                                ? automaticFragments
                                : generateDefaultZoomFragments(videoToLoad.duration)
                        );

                        if ('aspectRatio' in videoToLoad) {
                            setAspectRatio(videoToLoad.aspectRatio || "auto");
                            if (videoToLoad.width && videoToLoad.height) {
                                setVideoDimensions({ width: videoToLoad.width, height: videoToLoad.height });
                            }
                        }

                        if (videoBlob && videoBlob.size > 0) {
                            setVideoBlob(videoBlob);

                            const recordedMimeType = 'mimeType' in videoToLoad
                                ? videoToLoad.mimeType
                                : videoBlob.type;
                            const recordedExtension = recordedMimeType?.includes("mp4")
                                ? "mp4"
                                : recordedMimeType?.includes("quicktime")
                                    ? "mov"
                                    : "webm";
                            const fileName = 'fileName' in videoToLoad
                                ? (videoToLoad.fileName as string)
                                : `Recording-${videoToLoad.videoId}.${recordedExtension}`;
                            const width = 'width' in videoToLoad ? (videoToLoad.width as number) : 1920;
                            const height = 'height' in videoToLoad ? (videoToLoad.height as number) : 1080;

                            try {
                                let libraryVideo = await findExistingVideo(fileName, videoBlob.size);

                                if (!libraryVideo) {
                                    libraryVideo = await addVideoToLibraryWithMetadata({
                                        blob: videoBlob,
                                        fileName,
                                        duration: videoToLoad.duration,
                                        width,
                                        height,
                                        cursorSamples: 'cursorSamples' in videoToLoad && Array.isArray(videoToLoad.cursorSamples)
                                            ? videoToLoad.cursorSamples as import("@/types/cursor.types").CursorSample[]
                                            : [],
                                        keystrokes: 'keystrokes' in videoToLoad && Array.isArray(videoToLoad.keystrokes)
                                            ? videoToLoad.keystrokes as import("@/types/keystroke.types").KeystrokeEvent[]
                                            : [],
                                    });
                                }

                                videoBlobsRef.current.set(libraryVideo.id, videoBlob);
                                videoUrlsRef.current.set(libraryVideo.id, videoToLoad.url);
                                const originalHasAudio = libraryVideo.originalHasAudio !== false;
                                clipAudioStateRef.current.set(libraryVideo.id, libraryVideo.hasAudio !== false);
                                setVideoHasAudioTrack(originalHasAudio);
                                if (!originalHasAudio) setMuteOriginalAudio(true);

                                const newClip: VideoTrackClip = {
                                    id: crypto.randomUUID(),
                                    libraryVideoId: libraryVideo.id,
                                    name: libraryVideo.fileName,
                                    startTime: 0,
                                    duration: libraryVideo.duration,
                                    trimStart: 0,
                                    trimEnd: libraryVideo.duration,
                                    thumbnailUrl: libraryVideo.thumbnailUrl,
                                    hasCamera: 'cameraUrl' in videoToLoad && !!videoToLoad.cameraUrl,
                                    width,
                                    height,
                                    cursorSamples: libraryVideo.cursorSamples,
                                    keystrokes: libraryVideo.keystrokes,
                                };

                                activeClipIdRef.current = newClip.id;
                                activeClipDataRef.current = newClip;

                                setVideoClips([newClip]);
                                setVideosLibraryRefresh(prev => prev + 1);
                            } catch (e) {
                                console.warn("Failed to add video to library:", e);
                            }
                        }


                        if ('cameraUrl' in videoToLoad && videoToLoad.cameraUrl) {
                            setCameraUrl(videoToLoad.cameraUrl);
                        } else {
                            setCameraUrl(null);
                        }
                        if ('cameraConfig' in videoToLoad && videoToLoad.cameraConfig) {
                            setCameraConfig(videoToLoad.cameraConfig);
                        } else {
                            setCameraConfig(null);
                        }

                        setTimeout(() => {
                            clearHistory();
                        }, 200);
                    }
                }

            } catch (error) {
                console.error("Error loading video:", error);
            }
        };

        loadVideo();

        // Re-check when page becomes visible (user navigates back or uploads new video)
        const handleVisibilityChange = () => {
            if (!document.hidden && !isPhotoMode) {
                loadVideo();
            }
        };

        document.addEventListener("visibilitychange", handleVisibilityChange);
        return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
    }, [loadUploadedVideo, clearHistory, isPhotoMode]);

    useEffect(() => {
        bgImagesGetAll()
            .then(entries => {
                setUploadedImages(entries.map(e => e.dataUrl));
                entries.forEach(e => bgImgUrlToIdRef.current.set(e.dataUrl, e.id));
            })
            .catch(err => console.error("Error loading bg images:", err));
    }, []);

    useEffect(() => {
        if (videoRef.current) {
            videoRef.current.muted = muteOriginalAudio;
        }
    }, [muteOriginalAudio]);

    // Keyboard shortcuts for undo/redo
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement;
            const isInputFocused = target.tagName === 'INPUT' ||
                target.tagName === 'TEXTAREA' ||
                target.isContentEditable;

            if (isInputFocused) return;

            if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
                e.preventDefault();
                if (canUndo) {
                    handleUndo();
                }
            }

            if (((e.ctrlKey || e.metaKey) && e.key === 'y') ||
                ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'z')) {
                e.preventDefault();
                if (canRedo) {
                    handleRedo();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleUndo, handleRedo, canUndo, canRedo]);

    // Keyboard listener for Ctrl+V image paste (photo mode only)
    useEffect(() => {
        if (!isPhotoMode) return;

        const handlePaste = async (e: ClipboardEvent) => {
            const items = e.clipboardData?.items;
            if (!items) return;

            for (const item of Array.from(items)) {
                if (item.type.startsWith('image/')) {
                    e.preventDefault();
                    const file = item.getAsFile();
                    if (file) {
                        handleImageUploadToCanvas(file);
                    }
                    break;
                }
            }
        };

        window.addEventListener('paste', handlePaste);
        return () => window.removeEventListener('paste', handlePaste);
    }, [isPhotoMode, handleImageUploadToCanvas]);

    const togglePlayPause = useCallback(() => {
        if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause();
                const clips = videoClipsRef.current;
                if (clips.length > 0 && activeClipDataRef.current) {
                    const activeClip = activeClipDataRef.current;
                    const offsetInClip = videoRef.current.currentTime - activeClip.trimStart;
                    const timelineTime = activeClip.startTime + offsetInClip;
                    setCurrentTime(timelineTime);
                    syncAudioPlayback(timelineTime, false);
                } else {
                    syncAudioPlayback(currentTime, false);
                }
            } else {
                const clips = videoClipsRef.current;
                let startTime = currentTime;

                if (trimRange.end > 0) {
                    if (startTime < trimRange.start || startTime >= trimRange.end) {
                        startTime = trimRange.start;
                        setCurrentTime(startTime);
                    }
                }

                if (clips.length > 0) {
                    const clipAtTime = findActiveClipAtTime(startTime);
                    if (clipAtTime) {
                        if (clipAtTime.id !== activeClipIdRef.current) {
                            const url = videoUrlsRef.current.get(clipAtTime.libraryVideoId);
                            if (url && videoRef.current) {
                                activeClipIdRef.current = clipAtTime.id;
                                activeClipDataRef.current = clipAtTime;
                                videoRef.current.src = url;

                                const clipTime = timelineToClipTime(startTime, clipAtTime);
                                const onCanPlay = () => {
                                    if (videoRef.current) {
                                        videoRef.current.playbackRate = globalSpeedRef.current;
                                        videoRef.current.currentTime = clipTime;
                                        const clipHasAudio = clipAudioStateRef.current.get(clipAtTime.libraryVideoId);
                                        videoRef.current.muted = muteOriginalAudioRef.current || clipHasAudio === false;
                                        videoRef.current.play().catch(() => { });
                                        syncAudioPlayback(startTime, true);
                                    }
                                    videoRef.current?.removeEventListener('canplay', onCanPlay);
                                };
                                videoRef.current.addEventListener('canplay', onCanPlay);
                                setIsPlaying(true);
                                return;
                            }
                        } else {
                            activeClipIdRef.current = clipAtTime.id;
                            activeClipDataRef.current = clipAtTime;
                            const clipTime = timelineToClipTime(startTime, clipAtTime);
                            videoRef.current.currentTime = clipTime;
                        }
                    } else if (clips.length === 1) {
                        const clip = clips[0];
                        activeClipIdRef.current = clip.id;
                        activeClipDataRef.current = clip;
                        videoRef.current.currentTime = clip.trimStart;
                        setCurrentTime(clip.startTime);
                    }
                } else {
                    videoRef.current.currentTime = startTime;
                }

                const playPromise = videoRef.current.play();
                if (playPromise !== undefined) {
                    playPromise.catch(error => {
                        if (error.name !== 'AbortError') {
                            console.warn('Play interrupted:', error);
                        }
                    });
                }
                syncAudioPlayback(startTime, true);
            }
            setIsPlaying(!isPlaying);
        }
    }, [isPlaying, currentTime, trimRange.start, trimRange.end, syncAudioPlayback, findActiveClipAtTime, timelineToClipTime]);

    const updateTimeSmoothRef = useRef<() => void>(() => { });

    useEffect(() => {
        updateTimeSmoothRef.current = () => {
            if (justEndedRef.current) return;
            if (isSwitchingClipRef.current) {
                if (isPlaying && !isDraggingPlayhead) {
                    animationFrameRef.current = requestAnimationFrame(updateTimeSmoothRef.current);
                }
                return;
            }

            if (videoRef.current && !isDraggingPlayhead) {
                const clips = videoClipsRef.current;

                if (clips.length > 0) {
                    const currentVideoTime = videoRef.current.currentTime;

                    let activeClip: VideoTrackClip | null = null;

                    if (activeClipDataRef.current && activeClipDataRef.current.id === activeClipIdRef.current) {
                        activeClip = activeClipDataRef.current;
                    } else {
                        const foundByIdActiveClip = clips.find(c => c.id === activeClipIdRef.current);

                        if (foundByIdActiveClip) {
                            activeClip = foundByIdActiveClip;
                        } else if (clips.length === 1) {
                            activeClip = clips[0];
                        } else {
                            activeClip = clips[0];
                        }
                    }

                    if (!activeClip) {
                        if (isPlaying && !isDraggingPlayhead) {
                            animationFrameRef.current = requestAnimationFrame(updateTimeSmoothRef.current);
                        }
                        return;
                    }

                    if (!isSwitchingClipRef.current && activeClipIdRef.current !== activeClip.id) {
                        activeClipIdRef.current = activeClip.id;
                        activeClipDataRef.current = activeClip;
                    }

                    if (clipSwitchTimeRef.current !== null) {
                        setCurrentTime(clipSwitchTimeRef.current);
                        if (isPlaying && !isDraggingPlayhead) {
                            animationFrameRef.current = requestAnimationFrame(updateTimeSmoothRef.current);
                        }
                        return;
                    }

                    if (activeClip) {
                        const offsetInClip = currentVideoTime - activeClip.trimStart;
                        const timelineTime = activeClip.startTime + offsetInClip;
                        const clipDuration = activeClip.trimEnd - activeClip.trimStart;
                        const clipEndOnTimeline = activeClip.startTime + clipDuration;

                        const reachedEndByTime = currentVideoTime >= activeClip.trimEnd;
                        const reachedEndByTimeline = timelineTime >= clipEndOnTimeline;

                        if (reachedEndByTime || reachedEndByTimeline) {
                            const sortedClips = [...clips].sort((a, b) => a.startTime - b.startTime);
                            const currentIndex = sortedClips.findIndex(c => c.id === activeClip!.id);
                            const nextClip = sortedClips[currentIndex + 1];

                            if (nextClip) {
                                const nextUrl = videoUrlsRef.current.get(nextClip.libraryVideoId);
                            if (nextUrl && videoRef.current) {
                                    const nextClipSnapshot = { ...nextClip };

                                    activeClipIdRef.current = nextClipSnapshot.id;
                                    activeClipDataRef.current = nextClipSnapshot;
                                    clipSwitchTimeRef.current = nextClipSnapshot.startTime;
                                    isSwitchingClipRef.current = true;

                                    const currentVideo = videoRef.current;
                                    currentVideo.pause();
                                    currentVideo.src = nextUrl;

                                    const startPlayback = () => {
                                        clipSwitchTimeRef.current = null;
                                        isSwitchingClipRef.current = false;
                                        justEndedRef.current = false;
                                        currentVideo.playbackRate = globalSpeedRef.current;
                                        const nextClipHasAudio = clipAudioStateRef.current.get(nextClipSnapshot.libraryVideoId);
                                        currentVideo.muted = muteOriginalAudioRef.current || nextClipHasAudio === false;
                                        currentVideo.play().catch(e => {
                                            if (e.name !== 'AbortError') console.warn('Play interrupted:', e);
                                        });
                                        setIsPlaying(true);
                                        animationFrameRef.current = requestAnimationFrame(updateTimeSmoothRef.current);
                                    };

                                    const onCanPlay = () => {
                                        if (currentVideo) {
                                            const targetTime = nextClipSnapshot.trimStart;
                                            if (targetTime < 0.01) {
                                                currentVideo.currentTime = 0;
                                                startPlayback();
                                            } else {
                                                const onSeeked = () => {
                                                    startPlayback();
                                                    currentVideo.removeEventListener('seeked', onSeeked);
                                                };
                                                currentVideo.addEventListener('seeked', onSeeked);
                                                currentVideo.currentTime = targetTime;
                                            }
                                        }
                                        currentVideo?.removeEventListener('canplay', onCanPlay);
                                    };
                                    currentVideo.addEventListener('canplay', onCanPlay);

                                    setCurrentTime(nextClipSnapshot.startTime);
                                    animationFrameRef.current = requestAnimationFrame(updateTimeSmoothRef.current);
                                    return;
                                }
                            } else {
                                videoRef.current.pause();
                                syncAudioPlayback(clipEndOnTimeline, false);
                                setIsPlaying(false);
                                justEndedRef.current = true;
                                setCurrentTime(clipEndOnTimeline);
                                setTimeout(() => { justEndedRef.current = false; }, 300);
                                return;
                            }
                        }

                        if (trimRange.end > 0 && timelineTime >= trimRange.end) {
                            videoRef.current.pause();
                            syncAudioPlayback(timelineTime, false);
                            setIsPlaying(false);
                            justEndedRef.current = true;
                            setCurrentTime(trimRange.end);
                            setTimeout(() => { justEndedRef.current = false; }, 300);
                            return;
                        }

                        setCurrentTimeThrottled(timelineTime);
                        syncAudioPlayback(timelineTime, true);
                    }
                } else {
                    const currentVideoTime = videoRef.current.currentTime;

                    if (trimRange.end > 0 && currentVideoTime >= trimRange.end) {
                        videoRef.current.pause();
                        syncAudioPlayback(currentVideoTime, false);
                        setIsPlaying(false);
                        justEndedRef.current = true;
                        setCurrentTime(trimRange.end);
                        setTimeout(() => { justEndedRef.current = false; }, 300);
                        return;
                    }

                    setCurrentTimeThrottled(currentVideoTime);
                    syncAudioPlayback(currentVideoTime, true);
                }
            }
            if (isPlaying && !isDraggingPlayhead) {
                animationFrameRef.current = requestAnimationFrame(updateTimeSmoothRef.current);
            }
        };
    }, [isPlaying, isDraggingPlayhead, trimRange.end, syncAudioPlayback, setCurrentTimeThrottled]);

    // Start/stop animation frame loop based on playing state
    useEffect(() => {
        if (isPlaying && !isDraggingPlayhead) {
            animationFrameRef.current = requestAnimationFrame(updateTimeSmoothRef.current);
        } else {
            if (animationFrameRef.current) {
                cancelAnimationFrame(animationFrameRef.current);
                animationFrameRef.current = null;
            }
        }

        return () => {
            if (animationFrameRef.current) {
                cancelAnimationFrame(animationFrameRef.current);
            }
        };
    }, [isPlaying, isDraggingPlayhead]);

    const handleTimeUpdate = useCallback(() => {
        if (videoRef.current && !isPlaying && !justEndedRef.current && !isSeekingToClipRef.current) {
            const clips = videoClipsRef.current;
            if (clips.length > 0 && activeClipDataRef.current) {
                const activeClip = activeClipDataRef.current;
                const offsetInClip = videoRef.current.currentTime - activeClip.trimStart;
                const timelineTime = activeClip.startTime + offsetInClip;
                setCurrentTime(timelineTime);
            } else {
                setCurrentTime(videoRef.current.currentTime);
            }
        }
    }, [isPlaying]);

    const handlePlayheadDragStart = useCallback(() => {
        setIsDraggingPlayhead(true);
        // Pause video during scrubbing for smoother experience
        if (videoRef.current && !videoRef.current.paused) {
            wasPlayingBeforeDragRef.current = true;
            videoRef.current.pause();
        } else {
            wasPlayingBeforeDragRef.current = false;
        }
    }, []);

    const handlePlayheadDragEnd = useCallback(() => {
        setIsDraggingPlayhead(false);

        // Always read from ref — scrubTime state may still be stale at this point
        const finalTime = scrubTimeRef.current;

        // Set playhead position immediately (prevents visual jump)
        setCurrentTime(finalTime);

        if (videoRef.current) {
            const clips = videoClipsRef.current;

            if (clips.length > 0) {
                const clipAtTime = findActiveClipAtTime(finalTime);

                if (clipAtTime) {
                    const clipTime = timelineToClipTime(finalTime, clipAtTime);

                    if (clipAtTime.id !== activeClipIdRef.current) {
                        const url = videoUrlsRef.current.get(clipAtTime.libraryVideoId);
                        const isSameSource = !!url && videoRef.current.src === url;
                        activeClipIdRef.current = clipAtTime.id;
                        activeClipDataRef.current = clipAtTime;

                        if (url && !isSameSource) {
                            activeClipIdRef.current = clipAtTime.id;
                            activeClipDataRef.current = clipAtTime;
                            isSeekingToClipRef.current = true;
                            const currentVideo = videoRef.current;
                            currentVideo.src = url;

                            const shouldPlay = wasPlayingBeforeDragRef.current;
                            const onCanPlay = () => {
                                if (currentVideo) {
                                    currentVideo.playbackRate = globalSpeedRef.current;
                                    currentVideo.currentTime = clipTime;
                                    const clipHasAudio = clipAudioStateRef.current.get(clipAtTime.libraryVideoId);
                                    currentVideo.muted = muteOriginalAudioRef.current || clipHasAudio === false;
                                    isSeekingToClipRef.current = false;
                                    if (shouldPlay) {
                                        currentVideo.play().catch(e => {
                                            if (e.name !== 'AbortError') console.warn('Play interrupted:', e);
                                        });
                                        setIsPlaying(true);
                                        syncAudioPlayback(finalTime, true);
                                    } else {
                                        syncAudioPlayback(finalTime, false);
                                    }
                                }
                                currentVideo?.removeEventListener('canplay', onCanPlay);
                            };
                            currentVideo.addEventListener('canplay', onCanPlay);
                            return;
                        }
                    } else {
                        videoRef.current.currentTime = clipTime;
                    }
                }
            } else {
                videoRef.current.currentTime = finalTime;
            }
        }

        if (wasPlayingBeforeDragRef.current && videoRef.current) {
            const playPromise = videoRef.current.play();
            if (playPromise !== undefined) {
                playPromise.catch(error => {
                    if (error.name !== 'AbortError') {
                        console.warn('Play interrupted:', error);
                    }
                });
            }
            setIsPlaying(true);
            syncAudioPlayback(finalTime, true);
        } else {
            syncAudioPlayback(finalTime, false);
        }
    }, [syncAudioPlayback, findActiveClipAtTime, timelineToClipTime]);

    const handleZoomChange = useCallback((zoom: number) => {
        setTimelineZoom(zoom);
    }, []);

    const handleLoadedMetadata = useCallback(() => {
        if (videoRef.current) {
            videoRef.current.playbackRate = globalSpeedRef.current;

            if (isExportingRef.current) return;

            const duration = videoRef.current.duration;
            const currentClips = videoClipsRef.current;
            const isMultiClip = currentClips.length > 1;

            if (isFinite(duration) && duration > 0 && !isMultiClip) {
                setVideoDuration(duration);
                setTrimRange(prev => prev.end === 0 ? { start: 0, end: duration } : prev);
            }

            const vw = videoRef.current.videoWidth;
            const vh = videoRef.current.videoHeight;
            if (vw > 0 && vh > 0 && !isMultiClip) {
                setVideoDimensions({ width: vw, height: vh });
            }
        }
    }, []);

    const skipBackward = useCallback(() => {
        if (videoRef.current) {
            const newTime = Math.max(trimRange.start, videoRef.current.currentTime - 5);
            videoRef.current.currentTime = newTime;
            setCurrentTime(newTime);
            syncAudioPlayback(newTime, isPlaying);
        }
    }, [trimRange.start, isPlaying, syncAudioPlayback]);

    const skipForward = useCallback(() => {
        if (videoRef.current) {
            const newTime = Math.min(trimRange.end, videoRef.current.currentTime + 5);
            videoRef.current.currentTime = newTime;
            setCurrentTime(newTime);
            syncAudioPlayback(newTime, isPlaying);

            if (newTime >= trimRange.end) {
                videoRef.current.pause();
                setIsPlaying(false);
                syncAudioPlayback(newTime, false);
            }
        }
    }, [trimRange.end, isPlaying, syncAudioPlayback]);

    const handleSeek = useCallback((time: number) => {
        scrubTimeRef.current = time;
        setScrubTime(time);
        setCurrentTime(time);

        if (videoRef.current && !isDraggingPlayhead) {
            const clips = videoClipsRef.current;

            if (clips.length > 0) {
                const clipAtTime = findActiveClipAtTime(time);

                if (clipAtTime) {
                    const clipTime = timelineToClipTime(time, clipAtTime);
                    const currentUrl = videoRef.current.src;
                    const targetUrl = videoUrlsRef.current.get(clipAtTime.libraryVideoId);
                    const isDifferentSource = !!targetUrl && currentUrl !== targetUrl;

                    if (clipAtTime.id !== activeClipIdRef.current) {
                        activeClipIdRef.current = clipAtTime.id;
                        activeClipDataRef.current = clipAtTime;
                    }

                    if (isDifferentSource && targetUrl) {
                        const wasPlaying = isPlaying;

                        if (videoRef.current && !videoRef.current.paused) {
                            videoRef.current.pause();
                        }
                        if (animationFrameRef.current) {
                            cancelAnimationFrame(animationFrameRef.current);
                            animationFrameRef.current = null;
                        }

                        activeClipIdRef.current = clipAtTime.id;
                        activeClipDataRef.current = clipAtTime;
                        isSeekingToClipRef.current = true;
                        isSwitchingClipRef.current = true;

                        const currentVideo = videoRef.current;
                        currentVideo.src = targetUrl;

                        const onCanPlay = () => {
                            if (currentVideo) {
                                currentVideo.playbackRate = globalSpeedRef.current;
                                currentVideo.currentTime = clipTime;
                                const clipHasAudio = clipAudioStateRef.current.get(clipAtTime.libraryVideoId);
                                currentVideo.muted = muteOriginalAudioRef.current || clipHasAudio === false;
                                isSeekingToClipRef.current = false;
                                isSwitchingClipRef.current = false;
                                clipSwitchTimeRef.current = null;

                                if (wasPlaying) {
                                    currentVideo.play().catch(e => {
                                        if (e.name !== 'AbortError') console.warn('Play interrupted:', e);
                                    });
                                    animationFrameRef.current = requestAnimationFrame(updateTimeSmoothRef.current);
                                }
                            }
                            currentVideo?.removeEventListener('canplay', onCanPlay);
                        };
                        currentVideo.addEventListener('canplay', onCanPlay);
                        syncAudioPlayback(time, false);
                        return;
                    } else {
                        if ('fastSeek' in videoRef.current && typeof videoRef.current.fastSeek === 'function') {
                            videoRef.current.fastSeek(clipTime);
                        } else {
                            videoRef.current.currentTime = clipTime;
                        }
                    }
                }
            } else {
                if ('fastSeek' in videoRef.current && typeof videoRef.current.fastSeek === 'function') {
                    videoRef.current.fastSeek(time);
                } else {
                    videoRef.current.currentTime = time;
                }
            }
            syncAudioPlayback(time, isPlaying);
        }
    }, [isDraggingPlayhead, isPlaying, syncAudioPlayback, findActiveClipAtTime, timelineToClipTime]);

    // Handler for background image upload (for ControlPanel)
    const handleImageUpload = useCallback(async (file: File) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const dataUrl = e.target?.result as string;
            if (dataUrl) {
                const id = crypto.randomUUID();
                bgImgUrlToIdRef.current.set(dataUrl, id);
                bgImagesSave({ id, dataUrl, uploadedAt: Date.now() })
                    .catch(err => console.error("Error saving bg image:", err));
                setUploadedImages(prev => [dataUrl, ...prev]);
                setSelectedImageUrl(dataUrl);
            }
        };
        reader.readAsDataURL(file);
    }, []);

    const handleImageSelect = (url: string) => {
        if (backgroundTab === "wallpaper") {
            setUnsplashBgUrl(url);
        } else {
            setSelectedImageUrl(url);
        }
    };

    const handleWallpaperSelect = (index: number) => {
        setSelectedWallpaper(index);
        setUnsplashBgUrl("");
    };

    const handleImageRemove = (url: string) => {
        const id = bgImgUrlToIdRef.current.get(url);
        if (id) {
            bgImagesDelete(id).catch(err => console.error("Error deleting bg image:", err));
            bgImgUrlToIdRef.current.delete(url);
        }
        setUploadedImages(prev => prev.filter(img => img !== url));
        if (selectedImageUrl === url) setSelectedImageUrl("");
    };

    // Background tab change handler
    const handleBackgroundTabChange = (tab: BackgroundTab) => {
        setBackgroundTab(tab);
    };

    // Handler para cambio de color/gradiente
    const handleBackgroundColorChange = (config: BackgroundColorConfig) => {
        setBackgroundColorConfig(config);
    };

    // Zoom fragment handlers
    const handleSelectZoomFragment = useCallback((fragmentId: string | null) => {
        setSelectedZoomFragmentId(fragmentId);
        if (fragmentId) {
            setSelectedAudioTrackId(null);
            setSelectedVideoClipId(null);
            setSelectedElementId(null);
        }
    }, []);

    const handleActivateZoomTool = useCallback(() => {
        setActiveTool("zoom");
    }, [setActiveTool]);

    // Default duration for new zoom fragments
    const DEFAULT_ZOOM_FRAGMENT_DURATION = 2;

    const handleAddZoomFragment = useCallback((hintTime: number) => {
        const validPosition = findValidFragmentPosition(
            hintTime,
            DEFAULT_ZOOM_FRAGMENT_DURATION,
            zoomFragmentsRef.current,
            videoDuration
        );
        if (!validPosition) return;

        const newFragment = createZoomFragment(validPosition.startTime, validPosition.endTime);
        setZoomFragments(prev => [...prev, newFragment].sort((a, b) => a.startTime - b.startTime));
        setSelectedZoomFragmentId(newFragment.id);
        setActiveTool("zoom");
    }, [videoDuration, setActiveTool]);

    const handleAddZoomFragmentAtRange = useCallback((startTime: number, endTime: number) => {
        if (!canAddFragmentAt(startTime, endTime, zoomFragmentsRef.current)) return;

        const newFragment = createZoomFragment(startTime, endTime);
        setZoomFragments(prev => [...prev, newFragment].sort((a, b) => a.startTime - b.startTime));
        setSelectedZoomFragmentId(newFragment.id);
        setActiveTool("zoom");
    }, [setActiveTool]);

    const handleUpdateZoomFragment = useCallback((fragmentId: string, updates: Partial<ZoomFragment>) => {
        setZoomFragments(prev => prev.map(f =>
            f.id === fragmentId ? { ...f, ...updates } : f
        ).sort((a, b) => a.startTime - b.startTime));
    }, []);

    const handleDeleteZoomFragment = useCallback((fragmentId: string) => {
        setZoomFragments(prev => prev.filter(f => f.id !== fragmentId));
        if (selectedZoomFragmentId === fragmentId) {
            setSelectedZoomFragmentId(null);
        }
    }, [selectedZoomFragmentId]);

    // Get currently selected zoom fragment - memoized
    const selectedZoomFragment = useMemo(() =>
        zoomFragments.find(f => f.id === selectedZoomFragmentId) || null,
        [zoomFragments, selectedZoomFragmentId]
    );

    // Calcular el CSS del background actual - memoized
    const backgroundColorCss = useMemo((): string | undefined => {
        if (backgroundTab === "color" && backgroundColorConfig) {
            if (backgroundColorConfig.type === "solid") {
                return backgroundColorConfig.config.color;
            } else {
                return gradientToCss(backgroundColorConfig.config);
            }
        }
        return undefined;
    }, [backgroundTab, backgroundColorConfig]);

    // Fullscreen toggle handler
    const toggleFullscreen = useCallback(async () => {
        if (!editorAreaRef.current) return;

        try {
            if (!document.fullscreenElement) {
                await editorAreaRef.current.requestFullscreen();
                setIsFullscreen(true);
            } else {
                await document.exitFullscreen();
                setIsFullscreen(false);
            }
        } catch (error) {
            console.error("Error toggling fullscreen:", error);
        }
    }, []);

    useEffect(() => {
        const handleFullscreenChange = () => {
            setIsFullscreen(!!document.fullscreenElement);
        };

        document.addEventListener("fullscreenchange", handleFullscreenChange);
        return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
    }, []);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
                return;
            }
            // Also skip if inside a contenteditable element
            if ((e.target as HTMLElement)?.isContentEditable) return;

            // T key — Figma-style text tool: activate crosshair cursor to place text on canvas
            if (e.key === 't' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                setTextToolActive(true);
                return;
            }

            if ((e.ctrlKey || e.metaKey) && e.key === 'c' && selectedElementId) {
                e.preventDefault();
                copySelectedElement();
                return;
            }

            if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
                if (isPhotoMode && !copiedElement) {
                    return;
                }
                e.preventDefault();
                pasteElement();
                return;
            }

            if ((e.key === "Delete" || e.key === "Backspace") && selectedElementId) {
                e.preventDefault();
                deleteCanvasElement(selectedElementId);
                return;
            }

            if ((e.key === "Delete" || e.key === "Backspace") && selectedVideoClipId) {
                e.preventDefault();
                handleDeleteVideoClip(selectedVideoClipId);
                return;
            }

            if ((e.key === "Delete" || e.key === "Backspace") && selectedAudioTrackId) {
                e.preventDefault();
                handleDeleteAudioTrack(selectedAudioTrackId);
                setSelectedAudioTrackId(null);
                return;
            }

            if ((e.key === "Delete" || e.key === "Backspace") && selectedZoomFragmentId) {
                e.preventDefault();
                handleDeleteZoomFragment(selectedZoomFragmentId);
            }

            if (e.key === "Escape") {
                e.preventDefault();
                if (textToolActive) {
                    setTextToolActive(false);
                    return;
                }
                if (selectedElementId) {
                    setSelectedElementId(null);
                } else if (selectedVideoClipId) {
                    setSelectedVideoClipId(null);
                } else if (selectedAudioTrackId) {
                    setSelectedAudioTrackId(null);
                } else if (selectedZoomFragmentId) {
                    setSelectedZoomFragmentId(null);
                }
            }

        };

        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [selectedElementId, selectedZoomFragmentId, selectedAudioTrackId, selectedVideoClipId, deleteCanvasElement, handleDeleteZoomFragment, handleDeleteAudioTrack, handleDeleteVideoClip, copySelectedElement, pasteElement, isPhotoMode, copiedElement, textToolActive]);

    const wasMobileRef = useRef<boolean | null>(null);

    useEffect(() => {
        const checkMobile = () => {
            const isMobile = window.innerWidth < 768;
            if (wasMobileRef.current === null) {
                wasMobileRef.current = isMobile;
                if (isMobile) setIsControlPanelOpen(false);
                return;
            }
            if (isMobile !== wasMobileRef.current) {
                wasMobileRef.current = isMobile;
                setIsControlPanelOpen(!isMobile);
            }
        };
        checkMobile();
        window.addEventListener("resize", checkMobile);
        return () => window.removeEventListener("resize", checkMobile);
    }, []);

    const handleAspectRatioChange = useCallback((ratio: AspectRatio) => {
        setAspectRatio(ratio);
    }, []);

    const handleCustomDimensionsChange = useCallback((dimensions: { width: number; height: number }) => {
        setCustomDimensions(dimensions);
    }, []);

    const handleOpenCropper = useCallback(() => {
        setIsCropperOpen(true);
    }, []);

    const handleCloseCropper = useCallback(() => {
        setIsCropperOpen(false);
    }, []);

    const handleCropApply = useCallback((crop: CropArea) => {
        setCropArea(crop);
    }, []);

    const handleVideoEnded = useCallback(() => {
        const clips = videoClipsRef.current;
        if (clips.length > 1) {
            const sortedClips = [...clips].sort((a, b) => a.startTime - b.startTime);
            const currentIndex = sortedClips.findIndex(c => c.id === activeClipIdRef.current);
            if (currentIndex >= 0 && currentIndex < sortedClips.length - 1) {
                return;
            }
        }
        setIsPlaying(false);
        justEndedRef.current = true;
        const endTime = trimRange.end > 0 ? trimRange.end : videoDuration;
        setCurrentTime(endTime);
        setTimeout(() => { justEndedRef.current = false; }, 300);
    }, [trimRange.end, videoDuration]);

    const layersPanelToolbar = useMemo(() => (
        <EditorTopBar
            onExport={handleExport}
            exportProgress={exportProgress}
            hasTransparentBackground={selectedWallpaper === -1}
            onUndo={handleUndo}
            onRedo={handleRedo}
            canUndo={canUndo}
            canRedo={canRedo}
            editorMode={editorMode}
            onImageExport={handleImageExport}
            imageExportProgress={imageExportProgress}
            canvasWidth={customAspectRatio?.width || 1920}
            canvasHeight={customAspectRatio?.height || 1080}
            onPresetCreate={handlePresetCreate}
            onPresetApply={handlePresetApply}
            canPublishShare={Boolean(videoBlob && videoDuration > 0)}
            onPublishShare={handlePublishShare}
        />
    ), [
        handleExport, exportProgress, selectedWallpaper, handleUndo, handleRedo,
        canUndo, canRedo, editorMode, handleImageExport, imageExportProgress,
        customAspectRatio?.width, customAspectRatio?.height, handlePresetCreate, handlePresetApply,
        videoBlob, videoDuration, handlePublishShare,
    ]);

    // Only show camera if the active clip has camera support
    const activeClip = findActiveClipAtTime(currentTime);
    const shouldShowCamera = activeClip?.hasCamera === true;
    const effectiveCameraUrl = shouldShowCamera ? cameraUrl : null;
    const cursorTrackAvailable = videoClips.some((clip) => (clip.cursorSamples?.length ?? 0) > 0);
    const keystrokeTrackAvailable = videoClips.some((clip) => (clip.keystrokes?.length ?? 0) > 0);

    return (
        <div className="recorder-shell flex flex-col h-screen w-full bg-[#eef1f5] text-slate-700 font-sans overflow-hidden select-none">
            <div className="flex flex-1 overflow-hidden">
                <div className="hidden lg:flex">
                    <ToolsSidebar
                        activeTool={activeTool}
                        onToolChange={setActiveTool}
                        onVideoUpload={handleVideoUpload}
                        isUploading={isUploading}
                        isCursorEnabled={cursorTrackAvailable || keystrokeTrackAvailable}
                        selectedZoomFragmentId={selectedZoomFragmentId}
                        selectedAudioTrackId={selectedAudioTrackId}
                        selectedVideoClipId={selectedVideoClipId}
                        selectedElementId={selectedElementId}
                        newVideosCount={newVideosCount}
                        editorMode={editorMode}
                        onImageUpload={handleImageUploadToCanvas}
                        onScreenCapture={handleScreenCapture}
                        isCapturing={isCapturing}
                    />
                </div>

                <div className="hidden lg:block">
                    <AnimatePresence mode="wait">
                        {isControlPanelOpen && (
                            <motion.div
                                key="control-panel"
                                initial={{ x: -320, opacity: 0 }}
                                animate={{ x: 0, opacity: 1 }}
                                exit={{ x: -320, opacity: 0 }}
                                transition={{ duration: 0.3, ease: "easeInOut" }}
                            >
                                <Suspense fallback={
                                    <div className="w-[320px] h-screen bg-white/90 border-r border-black/[0.07] flex items-center justify-center">
                                        <LoadingSpinner message="Cargando panel..." />
                                    </div>
                                }>
                                    <ControlPanel
                                        activeTool={activeTool}
                                        backgroundTab={backgroundTab}
                                        onVideoAudioToggle={handleVideoAudioToggle}
                                        onBackgroundTabChange={handleBackgroundTabChange}
                                        selectedWallpaper={selectedWallpaper}
                                        onWallpaperSelect={handleWallpaperSelect}
                                        backgroundBlur={backgroundBlur}
                                        onBackgroundBlurChange={setBackgroundBlur}
                                        padding={padding}
                                        onPaddingChange={setPadding}
                                        roundedCorners={roundedCorners}
                                        onRoundedCornersChange={handleRoundedCornersChange}
                                        shadows={shadows}
                                        onShadowsChange={setShadows}
                                        uploadedImages={uploadedImages}
                                        selectedImageUrl={selectedImageUrl}
                                        onImageUpload={handleImageUpload}
                                        onImageSelect={handleImageSelect}
                                        onImageRemove={handleImageRemove}
                                        backgroundColorConfig={backgroundColorConfig}
                                        backgroundColorCss={backgroundColorCss}
                                        onBackgroundColorChange={handleBackgroundColorChange}
                                        onTogglePanel={() => setIsControlPanelOpen(!isControlPanelOpen)}
                                        isOpen={isControlPanelOpen}
                                        zoomFragments={zoomFragments}
                                        selectedZoomFragment={selectedZoomFragment}
                                        onSelectZoomFragment={handleSelectZoomFragment}
                                        onAddZoomFragment={() => handleAddZoomFragment(currentTime)}
                                        onUpdateZoomFragment={handleUpdateZoomFragment}
                                        onDeleteZoomFragment={handleDeleteZoomFragment}
                                        videoUrl={videoUrl}
                                        videoThumbnail={selectedZoomFragment ? getThumbnailForTime(selectedZoomFragment.startTime)?.dataUrl ?? null : null}
                                        currentTime={currentTime}
                                        getThumbnailForTime={getThumbnailForTime}
                                        videoDimensions={videoDimensions}
                                        mockupId={mockupId}
                                        mockupConfig={mockupConfig}
                                        onMockupChange={handleMockupChange}
                                        onMockupConfigChange={handleMockupConfigChange}
                                        initialMockupMenuPage={initialMockupMenuPage}
                                        mockupMenuNavigationToken={mockupMenuNavigationToken}
                                        onAddCanvasElement={addCanvasElement}
                                        selectedCanvasElement={selectedCanvasElement}
                                        onUpdateCanvasElement={updateCanvasElement}
                                        onDeleteCanvasElement={deleteCanvasElement}
                                        onBringToFront={bringToFront}
                                        onSendToBack={sendToBack}
                                        uploadedAudios={uploadedAudios}
                                        audioTracks={audioTracks}
                                        muteOriginalAudio={muteOriginalAudio}
                                        masterVolume={masterVolume}
                                        onAudioUpload={handleAudioUpload}
                                        onAudioDelete={handleAudioDelete}
                                        onAddAudioTrack={handleAddAudioTrack}
                                        onUpdateAudioTrack={handleUpdateAudioTrack}
                                        onDeleteAudioTrack={handleDeleteAudioTrack}
                                        onToggleMuteOriginalAudio={handleToggleMuteOriginalAudio}
                                        onMasterVolumeChange={handleMasterVolumeChange}
                                        audioEnhancement={audioEnhancement}
                                        onAudioEnhancementChange={handleAudioEnhancementChange}
                                        videoDuration={videoDuration}
                                        onAddVideoToTrack={handleAddVideoToTrack}
                                        onRemoveVideoFromTrack={handleRemoveVideoFromTrack}
                                        onVideoUploadToLibrary={handleVideoUploadToLibrary}
                                        onAddTitleClip={handleAddTitleClip}
                                        onAddTitleOverlay={handleAddTitleOverlay}
                                        titleExportWidth={videoDimensions?.width}
                                        titleExportHeight={videoDimensions?.height}
                                        onVideoDeleteFromTrack={handleDeleteVideoFromLibrary}
                                        videosInTrackIds={videosInTrackIds}
                                        videosLibraryRefresh={videosLibraryRefresh}
                                        isVideoUploading={isUploading}
                                        cameraUrl={cameraUrl}
                                        cameraConfig={cameraConfig}
                                        onCameraConfigChange={handleCameraConfigChange}
                                        cursorTrackAvailable={cursorTrackAvailable}
                                        cursorConfig={cursorConfig}
                                        onCursorConfigChange={handleCursorConfigChange}
                                        keystrokeTrackAvailable={keystrokeTrackAvailable}
                                        keystrokeConfig={keystrokeConfig}
                                        onKeystrokeConfigChange={handleKeystrokeConfigChange}
                                        captionCues={captionCues}
                                        captionConfig={captionConfig}
                                        onCaptionImport={handleCaptionImport}
                                        onCaptionTranscribe={handleCaptionTranscribe}
                                        onCaptionAdd={handleCaptionAdd}
                                        onCaptionUpdate={handleCaptionUpdate}
                                        onCaptionDelete={handleCaptionDelete}
                                        onCaptionConfigChange={handleCaptionConfigChange}
                                        imageProjects={imageProjects}
                                        currentImageProjectId={currentProject?.id || null}
                                        isLoadingProjects={isLoadingProjects}
                                        onSelectImageProject={handleSelectImageProject}
                                        onAddImageToCanvas={handleAddImageToCanvas}
                                        onDeleteImageProject={handleDeleteImageProject}
                                        onUploadImageToHistory={handleUploadImageToHistory}
                                        elementsTextTabTrigger={elementsTextTabTrigger}
                                        mediaType={isPhotoMode ? "image" : "video"}
                                        wallpaperShowAll={wallpaperShowAll}
                                        onWallpaperShowAllChange={setWallpaperShowAll}
                                        globalSpeed={globalSpeed}
                                        onGlobalSpeedChange={handleGlobalSpeedChange}
                                    />
                                </Suspense>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                <div
                    ref={editorAreaRef}
                    className="flex-1 bg-[#eef1f5] flex flex-col relative overflow-hidden min-w-0"
                >
                    <AnimatePresence>
                        {!isControlPanelOpen && (
                            <TooltipAction label="Abrir panel de control" side="right">
                                <motion.button
                                    initial={{ x: -100, opacity: 0 }}
                                    animate={{ x: 0, opacity: 1 }}
                                    exit={{ x: -100, opacity: 0 }}
                                    transition={{ duration: 0.3, ease: "easeInOut", delay: 0.15 }}
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={() => setIsControlPanelOpen(true)}
                                    className="absolute top-2 left-4 z-50 p-2 flex items-center gap-2 rounded-xl bg-white/90 border border-black/[0.08] text-slate-600 hover:text-slate-950 hover:bg-white transition-all duration-150 shadow-lg backdrop-blur-xl"
                                >
                                    <Link href="/" className="block sm:hidden"><RecorderBrand compact /></Link>
                                    <Icon icon="lucide:sidebar-open" width="20" className="hidden sm:block"
                                    />
                                </motion.button>
                            </TooltipAction>
                        )}
                    </AnimatePresence>

                    <VideoCanvas
                        activeTool={activeTool}
                        isPlaying={isPlaying}
                        onMockupClick={handleMockupClick}
                        isRestoringProjectRef={isRestoringProjectRef}
                        layersPanelToolbar={layersPanelToolbar}
                        ref={canvasRef}
                        videoUrl={videoUrl}
                        videoRef={videoRef}
                        mediaType={isPhotoMode ? "image" : "video"}
                        imageUrl={imageUrl}
                        imageRef={imageRef}
                        imageTransform={imageTransform}
                        apply3DToBackground={apply3DToBackground}
                        imageMaskConfig={imageMaskConfig}
                        videoMaskConfig={videoMaskConfig}
                        onVideoMaskConfigChange={setVideoMaskConfig}
                        padding={padding}
                        roundedCorners={roundedCorners}
                        shadows={shadows}
                        aspectRatio={aspectRatio}
                        customAspectRatio={customAspectRatio}
                        cropArea={cropArea}
                        backgroundTab={backgroundTab}
                        selectedWallpaper={selectedWallpaper}
                        backgroundBlur={backgroundBlur}
                        selectedImageUrl={selectedImageUrl}
                        unsplashOverrideUrl={unsplashBgUrl}
                        backgroundColorCss={backgroundColorCss}
                        onTimeUpdate={handleTimeUpdate}
                        onLoadedMetadata={handleLoadedMetadata}
                        isScrubbing={isDraggingPlayhead}
                        scrubTime={scrubTime}
                        getThumbnailForTime={getThumbnailForTime}
                        zoomFragments={zoomFragments}
                        currentTime={currentTime}
                        mockupId={mockupId}
                        mockupConfig={mockupConfig ?? DEFAULT_MOCKUP_CONFIG}
                        onVideoUpload={handleVideoUpload}
                        onImageUpload={handleImageUploadToCanvas}
                        onImageDrop={handleImageDrop}
                        isUploading={isUploading}
                        videoTransform={videoTransform}
                        onVideoTransformChange={setVideoTransform}
                        canvasElements={canvasElements}
                        selectedElementId={selectedElementId}
                        onElementUpdate={updateCanvasElement}
                        onElementSelect={selectCanvasElement}
                        onElementDelete={deleteCanvasElement}
                        onAddElement={addCanvasElement}
                        textToolActive={textToolActive}
                        onTextToolDeactivate={() => setTextToolActive(false)}
                        cameraUrl={effectiveCameraUrl}
                        cameraConfig={cameraConfig}
                        onCameraConfigChange={handleCameraConfigChange}
                        onCameraClick={handleCameraClick}
                        onEnded={handleVideoEnded}
                        activeMediaAspect={activeMediaAspect}
                        activeClipUrl={activeClipUrl}
                        onPaddingChange={setPadding}
                        imageZoomScale={imageZoomScale}
                        onImageZoomScaleChange={setImageZoomScale}
                        videoClips={videoClips}
                        cursorConfig={cursorConfig}
                        keystrokeConfig={keystrokeConfig}
                        captionCues={captionCues}
                        captionConfig={captionConfig}
                    />

                    {/* Video mode: Show player controls and timeline */}
                    {isVideoMode && (
                        <>
                            <PlayerControls
                                isPlaying={isPlaying}
                                currentTime={currentTime}
                                videoDuration={videoDuration}
                                aspectRatio={aspectRatio}
                                customAspectRatio={aspectRatio === "custom" ? customDimensions : videoDimensions}
                                isFullscreen={isFullscreen}
                                zoomLevel={timelineZoom}
                                onTogglePlayPause={togglePlayPause}
                                onSkipBackward={skipBackward}
                                onSkipForward={skipForward}
                                onToggleFullscreen={toggleFullscreen}
                                onAspectRatioChange={handleAspectRatioChange}
                                onCustomAspectRatioChange={handleCustomDimensionsChange}
                                onOpenCropper={handleOpenCropper}
                                onZoomChange={handleZoomChange}
                                videoMaskConfig={videoMaskConfig}
                                onVideoMaskConfigChange={setVideoMaskConfig}
                                videoPreviewImageUrl={getThumbnailForTime(currentDisplayTime)?.dataUrl ?? null}
                                onSplitClip={handleSplitVideoClip}
                                canSplitClip={canSplitClip}
                                onOpenSmartTrim={handleOpenSmartTrim}
                                canSmartTrim={canSmartTrim}
                            />

                            <Suspense fallback={<TimelineSkeleton />}>
                                <Timeline
                                    videoDuration={videoDuration}
                                    currentTime={currentTime}
                                    onSeek={handleSeek}
                                    videoUrl={videoUrl}
                                    zoomLevel={timelineZoom}
                                    isDraggingPlayhead={isDraggingPlayhead}
                                    onDragStart={handlePlayheadDragStart}
                                    onDragEnd={handlePlayheadDragEnd}
                                    trimRange={trimRange}
                                    onTrimChange={setTrimRange}
                                    videoClips={videoClips}
                                    selectedVideoClipId={selectedVideoClipId}
                                    onSelectVideoClip={handleSelectVideoClip}
                                    onUpdateVideoClip={handleUpdateVideoClip}
                                    onDeleteVideoClip={handleDeleteVideoClip}
                                    zoomFragments={zoomFragments}
                                    selectedZoomFragmentId={selectedZoomFragmentId}
                                    onSelectZoomFragment={handleSelectZoomFragment}
                                    onAddZoomFragment={handleAddZoomFragmentAtRange}
                                    onUpdateZoomFragment={handleUpdateZoomFragment}
                                    onActivateZoomTool={handleActivateZoomTool}
                                    audioTracks={audioTracks}
                                    uploadedAudios={uploadedAudios}
                                    selectedAudioTrackId={selectedAudioTrackId}
                                    onSelectAudioTrack={handleSelectAudioTrack}
                                    onUpdateAudioTrack={handleUpdateAudioTrack}
                                    captionCues={captionCues}
                                    onActivateCaptions={() => setActiveTool("captions")}
                                    globalSpeed={globalSpeed}
                                    isPlaying={isPlaying}
                                    onZoomChange={handleZoomChange}
                                />
                            </Suspense>
                        </>
                    )}

                    {/* Photo mode: Show placeholder instead of timeline */}
                    {isPhotoMode && (
                        <Suspense fallback={<TimelineSkeleton />}>
                            <PhotoEditorPlaceholder
                                canvasImageUrl={canvasImageUrl}
                                staticImageUrl={imageUrl}
                                onSelectPreview={handleSelectPreview}
                                selectedPreviewId={selectedPreviewId}
                                aspectRatio={aspectRatio}
                                onAspectRatioChange={handleAspectRatioChange}
                                customAspectRatio={customDimensions}
                                onCustomAspectRatioChange={handleCustomDimensionsChange}
                                onOpenCropper={handleOpenCropper}
                                apply3DToBackground={apply3DToBackground}
                                onToggle3DBackground={handleToggle3DBackground}
                                imageMaskConfig={imageMaskConfig}
                                onImageMaskConfigChange={setImageMaskConfig}
                                imageTransform={imageTransform}
                                onReset={handleResetPhotoEditor}
                            />
                        </Suspense>
                    )}

                </div>

            </div>

            <MobileToolsMenu
                activeTool={activeTool}
                onToolChange={setActiveTool}
                onVideoUpload={handleVideoUpload}
                isUploading={isUploading}
                onOpenToolPanel={() => setIsMobileControlPanelOpen(true)}
            />

            <MobileControlPanel
                isOpen={isMobileControlPanelOpen}
                onClose={() => setIsMobileControlPanelOpen(false)}
                activeTool={activeTool}
                backgroundTab={backgroundTab}
                onBackgroundTabChange={handleBackgroundTabChange}
                selectedWallpaper={selectedWallpaper}
                onWallpaperSelect={handleWallpaperSelect}
                backgroundBlur={backgroundBlur}
                onBackgroundBlurChange={setBackgroundBlur}
                padding={padding}
                onPaddingChange={setPadding}
                roundedCorners={roundedCorners}
                onRoundedCornersChange={handleRoundedCornersChange}
                shadows={shadows}
                onShadowsChange={setShadows}
                uploadedImages={uploadedImages}
                selectedImageUrl={selectedImageUrl}
                onImageUpload={handleImageUpload}
                onImageSelect={handleImageSelect}
                onImageRemove={handleImageRemove}
                backgroundColorConfig={backgroundColorConfig}
                onBackgroundColorChange={handleBackgroundColorChange}
                zoomFragments={zoomFragments}
                selectedZoomFragment={selectedZoomFragment}
                onSelectZoomFragment={handleSelectZoomFragment}
                onAddZoomFragment={() => handleAddZoomFragment(currentTime)}
                onUpdateZoomFragment={handleUpdateZoomFragment}
                onDeleteZoomFragment={handleDeleteZoomFragment}
                videoUrl={videoUrl}
                videoThumbnail={selectedZoomFragment ? getThumbnailForTime(selectedZoomFragment.startTime)?.dataUrl ?? null : null}
                currentTime={currentTime}
                getThumbnailForTime={getThumbnailForTime}
                videoDimensions={videoDimensions}
                mockupId={mockupId}
                mockupConfig={mockupConfig}
                onMockupChange={handleMockupChange}
                onMockupConfigChange={handleMockupConfigChange}
                onAddCanvasElement={addCanvasElement}
                selectedCanvasElement={selectedCanvasElement}
                onUpdateCanvasElement={updateCanvasElement}
                onDeleteCanvasElement={deleteCanvasElement}
                onBringToFront={bringToFront}
                onSendToBack={sendToBack}
                uploadedAudios={uploadedAudios}
                audioTracks={audioTracks}
                muteOriginalAudio={muteOriginalAudio}
                masterVolume={masterVolume}
                onAudioUpload={handleAudioUpload}
                onAudioDelete={handleAudioDelete}
                onAddAudioTrack={handleAddAudioTrack}
                onUpdateAudioTrack={handleUpdateAudioTrack}
                onDeleteAudioTrack={handleDeleteAudioTrack}
                onToggleMuteOriginalAudio={handleToggleMuteOriginalAudio}
                onMasterVolumeChange={handleMasterVolumeChange}
                audioEnhancement={audioEnhancement}
                onAudioEnhancementChange={handleAudioEnhancementChange}
                videoDuration={videoDuration}
                cursorTrackAvailable={cursorTrackAvailable}
                cursorConfig={cursorConfig}
                onCursorConfigChange={handleCursorConfigChange}
                keystrokeTrackAvailable={keystrokeTrackAvailable}
                keystrokeConfig={keystrokeConfig}
                onKeystrokeConfigChange={handleKeystrokeConfigChange}
                captionCues={captionCues}
                captionConfig={captionConfig}
                onCaptionImport={handleCaptionImport}
                onCaptionTranscribe={handleCaptionTranscribe}
                onCaptionAdd={handleCaptionAdd}
                onCaptionUpdate={handleCaptionUpdate}
                onCaptionDelete={handleCaptionDelete}
                onCaptionConfigChange={handleCaptionConfigChange}
                wallpaperShowAll={wallpaperShowAll}
                onWallpaperShowAllChange={setWallpaperShowAll}
            />

            <Suspense fallback={null}>
                <ExportOverlay
                    exportProgress={exportProgress}
                    onCancel={cancelExport}
                    isTransparentExport={selectedWallpaper === -1}
                />
            </Suspense>
            <Suspense fallback={null}>
                {isVideoMode ? (
                    <VideoCropperModal
                        isOpen={isCropperOpen}
                        onClose={handleCloseCropper}
                        videoUrl={videoUrl}
                        onCropApply={handleCropApply}
                        initialCrop={cropArea}
                    />
                ) : (
                    <ImageCropperModal
                        isOpen={isCropperOpen}
                        onClose={handleCloseCropper}
                        imageUrl={imageUrl}
                        onCropApply={handleCropApply}
                        initialCrop={cropArea}
                    />
                )}
            </Suspense>

            <SmartTrimDialog
                key={smartTrimTarget?.clip.id ?? "smart-trim-closed"}
                open={smartTrimTarget !== null}
                blob={smartTrimTarget?.blob ?? null}
                clipName={smartTrimTarget?.clip.name ?? ""}
                sourceStart={smartTrimTarget?.clip.trimStart ?? 0}
                sourceEnd={smartTrimTarget?.clip.trimEnd ?? 0}
                onClose={() => setSmartTrimTarget(null)}
                onApply={handleApplySmartTrim}
            />

            {autoTrimModalOpen && pendingAudioUpload && (
                <AudioTrimModal
                    key={pendingAudioUpload.audio.id}
                    isOpen={autoTrimModalOpen}
                    audioName={pendingAudioUpload.audio.name}
                    audioUrl={pendingAudioUpload.audio.url}
                    audioDuration={pendingAudioUpload.audio.duration}
                    initialTrimStart={0}
                    initialTrimEnd={Math.min(pendingAudioUpload.audio.duration, videoDuration)}
                    onConfirm={(trimStart, trimEnd) => {
                        if (pendingAudioUpload) {
                            const lastTrackEnd = audioTracks.reduce((max, track) =>
                                Math.max(max, track.startTime + track.duration), 0);

                            const newTrack: AudioTrack = {
                                id: pendingAudioUpload.trackId,
                                audioId: pendingAudioUpload.audio.id,
                                name: pendingAudioUpload.audio.name,
                                startTime: lastTrackEnd,
                                duration: trimEnd - trimStart,
                                trimStart: trimStart,
                                volume: 1,
                                loop: false,
                            };

                            setAudioTracks(prev => [...prev, newTrack]);

                            if (audioTracks.length === 0) {
                                setMuteOriginalAudio(true);
                            }
                        }
                        setAutoTrimModalOpen(false);
                        setPendingAudioUpload(null);
                    }}
                    onCancel={() => {
                        if (pendingAudioUpload) {
                            setUploadedAudios(prev => prev.filter(a => a.id !== pendingAudioUpload.audio.id));
                            URL.revokeObjectURL(pendingAudioUpload.audio.url);
                        }
                        setAutoTrimModalOpen(false);
                        setPendingAudioUpload(null);
                    }}
                />
            )}
        </div>
    );
}
