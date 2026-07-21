import { BackgroundTab, Tool, VideoThumbnail } from "./editor.types";
import { BackgroundColorConfig } from "./background.types";
import { ZoomFragment } from "./zoom.types";
import { MockupConfig, MenuPage } from "./mockup.types";
import type { CanvasElement } from "./canvas-elements.types";
import type { UploadedAudio, AudioTrack, AudioEnhancementConfig } from "./audio.types";
import type { CameraConfig } from "./camera.types";
import type { ImageProjectPreview } from "./image-project.types";
import type { CursorConfig } from "./cursor.types";
import type { KeystrokeConfig } from "./keystroke.types";
import type { CaptionConfig, CaptionCue } from "./caption.types";
import type { TranscriptionLanguage, TranscriptionProgress } from "./transcription.types";

export interface ControlPanelProps {
    activeTool: Tool;
    backgroundTab: BackgroundTab;
    selectedWallpaper: number;
    backgroundBlur: number;
    padding: number;
    roundedCorners: number;
    shadows: number;
    uploadedImages: string[];
    selectedImageUrl: string;
    backgroundColorConfig: BackgroundColorConfig | null;
    backgroundColorCss?: string;
    onBackgroundTabChange: (tab: BackgroundTab) => void;
    onWallpaperSelect: (index: number) => void;
    onBackgroundBlurChange: (value: number) => void;
    onPaddingChange: (value: number) => void;
    onRoundedCornersChange: (value: number) => void;
    onShadowsChange: (value: number) => void;
    onImageUpload: (file: File) => void;
    onImageSelect: (url: string) => void;
    onImageRemove: (url: string) => void;
    onBackgroundColorChange: (config: BackgroundColorConfig) => void;
    zoomFragments?: ZoomFragment[];
    selectedZoomFragment?: ZoomFragment | null;
    onSelectZoomFragment?: (fragmentId: string | null) => void;
    onAddZoomFragment?: () => void;
    onUpdateZoomFragment?: (fragmentId: string, updates: Partial<ZoomFragment>) => void;
    onDeleteZoomFragment?: (fragmentId: string) => void;
    videoUrl?: string | null;
    videoThumbnail?: string | null;
    currentTime?: number;
    getThumbnailForTime?: (time: number) => VideoThumbnail | null;
    videoDimensions?: { width: number; height: number } | null;
    mockupId?: string;
    mockupConfig?: MockupConfig;
    onMockupChange?: (mockupId: string) => void;
    onMockupConfigChange?: (config: Partial<MockupConfig>) => void;
    initialMockupMenuPage?: MenuPage;
    mockupMenuNavigationToken?: number;
    onAddCanvasElement?: (element: CanvasElement) => void;
    selectedCanvasElement?: CanvasElement | null;
    onUpdateCanvasElement?: (id: string, updates: Partial<CanvasElement>) => void;
    onDeleteCanvasElement?: (id: string) => void;
    onBringToFront?: (id: string) => void;
    onSendToBack?: (id: string) => void;
    uploadedAudios?: UploadedAudio[];
    audioTracks?: AudioTrack[];
    muteOriginalAudio?: boolean;
    masterVolume?: number;
    onAudioUpload?: (file: File) => void;
    onAudioDelete?: (audioId: string) => void;
    onAddAudioTrack?: (audioId: string) => void;
    onUpdateAudioTrack?: (trackId: string, updates: Partial<AudioTrack>) => void;
    onDeleteAudioTrack?: (trackId: string) => void;
    onToggleMuteOriginalAudio?: () => void;
    onMasterVolumeChange?: (volume: number) => void;
    audioEnhancement?: AudioEnhancementConfig;
    onAudioEnhancementChange?: (updates: Partial<AudioEnhancementConfig>) => void;
    videoDuration?: number;
    // Cursor props
    cursorTrackAvailable?: boolean;
    cursorConfig?: CursorConfig;
    onCursorConfigChange?: (updates: Partial<CursorConfig>) => void;
    keystrokeTrackAvailable?: boolean;
    keystrokeConfig?: KeystrokeConfig;
    onKeystrokeConfigChange?: (updates: Partial<KeystrokeConfig>) => void;
    captionCues?: CaptionCue[];
    captionConfig?: CaptionConfig;
    onCaptionImport?: (file: File) => Promise<number>;
    onCaptionTranscribe?: (
        language: TranscriptionLanguage,
        signal: AbortSignal,
        onProgress: (progress: TranscriptionProgress) => void,
    ) => Promise<number>;
    onCaptionAdd?: () => void;
    onCaptionUpdate?: (id: string, updates: Partial<CaptionCue>) => void;
    onCaptionDelete?: (id: string) => void;
    onCaptionConfigChange?: (updates: Partial<CaptionConfig>) => void;
    // Videos library props
    onAddVideoToTrack?: (videoId: string, blob: Blob, duration: number) => void;
    onRemoveVideoFromTrack?: (videoId: string) => void;
    onVideoUploadToLibrary?: (file: File) => void;
    // Remotion titles: renders locally, then lands on the video track as a clip.
    onAddTitleClip?: (file: File) => Promise<void> | void;
    onAddTitleOverlay?: (dataUrl: string, durationSeconds: number, compositionId: string) => Promise<void> | void;
    titleExportWidth?: number;
    titleExportHeight?: number;
    onVideoDeleteFromTrack?: (videoId: string) => void;
    videosInTrackIds?: string[];
    videosLibraryRefresh?: number;
    isVideoUploading?: boolean;
    onVideoAudioToggle?: (videoId: string, hasAudio: boolean) => void;
    // Camera overlay props
    cameraUrl?: string | null;
    cameraConfig?: CameraConfig | null;
    onCameraConfigChange?: (partial: Partial<CameraConfig>) => void;
    // History/Image projects props
    imageProjects?: ImageProjectPreview[];
    currentImageProjectId?: string | null;
    isLoadingProjects?: boolean;
    onSelectImageProject?: (projectId: string) => void;
    onAddImageToCanvas?: (projectId: string) => void;
    onDeleteImageProject?: (projectId: string) => void;
    onUploadImageToHistory?: (file: File) => void;
    /** Which editor mode — determines which motion menu to show */
    mediaType?: "video" | "image";
    wallpaperShowAll?: boolean;
    onWallpaperShowAllChange?: (value: boolean) => void;
    globalSpeed?: number; 
    onGlobalSpeedChange?: (speed: number) => void;

}
