import type { CaptionCue } from "@/types/caption.types";
import type {
    TranscriptionLanguage,
    TranscriptionProgress,
    TranscriptionWorkerRequest,
    TranscriptionWorkerResponse,
} from "@/types/transcription.types";

export function transcribeLocally({
    samples,
    language,
    signal,
    onProgress,
}: {
    samples: Float32Array;
    language: TranscriptionLanguage;
    signal?: AbortSignal;
    onProgress?: (progress: TranscriptionProgress) => void;
}): Promise<CaptionCue[]> {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL("../workers/transcription.worker.ts", import.meta.url), { type: "module" });
        let settled = false;
        const finish = (callback: () => void) => {
            if (settled) return;
            settled = true;
            signal?.removeEventListener("abort", handleAbort);
            worker.terminate();
            callback();
        };
        const handleAbort = () => finish(() => reject(new DOMException("Transcription cancelled", "AbortError")));

        worker.onmessage = (event: MessageEvent<TranscriptionWorkerResponse>) => {
            const response = event.data;
            if (response.type === "progress") {
                onProgress?.(response.progress);
                return;
            }
            if (response.type === "result") {
                const cues = response.cues;
                finish(() => resolve(cues));
                return;
            }
            const message = response.message;
            finish(() => reject(new Error(message)));
        };
        worker.onerror = (event) => finish(() => reject(new Error(event.message || "Local transcription worker failed.")));
        signal?.addEventListener("abort", handleAbort, { once: true });
        if (signal?.aborted) return handleAbort();

        const request: TranscriptionWorkerRequest = { type: "transcribe", samples, language };
        worker.postMessage(request, [samples.buffer]);
    });
}
