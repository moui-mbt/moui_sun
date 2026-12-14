import assert from "node:assert/strict";
import test from "node:test";
import {
  findMouiRegistryPins,
  MOUI_REGISTRY_VERSION,
  parseMoonWorkMembers,
  validateRepo,
} from "./validate-release-closure.mjs";

test("the checked-in lab satisfies the release closure", () => {
  const result = validateRepo();
  assert.deepEqual(result.errors, []);
  assert.equal(result.release.baseDependency.version, MOUI_REGISTRY_VERSION);
  assert.equal(result.release.baseDependency.pinnedCommit, undefined);
});

test("moon.work parsing rejects a missing members array", () => {
  assert.deepEqual(parseMoonWorkMembers("members = []").members, []);
  assert.match(parseMoonWorkMembers("nothing = true").error, /members array/);
});

test("MoUI dependency pins are exact and exclude Sun modules", () => {
  const text = [
    '"wzzc-dev/moui@0.11.0"',
    '"wzzc-dev/moui_skia@0.11.0"',
    '"wzzc-dev/moui_skia_renderer@0.11.0"',
    '"wzzc-dev/moui_sun@0.10.7"',
  ].join("\n");
  assert.deepEqual(findMouiRegistryPins(text), [
    ["wzzc-dev/moui", MOUI_REGISTRY_VERSION],
    ["wzzc-dev/moui_skia", MOUI_REGISTRY_VERSION],
    ["wzzc-dev/moui_skia_renderer", MOUI_REGISTRY_VERSION],
  ]);
});

test("absolute workspace members are visible to the validator", () => {
  const text = 'members = [\n  "./moui_sun",\n  "/tmp/MoUI",\n]';
  assert.deepEqual(parseMoonWorkMembers(text).members, ["./moui_sun", "/tmp/MoUI"]);
  assert.ok(parseMoonWorkMembers(text).members.some(member => member.startsWith("/")));
});
