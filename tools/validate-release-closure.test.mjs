import assert from "node:assert/strict";
import test from "node:test";
import {
  parseMoonWorkMembers,
  validateRepo,
} from "./validate-release-closure.mjs";

test("the checked-in lab satisfies the release closure", () => {
  const result = validateRepo();
  assert.deepEqual(result.errors, []);
});

test("moon.work parsing rejects a missing members array", () => {
  assert.deepEqual(parseMoonWorkMembers("members = []").members, []);
  assert.match(parseMoonWorkMembers("nothing = true").error, /members array/);
});

test("absolute workspace members are visible to the validator", () => {
  const text = 'members = [\n  "./moui_sun",\n  "/tmp/MoUI",\n]';
  assert.deepEqual(parseMoonWorkMembers(text).members, ["./moui_sun", "/tmp/MoUI"]);
  assert.ok(parseMoonWorkMembers(text).members.some(member => member.startsWith("/")));
});
