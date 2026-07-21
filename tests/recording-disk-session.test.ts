import assert from "node:assert/strict";
import test from "node:test";
import {
  findRecoverableDiskRecording,
  findRecoverableCameraTrack,
  RecordingDiskSession,
} from "../lib/recording-disk-session.ts";

class MemoryFileHandle {
  readonly kind = "file" as const;
  private bytes = new Uint8Array();

  async getFile(): Promise<File> {
    return new File([this.bytes], "memory.bin");
  }

  async createWritable(options?: { keepExistingData?: boolean }) {
    let position = 0;
    let working = options?.keepExistingData ? this.bytes.slice() : new Uint8Array();
    return {
      seek: async (next: number) => { position = next; },
      write: async (value: string | Blob) => {
        const incoming = typeof value === "string"
          ? new TextEncoder().encode(value)
          : new Uint8Array(await value.arrayBuffer());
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
