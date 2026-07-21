"use client";

import { createContext, useContext, ReactNode, useEffect } from "react";
import { useScreenRecording } from "../../hooks/useScreenRecording";
import type { RecordingState, RecordingContextType } from "@/types";

export type { RecordingState, RecordingContextType };

const RecordingContext = createContext<RecordingContextType | null>(null);

export function RecordingProvider({ children }: { children: ReactNode }) {
  const recording = useScreenRecording();
  const {
    isIdle,
    isSelecting,
    isCountdown,
    isRecording,
    isPaused,
    startCountdown,
    stopRecording,
    pauseRecording,
    resumeRecording,
    cancelRecording,
  } = recording;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const isEditableTarget = !!target && (
        target.isContentEditable
        || target instanceof HTMLInputElement
        || target instanceof HTMLTextAreaElement
        || target instanceof HTMLSelectElement
      );
      if (isEditableTarget && e.altKey) return;

      if (e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (isIdle) {
          startCountdown();
        }
      }

      if (e.altKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        if (isRecording) {
          stopRecording();
        }
      }

      if (e.altKey && e.key.toLowerCase() === "p" && isRecording) {
        e.preventDefault();
        if (isPaused) resumeRecording();
        else pauseRecording();
      }

      if (e.key === "Escape" && (isCountdown || isSelecting)) {
        e.preventDefault();
        cancelRecording();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isIdle,
    isSelecting,
    isCountdown,
    isRecording,
    isPaused,
    startCountdown,
    stopRecording,
    pauseRecording,
    resumeRecording,
    cancelRecording,
  ]);

  return (
    <RecordingContext.Provider value={recording}>
      {children}
    </RecordingContext.Provider>
  );
}

export function useRecording() {
  const context = useContext(RecordingContext);
  if (!context) {
    throw new Error("useRecording must be used within a RecordingProvider");
  }
  return context;
}
