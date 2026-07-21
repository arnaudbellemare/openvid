"use client";
import { Icon } from "@iconify/react";
import { useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { saveUploadedVideo } from "@/lib/video-upload-cache";
import { saveUploadedImage } from "@/lib/image-upload-cache";
import { useTranslations } from "next-intl";
import Link from "next/link";

interface HeroProps {
    onVideoUpload?: (file: File) => void;
    onPhotoUpload?: (file: File) => void;
}

export default function Hero({ onVideoUpload, onPhotoUpload }: HeroProps) {
    const t = useTranslations("hero");
    const router = useRouter();

    const videoInputRef = useRef<HTMLInputElement>(null);
    const [isDraggingVideo, setIsDraggingVideo] = useState(false);
    const [isUploadingVideo, setIsUploadingVideo] = useState(false);

    const handleVideoFile = useCallback(
        async (file: File) => {
            if (!file.type.startsWith("video/")) return;
            setIsUploadingVideo(true);
            try {
                await saveUploadedVideo(file);
                if (onVideoUpload) {
                    onVideoUpload(file);
                }
                router.push("/editor?mode=video");
            } catch (error) {
                console.error("Error uploading video:", error);
                setIsUploadingVideo(false);
            }
        },
        [onVideoUpload, router]
    );

    const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) handleVideoFile(file);
        e.target.value = "";
    };

    const handleVideoDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingVideo(true);
    };

    const handleVideoDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingVideo(false);
    };

    const handleVideoDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingVideo(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleVideoFile(file);
    };

    const photoInputRef = useRef<HTMLInputElement>(null);
    const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
    const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

    const handlePhotoFile = useCallback(
        async (file: File) => {
            if (!file.type.startsWith("image/")) return;
            setIsUploadingPhoto(true);
            try {
                await saveUploadedImage(file);
                if (onPhotoUpload) {
                    onPhotoUpload(file);
                }
                router.push("/editor?mode=photo");
            } catch (error) {
                console.error("Error uploading photo:", error);
                setIsUploadingPhoto(false);
            }
        },
        [onPhotoUpload, router]
    );

    const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) handlePhotoFile(file);
        e.target.value = "";
    };

    const handlePhotoDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingPhoto(true);
    };

    const handlePhotoDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingPhoto(false);
    };

    const handlePhotoDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingPhoto(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handlePhotoFile(file);
    };

    return (
        <>
            <div className="animate-reveal mb-6 inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 shadow-sm">
                <span className="size-1.5 rounded-full bg-red-500" />
                Private by design · edited locally
            </div>
            <h1 className="animate-reveal text-5xl md:text-7xl font-semibold text-slate-950 tracking-[-0.055em] mb-6 leading-[1.02]">
                {t.rich("title", {
                    screen: (chunks) => (
                        <span className="relative inline-block text-blue-600">{chunks}</span>
                    ),
                })}
                <br />
                <span className="text-slate-400">
                    {t("titleHighlight")}
                </span>
            </h1>
            <p className="animate-reveal [animation-delay:150ms] text-lg md:text-xl text-slate-500 max-w-2xl mx-auto mb-10 leading-relaxed">
                {t("description")}
            </p>

            <div className="animate-reveal [animation-delay:300ms] flex flex-col sm:flex-row items-center justify-center gap-3 mb-2">
                <div className="flex flex-col items-center gap-2 w-full sm:w-72">
                    <div
                        onDragOver={handleVideoDragOver}
                        onDragLeave={handleVideoDragLeave}
                        onDrop={handleVideoDrop}
                        onClick={() => !isUploadingVideo && videoInputRef.current?.click()}
                        className={`relative flex items-center justify-center px-5 squircle-element border-2 border-dashed cursor-pointer transition-all duration-200 text-sm font-medium w-full h-13 ${isDraggingVideo
                            ? "border-blue-400/70 bg-blue-500/10 text-blue-300 scale-[1.02]"
                            : isUploadingVideo
                                ? "border-black/[0.08] bg-white/60 text-slate-400 cursor-not-allowed"
                                : "border-black/[0.10] bg-white/80 text-slate-700 shadow-sm hover:border-blue-300 hover:bg-white hover:text-slate-950"
                            }`}
                    >
                        <div className="flex items-center justify-center gap-3 pointer-events-none w-full">
                            {isUploadingVideo ? (
                                <>
                                    <Icon
                                        icon="svg-spinners:ring-resize"
                                        width="18"
                                        className="text-blue-400 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>{t("uploadButtonUploading")}</span>
                                </>
                            ) : isDraggingVideo ? (
                                <>
                                    <Icon
                                        icon="ph:arrow-fat-down-bold"
                                        width="18"
                                        className="text-blue-400 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>{t("uploadButtonDragging")}</span>
                                </>
                            ) : (
                                <>
                                    <Icon icon="mage:video-upload" width="22" className="shrink-0" aria-hidden="true" />

                                    <div className="flex items-center gap-2">
                                        <span>{t("uploadButton")}</span>
                                        <span className="text-slate-400 text-xs font-mono select-none">
                                            MP4, WebM, MOV
                                        </span>
                                    </div>
                                </>
                            )}
                        </div>

                        {isDraggingVideo && (
                            <div className="absolute inset-0 rounded-2xl bg-blue-500/5 blur-sm pointer-events-none" />
                        )}
                    </div>
                    <Link
                        href="/editor?mode=video"
                        className="text-[15px] text-slate-500 hover:text-slate-950 transition-colors underline decoration-black/20 underline-offset-4"
                    >
                        {t("goToVideoEditor")}
                    </Link>
                    <input
                        ref={videoInputRef}
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/x-matroska"
                        className="hidden"
                        onChange={handleVideoFileChange}
                        aria-label={t("uploadButton")}
                    />
                </div>

                <div className="flex flex-col items-center gap-2 w-full sm:w-72">
                    <div
                        onDragOver={handlePhotoDragOver}
                        onDragLeave={handlePhotoDragLeave}
                        onDrop={handlePhotoDrop}
                        onClick={() => !isUploadingPhoto && photoInputRef.current?.click()}
                        className={`relative flex items-center justify-center px-5 squircle-element border-2 border-dashed cursor-pointer transition-all duration-200 text-sm font-medium w-full h-13 ${isDraggingPhoto
                            ? "border-red-400/70 bg-red-500/10 text-red-300 scale-[1.02]"
                            : isUploadingPhoto
                                ? "border-black/[0.08] bg-white/60 text-slate-400 cursor-not-allowed"
                                : "border-black/[0.10] bg-white/80 text-slate-700 shadow-sm hover:border-blue-300 hover:bg-white hover:text-slate-950"
                            }`}
                    >
                        <div className="flex items-center justify-center gap-3 pointer-events-none w-full">
                            {isUploadingPhoto ? (
                                <>
                                    <Icon
                                        icon="svg-spinners:ring-resize"
                                        width="18"
                                        className="text-red-400 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>{t("uploadPhotoUploading")}</span>
                                </>
                            ) : isDraggingPhoto ? (
                                <>
                                    <Icon
                                        icon="ph:arrow-fat-down-bold"
                                        width="18"
                                        className="text-red-400 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>{t("uploadPhotoDragging")}</span>
                                </>
                            ) : (
                                <>
                                    <Icon
                                        icon="solar:gallery-wide-linear"
                                        width="20"
                                        className="shrink-0"
                                        aria-hidden="true"
                                    />

                                    <div className="flex items-center gap-2">
                                        <span>{t("uploadPhotoButton")}</span>
                                        <span className="text-slate-400 text-xs font-mono select-none">
                                            JPG, PNG, WEBP
                                        </span>
                                    </div>
                                </>
                            )}
                        </div>

                        {isDraggingPhoto && (
                            <div className="absolute inset-0 rounded-2xl bg-red-500/5 blur-sm pointer-events-none" />
                        )}
                    </div>
                    <Link
                        href="/editor?mode=photo"
                        className="text-[15px] text-slate-500 hover:text-slate-950 transition-colors underline decoration-black/20 underline-offset-4"
                    >
                        {t("goToPhotoEditor")}
                    </Link>
                    <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={handlePhotoFileChange}
                        aria-label={t("uploadPhotoButton")}
                    />
                </div>
            </div>
        </>
    );
}
