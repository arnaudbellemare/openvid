import assert from "node:assert/strict";
import test from "node:test";
import { GET, POST } from "../app/api/native-capture/route.ts";

// The route refuses every command until a companion binary is executable, so
// without this the request-validation assertions below would all read 503 and
// pass for the wrong reason. The path is only probed, never spawned by these
// tests. Read lazily by the route, so setting it here is enough.
process.env.OPENVID_NATIVE_CAPTURE_BINARY = process.execPath;

// Availability is macOS-only by design; elsewhere every response is 503.
const macOnly = { skip: process.platform === "darwin" ? false : "native capture is macOS-only" };

test("reports native capture availability only to the local OpenVid host", async () => {
  const local = await GET(new Request("http://127.0.0.1:3000/api/native-capture?action=availability"));
  assert.equal(local.status, 200);
  const localBody = await local.json() as { available: boolean };
  assert.equal(typeof localBody.available, "boolean");

  const remote = await GET(new Request("https://openvid.example/api/native-capture?action=sources"));
  assert.equal(remote.status, 503);
});

test("finds a companion binary once one is executable", macOnly, async () => {
  const local = await GET(new Request("http://127.0.0.1:3000/api/native-capture?action=availability"));
  const body = await local.json() as { available: boolean; reason?: string };
  assert.equal(body.available, true, body.reason);
});

test("accepts equivalent loopback aliases but rejects cross-site commands", macOnly, async () => {
  const localAlias = await POST(new Request("http://127.0.0.1:3000/api/native-capture", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ action: "unknown" }),
  }));
  assert.equal(localAlias.status, 404);

  const crossSite = await POST(new Request("http://127.0.0.1:3000/api/native-capture", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example" },
    body: JSON.stringify({ action: "unknown" }),
  }));
  assert.equal(crossSite.status, 503);
});

test("rejects oversized and non-object command bodies", macOnly, async () => {
  const oversized = await POST(new Request("http://127.0.0.1:3000/api/native-capture", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "unknown", padding: "x".repeat(70 * 1024) }),
  }));
  assert.equal(oversized.status, 413);

  const nonObject = await POST(new Request("http://127.0.0.1:3000/api/native-capture", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "null",
  }));
  assert.equal(nonObject.status, 400);
});
