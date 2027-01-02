import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

import {
  ACCESSIBILITY_ADAPTER,
  ACCESSIBILITY_BUILD_BOUNDARY,
  ACCESSIBILITY_BUILD_KIND,
  ACCESSIBILITY_BUILD_ROUTE,
  ACCESSIBILITY_PORTABLE_FALLBACK,
  validateAccessibilityBuildReport,
} from "../../scripts/harmonyos/validate-accessibility-build.mjs";

const SCRIPT = resolve(
  "scripts/harmonyos/validate-accessibility-build.mjs",
);

function skippedReport(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_BUILD_KIND,
    status: "skipped",
    sourceOnly: true,
    runtimeObserved: false,
    arkuiRuntimeObserved: false,
    screenReaderObserved: false,
    physicalDeviceL3Observed: false,
    harmonyosParityClaimed: false,
    runtimePassClaimed: false,
    gatePassClaimed: false,
    superiorityClaimed: false,
    compiled: false,
    linked: false,
    route: ACCESSIBILITY_BUILD_ROUTE,
    target: "aarch64-linux-ohos",
    apiLevel: 18,
    sysroot: null,
    headers: [],
    includeRoots: [],
    adapter: ACCESSIBILITY_ADAPTER,
    portableFallback: ACCESSIBILITY_PORTABLE_FALLBACK,
    objects: [],
    moonBitArchive: null,
    sharedLibrary: null,
    reason:
      "SKIP: OHOS_NDK_HOME is not set; no OHOS accessibility build observed",
    evidenceBoundary: ACCESSIBILITY_BUILD_BOUNDARY,
    ...overrides,
  };
}

function compiledReport(overrides = {}) {
  return {
    ...skippedReport(),
    status: "source-compiled",
    compiled: true,
    linked: false,
    sysroot: "/opt/ohos-ndk/sysroot",
    headers: [
      "/opt/ohos-ndk/native/arkui/native_interface_accessibility.h",
      "/opt/ohos-ndk/native/arkui/native_interface_xcomponent.h",
    ],
    includeRoots: ["/opt/ohos-ndk/native/arkui"],
    objects: [
      "artifacts/harmonyos/harmonyos_arkui_accessibility.o",
      "artifacts/harmonyos/sun_harmonyos_accessibility_unavailable.o",
    ],
    reason:
      "The OHOS adapter and portable fallback compiled against supplied headers; no MoonBit OHOS archive was linked and no ArkUI runtime was observed.",
    ...overrides,
  };
}

function linkedReport(overrides = {}) {
  return {
    ...compiledReport(),
    status: "source-linked",
    compiled: true,
    linked: true,
    moonBitArchive: "artifacts/harmonyos/libmoui_moonbit_ohos.a",
    sharedLibrary: "artifacts/harmonyos/libmoui_sun_harmonyos_accessibility.so",
    reason:
      "The OHOS accessibility adapter linked against a supplied MoonBit OHOS archive; no ArkUI runtime was observed.",
    ...overrides,
  };
}

function createArtifactFixture() {
  const root = mkdtempSync(join(tmpdir(), "moui-harmonyos-a11y-build-"));
  mkdirSync(join(root, "artifacts/harmonyos"), { recursive: true });
  for (const name of [
    "harmonyos_arkui_accessibility.o",
    "sun_harmonyos_accessibility_unavailable.o",
    "libmoui_moonbit_ohos.a",
    "libmoui_sun_harmonyos_accessibility.so",
  ]) {
    writeFileSync(join(root, "artifacts/harmonyos", name), "fixture\n");
  }
  return root;
}

function invalid(report, repoRoot, fragment) {
  const result = validateAccessibilityBuildReport(report, { repoRoot });
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error => error.includes(fragment)),
    `expected an error containing ${JSON.stringify(fragment)}; got ${JSON.stringify(result.errors)}`,
  );
  return result;
}

test("pins the exact source-only build kind, route, boundary, and files", () => {
  assert.equal(ACCESSIBILITY_BUILD_KIND, "moui-sun-harmonyos-accessibility-build");
  assert.equal(
    ACCESSIBILITY_BUILD_BOUNDARY,
    "harmonyos-source-only-ohos-accessibility-compile-not-runtime-arkui-not-physical-device-L3",
  );
  assert.equal(ACCESSIBILITY_BUILD_ROUTE, "scripts/harmonyos/build-accessibility.sh");
  assert.equal(
    ACCESSIBILITY_ADAPTER,
    "moui_sun_renderer/accessibility/harmonyos/native/harmonyos_arkui_accessibility.cpp",
  );
  assert.equal(
    ACCESSIBILITY_PORTABLE_FALLBACK,
    "moui_sun_renderer/accessibility/harmonyos/native/sun_harmonyos_accessibility_unavailable.c",
  );
});

test("accepts an explicit SKIP report without fabricated artifacts", () => {
  assert.deepEqual(
    validateAccessibilityBuildReport(skippedReport(), {
      repoRoot: process.cwd(),
    }),
    { valid: true, status: "skipped", errors: [] },
  );
});

test("accepts source-compiled evidence when both objects exist", () => {
  const root = createArtifactFixture();
  try {
    assert.deepEqual(
      validateAccessibilityBuildReport(compiledReport(), { repoRoot: root }),
      { valid: true, status: "source-compiled", errors: [] },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("accepts source-linked evidence only with existing archive and library artifacts", () => {
  const root = createArtifactFixture();
  try {
    assert.deepEqual(
      validateAccessibilityBuildReport(linkedReport(), { repoRoot: root }),
      { valid: true, status: "source-linked", errors: [] },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects runtime or parity promotion claims and wrong boundaries", () => {
  const root = createArtifactFixture();
  try {
    invalid(
      skippedReport({ status: "passed" }),
      root,
      "status must be source-compiled, source-linked, or skipped",
    );
    invalid(
      skippedReport({ runtimeObserved: true }),
      root,
      "runtimeObserved must be false",
    );
    for (const flag of [
      "arkuiRuntimeObserved",
      "screenReaderObserved",
      "physicalDeviceL3Observed",
      "harmonyosParityClaimed",
      "runtimePassClaimed",
      "gatePassClaimed",
      "superiorityClaimed",
    ]) {
      invalid(
        skippedReport({ [flag]: true }),
        root,
        `${flag} must be false`,
      );
    }
    invalid(
      skippedReport({
        evidenceBoundary: "harmonyos-arkui-runtime-physical-device-L3",
      }),
      root,
      "evidenceBoundary must be",
    );
    invalid(
      skippedReport({ sourceOnly: false }),
      root,
      "sourceOnly must be true",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects fabricated skipped artifacts, headers, archive, or library", () => {
  const root = createArtifactFixture();
  try {
    invalid(
      skippedReport({ reason: "OHOS_NDK_HOME is not set" }),
      root,
      "skipped report reason must start with an explicit SKIP:",
    );
    invalid(
      skippedReport({
        objects: [
          "artifacts/harmonyos/harmonyos_arkui_accessibility.o",
        ],
      }),
      root,
      "skipped report must not fabricate object artifacts",
    );
    invalid(
      skippedReport({
        headers: [
          "/opt/ohos-ndk/native/arkui/native_interface_accessibility.h",
        ],
      }),
      root,
      "skipped report must not claim discovered OHOS headers",
    );
    invalid(
      skippedReport({
        moonBitArchive: "artifacts/harmonyos/libmoui_moonbit_ohos.a",
      }),
      root,
      "skipped report must not name a MoonBit OHOS archive",
    );
    invalid(
      skippedReport({
        sharedLibrary:
          "artifacts/harmonyos/libmoui_sun_harmonyos_accessibility.so",
      }),
      root,
      "skipped report must not name a shared library",
    );
    invalid(
      skippedReport({ compiled: true }),
      root,
      "skipped report must set compiled=false and linked=false",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects compiled reports missing real headers, roots, sysroot, or objects", () => {
  const root = createArtifactFixture();
  try {
    invalid(
      compiledReport({
        headers: ["/opt/ohos-ndk/native/arkui/native_interface_xcomponent.h"],
      }),
      root,
      "must name native_interface_accessibility.h",
    );
    invalid(
      compiledReport({
        headers: [
          "/opt/ohos-ndk/native/arkui/native_interface_accessibility.h",
        ],
      }),
      root,
      "must name native_interface_xcomponent.h",
    );
    invalid(
      compiledReport({ includeRoots: [] }),
      root,
      "must include at least one OHOS header include root",
    );
    invalid(
      compiledReport({ sysroot: null }),
      root,
      "must name the OHOS sysroot",
    );
    invalid(
      compiledReport({
        objects: [
          "artifacts/harmonyos/harmonyos_arkui_accessibility.o",
          "artifacts/harmonyos/not_the_portable_fallback.o",
        ],
      }),
      root,
      "must include the ArkUI adapter and portable fallback object artifacts",
    );
    invalid(
      compiledReport({
        reason: "SKIP: stale skip reason on a compiled report",
      }),
      root,
      "compiled/linked report must not carry a SKIP: reason",
    );
    writeFileSync(
      join(root, "artifacts/harmonyos/harmonyos_arkui_accessibility.o"),
      "",
    );
    invalid(
      compiledReport({ reason: "compiled in a fixture, not a runtime pass" }),
      root,
      "objects[0] artifact is empty",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects compiled/linked state mismatches and missing linked artifacts", () => {
  const root = createArtifactFixture();
  try {
    invalid(
      compiledReport({ linked: true }),
      root,
      "source-compiled report must set linked=false",
    );
    invalid(
      compiledReport({
        moonBitArchive: "artifacts/harmonyos/libmoui_moonbit_ohos.a",
      }),
      root,
      "source-compiled report must not name a MoonBit OHOS archive",
    );
    invalid(
      linkedReport({ linked: false }),
      root,
      "source-linked report must set linked=true",
    );
    invalid(
      linkedReport({ moonBitArchive: null }),
      root,
      "source-linked report must name the supplied MoonBit OHOS archive",
    );
    invalid(
      linkedReport({ sharedLibrary: null }),
      root,
      "source-linked report must name the linked shared library",
    );
    invalid(
      linkedReport({
        sharedLibrary: "artifacts/harmonyos/missing.so",
      }),
      root,
      "sharedLibrary artifact is missing",
    );
    writeFileSync(join(root, "artifacts/harmonyos/libmoui_moonbit_ohos.a"), "");
    invalid(
      linkedReport({ reason: "linked in a fixture, not a runtime pass" }),
      root,
      "moonBitArchive artifact is empty",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("CLI accepts a skipped report and rejects malformed or promoted reports", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-harmonyos-a11y-cli-"));
  try {
    const skipped = join(root, "skip.json");
    writeFileSync(skipped, `${JSON.stringify(skippedReport(), null, 2)}\n`);
    const skippedRun = spawnSync(process.execPath, [SCRIPT, skipped], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    assert.equal(skippedRun.status, 0, skippedRun.stderr);

    const promoted = join(root, "promoted.json");
    writeFileSync(
      promoted,
      `${JSON.stringify(skippedReport({ runtimeObserved: true }), null, 2)}\n`,
    );
    const promotedRun = spawnSync(process.execPath, [SCRIPT, promoted], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    assert.equal(promotedRun.status, 1);
    assert.match(promotedRun.stderr, /runtimeObserved must be false/);

    const malformed = join(root, "malformed.json");
    writeFileSync(malformed, "{not json");
    const malformedRun = spawnSync(process.execPath, [SCRIPT, malformed], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    assert.equal(malformedRun.status, 1);
    assert.match(malformedRun.stderr, /malformed JSON/);

    const missingRun = spawnSync(process.execPath, [SCRIPT], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    assert.equal(missingRun.status, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
