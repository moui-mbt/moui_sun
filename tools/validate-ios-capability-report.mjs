#!/usr/bin/env node

// Fail-closed validation for the 17-capability iOS simulator evidence report.
// The MoonBit proof model owns the catalog and runtime assembly. This Node
// validator mirrors that catalog so malformed, fabricated, or over-promoted
// reports are rejected, and it checks matrix references against the report.
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  readCapabilityCatalog,
  readMatrix,
  validateMatrix,
} from "../tests/parity/lib/matrix.mjs";

export const IOS_CAPABILITY_BOUNDARY =
  "ios-simulator-cpu-coretext-not-physical-device-L3";
export const IOS_CAPABILITY_SKIP_UNEXECUTED_REASON =
  "SKIP: iOS simulator capability scenes were not executed on this host; native logic checks and Linux builds are not iOS runtime evidence.";
export const IOS_CAPABILITY_FRAME_WIDTH = 96;
export const IOS_CAPABILITY_FRAME_HEIGHT = 64;
export const IOS_CAPABILITY_ARTIFACT = "moui-sun-ios-proof";

const PARTIAL_CLIP_REASON =
  "PARTIAL: rect, rounded, nested, and transformed NonZero path clips render through CPU masks in the Sun CPU renderer; the iOS simulator proof observes nested path clips intersecting to the inner path and a transformed path clip masking child drawing inside the triangle and excluding a bounds-only pixel, but EvenOdd fill-rule path clips remain unobserved on iOS because the pinned MoUI PathSpec carries no fill-rule field.";
const PARTIAL_SHAPING_REASON =
  "PARTIAL: bounded Latin CoreText measurement, CPU paragraph/caret layout, and deterministic glyph-ink probes for two distinct glyph boxes are observed; complex-script shaping, kerning/ligature shaping, and emoji shaping remain unobserved.";
const PARTIAL_EMOJI_REASON =
  "PARTIAL: bounded COLR v0/CPAL two-layer color-glyph pixels are observed at the exact red/green layer boundary, with exact color-glyph diagnostic fields for one covered glyph; full color-emoji clusters, COLR v1 paints, and glyph-ink coverage remain unobserved.";
const PARTIAL_ASYNC_IMAGE_REASON =
  "PARTIAL: bounded in-memory async image proof discriminates the exact Loading record, a stable placeholder across a second pre-completion render, an initial-vs-ready checksum change, a decoded 4x4 RGBA payload completion through background_io=true, and rejection of duplicate, failed-after-ready, and failed-before-load completions; real host async I/O scheduling, retry/cancellation, and threaded delivery remain unobserved.";

export const IOS_CAPABILITY_CATALOG = [
  {
    id: "Rect",
    commands: ["Clear", "FillRect", "StrokeRect"],
    features: ["rect-fill", "rect-stroke"],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "RoundedRect",
    commands: ["Clear", "FillRoundedRect", "StrokeRoundedRect"],
    features: [
      "rounded-rect-fill",
      "rounded-rect-stroke",
      "rounded-corner-radius",
    ],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "Gradient",
    commands: ["Clear", "FillRoundedRectBrush", "FillRoundedRectBrush"],
    features: ["linear-gradient-two-stop", "radial-gradient-two-stop"],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "Shadow",
    commands: ["Clear", "DrawShadow", "FillRoundedRect"],
    features: [
      "shadow-offset",
      "shadow-blur-radius",
      "shadow-alpha",
      "shadow-behind-shape",
    ],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "Text",
    commands: ["Clear", "DrawText"],
    features: [
      "latin-ab-fixture-render",
      "fixture-font-registration",
      "coretext-measure-ab",
      "coretext-caret-boundaries",
    ],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "Image",
    commands: ["Clear", "DrawImage"],
    features: [
      "rgba-png-data-uri-decode",
      "image-bilinear-balanced-sampling",
      "image-fit-contain",
    ],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "Clip",
    commands: [
      "Clear",
      "PushClip",
      "FillRect",
      "PopClip",
      "PushRoundedClip",
      "FillRect",
      "PopRoundedClip",
      "PushPathClip",
      "FillRect",
      "PopPathClip",
      "PushTransform",
      "PushPathClip",
      "FillRect",
      "PushPathClip",
      "FillRect",
      "PopPathClip",
      "PopPathClip",
      "PopTransform",
      "PushTransform",
      "PushPathClip",
      "FillRect",
      "PopPathClip",
      "PopTransform",
    ],
    features: [
      "clip-rect",
      "clip-rounded",
      "clip-path-nonzero-mask",
      "clip-path-nested",
      "clip-path-transformed",
    ],
    expectedStatus: "partial",
    partialReason: PARTIAL_CLIP_REASON,
  },
  {
    id: "Transform",
    commands: ["Clear", "PushTransform", "FillRect", "PopTransform"],
    features: ["transform-rotate", "transform-scale", "transform-translate"],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "Opacity",
    commands: [
      "Clear",
      "PushOpacity",
      "FillRect",
      "PopOpacity",
      "PushLayer",
      "FillRect",
      "PopLayer",
    ],
    features: ["opacity-scope-half", "layer-opacity-half"],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "LayerCompositing",
    commands: [
      "Clear",
      "FillRect",
      "PushLayer",
      "FillRect",
      "PopLayer",
      "PushLayer",
      "FillRect",
      "PopLayer",
      "BeginRetainedLayer",
      "FillRect",
      "EndRetainedLayer",
      "PushLayer",
      "FillRect",
      "PopLayer",
    ],
    features: [
      "layer-multiply",
      "layer-screen",
      "layer-retained-cache",
      "layer-rounded-mask",
    ],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "BlendMode",
    commands: [
      "Clear",
      "FillRect",
      "PushLayer",
      "FillRect",
      "PopLayer",
      "PushLayer",
      "FillRect",
      "PopLayer",
      "PushLayer",
      "FillRect",
      "PopLayer",
      "PushLayer",
      "FillRect",
      "PopLayer",
    ],
    features: ["blend-multiply", "blend-screen", "blend-overlay", "blend-darken"],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "FilterEffect",
    commands: [
      "Clear",
      "PushFilter",
      "FillRect",
      "PopFilter",
      "PushFilter",
      "FillRect",
      "PopFilter",
    ],
    features: ["filter-brightness-two", "filter-blur-two", "filter-scope"],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "PathVector",
    commands: ["Clear", "DrawPath"],
    features: [
      "path-moveto",
      "path-lineto",
      "path-quadto",
      "path-cubic",
      "path-close",
      "path-fill",
      "path-stroke",
    ],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "ShaderEffect",
    commands: ["Clear", "DrawShaderEffect", "DrawShaderEffect"],
    features: [
      "shader-checker-builtin",
      "shader-vignette-builtin",
      "shader-fallback-brush",
    ],
    expectedStatus: "observed",
    partialReason: "",
  },
  {
    id: "TextShaping",
    commands: ["Clear", "DrawText"],
    features: [
      "coretext-measure-latin-ab",
      "cpu-paragraph-layout",
      "caret-boundaries",
      "renderer-text-maturity-diagnostic",
      "glyph-ink-two-glyph",
    ],
    expectedStatus: "partial",
    partialReason: PARTIAL_SHAPING_REASON,
  },
  {
    id: "EmojiText",
    commands: ["Clear", "DrawText"],
    features: [
      "colr-v0-two-layer-glyph",
      "cpal-palette-two-colors",
      "color-glyph-raster",
      "colr-v0-layer-boundary-probes",
      "emoji-fallback-diagnostic",
      "emoji-diagnostic-exact-fields",
    ],
    expectedStatus: "partial",
    partialReason: PARTIAL_EMOJI_REASON,
  },
  {
    id: "AsyncImage",
    commands: ["Clear", "DrawImage"],
    features:     [
      "async-loading-state",
      "in-memory-png-completion-background-io",
      "async-ready-rerender",
      "async-placeholder-before-ready",
      "async-exact-loading-ready-records",
      "async-placeholder-stable-before-completion",
      "async-initial-vs-ready-checksum",
      "async-decoded-rgba-payload-completion",
      "async-stale-duplicate-completion-rejected",
      "async-failed-completion-rejected",
      "async-failed-before-load-rejected",
      ],
    expectedStatus: "partial",
    partialReason: PARTIAL_ASYNC_IMAGE_REASON,
  },
];

export const IOS_CAPABILITY_IDS = IOS_CAPABILITY_CATALOG.map(entry => entry.id);

export const IOS_CAPABILITY_EVIDENCE_IDS = {
  Rect: "ios-rect-proof",
  RoundedRect: "ios-rounded-rect-proof",
  Gradient: "ios-gradient-proof",
  Shadow: "ios-shadow-proof",
  Text: "ios-text-proof",
  Image: "ios-image-proof",
  Clip: "ios-clip-proof",
  Transform: "ios-transform-proof",
  Opacity: "ios-opacity-proof",
  LayerCompositing: "ios-layer-compositing-proof",
  BlendMode: "ios-blend-mode-proof",
  FilterEffect: "ios-filter-effect-proof",
  PathVector: "ios-path-vector-proof",
  ShaderEffect: "ios-shader-effect-proof",
  TextShaping: "ios-text-shaping-proof",
  EmojiText: "ios-emoji-text-proof",
  AsyncImage: "ios-async-image-proof",
};

const TOP_LEVEL_KEYS = [
  "schemaVersion",
  "kind",
  "suite",
  "status",
  "evidenceBoundary",
  "checksumAlgorithm",
  "runtime",
  "repeat",
  "summary",
  "capabilities",
];
const RUNTIME_KEYS = [
  "platform",
  "presentationRoute",
  "logicalWidth",
  "logicalHeight",
  "scale",
  "orientation",
  "xcode",
  "sdk",
  "iosRuntime",
  "device",
  "deviceModel",
  "simulatorUdid",
  "runtimeIdentifier",
  "coreTextStatus",
];
const REPEAT_KEYS = [
  "sceneChecksumsEqualAcrossFreshRenderers",
  "runnerTwoLaunchReportsEqual",
];
const SUMMARY_KEYS = [
  "total",
  "observed",
  "partial",
  "unsupported",
  "skipped",
];
const CAPABILITY_KEYS = [
  "id",
  "status",
  "boundary",
  "sceneChecksum",
  "fnv1a64",
  "nonClearPixels",
  "probes",
  "commands",
  "features",
  "reason",
  "repeatEqual",
];
const PROBE_KEYS = ["x", "y", "rgba"];
const CAPABILITY_STATUSES = new Set([
  "observed",
  "partial",
  "unsupported",
  "skipped",
]);
const UINT64_MAX = 18446744073709551615n;
const XCODE_PATTERN = /^Xcode\s+\d+(?:\.\d+)*$/;
const SDK_PATTERN = /^iphonesimulator\s+\d+(?:\.\d+)*$/;
const IOS_RUNTIME_PATTERN = /^iOS\s+\d+(?:\.\d+)*$/;

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const isInteger = value => Number.isInteger(value);

function checkExactKeys(value, keys, owner, errors) {
  if (!isObject(value)) {
    errors.push(`${owner} must be an object`);
    return false;
  }
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) {
      errors.push(`${owner} is missing ${key}`);
    }
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) {
      errors.push(`${owner} has unexpected field ${key}`);
    }
  }
  return true;
}

function sameStringArray(left, right) {
  return (
    Array.isArray(left) &&
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function canonicalUint64String(value) {
  return (
    typeof value === "string" &&
    /^(?:0|[1-9][0-9]*)$/.test(value) &&
    BigInt(value) <= UINT64_MAX
  );
}

function validateProbes(probes, owner, errors) {
  if (!Array.isArray(probes)) {
    errors.push(`${owner} probes must be an array`);
    return;
  }
  for (let index = 0; index < probes.length; index += 1) {
    const probe = probes[index];
    const probeOwner = `${owner} probe ${index}`;
    if (!checkExactKeys(probe, PROBE_KEYS, probeOwner, errors)) continue;
    if (
      !isInteger(probe.x) ||
      probe.x < 0 ||
      probe.x >= IOS_CAPABILITY_FRAME_WIDTH
    ) {
      errors.push(`${probeOwner} x must be an integer in [0, 96)`);
    }
    if (
      !isInteger(probe.y) ||
      probe.y < 0 ||
      probe.y >= IOS_CAPABILITY_FRAME_HEIGHT
    ) {
      errors.push(`${probeOwner} y must be an integer in [0, 64)`);
    }
    if (
      !Array.isArray(probe.rgba) ||
      probe.rgba.length !== 4 ||
      probe.rgba.some(channel => !isInteger(channel) || channel < 0 || channel > 255)
    ) {
      errors.push(`${probeOwner} rgba must have four integer channels in [0, 255]`);
    }
  }
}

export function normalizeSkipReason(reason) {
  const trimmed = typeof reason === "string" ? reason.trim() : "";
  if (trimmed.length === 0) return IOS_CAPABILITY_SKIP_UNEXECUTED_REASON;
  return trimmed.startsWith("SKIP:") ? trimmed : `SKIP: ${trimmed}`;
}

export function skippedCapabilityReport(
  reason = IOS_CAPABILITY_SKIP_UNEXECUTED_REASON,
) {
  const skipReason = normalizeSkipReason(reason);
  return {
    schemaVersion: 1,
    kind: "moui-sun-ios-capability-report",
    suite: "tests/ios_proof",
    status: "skipped",
    evidenceBoundary: IOS_CAPABILITY_BOUNDARY,
    checksumAlgorithm: "fnv1a64",
    runtime: {
      platform: "unexecuted",
      presentationRoute: "unexecuted",
      logicalWidth: 48,
      logicalHeight: 32,
      scale: 2,
      orientation: "top-down",
      xcode: "",
      sdk: "",
      iosRuntime: "",
      device: "",
      deviceModel: "",
      simulatorUdid: "",
      runtimeIdentifier: "",
      coreTextStatus: 0,
    },
    repeat: {
      sceneChecksumsEqualAcrossFreshRenderers: false,
      runnerTwoLaunchReportsEqual: false,
    },
    summary: {
      total: 17,
      observed: 0,
      partial: 0,
      unsupported: 0,
      skipped: 17,
    },
    capabilities: IOS_CAPABILITY_CATALOG.map(spec => ({
      id: spec.id,
      status: "skipped",
      boundary: IOS_CAPABILITY_BOUNDARY,
      sceneChecksum: "0",
      fnv1a64: "0",
      nonClearPixels: 0,
      probes: [],
      commands: [...spec.commands],
      features: [...spec.features],
      reason: skipReason,
      repeatEqual: false,
    })),
  };
}

export function validateCapabilityReport(
  report,
  { allowRawRuntime = false } = {},
) {
  const errors = [];
  if (!checkExactKeys(report, TOP_LEVEL_KEYS, "capability report", errors)) {
    return { errors };
  }
  if (report.schemaVersion !== 1) {
    errors.push(`schemaVersion must be 1, got ${report.schemaVersion}`);
  }
  if (report.kind !== "moui-sun-ios-capability-report") {
    errors.push(`kind must be moui-sun-ios-capability-report, got ${report.kind}`);
  }
  if (report.suite !== "tests/ios_proof") {
    errors.push(`suite must be tests/ios_proof, got ${report.suite}`);
  }
  if (report.evidenceBoundary !== IOS_CAPABILITY_BOUNDARY) {
    errors.push(`evidenceBoundary must be ${IOS_CAPABILITY_BOUNDARY}`);
  }
  if (report.checksumAlgorithm !== "fnv1a64") {
    errors.push(`checksumAlgorithm must be fnv1a64, got ${report.checksumAlgorithm}`);
  }

  const runtimeOk = checkExactKeys(report.runtime, RUNTIME_KEYS, "report.runtime", errors);
  const repeatOk = checkExactKeys(report.repeat, REPEAT_KEYS, "report.repeat", errors);
  const summaryOk = checkExactKeys(report.summary, SUMMARY_KEYS, "report.summary", errors);
  if (!Array.isArray(report.capabilities)) {
    errors.push("report.capabilities must be an array");
    return { errors };
  }
  if (!runtimeOk || !repeatOk || !summaryOk) return { errors };

  if (report.runtime.platform !== "unexecuted" &&
      report.runtime.platform !== "ios-simulator-capability-run") {
    errors.push(
      `runtime.platform must be unexecuted or ios-simulator-capability-run, got ${report.runtime.platform}`,
    );
  }
  const runtimeExecuted =
    report.runtime.platform === "ios-simulator-capability-run";

  if (report.runtime.logicalWidth !== 48 || report.runtime.logicalHeight !== 32) {
    errors.push("runtime logical frame must be 48x32");
  }
  if (report.runtime.scale !== 2) {
    errors.push("runtime scale must be 2");
  }
  if (report.runtime.orientation !== "top-down") {
    errors.push("runtime orientation must be top-down");
  }
  if (!isInteger(report.runtime.coreTextStatus)) {
    errors.push("runtime.coreTextStatus must be an integer");
  }
  for (const key of [
    "xcode",
    "sdk",
    "iosRuntime",
    "device",
    "deviceModel",
    "simulatorUdid",
    "runtimeIdentifier",
  ]) {
    if (typeof report.runtime[key] !== "string") {
      errors.push(`runtime.${key} must be a string`);
    }
  }

  if (!runtimeExecuted) {
    if (report.status !== "skipped") {
      errors.push("unexecuted runtime report status must be skipped");
    }
    if (report.runtime.presentationRoute !== "unexecuted") {
      errors.push("unexecuted runtime presentationRoute must be unexecuted");
    }
    if (report.runtime.coreTextStatus !== 0) {
      errors.push("unexecuted runtime coreTextStatus must be 0");
    }
    for (const key of [
      "xcode",
      "sdk",
      "iosRuntime",
      "device",
      "deviceModel",
      "simulatorUdid",
      "runtimeIdentifier",
    ]) {
      if (report.runtime[key] !== "") {
        errors.push(`unexecuted runtime ${key} must be empty`);
      }
    }
    if (report.repeat.runnerTwoLaunchReportsEqual !== false) {
      errors.push("unexecuted runtime runnerTwoLaunchReportsEqual must be false");
    }
  } else {
    if (report.status !== "observed" && report.status !== "partial") {
      errors.push(`runtime report status must be observed or partial, got ${report.status}`);
    }
    if (report.runtime.presentationRoute !== "IosHostSurface-CPU-CoreText") {
      errors.push(
        "runtime presentationRoute must be IosHostSurface-CPU-CoreText",
      );
    }
    if (allowRawRuntime) {
      if (report.repeat.runnerTwoLaunchReportsEqual !== false) {
        errors.push("raw runtime runnerTwoLaunchReportsEqual must be false");
      }
    } else {
      if (report.repeat.runnerTwoLaunchReportsEqual !== true) {
        errors.push("final runtime runnerTwoLaunchReportsEqual must be true");
      }
      if (!XCODE_PATTERN.test(report.runtime.xcode)) {
        errors.push("runtime.xcode must record an observed Xcode version");
      }
      if (!SDK_PATTERN.test(report.runtime.sdk)) {
        errors.push("runtime.sdk must record an observed iphonesimulator SDK version");
      }
      if (!IOS_RUNTIME_PATTERN.test(report.runtime.iosRuntime)) {
        errors.push("runtime.iosRuntime must record an observed iOS simulator runtime");
      }
      for (const key of [
        "device",
        "deviceModel",
        "simulatorUdid",
        "runtimeIdentifier",
      ]) {
        if (!isNonEmptyString(report.runtime[key])) {
          errors.push(`runtime.${key} must record the observed simulator device`);
        }
      }
    }
  }
  if (typeof report.repeat.sceneChecksumsEqualAcrossFreshRenderers !== "boolean") {
    errors.push("repeat.sceneChecksumsEqualAcrossFreshRenderers must be a boolean");
  }
  if (typeof report.repeat.runnerTwoLaunchReportsEqual !== "boolean") {
    errors.push("repeat.runnerTwoLaunchReportsEqual must be a boolean");
  }

  for (const key of SUMMARY_KEYS) {
    if (!isInteger(report.summary[key]) || report.summary[key] < 0) {
      errors.push(`summary.${key} must be a non-negative integer`);
    }
  }
  if (report.summary.total !== IOS_CAPABILITY_CATALOG.length) {
    errors.push(
      `summary.total must be ${IOS_CAPABILITY_CATALOG.length}, got ${report.summary.total}`,
    );
  }
  if (
    report.summary.observed +
      report.summary.partial +
      report.summary.unsupported +
      report.summary.skipped !==
    report.summary.total
  ) {
    errors.push("summary status counts do not sum to summary.total");
  }
  if (report.capabilities.length !== IOS_CAPABILITY_CATALOG.length) {
    errors.push(
      `capabilities must declare ${IOS_CAPABILITY_CATALOG.length} entries, got ${report.capabilities.length}`,
    );
    return { errors };
  }

  const counts = { observed: 0, partial: 0, unsupported: 0, skipped: 0 };
  const skippedReasons = new Set();
  for (let index = 0; index < IOS_CAPABILITY_CATALOG.length; index += 1) {
    const spec = IOS_CAPABILITY_CATALOG[index];
    const capability = report.capabilities[index];
    const owner = `capability ${spec.id}`;
    if (!checkExactKeys(capability, CAPABILITY_KEYS, owner, errors)) continue;
    if (capability.id !== spec.id) {
      errors.push(
        `capability record ${index} must be ${spec.id}, got ${capability.id}`,
      );
      continue;
    }
    if (capability.boundary !== IOS_CAPABILITY_BOUNDARY) {
      errors.push(`${spec.id} boundary must be ${IOS_CAPABILITY_BOUNDARY}`);
    }
    if (!CAPABILITY_STATUSES.has(capability.status)) {
      errors.push(`${spec.id} has invalid status ${capability.status}`);
      continue;
    }
    counts[capability.status] += 1;
    if (!sameStringArray(capability.commands, spec.commands)) {
      errors.push(`${spec.id} commands do not match the capability proof catalog`);
    }
    if (!sameStringArray(capability.features, spec.features)) {
      errors.push(`${spec.id} features do not match the capability proof catalog`);
    }
    if (typeof capability.reason !== "string") {
      errors.push(`${spec.id} reason must be a string`);
    }
    if (typeof capability.repeatEqual !== "boolean") {
      errors.push(`${spec.id} repeatEqual must be a boolean`);
    }
    if (!canonicalUint64String(capability.sceneChecksum)) {
      errors.push(`${spec.id} sceneChecksum must be a canonical unsigned 64-bit decimal string`);
    }
    if (!canonicalUint64String(capability.fnv1a64)) {
      errors.push(`${spec.id} fnv1a64 must be a canonical unsigned 64-bit decimal string`);
    } else if (capability.fnv1a64 !== capability.sceneChecksum) {
      errors.push(`${spec.id} fnv1a64 must equal sceneChecksum`);
    }
    if (
      !isInteger(capability.nonClearPixels) ||
      capability.nonClearPixels < 0 ||
      capability.nonClearPixels >
        IOS_CAPABILITY_FRAME_WIDTH * IOS_CAPABILITY_FRAME_HEIGHT
    ) {
      errors.push(`${spec.id} nonClearPixels must be an integer within the 96x64 frame`);
    }
    validateProbes(capability.probes, spec.id, errors);

    const zeroMeasurements =
      capability.sceneChecksum === "0" &&
      capability.fnv1a64 === "0" &&
      capability.nonClearPixels === 0 &&
      Array.isArray(capability.probes) &&
      capability.probes.length === 0 &&
      capability.repeatEqual === false;
    const observedMeasurements =
      canonicalUint64String(capability.sceneChecksum) &&
      BigInt(capability.sceneChecksum || "0") > 0n &&
      capability.fnv1a64 === capability.sceneChecksum &&
      isInteger(capability.nonClearPixels) &&
      capability.nonClearPixels > 0 &&
      Array.isArray(capability.probes) &&
      capability.probes.length > 0 &&
      capability.repeatEqual === true;

    switch (capability.status) {
      case "observed":
        if (!runtimeExecuted) {
          errors.push(`${spec.id} cannot be observed without simulator runtime execution`);
        }
        if (spec.expectedStatus !== "observed") {
          errors.push(
            `${spec.id} cannot be promoted to observed; the checked-in proof boundary requires partial`,
          );
        }
        if (!observedMeasurements) {
          errors.push(
            `${spec.id} observed entry is missing checksum, non-clear pixels, probes, or repeat equality`,
          );
        }
        if (capability.reason !== "") {
          errors.push(`${spec.id} observed entry must not carry a failure reason`);
        }
        if (
          (spec.id === "Text" || spec.id === "TextShaping") &&
          runtimeExecuted &&
          report.runtime.coreTextStatus !== 0
        ) {
          errors.push(
            `${spec.id} cannot be observed when runtime.coreTextStatus is nonzero`,
          );
        }
        break;
      case "partial":
        if (!runtimeExecuted) {
          errors.push(`${spec.id} cannot be partial without simulator runtime execution`);
        }
        if (spec.expectedStatus !== "partial") {
          errors.push(
            `${spec.id} partial status does not match the checked-in proof boundary`,
          );
        }
        if (!observedMeasurements) {
          errors.push(
            `${spec.id} partial entry is missing checksum, non-clear pixels, probes, or repeat equality`,
          );
        }
        if (spec.expectedStatus === "partial" &&
            capability.reason !== spec.partialReason) {
          errors.push(
            `${spec.id} partial entry must use the exact checked-in PARTIAL reason`,
          );
        } else if (
          !capability.reason.startsWith("PARTIAL:") ||
          capability.reason.trim().length <= 8
        ) {
          errors.push(`${spec.id} partial entry must state a bounded PARTIAL reason`);
        }
        if (
          (spec.id === "Text" || spec.id === "TextShaping") &&
          runtimeExecuted &&
          report.runtime.coreTextStatus !== 0
        ) {
          errors.push(
            `${spec.id} cannot be partial when runtime.coreTextStatus is nonzero`,
          );
        }
        break;
      case "unsupported":
        if (!runtimeExecuted) {
          errors.push(`${spec.id} cannot be unsupported without simulator runtime execution`);
        }
        if (
          !capability.reason.startsWith("UNSUPPORTED:") ||
          capability.reason.trim().length <= 12
        ) {
          errors.push(`${spec.id} unsupported entry must state an explicit UNSUPPORTED: reason`);
        }
        if (!zeroMeasurements) {
          errors.push(`${spec.id} unsupported entry must not carry observed render measurements`);
        }
        break;
      case "skipped":
        if (
          !capability.reason.startsWith("SKIP:") ||
          capability.reason.trim().length <= 5
        ) {
          errors.push(`${spec.id} skipped entry must state an explicit SKIP: reason`);
        }
        if (!zeroMeasurements) {
          errors.push(`${spec.id} skipped entry must not carry observed render measurements`);
        }
        skippedReasons.add(capability.reason);
        break;
      default:
        break;
    }
    if (!runtimeExecuted && capability.status !== "skipped") {
      errors.push(`${spec.id} must be skipped when simulator runtime did not execute`);
    }
    if (report.runtime.coreTextStatus !== 0 && runtimeExecuted &&
        (spec.id === "Text" || spec.id === "TextShaping") &&
        capability.status !== "unsupported") {
      errors.push(
        `${spec.id} must be explicitly unsupported when runtime.coreTextStatus is nonzero`,
      );
    }
  }

  for (const key of ["observed", "partial", "unsupported", "skipped"]) {
    if (report.summary[key] !== counts[key]) {
      errors.push(
        `summary.${key} is ${report.summary[key]}, but capability entries contain ${counts[key]}`,
      );
    }
  }
  if (!runtimeExecuted && skippedReasons.size > 1) {
    errors.push("unexecuted report must use one uniform SKIP reason for all capabilities");
  }
  if (
    report.runtime.platform === "unexecuted" &&
    counts.observed + counts.partial + counts.unsupported !== 0
  ) {
    errors.push("unexecuted runtime report must contain only skipped capabilities");
  }
  if (runtimeExecuted) {
    const computedReportStatus =
      counts.observed === IOS_CAPABILITY_CATALOG.length &&
      counts.partial === 0 &&
      counts.unsupported === 0 &&
      counts.skipped === 0
        ? "observed"
        : "partial";
    if (report.status !== computedReportStatus) {
      errors.push(
        `runtime report status must be ${computedReportStatus} for its capability counts`,
      );
    }
  }
  const expectedSceneRepeat =
    runtimeExecuted &&
    report.capabilities.every(
      capability =>
        (capability.status === "observed" || capability.status === "partial") &&
        capability.repeatEqual === true,
    );
  if (
    typeof report.repeat.sceneChecksumsEqualAcrossFreshRenderers === "boolean" &&
    report.repeat.sceneChecksumsEqualAcrossFreshRenderers !== expectedSceneRepeat
  ) {
    errors.push(
      "repeat.sceneChecksumsEqualAcrossFreshRenderers does not match the capability repeat flags",
    );
  }
  return { errors };
}

function evidenceHasGapAudit(cell, evidenceCatalog) {
  return (
    Array.isArray(cell?.evidence) &&
    cell.evidence.some(id => evidenceCatalog?.[id]?.kind === "gap-audit")
  );
}

function capabilityEvidenceErrors(capability, matrix, errors) {
  const evidenceId = IOS_CAPABILITY_EVIDENCE_IDS[capability.id];
  const cell = matrix.capabilities?.find(row => row.id === capability.id)?.cells?.ios;
  if (!cell) {
    errors.push(`${capability.id} has no iOS matrix cell`);
    return;
  }
  const evidenceCatalog = matrix.evidenceCatalog ?? {};
  if (!Array.isArray(cell.evidence) || !cell.evidence.includes(evidenceId)) {
    errors.push(
      `${capability.id}/ios must cite ${evidenceId} from the iOS capability proof`,
    );
  }
  const entry = evidenceCatalog[evidenceId];
  if (!entry) {
    errors.push(`evidence catalog is missing ${evidenceId}`);
    return;
  }
  if (entry.kind !== "artifact" && entry.kind !== "ci") {
    errors.push(`${evidenceId} must reference an observed artifact or CI evidence`);
  }
  if (entry.capability !== capability.id) {
    errors.push(`${evidenceId} must declare capability ${capability.id}`);
  }
  if (entry.checksum !== capability.sceneChecksum) {
    errors.push(
      `${evidenceId} checksum must match the observed ${capability.id} scene checksum ${capability.sceneChecksum}`,
    );
  }
  if (entry.boundary !== IOS_CAPABILITY_BOUNDARY) {
    errors.push(`${evidenceId} boundary must be ${IOS_CAPABILITY_BOUNDARY}`);
  }
  if (typeof entry.ref !== "string" || !entry.ref.includes("artifacts/ios/capabilities.json")) {
    errors.push(`${evidenceId} must reference artifacts/ios/capabilities.json`);
  }
  if (!isNonEmptyString(entry.ciRun)) {
    errors.push(`${evidenceId} must record the observed CI run`);
  }
  if (!isNonEmptyString(entry.ciJob)) {
    errors.push(`${evidenceId} must record the observed CI job`);
  }
  if (entry.ciArtifact !== IOS_CAPABILITY_ARTIFACT) {
    errors.push(`${evidenceId} ciArtifact must be ${IOS_CAPABILITY_ARTIFACT}`);
  }
  if (!isNonEmptyString(entry.pullRequest)) {
    errors.push(`${evidenceId} must record the pull request reference`);
  }
  if (!isNonEmptyString(entry.headSha)) {
    errors.push(`${evidenceId} must record the observed head commit`);
  }
}

export function validateCapabilityMatrixConsistency(report, matrix) {
  const errors = [];
  const capabilities = report?.capabilities ?? [];
  const runtimeExecuted =
    report?.runtime?.platform === "ios-simulator-capability-run" &&
    report?.status !== "skipped";
  for (const capability of capabilities) {
    const row = matrix.capabilities?.find(entry => entry.id === capability.id);
    const cell = row?.cells?.ios;
    if (!cell) {
      errors.push(`${capability.id} has no iOS cell in the parity matrix`);
      continue;
    }
    const evidenceCatalog = matrix.evidenceCatalog ?? {};
    if (!runtimeExecuted || capability.status === "unsupported" ||
        capability.status === "skipped") {
      if (cell.status !== "unknown") {
        errors.push(
          `${capability.id}/ios must remain unknown without observed simulator evidence`,
        );
      }
      if (!evidenceHasGapAudit(cell, evidenceCatalog)) {
        errors.push(
          `${capability.id}/ios must cite a gap audit while its capability result is ${capability.status}`,
        );
      }
      continue;
    }
    const expectedStatus =
      capability.status === "observed" ? "supported" : "partial";
    if (cell.status !== expectedStatus) {
      errors.push(
        `${capability.id}/ios cell status is ${cell.status}, expected ${expectedStatus} from report ${capability.status}`,
      );
    }
    capabilityEvidenceErrors(capability, matrix, errors);
    if (
      (capability.id === "TextShaping" ||
        capability.id === "EmojiText" ||
        capability.id === "AsyncImage") &&
      cell.status === "supported"
    ) {
      errors.push(
        `${capability.id}/ios cannot be supported; bounded simulator evidence is partial`,
      );
    }
  }
  for (const platformId of ["android", "harmonyos"]) {
    for (const capability of capabilities) {
      const cell = matrix.capabilities
        ?.find(entry => entry.id === capability.id)
        ?.cells?.[platformId];
      if (!cell || cell.status !== "unknown") {
        errors.push(
          `${capability.id}/${platformId} must remain unknown; no mobile runtime evidence was observed`,
        );
      }
    }
  }
  return { errors };
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function readJsonFile(path) {
  if (!existsSync(path)) {
    throw new Error(`file does not exist: ${path}`);
  }
  return JSON.parse(readFileSync(path, "utf8"));
}

function parseArgs(argv) {
  const args = {
    reportPath: null,
    matrixPath: null,
    allowRawRuntime: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--allow-raw-runtime") {
      args.allowRawRuntime = true;
    } else if (arg === "--matrix") {
      args.matrixPath = argv[index + 1];
      index += 1;
    } else if (!arg.startsWith("--") && args.reportPath === null) {
      args.reportPath = arg;
    } else {
      throw new Error(`unrecognized argument: ${arg}`);
    }
  }
  if (!args.reportPath) {
    throw new Error(
      "usage: validate-ios-capability-report.mjs <report.json> [--matrix <matrix.json>] [--allow-raw-runtime]",
    );
  }
  if (args.matrixPath === null && argv.includes("--matrix")) {
    throw new Error("--matrix requires a path");
  }
  return args;
}

function printSummary(report) {
  const { summary, status, runtime, repeat } = report;
  console.log(
    `iOS capability report valid: status=${status} observed=${summary.observed} partial=${summary.partial} unsupported=${summary.unsupported} skipped=${summary.skipped}`,
  );
  console.log(
    `  boundary=${report.evidenceBoundary} sceneRepeat=${repeat.sceneChecksumsEqualAcrossFreshRenderers} runnerRepeat=${repeat.runnerTwoLaunchReportsEqual}`,
  );
  console.log(
    `  runtime=${runtime.iosRuntime || runtime.platform} device=${runtime.device || "-"} xcode=${runtime.xcode || "-"} sdk=${runtime.sdk || "-"} coreText=${runtime.coreTextStatus}`,
  );
}

export function runCli(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  let report;
  try {
    report = readJsonFile(resolve(args.reportPath));
  } catch (error) {
    console.error(`iOS capability report could not be read: ${error.message}`);
    return 1;
  }
  const result = validateCapabilityReport(report, {
    allowRawRuntime: args.allowRawRuntime,
  });
  const errors = [...result.errors];
  if (args.matrixPath !== null) {
    const matrixPath = isAbsolute(args.matrixPath)
      ? args.matrixPath
      : resolve(repoRoot, args.matrixPath);
    try {
      const matrix = readJsonFile(matrixPath);
      const catalog = readCapabilityCatalog(repoRoot);
      errors.push(...validateMatrix(matrix, catalog).errors);
      errors.push(...validateCapabilityMatrixConsistency(report, matrix).errors);
    } catch (error) {
      errors.push(`parity matrix could not be validated: ${error.message}`);
    }
  }
  if (errors.length > 0) {
    for (const error of errors) console.error(`invalid: ${error}`);
    return 1;
  }
  printSummary(report);
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.exitCode = runCli();
}
