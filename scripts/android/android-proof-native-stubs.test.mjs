#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const buildSh = readFileSync(join(dir, "build.sh"), "utf8");
const jvmSh = readFileSync(join(dir, "run-jvm-proof.sh"), "utf8");
const gradientStub = "$ROOT/moui_sun/graphics/gradient_kernel.c";
const gradientObject = "gradient_kernel.o";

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

test("gradient stub is present in the proof native-stub declaration", () => {
  const moonPkg = readFileSync(
    join(dir, "..", "..", "moui_sun", "graphics", "moon.pkg"),
    "utf8",
  );
  assert.ok(
    moonPkg.includes('"native-stub": [ "gradient_kernel.c" ]'),
    "moui_sun/graphics/moon.pkg must declare gradient_kernel.c as a native-stub",
  );
});
