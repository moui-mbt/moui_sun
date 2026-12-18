import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  findForbiddenRuntimeClosure,
  findForbiddenProductionDependencies,
  findMouiRegistryPins,
  findSkiaWorkspaceMembers,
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
  assert.deepEqual(findSkiaWorkspaceMembers(), []);
});

test("the closure scan rejects a production Skia import and allows the benchmark", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-closure-"));
  try {
    mkdirSync(join(root, "moui_sun_renderer"), { recursive: true });
    writeFileSync(
      join(root, "moui_sun_renderer/moon.mod"),
      'name = "wzzc-dev/moui_sun_renderer"\nimport {\n  "wzzc-dev/moui_skia@0.11.2",\n}\n',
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

test("the workspace rejects Skia members by path or module name", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-skia-member-"));
  try {
    mkdirSync(join(root, "moui_skia"), { recursive: true });
    mkdirSync(join(root, "renamed_skia"), { recursive: true });
    writeFileSync(
      join(root, "moon.work"),
      [
        "members = [",
        '  "./moui_skia",',
        '  "./renamed_skia",',
        "]",
      ].join("\n"),
    );
    writeFileSync(
      join(root, "renamed_skia/moon.mod"),
      'name = "wzzc-dev/moui_skia_renderer"\nversion = "0.11.2"\n',
    );

    const violations = findSkiaWorkspaceMembers(root);
    assert.equal(violations.length, 2);
    assert.match(violations[0], /moui_skia: workspace path/);
    assert.match(
      violations[1],
      /renamed_skia\/moon.mod: workspace module name wzzc-dev\/moui_skia_renderer is forbidden/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the runtime closure rejects Skia reached from the MoUI base", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-runtime-closure-"));
  try {
    mkdirSync(join(root, "moui"), { recursive: true });
    writeFileSync(
      join(root, "moon.work"),
      'members = [\n  "./moui",\n]\n',
    );
    writeFileSync(
      join(root, "moui/moon.mod"),
      'name = "wzzc-dev/moui"\nversion = "0.11.2"\n',
    );
    writeFileSync(
      join(root, "moui/moon.pkg"),
      'import {\n  "wzzc-dev/moui_skia/native" @skia_native,\n}\n',
    );

    assert.deepEqual(findForbiddenRuntimeClosure(root), [
      "moui/moon.pkg: wzzc-dev/moui_skia",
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
    '"wzzc-dev/moui@0.11.2"',
    '"wzzc-dev/moui_skia@0.11.2"',
    '"wzzc-dev/moui_skia_renderer@0.11.2"',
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
