import type { RecordingInteraction } from "@/types/interaction.types";
import type { ZoomFragment } from "@/types/zoom.types";

const MIN_FRAGMENT_DURATION = 2.4;
const MAX_FRAGMENT_DURATION = 5.5;
const ENTRY_LEAD = 0.45;
const EXIT_TAIL = 1.65;
const MERGE_TIME_GAP = 0.8;
const MERGE_DISTANCE = 0.2;
const MAX_AUTOMATIC_ZOOMS = 24;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function distance(a: RecordingInteraction, b: RecordingInteraction): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function focusPercent(value: number): number {
  return Math.round(clamp(value * 100, 8, 92) * 1000) / 1000;
}

function makeFragment(
  interaction: RecordingInteraction,
  videoDuration: number,
  index: number
): ZoomFragment {
  const startTime = clamp(interaction.time - ENTRY_LEAD, 0, videoDuration);
  const desiredEnd = Math.max(
    startTime + MIN_FRAGMENT_DURATION,
    interaction.time + EXIT_TAIL
  );
  return {
    id: `auto_zoom_${interaction.id || index}`,
    startTime,
    endTime: clamp(desiredEnd, startTime, videoDuration),
    zoomLevel: interaction.targetHint === "input" ? 4.2 : interaction.type === "click" ? 3.6 : 2.8,
    speed: 6.5,
    focusX: focusPercent(interaction.x),
    focusY: focusPercent(interaction.y),
    movementEnabled: false,
  };
}

export function generateAutomaticZoomFragments(
  interactions: RecordingInteraction[],
  videoDuration: number
): ZoomFragment[] {
  if (!Number.isFinite(videoDuration) || videoDuration <= 0) return [];

  const usable = interactions
    .filter((event) =>
      Number.isFinite(event.time) &&
      Number.isFinite(event.x) &&
      Number.isFinite(event.y) &&
      event.time >= 0 &&
      event.time <= videoDuration &&
      event.x >= 0 && event.x <= 1 &&
      event.y >= 0 && event.y <= 1
    )
    .sort((a, b) => a.time - b.time);

  const fragments: ZoomFragment[] = [];
  let previousInteraction: RecordingInteraction | null = null;

  for (const interaction of usable) {
    const previous = fragments.at(-1);
    if (previous && previousInteraction) {
      const timeGap = interaction.time - previousInteraction.time;
      const spatialDistance = distance(interaction, previousInteraction);

      if (timeGap <= MERGE_TIME_GAP && spatialDistance <= MERGE_DISTANCE) {
        previous.endTime = clamp(
          Math.max(previous.endTime, interaction.time + EXIT_TAIL),
          previous.startTime,
          Math.min(videoDuration, previous.startTime + MAX_FRAGMENT_DURATION)
        );
        previous.focusX = focusPercent((previousInteraction.x + interaction.x) / 2);
        previous.focusY = focusPercent((previousInteraction.y + interaction.y) / 2);
        previous.zoomLevel = Math.max(previous.zoomLevel, interaction.targetHint === "input" ? 4.2 : 3.6);
        previousInteraction = interaction;
        continue;
      }

      if (interaction.time - ENTRY_LEAD < previous.endTime) {
        if (spatialDistance <= 0.45) {
          previous.movementEnabled = true;
          previous.movementEndX = focusPercent(interaction.x);
          previous.movementEndY = focusPercent(interaction.y);
          previous.endTime = clamp(
            interaction.time + EXIT_TAIL,
            previous.startTime + MIN_FRAGMENT_DURATION,
            Math.min(videoDuration, previous.startTime + MAX_FRAGMENT_DURATION)
          );
          previousInteraction = interaction;
          continue;
        }

        previous.endTime = Math.max(previous.startTime + 0.8, interaction.time - ENTRY_LEAD - 0.08);
      }
    }

    const fragment = makeFragment(interaction, videoDuration, fragments.length);
    if (fragment.endTime - fragment.startTime >= 0.8) fragments.push(fragment);
    previousInteraction = interaction;
    if (fragments.length >= MAX_AUTOMATIC_ZOOMS) break;
  }

  return fragments;
}
