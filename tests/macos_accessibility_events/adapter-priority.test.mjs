import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const adapter = readFileSync(
  resolve(
    repoRoot,
    "moui_sun_renderer/accessibility/macos/native/macos_accessibility.mm",
  ),
  "utf8",
);

test("macOS adapter maps announcement priorities to public AppKit constants", () => {
  const priorityMapping = adapter.match(
    /NSNumber\s*\*\s*priorityValue\s*=\s*priority[\s\S]*?;/,
  );
  assert.ok(priorityMapping, "adapter priority mapping must be present");
  assert.match(priorityMapping[0], /NSAccessibilityPriorityHigh/);
  assert.match(priorityMapping[0], /NSAccessibilityPriorityMedium/);
  assert.doesNotMatch(priorityMapping[0], /@\(1\.0\)|@\(0\.5\)/);
  assert.match(adapter, /NSAccessibilityAnnouncementKey\s*:/);
  assert.match(adapter, /NSAccessibilityPriorityKey\s*:/);
});
