#!/usr/bin/env node
import assert from "node:assert/strict";
import test from "node:test";
import {
  extractPresentationReport,
  serializePresentationReport,
  validatePresentationReport,
} from "./lib/gpu-presentation-report.mjs";

const virtualBoundary = "xvfb-llvmpipe-virtual-window-not-physical-desktop-L3";
const hiddenWarpBoundary = "hidden-hwnd-warp-not-physical-desktop-L3";

function validDriver(backend) {
  if (backend === "d3d12") {
    return {
      driverName: "warp",
      driverVersion: "DXGI adapter vendor=0x1414 device=0x8c; feature level 11_0",
      adapterName: "Microsoft Basic Render Driver",
      adapterKind: "warp",
      apiVersion: "Direct3D 12 feature level 11_0",
    };
  }
  return {
    driverName: "llvmpipe",
    driverVersion: backend === "vulkan" ? "104865800" : "OpenGL ES 3.2 Mesa 25.2.8",
    adapterName: "llvmpipe (LLVM 20.1.2, 256 bits)",
    adapterKind: "cpu-software-rasterizer",
    apiVersion: backend === "vulkan" ? "Vulkan 1.4.318" : "EGL 1.5 / GLES2",
  };
}

function validWindow(backend) {
  if (backend === "d3d12") {
    return {
      backend: "hidden-win32-hwnd",
      logicalWidth: 32,
      logicalHeight: 32,
      scaleFactor: 1,
      swapchainFormat: "dxgi-bgra8-unorm",
    };
  }
  return {
    backend: backend === "vulkan" ? "x11-window" : "x11-egl-window",
    logicalWidth: 32,
    logicalHeight: 32,
    scaleFactor: 1,
    swapchainFormat:
      backend === "vulkan"
        ? "bgra8-unorm-swizzle-rgba8"
        : "egl-window-rgba8",
  };
}

function passedReport(backend = "vulkan", overrides = {}) {
  const boundary = backend === "d3d12" ? hiddenWarpBoundary : virtualBoundary;
  return {
    schemaVersion: 1,
    kind: "moui-sun-gpu-presentation",
    status: "passed",
    backend,
    evidenceBoundary: boundary,
    compileRoute: true,
    driver: validDriver(backend),
    window: validWindow(backend),
    font: {
      exercised: false,
      mode: "visual-subset-only-no-text-shaping",
    },
    framesPresented: 4,
    readbackChecksum: "6107042109939097997",
    repeatChecksum: "6107042109939097997",
    repeatStable: true,
    pixelsIdentical: true,
    fallback: { active: false, count: 0 },
    skipReason: null,
    failureReason: null,
    ...overrides,
  };
}

function skippedReport(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-gpu-presentation",
    status: "skipped",
    backend: "vulkan",
    evidenceBoundary: "unavailable-no-runtime-evidence",
    compileRoute: true,
    driver: null,
    window: null,
    font: null,
    framesPresented: 0,
    readbackChecksum: null,
    repeatChecksum: null,
    repeatStable: false,
    pixelsIdentical: false,
    fallback: null,
    skipReason: "icd-missing: no usable Vulkan ICD or physical device",
    failureReason: null,
    ...overrides,
  };
}

function compileOnlyReport(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-gpu-presentation",
    status: "compile-only",
    backend: "d3d12",
    evidenceBoundary: "compile-only-no-runtime-evidence",
    compileRoute: true,
    driver: null,
    window: null,
    font: null,
    framesPresented: 0,
    readbackChecksum: null,
    repeatChecksum: null,
    repeatStable: false,
    pixelsIdentical: false,
    fallback: null,
    skipReason: "swapchain-unsupported: CreateSwapChainForHwnd failed on WARP",
    failureReason: null,
    ...overrides,
  };
}

function incompleteReport(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-gpu-presentation",
    status: "incomplete",
    backend: "gles",
    evidenceBoundary: "unavailable-no-runtime-evidence",
    compileRoute: true,
    driver: null,
    window: null,
    font: null,
    framesPresented: 0,
    readbackChecksum: null,
    repeatChecksum: null,
    repeatStable: false,
    pixelsIdentical: false,
    fallback: null,
    skipReason: null,
    failureReason: "present-failed: eglSwapBuffers returned EGL_FALSE",
    ...overrides,
  };
}

function hasError(errors, fragment) {
  return errors.some((error) => error.includes(fragment));
}

test("validator accepts passed reports for all three backends and virtual boundaries", () => {
  for (const backend of ["vulkan", "gles", "d3d12"]) {
    assert.deepEqual(validatePresentationReport(passedReport(backend)), []);
  }
  assert.deepEqual(
    validatePresentationReport(passedReport("vulkan"), {
      expectedBackend: "vulkan",
    }),
    [],
  );
});

test("deterministic serializer keeps fixed order and roundtrips passed reports", () => {
  const report = passedReport("gles");
  const first = serializePresentationReport(report);
  const second = serializePresentationReport(report);
  assert.equal(first, second);
  assert.deepEqual(JSON.parse(first), report);
  assert.match(
    first,
    /^\{"schemaVersion":1,"kind":"moui-sun-gpu-presentation","status":"passed","backend":"gles"/,
  );
});

test("status and evidence boundary coupling rejects fabricated physical-L3 and wrong virtual labels", () => {
  assert.ok(
    hasError(
      validatePresentationReport(
        passedReport("vulkan", { evidenceBoundary: hiddenWarpBoundary }),
      ),
      "evidenceBoundary",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        passedReport("d3d12", { evidenceBoundary: virtualBoundary }),
      ),
      "evidenceBoundary",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        passedReport("vulkan", { evidenceBoundary: "physical-desktop-L3" }),
      ),
      "evidenceBoundary",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        passedReport("gles", {
          driver: { ...validDriver("gles"), adapterKind: "physical GPU hardware" },
        }),
      ),
      "fabricated physical",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        passedReport("vulkan", { driverNameExtra: "x" }),
      ),
      "unexpected field",
    ),
  );
});

test("passed report enforces checksum parity, repeat stability, fallback, and metadata", () => {
  const cases = [
    [
      { readbackChecksum: "123", repeatChecksum: "456" },
      "checksum mismatch",
    ],
    [{ repeatChecksum: "not-a-u64" }, "repeatChecksum"],
    [{ repeatStable: false }, "repeatStable"],
    [{ pixelsIdentical: false }, "pixelsIdentical"],
    [{ fallback: { active: true, count: 1 } }, "fallback.active"],
    [{ fallback: { active: false, count: 2 } }, "fallback.count"],
    [{ framesPresented: 0 }, "framesPresented"],
    [{ compileRoute: false }, "compileRoute"],
    [{ driver: null }, "driver metadata"],
    [{ window: null }, "window metadata"],
    [{ font: null }, "font metadata"],
    [{ font: { exercised: true, mode: "text-shaping" } }, "font"],
    [{ driver: { ...validDriver("vulkan"), driverName: "physical GPU hardware" } }, "fabricated physical"],
    [
      {
        driver: { ...validDriver("vulkan"), adapterKind: "hardware" },
      },
      "adapterKind",
    ],
    [
      {
        window: { ...validWindow("vulkan"), swapchainFormat: "rgba8-bogus" },
      },
      "swapchainFormat",
    ],
  ];
  for (const [overrides, fragment] of cases) {
    assert.ok(
      hasError(
        validatePresentationReport(passedReport("vulkan", overrides)),
        fragment,
      ),
      `expected ${fragment} for ${JSON.stringify(overrides)}`,
    );
  }
});

test("skipped, compile-only, and incomplete statuses require explicit typed reasons and zero runtime fields", () => {
  assert.deepEqual(validatePresentationReport(skippedReport()), []);
  assert.deepEqual(validatePresentationReport(compileOnlyReport()), []);
  assert.deepEqual(validatePresentationReport(incompleteReport()), []);

  assert.ok(
    hasError(
      validatePresentationReport(skippedReport({ skipReason: null })),
      "skipReason",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(skippedReport({ skipReason: "it worked" })),
      "typed SKIP/failure reason",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        skippedReport({
          framesPresented: 1,
          readbackChecksum: "123",
          driver: validDriver("vulkan"),
        }),
      ),
      "runtime metadata",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        skippedReport({
          evidenceBoundary: virtualBoundary,
        }),
      ),
      "unavailable-no-runtime-evidence",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        compileOnlyReport({
          framesPresented: 1,
          readbackChecksum: "123",
        }),
      ),
      "compile-only report",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        compileOnlyReport({
          skipReason:
            "swapchain-unsupported: physical-desktop-L3 present succeeded",
        }),
      ),
      "fabricated physical",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        incompleteReport({ failureReason: null }),
      ),
      "failureReason",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport(
        incompleteReport({
          evidenceBoundary: virtualBoundary,
        }),
      ),
      "incomplete report",
    ),
  );
});

test("validator rejects extra fields and malformed nested metadata", () => {
  const report = passedReport("d3d12");
  assert.ok(
    hasError(
      validatePresentationReport({ ...report, physicalL3: true }),
      "unexpected field physicalL3",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport({
        ...report,
        window: { ...report.window, logicalWidth: 0 },
      }),
      "logicalWidth",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport({
        ...report,
        window: { ...report.window, scaleFactor: 0 },
      }),
      "scaleFactor",
    ),
  );
  assert.ok(
    hasError(
      validatePresentationReport({
        ...report,
        driver: { ...report.driver, extra: "x" },
      }),
      "driver has unexpected field extra",
    ),
  );
});

test("output parser requires exactly one report line for the expected backend", () => {
  const passed = passedReport("vulkan");
  const output = [
    "MoUI Vulkan presentation frame: fnv1a64_a=6107042109939097997",
    `MoUI Vulkan presentation report: ${JSON.stringify(passed)}`,
    "MoUI Vulkan presentation passed",
  ].join("\n");
  const parsed = extractPresentationReport(output, "vulkan");
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.report.status, "passed");
  assert.equal(parsed.reportJson, JSON.stringify(passed));

  assert.ok(
    hasError(
      extractPresentationReport("no report line", "vulkan").errors,
      "exactly one",
    ),
  );
  assert.ok(
    hasError(
      extractPresentationReport(
        `${output}\n${output.split("\n")[1]}`,
        "vulkan",
      ).errors,
      "found 2",
    ),
  );
  assert.ok(
    hasError(
      extractPresentationReport(
        "MoUI Vulkan presentation report: {broken",
        "vulkan",
      ).errors,
      "did not parse",
    ),
  );
  assert.ok(
    hasError(
      extractPresentationReport(
        `MoUI Vulkan presentation report: ${JSON.stringify(
          passedReport("vulkan"),
        )}`,
        "gles",
      ).errors,
      "found 0",
    ),
  );
  assert.ok(
    hasError(
      extractPresentationReport(
        `MoUI Vulkan presentation report: ${JSON.stringify(
          passedReport("gles"),
        )}`,
        "vulkan",
      ).errors,
      "does not match expected vulkan",
    ),
  );
});

test("negated virtual boundaries are accepted while positive physical claims are rejected", () => {
  const report = passedReport("vulkan");
  assert.deepEqual(validatePresentationReport(report), []);
  assert.ok(
    hasError(
      validatePresentationReport({
        ...report,
        driver: {
          ...report.driver,
          adapterName: "not-a-boundary claim: physical L3 desktop",
        },
      }),
      "fabricated physical",
    ),
  );
});
