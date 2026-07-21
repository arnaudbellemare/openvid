export type RecordingTrackKind = "screen" | "camera";

export interface RecordingDiskMetadata {
  version: 1;
  sessionId: string;
  state: "recording" | "finalizing";
  createdAt: number;
  updatedAt: number;
  startedAt: number;
  screenMimeType: string;
  cameraMimeType?: string;
  cameraConfig?: CameraConfig;
  width?: number;
  height?: number;
  frameRate?: number;
  screenBytes: number;
  cameraBytes: number;
}

export interface RecoverableDiskRecording {
  directoryName: string;
  metadata: RecordingDiskMetadata;
  screenBlob: Blob;
  cameraBlob: Blob | null;
  releaseLease: () => void;
}

export interface RecoverableCameraTrack {
  directoryName: string;
  cameraBlob: Blob;
  cameraConfig: CameraConfig | null;
}

const ROOT_DIRECTORY = "openvid-recordings";
const METADATA_FILE = "session.json";
const SCREEN_FILE = "screen.bin";
const CAMERA_FILE = "camera.bin";
const STALE_SESSION_MS = 15_000;
const LEASE_PREFIX = "openvid-recording:";

type LockManagerWithIfAvailable = LockManager & {
  request<T>(name: string, options: LockOptions & { ifAvailable: true }, callback: (lock: Lock | null) => Promise<T>): Promise<T>;
};

async function acquireLease(directoryName: string): Promise<(() => void) | null> {
  const locks = typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & { locks?: LockManagerWithIfAvailable }).locks;
  if (!locks) return () => undefined;

  let releaseHold: (() => void) | undefined;
  let resolveAcquired: ((value: boolean) => void) | undefined;
  const acquired = new Promise<boolean>((resolve) => { resolveAcquired = resolve; });
  const hold = new Promise<void>((resolve) => { releaseHold = resolve; });
  void locks.request(`${LEASE_PREFIX}${directoryName}`, { mode: "exclusive", ifAvailable: true }, async (lock) => {
    resolveAcquired?.(!!lock);
    if (lock) await hold;
  });
  return await acquired ? () => releaseHold?.() : null;
}

type StorageManagerWithOPFS = StorageManager & {
  getDirectory?: () => Promise<FileSystemDirectoryHandle>;
};

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
};

async function getRootDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === "undefined") return null;
  const storage = navigator.storage as StorageManagerWithOPFS | undefined;
  if (!storage?.getDirectory) return null;
  const opfsRoot = await storage.getDirectory();
  return opfsRoot.getDirectoryHandle(ROOT_DIRECTORY, { create: true });
}

async function writeJson(
  directory: FileSystemDirectoryHandle,
  value: RecordingDiskMetadata
): Promise<void> {
  const handle = await directory.getFileHandle(METADATA_FILE, { create: true });
  const writable = await handle.createWritable();
  await writable.write(JSON.stringify(value));
  await writable.close();
}

async function readJson(
  directory: FileSystemDirectoryHandle
): Promise<RecordingDiskMetadata | null> {
  try {
    const handle = await directory.getFileHandle(METADATA_FILE);
    const file = await handle.getFile();
    return JSON.parse(await file.text()) as RecordingDiskMetadata;
  } catch {
    return null;
  }
}

async function appendCommitted(
  handle: FileSystemFileHandle,
  chunk: Blob
): Promise<number> {
  const existing = await handle.getFile();
  const writable = await handle.createWritable({ keepExistingData: true });
  await writable.seek(existing.size);
  await writable.write(chunk);
  await writable.close();
  return existing.size + chunk.size;
}

export class RecordingDiskSession {
  private screenWrite: Promise<void> = Promise.resolve();
  private cameraWrite: Promise<void> = Promise.resolve();
  private metadataWrite: Promise<void> = Promise.resolve();
  private removed = false;
  private readonly releaseLease: () => void;
  private heartbeat: ReturnType<typeof setInterval>;
  private readonly root: FileSystemDirectoryHandle;
  private readonly directory: FileSystemDirectoryHandle;
  readonly directoryName: string;
  private readonly screenHandle: FileSystemFileHandle;
  private readonly cameraHandle: FileSystemFileHandle | null;
  private metadata: RecordingDiskMetadata;

  private constructor(
    root: FileSystemDirectoryHandle,
    directory: FileSystemDirectoryHandle,
    directoryName: string,
    screenHandle: FileSystemFileHandle,
    cameraHandle: FileSystemFileHandle | null,
    metadata: RecordingDiskMetadata,
    releaseLease: () => void,
  ) {
    this.root = root;
    this.directory = directory;
    this.directoryName = directoryName;
    this.screenHandle = screenHandle;
    this.cameraHandle = cameraHandle;
    this.metadata = metadata;
    this.releaseLease = releaseLease;
    this.heartbeat = setInterval(() => {
      if (this.removed) return;
      this.metadata.updatedAt = Date.now();
      this.metadataWrite = this.metadataWrite
        .then(() => writeJson(this.directory, this.metadata))
        .catch(() => undefined);
    }, 5_000);
  }

  static async create(
    sessionId: string,
    options: {
      hasCamera: boolean;
      screenMimeType: string;
      cameraMimeType?: string;
      cameraConfig?: CameraConfig | null;
      width?: number;
      height?: number;
      frameRate?: number;
    }
  ): Promise<RecordingDiskSession | null> {
    const root = await getRootDirectory();
    if (!root) return null;

    const directoryName = `session-${sessionId}-${Date.now()}`;
    const releaseLease = await acquireLease(directoryName);
    if (!releaseLease) return null;
    const directory = await root.getDirectoryHandle(directoryName, { create: true });
    const screenHandle = await directory.getFileHandle(SCREEN_FILE, { create: true });
    const cameraHandle = options.hasCamera
      ? await directory.getFileHandle(CAMERA_FILE, { create: true })
      : null;
    const now = Date.now();
    const metadata: RecordingDiskMetadata = {
      version: 1,
      sessionId,
      state: "recording",
      createdAt: now,
      updatedAt: now,
      startedAt: now,
      screenMimeType: options.screenMimeType,
      cameraMimeType: options.cameraMimeType,
      cameraConfig: options.cameraConfig ?? undefined,
      width: options.width,
      height: options.height,
      frameRate: options.frameRate,
      screenBytes: 0,
      cameraBytes: 0,
    };
    await writeJson(directory, metadata);
    return new RecordingDiskSession(
      root,
      directory,
      directoryName,
      screenHandle,
      cameraHandle,
      metadata,
      releaseLease,
    );
  }

  append(kind: RecordingTrackKind, chunk: Blob): Promise<void> {
    if (this.removed) return Promise.reject(new Error("Recording disk session was removed."));
    const handle = kind === "screen" ? this.screenHandle : this.cameraHandle;
    if (!handle) return Promise.resolve();

    const append = async () => {
      const bytes = await appendCommitted(handle, chunk);
      if (kind === "screen") this.metadata.screenBytes = bytes;
      else this.metadata.cameraBytes = bytes;
      this.metadata.updatedAt = Date.now();
      this.metadataWrite = this.metadataWrite.then(() => writeJson(this.directory, this.metadata));
      await this.metadataWrite;
    };

    if (kind === "screen") {
      this.screenWrite = this.screenWrite.then(append);
      return this.screenWrite;
    }
    this.cameraWrite = this.cameraWrite.then(append);
    return this.cameraWrite;
  }

  async finalize(): Promise<{ screenBlob: Blob; cameraBlob: Blob | null }> {
    this.metadata.state = "finalizing";
    this.metadata.updatedAt = Date.now();
    await Promise.all([this.screenWrite, this.cameraWrite, this.metadataWrite]);
    await writeJson(this.directory, this.metadata);

    const screenFile = await this.screenHandle.getFile();
    const cameraFile = this.cameraHandle ? await this.cameraHandle.getFile() : null;
    return {
      screenBlob: screenFile.slice(0, screenFile.size, this.metadata.screenMimeType),
      cameraBlob: cameraFile
        ? cameraFile.slice(0, cameraFile.size, this.metadata.cameraMimeType || "video/webm")
        : null,
    };
  }

  async abandon(): Promise<void> {
    if (this.removed) return;
    clearInterval(this.heartbeat);
    await Promise.allSettled([this.screenWrite, this.cameraWrite, this.metadataWrite]);
    this.metadata.updatedAt = Date.now();
    await writeJson(this.directory, this.metadata).catch(() => undefined);
    this.releaseLease();
  }

  async remove(): Promise<void> {
    if (this.removed) return;
    this.removed = true;
    clearInterval(this.heartbeat);
    await Promise.allSettled([this.screenWrite, this.cameraWrite, this.metadataWrite]);
    try {
      await this.root.removeEntry(this.directoryName, { recursive: true });
    } finally {
      this.releaseLease();
    }
  }
}

export async function findRecoverableDiskRecording(
  staleAfterMs = STALE_SESSION_MS
): Promise<RecoverableDiskRecording | null> {
  const root = await getRootDirectory();
  if (!root) return null;

  const candidates: Array<{
    directoryName: string;
    directory: FileSystemDirectoryHandle;
    metadata: RecordingDiskMetadata;
  }> = [];

  for await (const [name, handle] of (root as IterableDirectoryHandle).entries()) {
    if (handle.kind !== "directory") continue;
    const directory = handle as FileSystemDirectoryHandle;
    const metadata = await readJson(directory);
    if (!metadata || Date.now() - metadata.updatedAt < staleAfterMs) continue;
    if (metadata.screenBytes <= 0) continue;
    candidates.push({ directoryName: name, directory, metadata });
  }

  candidates.sort((a, b) => b.metadata.updatedAt - a.metadata.updatedAt);
  let latest: (typeof candidates)[number] | undefined;
  let releaseLease: (() => void) | null = null;
  for (const candidate of candidates) {
    releaseLease = await acquireLease(candidate.directoryName);
    if (releaseLease) {
      latest = candidate;
      break;
    }
  }
  if (!latest || !releaseLease) return null;

  try {
    const screenHandle = await latest.directory.getFileHandle(SCREEN_FILE);
    const screenFile = await screenHandle.getFile();
    let cameraBlob: Blob | null = null;
    try {
      const cameraHandle = await latest.directory.getFileHandle(CAMERA_FILE);
      const cameraFile = await cameraHandle.getFile();
      if (cameraFile.size > 0) {
        cameraBlob = cameraFile.slice(
          0,
          cameraFile.size,
          latest.metadata.cameraMimeType || "video/webm"
        );
      }
    } catch {
      // A camera track is optional.
    }
    return {
      directoryName: latest.directoryName,
      metadata: latest.metadata,
      screenBlob: screenFile.slice(0, screenFile.size, latest.metadata.screenMimeType),
      cameraBlob,
      releaseLease,
    };
  } catch (error) {
    releaseLease();
    throw error;
  }
}

export async function removeRecoverableDiskRecording(directoryName: string): Promise<void> {
  const root = await getRootDirectory();
  if (!root) return;
  await root.removeEntry(directoryName, { recursive: true });
}

export async function findRecoverableCameraTrack(
  nativeSessionId: string
): Promise<RecoverableCameraTrack | null> {
  const root = await getRootDirectory();
  if (!root) return null;
  const expectedSessionId = `native-camera-${nativeSessionId}`;
  let latest: {
    directoryName: string;
    directory: FileSystemDirectoryHandle;
    metadata: RecordingDiskMetadata;
  } | null = null;

  for await (const [name, handle] of (root as IterableDirectoryHandle).entries()) {
    if (handle.kind !== "directory") continue;
    const directory = handle as FileSystemDirectoryHandle;
    const metadata = await readJson(directory);
    if (!metadata || metadata.sessionId !== expectedSessionId || metadata.cameraBytes <= 0) continue;
    if (!latest || metadata.updatedAt > latest.metadata.updatedAt) {
      latest = { directoryName: name, directory, metadata };
    }
  }
  if (!latest) return null;
  try {
    const handle = await latest.directory.getFileHandle(CAMERA_FILE);
    const file = await handle.getFile();
    if (file.size <= 0) return null;
    return {
      directoryName: latest.directoryName,
      cameraBlob: file.slice(0, file.size, latest.metadata.cameraMimeType || "video/webm"),
      cameraConfig: latest.metadata.cameraConfig ?? null,
    };
  } catch {
    return null;
  }
}
import type { CameraConfig } from "@/types/camera.types";
