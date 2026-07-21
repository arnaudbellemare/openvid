import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

function keys(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
}

test("all supported locales have identical message-key coverage", async () => {
  const locales = ["en", "es", "ko", "ru"];
  const messages = await Promise.all(locales.map(async (locale) =>
    JSON.parse(await readFile(new URL(`../messages/${locale}.json`, import.meta.url), "utf8")) as unknown
  ));
  const expected = keys(messages[0]).sort();
  for (let index = 1; index < locales.length; index++) {
    assert.deepEqual(keys(messages[index]).sort(), expected, `${locales[index]} messages drifted from English`);
  }
});
