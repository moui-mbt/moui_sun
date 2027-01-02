#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const buildSh = readFileSync(join(dir, "build.sh"), "utf8");
const jvmSh = readFileSync(join(dir, "run-jvm-proof.sh"), "utf8");
const gradientStub = "$ROOT/moui_sun/graphics/gradient_kernel.c";
const gradientObject = "gradient_kernel.o";
const compositeStub = "$ROOT/moui_sun/graphics/composite_kernel.c";
const compositeObject = "composite_kernel.o";
const engineCore = "$ROOT/moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c";
const engineCoreObject = "accessibility_engine.o";
const engineFfi = "$ROOT/moui_sun_renderer/accessibility/host_engine/native/accessibility_engine_ffi.c";
const engineFfiObject = "accessibility_engine_ffi.o";
const androidShim =
  "$ROOT/moui_sun_renderer/accessibility/android/native/android_accessibility.c";
const androidShimObject = "android_accessibility.o";
const androidFallback =
  "$ROOT/moui_sun_renderer/accessibility/android/native/sun_android_accessibility_unavailable.c";
const androidFallbackObject = "android_accessibility_unavailable.o";

test("Android NDK build compiles the gradient native stub for every ABI", () => {
  assert.ok(
    buildSh.includes(gradientStub),
    "build.sh must compile moui_sun/graphics/gradient_kernel.c",
  );
  assert.ok(
    buildSh.includes(`-o "$object_dir/${gradientObject}"`),
    "build.sh must emit the stub object into the per-ABI object dir",
  );
  assert.ok(
    /run "NDK compile gradient native stub for \$abi" \\[\s\S]*?\$CC" "\$\{CFLAGS\[@\]\}" -c "\$ROOT\/moui_sun\/graphics\/gradient_kernel\.c"/.test(
      buildSh,
    ),
    "build.sh must compile the stub via the fail-closed run helper with CC and CFLAGS",
  );
  assert.ok(
    buildSh.includes('"$object_dir"/*.o'),
    "build.sh link must consume the wildcard object set including the stub",
  );
  assert.ok(
    buildSh.includes("-Wl,--no-undefined"),
    "build.sh link must keep --no-undefined so a missing stub fails closed",
  );
});

test("host JVM proof compiles the gradient native stub", () => {
  assert.ok(
    jvmSh.includes(gradientStub),
    "run-jvm-proof.sh must compile moui_sun/graphics/gradient_kernel.c",
  );
  assert.ok(
    jvmSh.includes(`-o "$OBJECT_DIR/${gradientObject}"`),
    "run-jvm-proof.sh must emit the stub object into the host object dir",
  );
  assert.ok(
    /run "host JNI gradient native stub compile" \\[\s\S]*?\$CC" "\$\{CFLAGS\[@\]\}" -c "\$ROOT\/moui_sun\/graphics\/gradient_kernel\.c"/.test(
      jvmSh,
    ),
    "run-jvm-proof.sh must compile the stub via the fail-closed run helper with CC and CFLAGS",
  );
  assert.ok(
    jvmSh.includes('"$OBJECT_DIR"/*.o'),
    "run-jvm-proof.sh link must consume the wildcard object set including the stub",
  );
});

test("Android NDK build compiles the composite native stub for every ABI", () => {
  assert.ok(
    buildSh.includes(compositeStub),
    "build.sh must compile moui_sun/graphics/composite_kernel.c",
  );
  assert.ok(
    buildSh.includes(`-o "$object_dir/${compositeObject}"`),
    "build.sh must emit the composite stub object into the per-ABI object dir",
  );
  assert.ok(
    /run "NDK compile composite native stub for \$abi" \\[\s\S]*?\$CC" "\$\{CFLAGS\[@\]\}" -c "\$ROOT\/moui_sun\/graphics\/composite_kernel\.c"/.test(
      buildSh,
    ),
    "build.sh must compile the composite stub via the fail-closed run helper with CC and CFLAGS",
  );
  assert.ok(
    buildSh.includes('"$object_dir"/*.o'),
    "build.sh link must consume the wildcard object set including both stubs",
  );
  assert.ok(
    buildSh.includes("-Wl,--no-undefined"),
    "build.sh link must keep --no-undefined so a missing stub fails closed",
  );
});

test("host JVM proof compiles the composite native stub", () => {
  assert.ok(
    jvmSh.includes(compositeStub),
    "run-jvm-proof.sh must compile moui_sun/graphics/composite_kernel.c",
  );
  assert.ok(
    jvmSh.includes(`-o "$OBJECT_DIR/${compositeObject}"`),
    "run-jvm-proof.sh must emit the composite stub object into the host object dir",
  );
  assert.ok(
    /run "host JNI composite native stub compile" \\[\s\S]*?\$CC" "\$\{CFLAGS\[@\]\}" -c "\$ROOT\/moui_sun\/graphics\/composite_kernel\.c"/.test(
      jvmSh,
    ),
    "run-jvm-proof.sh must compile the composite stub via the fail-closed run helper with CC and CFLAGS",
  );
  assert.ok(
    jvmSh.includes('"$OBJECT_DIR"/*.o'),
    "run-jvm-proof.sh link must consume the wildcard object set including both stubs",
  );
});

test("Android NDK build compiles the shared engine and real provider shim", () => {
  assert.ok(
    buildSh.includes(engineCore),
    "build.sh must compile the shared accessibility engine core",
  );
  assert.ok(
    buildSh.includes(`-o "$object_dir/${engineCoreObject}"`),
    "build.sh must emit the shared engine core into the per-ABI object dir",
  );
  assert.ok(
    buildSh.includes(engineFfi),
    "build.sh must compile the shared accessibility engine FFI bridge",
  );
  assert.ok(
    buildSh.includes(`-o "$object_dir/${engineFfiObject}"`),
    "build.sh must emit the shared engine FFI into the per-ABI object dir",
  );
  assert.ok(
    buildSh.includes(androidShim),
    "build.sh must compile the Android AccessibilityNodeProvider shim",
  );
  assert.ok(
    buildSh.includes(`-o "$object_dir/${androidShimObject}"`),
    "build.sh must emit the provider shim into the per-ABI object dir",
  );
  assert.ok(
    buildSh.includes('-I"$ROOT/moui_sun_renderer/accessibility/host_engine/native"'),
    "build.sh must expose the shared accessibility engine header to the shim",
  );
});

test("host JVM proof compiles the engine and portable Android fallback", () => {
  assert.ok(
    jvmSh.includes(engineCore),
    "run-jvm-proof.sh must compile the shared accessibility engine core",
  );
  assert.ok(
    jvmSh.includes(`-o "$OBJECT_DIR/${engineCoreObject}"`),
    "run-jvm-proof.sh must emit the shared engine core into the host object dir",
  );
  assert.ok(
    jvmSh.includes(engineFfi),
    "run-jvm-proof.sh must compile the shared accessibility engine FFI bridge",
  );
  assert.ok(
    jvmSh.includes(`-o "$OBJECT_DIR/${engineFfiObject}"`),
    "run-jvm-proof.sh must emit the shared engine FFI into the host object dir",
  );
  assert.ok(
    jvmSh.includes(androidFallback),
    "run-jvm-proof.sh must compile the portable Android accessibility fallback",
  );
  assert.ok(
    jvmSh.includes(`-o "$OBJECT_DIR/${androidFallbackObject}"`),
    "run-jvm-proof.sh must emit the portable fallback into the host object dir",
  );
  assert.ok(
    !jvmSh.includes(androidShim),
    "the host JVM proof must not claim to compile the Android-only provider shim",
  );
});

test("Android accessibility fallback is declared as a native stub", () => {
  const moonPkg = readFileSync(
    join(dir, "..", "..", "moui_sun_renderer", "accessibility", "android", "moon.pkg"),
    "utf8",
  );
  assert.ok(
    moonPkg.includes('"native-stub": [ "native/sun_android_accessibility_unavailable.c" ]'),
    "moui_sun_renderer/accessibility/android/moon.pkg must declare the portable fallback",
  );
});

test("gradient and composite stubs are present in the proof native-stub declaration", () => {
  const moonPkg = readFileSync(
    join(dir, "..", "..", "moui_sun", "graphics", "moon.pkg"),
    "utf8",
  );
  assert.ok(
    moonPkg.includes('"native-stub": [ "gradient_kernel.c", "composite_kernel.c" ]'),
    "moui_sun/graphics/moon.pkg must declare both kernels as native-stubs",
  );
});

test("Android provider Java sources avoid invalid C-style void casts", () => {
  const provider = readFileSync(
    join(dir, "harness", "SunAccessibilityNodeProvider.java"),
    "utf8",
  );
  const activity = readFileSync(
    join(dir, "harness", "DeviceProofActivity.java"),
    "utf8",
  );
  for (const [name, source] of [
    ["SunAccessibilityNodeProvider.java", provider],
    ["DeviceProofActivity.java", activity],
  ]) {
    assert.ok(
      !/\b\(\s*void\s*\)/.test(source),
      `${name} must not contain C-style (void) casts rejected by javac`,
    );
  }
  assert.ok(
    provider.includes("extends AccessibilityNodeProvider"),
    "the Android provider must be a real AccessibilityNodeProvider subclass",
  );
  assert.ok(
    provider.includes("new View.AccessibilityDelegate()")
      && provider.includes("setAccessibilityDelegate"),
    "the Android provider must attach through a real View accessibility delegate",
  );
  assert.ok(
    provider.includes(
      "public AccessibilityNodeInfo createAccessibilityNodeInfo(int virtualViewId)",
    ),
    "the provider must override AccessibilityNodeProvider.createAccessibilityNodeInfo",
  );
  assert.ok(
    !/\bcreateNodeInfo\s*\(/.test(provider),
    "the provider must not call the nonexistent AccessibilityNodeProvider.createNodeInfo",
  );
  assert.ok(
    provider.includes("info.getBoundsInParent(parentBounds)")
      && provider.includes("info.getBoundsInScreen(screenBounds)"),
    "bounds getters must pass out Rect arguments",
  );
  assert.ok(
    !/\.getBoundsInParent\s*\(\s*\)/.test(provider)
      && !/\.getBoundsInScreen\s*\(\s*\)/.test(provider),
    "no-argument bounds getters do not compile against android-35",
  );
  assert.ok(
    provider.includes("info.getActionList()"),
    "provider snapshots must use AccessibilityNodeInfo.getActionList()",
  );
  assert.ok(
    !/\.getActions\s*\(/.test(provider),
    "AccessibilityNodeInfo.getActions() returns an int mask, not an action list",
  );
  assert.ok(
    !/\.(?:setBusy|isBusy)\s*\(/.test(provider),
    "AccessibilityNodeInfo has no busy-state getter or setter on android-35",
  );
  assert.ok(
    provider.includes('busyStateSupported\\":false')
      && provider.includes('busyState\\":null'),
    "the provider must represent busy state as unsupported rather than fabricated",
  );
  assert.ok(
    provider.includes("AccessibilityNodeInfo.ACTION_LONG_CLICK")
      && !/ACTION_CHECK/.test(provider),
    "unsupported-action probing must use a real unmapped Android action code",
  );
});

test("Android provider Java compiles against android-35 android.jar", (t) => {
  const sdkRoots = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    "/usr/local/lib/android/sdk",
  ].filter((value) => typeof value === "string" && value.length > 0);
  const androidJar = sdkRoots
    .map((root) => join(root, "platforms", "android-35", "android.jar"))
    .find((path) => existsSync(path));
  if (!androidJar) {
    t.skip(
      "SKIP: platforms/android-35/android.jar is unavailable; javac compile regression runs in Android CI",
    );
    return;
  }
  const javacCandidates = [
    process.env.JAVA_HOME
      ? join(process.env.JAVA_HOME, "bin", "javac")
      : null,
    "javac",
  ].filter(Boolean);
  const javac = javacCandidates.find((candidate) => {
    if (candidate === "javac") {
      return spawnSync("javac", ["-version"], { encoding: "utf8" }).status === 0;
    }
    return existsSync(candidate);
  });
  if (!javac) {
    t.skip(
      "SKIP: javac is unavailable; javac compile regression runs in Android CI",
    );
    return;
  }
  const outputDir = mkdtempSync(join(tmpdir(), "moui-a11y-javac-"));
  try {
    const compile = spawnSync(
      javac,
      [
        "-source",
        "8",
        "-target",
        "8",
        "-Xlint:-options",
        "-classpath",
        androidJar,
        "-d",
        outputDir,
        join(dir, "harness", "DeviceProofActivity.java"),
        join(dir, "harness", "SunAccessibilityNodeProvider.java"),
      ],
      { encoding: "utf8", timeout: 30000 },
    );
    assert.equal(
      compile.status,
      0,
      `javac failed against ${androidJar}:\n${compile.stdout}\n${compile.stderr}`,
    );
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
});
