import assert from "node:assert/strict";
import test from "node:test";
import { calculateShareExpiration, containsMp4FileTypeBox, mapShareRow, validateShareCreateRequest } from "../lib/recording-shares.ts";

const userId = "123e4567-e89b-42d3-a456-426614174000";
const shareId = "223e4567-e89b-42d3-a456-426614174001";

test("accepts a bounded owner-scoped share request", () => {
    const result = validateShareCreateRequest({
        id: shareId,
        title: "  Product   review  ",
        storagePath: `${userId}/${shareId}.mp4`,
        fileSize: 42_000_000,
        durationSeconds: 72.4,
        expirationDays: 7,
        allowDownloads: false,
    }, userId);
    assert.equal(result.title, "Product review");
    assert.equal(result.expirationDays, 7);
    assert.equal(result.storagePath, `${userId}/${shareId}.mp4`);
});

test("rejects cross-user paths, invalid ids, and oversized videos", () => {
    const base = { id: shareId, title: "Review", storagePath: `${userId}/${shareId}.mp4`, fileSize: 100, expirationDays: null };
    assert.throws(() => validateShareCreateRequest({ ...base, storagePath: `other/${shareId}.mp4` }, userId), /path/i);
    assert.throws(() => validateShareCreateRequest({ ...base, id: "guessable" }, userId), /id/i);
    assert.throws(() => validateShareCreateRequest({ ...base, fileSize: 3 * 1024 * 1024 * 1024 }, userId), /size/i);
});

test("calculates deterministic expiry and maps database rows", () => {
    assert.equal(calculateShareExpiration(1, new Date("2026-07-18T12:00:00.000Z")), "2026-07-19T12:00:00.000Z");
    const share = mapShareRow({
        id: shareId, title: "Review", created_at: "2026-07-18T12:00:00.000Z", expires_at: null,
        revoked_at: null, allow_downloads: true, file_size: 1200, duration_seconds: 4.5,
    });
    assert.equal(share.allowDownloads, true);
    assert.equal(share.durationSeconds, 4.5);
});

test("verifies an MP4 file-type box instead of trusting upload metadata", () => {
    const valid = new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0]);
    const fake = new TextEncoder().encode("this is not an mp4 file");
    assert.equal(containsMp4FileTypeBox(valid), true);
    assert.equal(containsMp4FileTypeBox(fake), false);
});
