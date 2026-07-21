---
name: recorder-editor
description: Working with the Recorder (OpenVid) editor — getting media in (upload cache, IndexedDB, sidecar pairing), the clip/timeline model, zoom fragments, captions and local transcription, and exporting. Use when importing a recording into the editor, adding captions or zoom, changing timeline behaviour, or exporting a video.
metadata:
  tags: recorder, openvid, editor, timeline, captions, export
---

# Recorder editor

The editor is a client-side Next.js route: `app/[locale]/(editor)/editor/page.tsx`, reached at
`/{locale}/editor?mode=video` (or `?mode=photo`). Mode comes from `useEditorMode`. Everything is
local — media never leaves the browser.

## Getting media in

The editor **does not** accept a video via URL parameter. On mount it resolves media from three
local sources in parallel and picks the newest by timestamp:

```ts
loadUploadedVideo()        // metadata (useVideoUpload)
loadVideoFromIndexedDB()   // a browser recording (useScreenRecording)
getUploadedVideo()         // the blob (lib/video-upload-cache.ts)
```

`lib/video-upload-cache.ts` is IndexedDB `openvid-uploaded-videos` → store `videos` → single key
`current-uploaded-video`, holding a `CachedUploadedVideo` (blob + fileName/duration/width/height/
aspectRatio + `interactions`/`cursorSamples`/`keystrokes`).

**The supported way to add media is the upload path, not writing IndexedDB by hand.**
`ToolsSidebar` exposes a file input and a dropzone that both resolve to:

```ts
onVideoUpload(video: File, sidecar?: File)
```

It picks the video file and any file ending in `.openvid.json` out of the dropped/selected set.
Accepted: `video/mp4,video/webm,video/quicktime,video/x-matroska,.openvid.json,application/json`.

Always pass the **`.mp4` + `.openvid.json` together** for a native capture — the sidecar is what
supplies click/cursor/keystroke tracks. See the `recorder-capture` skill for how that pair is made.

To load a file programmatically (tests, automation), fetch it and dispatch a real `drop` on the
dropzone with a populated `DataTransfer`. Note that assigning `input.files` is blocked in some
sandboxed/automation browsers, while the `drop` path works.

## Clip and timeline model

- A video track is a list of `VideoTrackClip` (`types/video-track.types.ts`). Helpers:
  `calculateTotalDuration`, `findNextClipPosition`, `getClipAtTime`, `splitClipAtTime`.
- Clips reference reusable media in the videos library (`lib/videos-library.ts`,
  `getLibraryVideo` / `addVideoToLibrary`) rather than duplicating blobs.
- `TrimRange` (`{ start, end }`) is separate from clip layout — trimming does not delete media.
- Editor state is `EditorState` (`types/editor-state.types.ts`, `createInitialEditorState`), with
  undo/redo via `useUndoRedo`. Route mutations through the existing state setters so history stays
  consistent.

## Zoom fragments

`generateAutomaticZoomFragments(interactions, duration)` in `lib/automatic-zoom-planner.ts` turns
sidecar click interactions into `ZoomFragment`s. If there are no interactions, the editor falls back
to `generateDefaultZoomFragments(duration)`. So a recording with an empty `interactions` array still
gets sensible zoom — it just is not click-aware.

## Captions

Captions are `CaptionCue[]` with a `CaptionConfig` (`DEFAULT_CAPTION_CONFIG`). Transcription is
**local**, via Transformers.js — nothing is uploaded.

```ts
buildTimelineTranscriptionAudio({ ... })   // lib/local-transcription.ts — timeline-aware audio
transcribeLocally({ samples, language, signal, onProgress })  // lib/local-transcription-client.ts
transcriptionChunksToCaptionCues(...)      // chunks -> cues
```

`TranscriptionLanguage` is `"auto" | "english" | "spanish" | "russian" | "korean"`. The flow is
cancellable — pass an `AbortSignal` and surface `TranscriptionProgress`. `CaptionsMenu` is the UI.

## Export

`useVideoExport` → `exportVideo(settings: ExportSettings)`. Quality is
`ExportQuality = "4k" | "2k" | "1080p" | "720p" | "480p" | "gif" | "webm-alpha"`.

- Dimensions are **aspect-preserving**: the target box is fitted to the source ratio, not stretched.
- `"gif"` and `"webm-alpha"` (or `transparentBackground`) take distinct encoder branches.
- Encoding uses ffmpeg.wasm (`@ffmpeg/ffmpeg`) plus `mediabunny`; audio goes through
  `buildAudioEnhancementFilter` and `intersectTimelineAudio`.
- Export delivers via `downloadBlob`, or hands the blob back through `settings.onBlobReady`.

Exports are CPU-heavy and run in the browser — always drive `ExportProgress` in the UI and keep the
operation cancellable.

## Conventions

- Types live in `types/*.types.ts` and are re-exported from `types/index.ts`; import from `@/types`.
- Prefer existing hooks (`useActiveTool`, `useVideoThumbnails`, `useImageProjects`) over new state.
- Keep work client-side and local-first; the only server routes are loopback native capture and
  optional sharing.
