/// <reference lib="webworker" />

import { pipeline, type AutomaticSpeechRecognitionOutput } from "@huggingface/transformers";
import { transcriptionChunksToCaptionCues } from "@/lib/local-transcription";
import type {
    TranscriptionChunk,
    TranscriptionWorkerRequest,
    TranscriptionWorkerResponse,
} from "@/types/transcription.types";

type Transcriber = Awaited<ReturnType<typeof pipeline<"automatic-speech-recognition">>>;
type ModelProgress = { status?: string; progress?: number; file?: string };

let transcriberPromise: Promise<Transcriber> | null = null;

function send(response: TranscriptionWorkerResponse) {
    self.postMessage(response);
}

function getTranscriber(): Promise<Transcriber> {
    if (!transcriberPromise) {
        const useWebGpu = "gpu" in navigator;
        transcriberPromise = pipeline("automatic-speech-recognition", "Xenova/whisper-tiny", {
            device: useWebGpu ? "webgpu" : "wasm",
            dtype: useWebGpu ? "fp32" : "q8",
            progress_callback: (value) => {
                const progress = value as ModelProgress;
                send({
                    type: "progress",
                    progress: {
                        phase: "loading",
                        progress: Math.max(0, Math.min(1, (progress.progress ?? 0) / 100)),
                        message: progress.file,
                    },
                });
            },
        });
    }
    return transcriberPromise;
}

self.onmessage = async (event: MessageEvent<TranscriptionWorkerRequest>) => {
    if (event.data.type !== "transcribe") return;
    try {
        const transcriber = await getTranscriber();
        send({ type: "progress", progress: { phase: "transcribing", progress: 0 } });
        const output = await transcriber(event.data.samples, {
            return_timestamps: true,
            chunk_length_s: 30,
            stride_length_s: 5,
            task: "transcribe",
            ...(event.data.language === "auto" ? {} : { language: event.data.language }),
        }) as AutomaticSpeechRecognitionOutput;
        const chunks: TranscriptionChunk[] = (output.chunks ?? []).map((chunk) => ({
            text: chunk.text,
            timestamp: [chunk.timestamp[0], chunk.timestamp[1]],
        }));
        const duration = event.data.samples.length / 16_000;
        send({ type: "result", cues: transcriptionChunksToCaptionCues(chunks, duration, output.text) });
    } catch (error) {
        transcriberPromise = null;
        send({ type: "error", message: error instanceof Error ? error.message : "Local transcription failed." });
    }
};

export {};
