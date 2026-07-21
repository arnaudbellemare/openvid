import { ALL_FORMATS, AudioBufferSink, BlobSource, Input } from "mediabunny";
import type { AudioEnergyWindow } from "@/lib/smart-trim";

const WINDOW_SECONDS = 0.05;

export async function extractAudioEnergy(
  blob: Blob,
  start: number,
  end: number,
  options: { signal?: AbortSignal; onProgress?: (progress: number) => void } = {}
): Promise<AudioEnergyWindow[]> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob, { maxCacheSize: 16 * 1024 * 1024 }) });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error("This video does not contain an audio track.");
    if (!(await track.canDecode())) throw new Error("This browser cannot decode the video's audio track.");
    const sink = new AudioBufferSink(track);
    const windows: AudioEnergyWindow[] = [];
    let windowStart = start;
    let weightedSquare = 0;
    let weightedDuration = 0;
    let energyCursor = start;
    const appendSegment = (segmentStart: number, segmentEnd: number, meanSquare: number) => {
      let cursor = Math.max(segmentStart, windowStart);
      while (cursor < segmentEnd - 1e-6) {
        const boundary = Math.min(segmentEnd, windowStart + WINDOW_SECONDS);
        const span = Math.max(0, boundary - cursor);
        weightedSquare += meanSquare * span;
        weightedDuration += span;
        cursor = boundary;
        if (cursor >= windowStart + WINDOW_SECONDS - 1e-6) {
          windows.push({
            start: windowStart,
            end: Math.min(end, windowStart + WINDOW_SECONDS),
            rms: Math.sqrt(weightedSquare / Math.max(1e-8, weightedDuration)),
          });
          windowStart += WINDOW_SECONDS;
          weightedSquare = 0;
          weightedDuration = 0;
        }
      }
    };

    for await (const wrapped of sink.buffers(start, end)) {
      if (options.signal?.aborted) throw new DOMException("Smart Trim analysis was cancelled.", "AbortError");
      const audio = wrapped.buffer;
      let squareSum = 0;
      let sampleCount = 0;
      for (let channel = 0; channel < audio.numberOfChannels; channel += 1) {
        const values = audio.getChannelData(channel);
        for (let index = 0; index < values.length; index += 1) squareSum += values[index] * values[index];
        sampleCount += values.length;
      }
      const meanSquare = sampleCount > 0 ? squareSum / sampleCount : 0;
      const bufferStart = Math.max(start, wrapped.timestamp);
      const bufferEnd = Math.min(end, wrapped.timestamp + wrapped.duration);
      if (bufferStart > energyCursor) appendSegment(energyCursor, bufferStart, 0);
      if (bufferEnd > energyCursor) appendSegment(Math.max(bufferStart, energyCursor), bufferEnd, meanSquare);
      energyCursor = Math.max(energyCursor, bufferEnd);
      options.onProgress?.(Math.max(0, Math.min(1, (bufferEnd - start) / Math.max(0.001, end - start))));
    }
    if (energyCursor < end) appendSegment(energyCursor, end, 0);
    if (weightedDuration > 0 && windowStart < end) {
      windows.push({ start: windowStart, end, rms: Math.sqrt(weightedSquare / weightedDuration) });
    }
    options.onProgress?.(1);
    return windows;
  } finally {
    input.dispose();
  }
}
