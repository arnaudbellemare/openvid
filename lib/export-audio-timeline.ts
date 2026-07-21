export interface TimelineAudioIntersection {
  sourceStart: number;
  sourceDuration: number;
  outputStart: number;
}

export function intersectTimelineAudio(
  itemStart: number,
  itemDuration: number,
  itemSourceStart: number,
  exportStart: number,
  exportDuration: number,
): TimelineAudioIntersection | null {
  if (![itemStart, itemDuration, itemSourceStart, exportStart, exportDuration].every(Number.isFinite)) return null;
  if (itemDuration <= 0 || exportDuration <= 0) return null;
  const intersectionStart = Math.max(exportStart, itemStart);
  const intersectionEnd = Math.min(exportStart + exportDuration, itemStart + itemDuration);
  if (intersectionEnd <= intersectionStart) return null;
  return {
    sourceStart: itemSourceStart + (intersectionStart - itemStart),
    sourceDuration: intersectionEnd - intersectionStart,
    outputStart: intersectionStart - exportStart,
  };
}
