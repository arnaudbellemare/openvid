export type RecordingInteractionType = "click" | "focus";

export interface RecordingInteraction {
  id: string;
  type: RecordingInteractionType;
  time: number;
  x: number;
  y: number;
  source: "browser-extension" | "native";
  targetHint?: "button" | "link" | "input" | "other";
}
