import assert from "node:assert/strict";
import test from "node:test";
import {
  findRecoverableDiskRecording,
  findRecoverableCameraTrack,
  markRecordingJournalImported,
  pruneImportedJournals,
  RecordingDiskSession,
} from "../lib/recording-disk-session.ts";

// Counts every byte handed to the OPFS layer, so a regression that rewrites the
// whole journal per chunk shows up as quadratic write volume.
let bytesWritten = 0;

class MemoryFileHandle {
  readonly kind = "file" as const;
  private bytes = new Uint8Array();

  async getFile(): Promise<File> {
    return new File([this.bytes], "memory.bin");
  }

  async createWritable(options?: { keepExistingData?: boolean }) {
    let position = 0;
    let working = options?.keepExistingData ? this.bytes.slice() : new Uint8Array();
    bytesWritten += working.length;
    return {
      seek: async (next: number) => { position = next; },
      write: async (value: string | Blob) => {
        const incoming = typeof value === "string"
          ? new TextEncoder().encode(value)
          : new Uint8Array(await value.arrayBuffer());
        bytesWritten += incoming.length;
        const required = position + incoming.length;
        if (working.length < required) {
          const expanded = new Uint8Array(required);
          expanded.set(working);
          working = expanded;
        }
        working.set(incoming, position);
        position += incoming.length;
      },
      close: async () => { this.bytes = working; },
    };
  }
}

class MemoryDirectoryHandle {
  readonly kind = "directory" as const;
  private readonly entriesMap = new Map<string, MemoryDirectoryHandle | MemoryFileHandle>();

  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    const existing = this.entriesMap.get(name);
    if (existing instanceof MemoryDirectoryHandle) return existing;
    if (!options?.create) throw new Error("Directory not found");
    const directory = new MemoryDirectoryHandle();
    this.entriesMap.set(name, directory);
    return directory;
  }

  async getFileHandle(name: string, options?: { create?: boolean }) {
    const existing = this.entriesMap.get(name);
    if (existing instanceof MemoryFileHandle) return existing;
    if (!options?.create) throw new Error("File not found");
    const file = new MemoryFileHandle();
    this.entriesMap.set(name, file);
    return file;
  }

  async removeEntry(name: string) {
    this.entriesMap.delete(name);
  }

  async *entries() {
    yield* this.entriesMap.entries();
  }
}

class MemoryLockManager {
  private readonly held = new Set<string>();

  async request<T>(name: string, _options: LockOptions, callback: (lock: Lock | null) => Promise<T>): Promise<T> {
    if (this.held.has(name)) return callback(null);
    this.held.add(name);
    try {
      return await callback({ name, mode: "exclusive" } as Lock);
    } finally {
      this.held.delete(name);
    }
  }
}

test("does not recover a journal while another tab owns its recording lease", async () => {
  const root = new MemoryDirectoryHandle();
  const locks = new MemoryLockManager();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { storage: { getDirectory: async () => root }, locks },
  });

  const session = await RecordingDiskSession.create("live", {
    hasCamera: false,
    screenMimeType: "video/webm",
  });
  assert.ok(session);
  await session.append("screen", new Blob(["still-recording"]));
  assert.equal(await findRecoverableDiskRecording(0), null);

  await session.abandon();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const recovery = await findRecoverableDiskRecording(0);
  assert.ok(recovery);
  recovery.releaseLease();
  await session.remove();
});

test("OPFS recording session appends ordered screen and camera chunks", async () => {
  const root = new MemoryDirectoryHandle();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { storage: { getDirectory: async () => root } },
  });

  const session = await RecordingDiskSession.create("test", {
    hasCamera: true,
    screenMimeType: "video/webm",
    cameraMimeType: "video/webm",
    width: 1920,
    height: 1080,
    frameRate: 60,
  });
  assert.ok(session);

  await Promise.all([
    session.append("screen", new Blob(["screen-a"])),
    session.append("screen", new Blob(["screen-b"])),
    session.append("camera", new Blob(["camera-a"])),
  ]);

  const result = await session.finalize();
  assert.equal(await result.screenBlob.text(), "screen-ascreen-b");
  assert.equal(await result.cameraBlob?.text(), "camera-a");
  assert.equal(result.screenBlob.type, "video/webm");

  await session.abandon();
  const recovery = await findRecoverableDiskRecording(0);
  assert.ok(recovery);
  assert.equal(await recovery.screenBlob.text(), "screen-ascreen-b");
  assert.equal(await recovery.cameraBlob?.text(), "camera-a");
  assert.equal(recovery.metadata.width, 1920);
  assert.equal(recovery.metadata.frameRate, 60);

  await session.remove();
});

test("writes each chunk once instead of rewriting the journal", async () => {
  const root = new MemoryDirectoryHandle();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { storage: { getDirectory: async () => root } },
  });

  const session = await RecordingDiskSession.create("linear", {
    hasCamera: false,
    screenMimeType: "video/webm",
  });
  assert.ok(session);

  const chunkCount = 40;
  const chunkBytes = 1024;
  const payload = chunkCount * chunkBytes;
  bytesWritten = 0;
  for (let index = 0; index < chunkCount; index += 1) {
    await session.append("screen", new Blob([new Uint8Array(chunkBytes)]));
  }

  // Appending in place would copy the whole journal per chunk, costing
  // ~chunkCount/2 times the payload. Segmented writes stay proportional to it.
  assert.ok(
    bytesWritten < payload * 5,
    `expected roughly linear write volume, wrote ${bytesWritten} bytes for a ${payload}-byte recording`,
  );

  const { screenBlob } = await session.finalize();
  assert.equal(screenBlob.size, payload);
  await session.remove();
});

test("refuses further chunks once the lease has been handed back", async () => {
  const root = new MemoryDirectoryHandle();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { storage: { getDirectory: async () => root }, locks: new MemoryLockManager() },
  });

  const session = await RecordingDiskSession.create("closed", {
    hasCamera: false,
    screenMimeType: "video/webm",
  });
  assert.ok(session);
  await session.append("screen", new Blob(["kept"]));
  await session.abandon();

  await assert.rejects(() => session.append("screen", new Blob(["lost"])));
  const recovery = await findRecoverableDiskRecording(0);
  assert.ok(recovery);
  assert.equal(await recovery.screenBlob.text(), "kept");
  recovery.releaseLease();
  await session.remove();
});

test("retains an imported journal and stops re-importing it", async () => {
  const root = new MemoryDirectoryHandle();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { storage: { getDirectory: async () => root } },
  });

  const session = await RecordingDiskSession.create("kept", {
    hasCamera: false,
    screenMimeType: "video/webm",
  });
  assert.ok(session);
  await session.append("screen", new Blob(["payload"]));
  const { screenBlob } = await session.finalize();
  assert.equal(await screenBlob.text(), "payload");

  // The stored Blob reads through to these files, so they must survive.
  await session.retain();
  assert.equal(await findRecoverableDiskRecording(0), null, "an imported journal must not be re-imported");
  const journals = await root.getDirectoryHandle("openvid-recordings");
  const kept = await journals.getDirectoryHandle(session.directoryName);
  assert.ok(await kept.getFileHandle("screen-000000.bin"), "retained journal keeps its segments");

  // Superseded journals are reclaimed; the live one is not.
  const superseded = await RecordingDiskSession.create("superseded", {
    hasCamera: false,
    screenMimeType: "video/webm",
  });
  assert.ok(superseded);
  await superseded.append("screen", new Blob(["old"]));
  await superseded.retain();

  const removed = await pruneImportedJournals(session.directoryName);
  assert.deepEqual(removed, [superseded.directoryName]);
  const names: string[] = [];
  for await (const [name] of journals.entries()) names.push(name);
  assert.deepEqual(names, [session.directoryName]);
});

test("marking a recovered journal imported keeps its bytes readable", async () => {
  const root = new MemoryDirectoryHandle();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { storage: { getDirectory: async () => root } },
  });

  const session = await RecordingDiskSession.create("recovered", {
    hasCamera: false,
    screenMimeType: "video/webm",
  });
  assert.ok(session);
  await session.append("screen", new Blob(["crashed"]));
  await session.abandon();

  const recovery = await findRecoverableDiskRecording(0);
  assert.ok(recovery);
  await markRecordingJournalImported(recovery.directoryName);
  recovery.releaseLease();

  assert.equal(await recovery.screenBlob.text(), "crashed", "the imported blob stays readable");
  assert.equal(await findRecoverableDiskRecording(0), null, "and is not offered for recovery again");
});

test("recovers an independent native presenter camera journal", async () => {
  const root = new MemoryDirectoryHandle();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { storage: { getDirectory: async () => root } },
  });

  const cameraConfig = {
    enabled: true,
    deviceId: "camera-1",
    shape: "circle" as const,
    size: 0.22,
    position: { x: 0.84, y: 0.82 },
    corner: "bottom-right" as const,
    mirror: true,
  };
  const session = await RecordingDiskSession.create("native-camera-session-123", {
    hasCamera: true,
    screenMimeType: "application/octet-stream",
    cameraMimeType: "video/webm",
    cameraConfig,
  });
  assert.ok(session);
  await session.append("camera", new Blob(["presenter-track"]));
  await session.abandon();

  const recovery = await findRecoverableCameraTrack("session-123");
  assert.ok(recovery);
  assert.equal(await recovery.cameraBlob.text(), "presenter-track");
  assert.equal(recovery.cameraBlob.type, "video/webm");
  assert.deepEqual(recovery.cameraConfig, cameraConfig);

  await session.remove();
});
