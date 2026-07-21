import type { CaptionCue } from "./caption.types";

export type TranscriptionLanguage = "auto" | "english" | "spanish" | "russian" | "korean";

export interface TranscriptionProgress {
    phase: "decoding" | "loading" | "transcribing" | "complete";
    progress: number;
    message?: string;
}

export interface TranscriptionChunk {
    text: string;
    timestamp: [number | null, number | null];
}

export type TranscriptionWorkerRequest = {
    type: "transcribe";
    samples: Float32Array;
    language: TranscriptionLanguage;
};

export type TranscriptionWorkerResponse =
    | { type: "progress"; progress: TranscriptionProgress }
    | { type: "result"; cues: CaptionCue[] }
    | { type: "error"; message: string };
