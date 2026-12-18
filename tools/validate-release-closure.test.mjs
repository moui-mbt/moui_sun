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
  REQUIRED_WORK_MEMBERS,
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

test("the vendored MoUI base is a required workspace member", () => {
  assert.ok(REQUIRED_WORK_MEMBERS.includes("./vendor/MoUI/moui"));

  const root = mkdtempSync(join(tmpdir(), "moui-sun-vendor-required-"));
  try {
    for (const directory of ["moui_sun", "moui_sun_renderer", "tests", "tools"]) {
      mkdirSync(join(root, directory), { recursive: true });
    }
    writeFileSync(
      join(root, "moon.work"),
      [
        "members = [",
        '  "./moui_sun",',
        '  "./moui_sun_renderer",',
        '  "./tests",',
        '  "./tools",',
        "]",
      ].join("\n"),
    );
    const { errors } = validateRepo(root);
    assert.ok(
      errors.includes(
        "moon.work is missing required member: ./vendor/MoUI/moui",
      ),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the workspace rejects Skia members by path or module name", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-skia-member-"));
  try {
    mkdirSync(join(root, "vendor/MoUI/moui_skia"), { recursive: true });
    mkdirSync(join(root, "vendor/MoUI/renamed_skia"), { recursive: true });
    writeFileSync(
      join(root, "moon.work"),
      [
        "members = [",
        '  "./vendor/MoUI/moui_skia",',
        '  "./vendor/MoUI/renamed_skia",',
        "]",
      ].join("\n"),
    );
    writeFileSync(
      join(root, "vendor/MoUI/renamed_skia/moon.mod"),
      'name = "wzzc-dev/moui_skia_renderer"\nversion = "0.11.0"\n',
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

test("the runtime closure rejects Skia reached from the vendored base", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-runtime-closure-"));
  try {
    mkdirSync(join(root, "vendor/MoUI/moui"), { recursive: true });
    writeFileSync(
      join(root, "moon.work"),
      'members = [\n  "./vendor/MoUI/moui",\n]\n',
    );
    writeFileSync(
      join(root, "vendor/MoUI/moui/moon.mod"),
      'name = "wzzc-dev/moui"\nversion = "0.11.0"\n',
    );
    writeFileSync(
      join(root, "vendor/MoUI/moui/moon.pkg"),
      'import {\n  "wzzc-dev/moui_skia/native" @skia_native,\n}\n',
    );

    assert.deepEqual(findForbiddenRuntimeClosure(root), [
      "vendor/MoUI/moui/moon.pkg: wzzc-dev/moui_skia",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("non-workspace vendor modules are not production-scanned", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-vendor-scan-"));
  try {
    mkdirSync(join(root, "vendor/MoUI/moui"), { recursive: true });
    mkdirSync(join(root, "vendor/MoUI/moui_skia"), { recursive: true });
    mkdirSync(join(root, "vendor/MoUI/moui_text_providers"), {
      recursive: true,
    });
    writeFileSync(
      join(root, "moon.work"),
      'members = [\n  "./vendor/MoUI/moui",\n]\n',
    );
    writeFileSync(
      join(root, "vendor/MoUI/moui/moon.mod"),
      'name = "wzzc-dev/moui"\nversion = "0.11.0"\n',
    );
    writeFileSync(
      join(root, "vendor/MoUI/moui_skia/moon.mod"),
      'name = "wzzc-dev/moui_skia"\nversion = "0.11.0"\nimport {\n  "wzzc-dev/moui_skia/native",\n}\n',
    );
    writeFileSync(
      join(root, "vendor/MoUI/moui_text_providers/moon.pkg"),
      'import {\n  "wzzc-dev/moui_skia_renderer",\n}\n',
    );

    assert.deepEqual(findForbiddenProductionDependencies(root), []);

    writeFileSync(
      join(root, "vendor/MoUI/moui/moon.pkg"),
      'import {\n  "wzzc-dev/moui_skia/native",\n}\n',
    );
    assert.deepEqual(findForbiddenProductionDependencies(root), [
      "vendor/MoUI/moui/moon.pkg: wzzc-dev/moui_skia/native",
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
