export interface AudioEnergyWindow {
  start: number;
  end: number;
  rms: number;
}

export interface TimeRange {
  start: number;
  end: number;
}

export interface SmartTrimSettings {
  minimumSilence: number;
  padding: number;
  sensitivity: number;
}

export interface SmartTrimPlan {
  cuts: TimeRange[];
  keeps: TimeRange[];
  thresholdDb: number;
  removedDuration: number;
  originalDuration: number;
}

export const DEFAULT_SMART_TRIM_SETTINGS: SmartTrimSettings = {
  minimumSilence: 0.75,
  padding: 0.14,
  sensitivity: 0.65,
};

const MIN_KEEP_DURATION = 0.1;
const MIN_DB = -96;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function percentile(sorted: number[], quantile: number): number {
  if (sorted.length === 0) return MIN_DB;
  const index = clamp(quantile, 0, 1) * (sorted.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  const mix = index - lower;
  return sorted[lower] * (1 - mix) + sorted[upper] * mix;
}

function rmsToDb(rms: number): number {
  return clamp(20 * Math.log10(Math.max(1e-8, rms)), MIN_DB, 0);
}

function complementRanges(cuts: TimeRange[], start: number, end: number): TimeRange[] {
  const keeps: TimeRange[] = [];
  let cursor = start;
  for (const cut of cuts) {
    if (cut.start - cursor >= MIN_KEEP_DURATION) keeps.push({ start: cursor, end: cut.start });
    cursor = Math.max(cursor, cut.end);
  }
  if (end - cursor >= MIN_KEEP_DURATION) keeps.push({ start: cursor, end });
  return keeps;
}

export function normalizeCutRanges(cuts: TimeRange[], start: number, end: number): TimeRange[] {
  const bounded = cuts
    .filter((cut) => Number.isFinite(cut.start) && Number.isFinite(cut.end))
    .map((cut) => ({ start: clamp(cut.start, start, end), end: clamp(cut.end, start, end) }))
    .filter((cut) => cut.end - cut.start >= MIN_KEEP_DURATION)
    .sort((a, b) => a.start - b.start);
  const merged: TimeRange[] = [];
  for (const cut of bounded) {
    const previous = merged[merged.length - 1];
    if (previous && cut.start - previous.end <= MIN_KEEP_DURATION + 1e-6) {
      previous.end = Math.max(previous.end, cut.end);
    } else {
      merged.push({ ...cut });
    }
  }
  if (merged[0] && merged[0].start - start <= MIN_KEEP_DURATION + 1e-6) merged[0].start = start;
  const last = merged[merged.length - 1];
  if (last && end - last.end <= MIN_KEEP_DURATION + 1e-6) last.end = end;
  return merged;
}

export function buildKeepRanges(cuts: TimeRange[], start: number, end: number): TimeRange[] {
  return complementRanges(normalizeCutRanges(cuts, start, end), start, end);
}

export function planSmartTrim(
  windows: AudioEnergyWindow[],
  sourceStart: number,
  sourceEnd: number,
  settings: SmartTrimSettings = DEFAULT_SMART_TRIM_SETTINGS
): SmartTrimPlan {
  const start = Math.max(0, sourceStart);
  const end = Math.max(start, sourceEnd);
  const relevant = windows
    .filter((window) => Number.isFinite(window.start) && Number.isFinite(window.end) && Number.isFinite(window.rms))
    .filter((window) => window.end > start && window.start < end && window.end > window.start)
    .sort((a, b) => a.start - b.start);
  if (relevant.length === 0 || end - start < MIN_KEEP_DURATION) {
    return { cuts: [], keeps: end > start ? [{ start, end }] : [], thresholdDb: -48, removedDuration: 0, originalDuration: end - start };
  }

  const levels = relevant.map((window) => rmsToDb(window.rms));
  const smoothed = levels.map((level, index) => {
    const neighborhood = [levels[index - 1], level, levels[index + 1]].filter((value): value is number => value !== undefined);
    neighborhood.sort((a, b) => a - b);
    return neighborhood[Math.floor(neighborhood.length / 2)];
  });
  const sorted = [...smoothed].sort((a, b) => a - b);
  const noiseFloor = percentile(sorted, 0.2);
  const speechPeak = percentile(sorted, 0.9);
  const dynamicRange = Math.max(6, speechPeak - noiseFloor);
  const sensitivity = clamp(settings.sensitivity, 0, 1);
  const thresholdDb = clamp(noiseFloor + dynamicRange * (0.56 - sensitivity * 0.28), -58, -26);

  const inactive: TimeRange[] = [];
  let silenceStart: number | null = null;
  let silenceEnd = start;
  for (let index = 0; index < relevant.length; index += 1) {
    const window = relevant[index];
    const isSilent = smoothed[index] < thresholdDb;
    if (isSilent) {
      if (silenceStart === null) silenceStart = Math.max(start, window.start);
      silenceEnd = Math.min(end, window.end);
    } else if (silenceStart !== null) {
      inactive.push({ start: silenceStart, end: silenceEnd });
      silenceStart = null;
    }
  }
  if (silenceStart !== null) inactive.push({ start: silenceStart, end: silenceEnd });

  const minimumSilence = clamp(settings.minimumSilence, 0.2, 10);
  const padding = clamp(settings.padding, 0, minimumSilence / 2);
  const cuts = normalizeCutRanges(inactive.flatMap((range): TimeRange[] => {
    if (range.end - range.start < minimumSilence) return [];
    const cutStart = range.start <= start + 0.01 ? start : range.start + padding;
    const cutEnd = range.end >= end - 0.01 ? end : range.end - padding;
    return cutEnd - cutStart >= MIN_KEEP_DURATION ? [{ start: cutStart, end: cutEnd }] : [];
  }), start, end);
  const keeps = complementRanges(cuts, start, end);
  if (keeps.length === 0) {
    return { cuts: [], keeps: [{ start, end }], thresholdDb, removedDuration: 0, originalDuration: end - start };
  }
  const removedDuration = cuts.reduce((total, cut) => total + cut.end - cut.start, 0);
  return { cuts, keeps, thresholdDb, removedDuration, originalDuration: end - start };
}

export function buildSmartTrimClips<T extends {
  id: string;
  startTime: number;
  trimStart: number;
  trimEnd: number;
}>(
  clip: T,
  keeps: TimeRange[],
  createId: () => string
): T[] {
  let timelineCursor = clip.startTime;
  return keeps
    .filter((range) => range.end - range.start >= MIN_KEEP_DURATION)
    .map((range, index) => {
      const next = {
        ...clip,
        id: index === 0 ? clip.id : createId(),
        startTime: timelineCursor,
        trimStart: range.start,
        trimEnd: range.end,
      };
      timelineCursor += range.end - range.start;
      return next;
    });
}

/** Ripple-deletes timeline cuts from independent audio without losing source alignment. */
export function buildSmartTrimAudioTracks<T extends {
  id: string;
  startTime: number;
  duration: number;
  trimStart?: number;
}>(
  tracks: T[],
  cuts: TimeRange[],
  createId: () => string
): T[] {
  const timelineEnd = Math.max(
    0,
    ...cuts.map((cut) => cut.end),
    ...tracks.map((track) => track.startTime + track.duration)
  );
  const normalizedCuts = normalizeCutRanges(cuts, 0, timelineEnd);

  return tracks.flatMap((track) => {
    const trackStart = Math.max(0, track.startTime);
    const trackEnd = Math.max(trackStart, track.startTime + track.duration);
    const keeps = buildKeepRanges(normalizedCuts, trackStart, trackEnd);
    return keeps.map((keep, index) => {
      const sourceOffset = keep.start - trackStart;
      const trimStart = (track.trimStart ?? 0) + sourceOffset;
      return {
        ...track,
        id: index === 0 ? track.id : createId(),
        startTime: mapBoundaryThroughCuts(keep.start, normalizedCuts),
        duration: keep.end - keep.start,
        trimStart: track.trimStart === undefined && sourceOffset === 0 ? undefined : trimStart,
      };
    });
  });
}

export function mapTimeThroughCuts(time: number, cuts: TimeRange[]): number | null {
  let removedBefore = 0;
  for (const cut of cuts) {
    if (time >= cut.end) {
      removedBefore += cut.end - cut.start;
      continue;
    }
    if (time > cut.start) return null;
    break;
  }
  return time - removedBefore;
}

/** Maps an edit boundary through cuts, collapsing boundaries inside a cut. */
export function mapBoundaryThroughCuts(time: number, cuts: TimeRange[]): number {
  let removedBefore = 0;
  for (const cut of [...cuts].sort((a, b) => a.start - b.start)) {
    if (time >= cut.end) {
      removedBefore += cut.end - cut.start;
      continue;
    }
    if (time > cut.start) return cut.start - removedBefore;
    break;
  }
  return time - removedBefore;
}
