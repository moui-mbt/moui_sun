import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  findForbiddenProductionDependencies,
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

test("the checked-in lab has no Skia dependency outside the optional package", () => {
  assert.deepEqual(findForbiddenProductionDependencies(), []);
});

test("the closure scan rejects a production Skia import and allows the benchmark", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-closure-"));
  try {
    mkdirSync(join(root, "moui_sun_renderer"), { recursive: true });
    writeFileSync(
      join(root, "moui_sun_renderer/moon.mod"),
      'name = "wzzc-dev/moui_sun_renderer"\nimport {\n  "wzzc-dev/moui_skia@0.11.0",\n}\n',
    );
    assert.deepEqual(findForbiddenProductionDependencies(root), [
      "moui_sun_renderer/moon.mod: wzzc-dev/moui_skia",
    ]);

    mkdirSync(join(root, "benchmarks/performance_budget"), { recursive: true });
    writeFileSync(
      join(root, "benchmarks/performance_budget/moon.pkg"),
      'import {\n  "wzzc-dev/moui_skia/native" @skia_native,\n}\n',
    );
    assert.deepEqual(findForbiddenProductionDependencies(root), [
      "moui_sun_renderer/moon.mod: wzzc-dev/moui_skia",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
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
    '"wzzc-dev/moui_sun@0.11.0"',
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
