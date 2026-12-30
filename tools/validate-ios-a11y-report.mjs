#!/usr/bin/env node

// Fail-closed validation for the in-simulator UIKit accessibility runtime
// query/action report. The proof app owns the observation schema; this
// validator requires the exact runtime boundary, every expected UIKit field,
// the portable-tree/queue/cleanup invariants, and a valid deterministic
// repeat digest. Engine-only seam counters, failed reports, malformed fields,
// leaks, and VoiceOver/inspector/screen-reader/physical-device promotions are
// rejected.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const IOS_A11Y_BOUNDARY =
  "ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3";
export const IOS_A11Y_CLEANUP_BOUNDARY =
  "simulator-runner-validates-launch-exit-status-and-terminates-uninstalls-bundle";
export const IOS_A11Y_NOTIFICATION_BOUNDARY =
  "notification-posted-only-not-delivered-not-voiceover-not-inspector-observed";
export const IOS_A11Y_NOTIFICATION_REASON =
  "UIKit UIAccessibilityPostNotification calls were posted in-process; VoiceOver delivery, Accessibility Inspector observation, and screen-reader delivery were not observed";
export const IOS_A11Y_TREE_HASH = "4089891722668871522";
export const IOS_A11Y_SNAPSHOT_BYTES = 1330;

const FIXTURE_NODE_IDS = ["root", "save", "status", "field", "checkbox", "disabled"];
const ROOT_CHILD_IDS = ["save", "status", "field", "checkbox", "disabled"];

const TOP_LEVEL_PASSED_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "reason",
  "evidenceBoundary",
  "observation",
  "repeatDigest",
];
const TOP_LEVEL_SKIPPED_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "reason",
  "evidenceBoundary",
];
const OBSERVATION_KEYS = [
  "activation",
  "container",
  "elements",
  "focus",
  "notificationPosting",
  "portableTree",
  "runtime",
  "cleanup",
];
const ELEMENT_KEYS = [
  "childNodeIds",
  "childrenObjectsRetained",
  "containerMatchesView",
  "frame",
  "isFocused",
  "isRetainedObject",
  "isUIAccessibilityElement",
  "label",
  "labelKind",
  "nodeId",
  "traits",
  "unexpectedTraitsObserved",
  "value",
  "valueKind",
];

export const IOS_A11Y_EXPECTED_SNAPSHOT = {
  liveNodeCount: 6,
  nodes: [
    {
      actionMask: 0,
      checked: 0,
      childIndices: [1, 2, 3, 4, 5],
      description: "",
      expanded: 0,
      height: 240,
      id: "root",
      label: "",
      liveRegion: 0,
      parentIndex: -1,
      role: 13,
      stateFlags: 3,
      value: "",
      width: 320,
      x: 0,
      y: 0,
    },
    {
      actionMask: 3,
      checked: 0,
      childIndices: [],
      description: "",
      expanded: 0,
      height: 30,
      id: "save",
      label: "Save",
      liveRegion: 0,
      parentIndex: 0,
      role: 0,
      stateFlags: 3,
      value: "",
      width: 80,
      x: 10,
      y: 10,
    },
    {
      actionMask: 2,
      checked: 0,
      childIndices: [],
      description: "",
      expanded: 0,
      height: 24,
      id: "status",
      label: "Status",
      liveRegion: 1,
      parentIndex: 0,
      role: 5,
      stateFlags: 3,
      value: "",
      width: 180,
      x: 10,
      y: 50,
    },
    {
      actionMask: 10,
      checked: 0,
      childIndices: [],
      description: "",
      expanded: 0,
      height: 30,
      id: "field",
      label: "Name",
      liveRegion: 0,
      parentIndex: 0,
      role: 4,
      stateFlags: 3,
      value: "Ada",
      width: 180,
      x: 10,
      y: 90,
    },
    {
      actionMask: 7,
      checked: 2,
      childIndices: [],
      description: "",
      expanded: 0,
      height: 30,
      id: "checkbox",
      label: "Enable animations",
      liveRegion: 0,
      parentIndex: 0,
      role: 1,
      stateFlags: 3,
      value: "",
      width: 120,
      x: 10,
      y: 130,
    },
    {
      actionMask: 3,
      checked: 0,
      childIndices: [],
      description: "",
      expanded: 0,
      height: 30,
      id: "disabled",
      label: "Disabled",
      liveRegion: 0,
      parentIndex: 0,
      role: 0,
      stateFlags: 2,
      value: "",
      width: 80,
      x: 10,
      y: 170,
    },
  ],
  revision: 1,
};

export const IOS_A11Y_EXPECTED_ELEMENTS = {
  checkbox: {
    childNodeIds: [],
    childrenObjectsRetained: true,
    containerMatchesView: true,
    frame: [10, 130, 120, 30],
    isFocused: false,
    isRetainedObject: true,
    isUIAccessibilityElement: true,
    label: "Enable animations",
    labelKind: "string",
    nodeId: "checkbox",
    traits: ["selected"],
    unexpectedTraitsObserved: false,
    value: true,
    valueKind: "boolean",
  },
  disabled: {
    childNodeIds: [],
    childrenObjectsRetained: true,
    containerMatchesView: true,
    frame: [10, 170, 80, 30],
    isFocused: false,
    isRetainedObject: true,
    isUIAccessibilityElement: true,
    label: "Disabled",
    labelKind: "string",
    nodeId: "disabled",
    traits: ["button", "notEnabled"],
    unexpectedTraitsObserved: false,
    value: null,
    valueKind: "nil",
  },
  field: {
    childNodeIds: [],
    childrenObjectsRetained: true,
    containerMatchesView: true,
    frame: [10, 90, 180, 30],
    isFocused: true,
    isRetainedObject: true,
    isUIAccessibilityElement: true,
    label: "Name",
    labelKind: "string",
    nodeId: "field",
    traits: ["adjustable"],
    unexpectedTraitsObserved: false,
    value: "Ada",
    valueKind: "string",
  },
  root: {
    childNodeIds: ROOT_CHILD_IDS,
    childrenObjectsRetained: true,
    containerMatchesView: true,
    frame: [0, 0, 320, 240],
    isFocused: false,
    isRetainedObject: true,
    isUIAccessibilityElement: true,
    label: "",
    labelKind: "nil",
    nodeId: "root",
    traits: [],
    unexpectedTraitsObserved: false,
    value: null,
    valueKind: "nil",
  },
  save: {
    childNodeIds: [],
    childrenObjectsRetained: true,
    containerMatchesView: true,
    frame: [10, 10, 80, 30],
    isFocused: false,
    isRetainedObject: true,
    isUIAccessibilityElement: true,
    label: "Save",
    labelKind: "string",
    nodeId: "save",
    traits: ["button"],
    unexpectedTraitsObserved: false,
    value: null,
    valueKind: "nil",
  },
  status: {
    childNodeIds: [],
    childrenObjectsRetained: true,
    containerMatchesView: true,
    frame: [10, 50, 180, 24],
    isFocused: false,
    isRetainedObject: true,
    isUIAccessibilityElement: true,
    label: "Status",
    labelKind: "string",
    nodeId: "status",
    traits: ["staticText"],
    unexpectedTraitsObserved: false,
    value: null,
    valueKind: "nil",
  },
};

export const IOS_A11Y_EXPECTED_ACTIVATION = {
  invoked: true,
  invokedVia: "UIAccessibilityElement.accessibilityActivate",
  nodeId: "save",
  queueAfterCount: 1,
  queueBeforeCount: 0,
  queueDeltaCount: 1,
  queuedRecord: {
    actionCode: 0,
    actionName: "press",
    hasValue: false,
    nodeId: "save",
    revision: 1,
    value: null,
  },
  result: true,
  treeUnchanged: true,
};

export const IOS_A11Y_EXPECTED_CLEANUP = {
  bridgeDisposed: true,
  containerDetached: true,
  containerElementCountAfterDispose: 0,
  leakedProcessesObserved: false,
  processCleanupBoundary: IOS_A11Y_CLEANUP_BOUNDARY,
  registryRemoved: true,
  retainedBridgeObjectCount: 0,
  retainedElementObjectCount: 0,
  retainedRuntimeObjectCount: 0,
  spawnedProcessCount: 0,
};

export const IOS_A11Y_EXPECTED_CONTAINER = {
  allAreRetainedUIAccessibilityElements: true,
  attached: true,
  containerMatchesView: true,
  elementClassAvailable: true,
  elementCount: 6,
  nodeIds: FIXTURE_NODE_IDS,
};

export const IOS_A11Y_EXPECTED_FOCUS = {
  accepted: true,
  elementIsFocused: {
    checkbox: false,
    disabled: false,
    field: true,
    root: false,
    save: false,
    status: false,
  },
  engineFocusRequestCount: 1,
  engineFocusRequestNodeId: "field",
  engineFocusRequestRevision: 1,
  runtimeFocusedNodeIds: ["field"],
};

export const IOS_A11Y_EXPECTED_NOTIFICATION_POSTING = {
  announcementNotificationPosts: 2,
  attempted: true,
  boundary: IOS_A11Y_NOTIFICATION_BOUNDARY,
  delivered: false,
  engineAnnouncementCount: 2,
  focusNotificationPosts: 1,
  posted: true,
  reason: IOS_A11Y_NOTIFICATION_REASON,
  uiApplicationAvailable: true,
};

export const IOS_A11Y_EXPECTED_PORTABLE_TREE = {
  hashAlgorithm: "fnv1a64",
  liveNodeCountAfter: 6,
  liveNodeCountBefore: 6,
  revisionAfter: 1,
  revisionBefore: 1,
  snapshot: IOS_A11Y_EXPECTED_SNAPSHOT,
  snapshotHashAfter: IOS_A11Y_TREE_HASH,
  snapshotHashBefore: IOS_A11Y_TREE_HASH,
  unchanged: true,
};

export const IOS_A11Y_EXPECTED_RUNTIME = {
  deviceModel: "iPhone",
  iosVersion: "26.2",
  uikitElementClassAvailable: true,
};

export const IOS_A11Y_EXPECTED_OBSERVATION = {
  activation: IOS_A11Y_EXPECTED_ACTIVATION,
  container: IOS_A11Y_EXPECTED_CONTAINER,
  elements: IOS_A11Y_EXPECTED_ELEMENTS,
  focus: IOS_A11Y_EXPECTED_FOCUS,
  notificationPosting: IOS_A11Y_EXPECTED_NOTIFICATION_POSTING,
  portableTree: IOS_A11Y_EXPECTED_PORTABLE_TREE,
  runtime: IOS_A11Y_EXPECTED_RUNTIME,
  cleanup: IOS_A11Y_EXPECTED_CLEANUP,
};

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function fnv1a64(bytes) {
  let hash = 14695981039346656037n;
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * 1099511628211n) & 0xffffffffffffffffn;
  }
  return hash;
}

function exactKeysAndOrder(value, expectedKeys, label, errors) {
  if (!isObject(value)) {
    errors.push(`${label} must be an object`);
    return false;
  }
  const keys = Object.keys(value);
  if (!isDeepStrictEqual(keys, expectedKeys)) {
    errors.push(
      `${label} keys/order must be exactly ${expectedKeys.join(",")}, got ${keys.join(",")}`,
    );
    return false;
  }
  return true;
}

function compactJsonText(rawText) {
  let inString = false;
  let escaped = false;
  for (let index = 0; index < rawText.length; index += 1) {
    const character = rawText[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === " " || character === "\n" || character === "\r" || character === "\t") {
      return false;
    }
  }
  return true;
}

function validateDigest(report, rawText, errors) {
  const suffix = /,"repeatDigest":"fnv1a64:([0-9]+)"\}$/.exec(rawText);
  if (!suffix) {
    errors.push(
      "passed report must end with the deterministic repeatDigest suffix and no trailing bytes",
    );
    return;
  }
  if (!/^fnv1a64:(?:0|[1-9][0-9]*)$/.test(report.repeatDigest ?? "")) {
    errors.push("repeatDigest must be fnv1a64:<canonical decimal>");
    return;
  }
  const payload = `${rawText.slice(0, suffix.index)}}`;
  const expected = `fnv1a64:${fnv1a64(Buffer.from(payload, "utf8")).toString()}`;
  if (report.repeatDigest !== expected) {
    errors.push(`repeatDigest mismatch: expected ${expected}, got ${report.repeatDigest}`);
  }
}

function validatePassed(report, rawText, errors) {
  if (!exactKeysAndOrder(report, TOP_LEVEL_PASSED_KEYS, "report", errors)) {
    return;
  }
  if (report.reason !== "") {
    errors.push("passed report reason must be empty");
  }
  validateDigest(report, rawText, errors);

  const observation = report.observation;
  if (!exactKeysAndOrder(observation, OBSERVATION_KEYS, "observation", errors)) {
    return;
  }

  const sectionExpectations = {
    activation: IOS_A11Y_EXPECTED_ACTIVATION,
    cleanup: IOS_A11Y_EXPECTED_CLEANUP,
    container: IOS_A11Y_EXPECTED_CONTAINER,
    focus: IOS_A11Y_EXPECTED_FOCUS,
    notificationPosting: IOS_A11Y_EXPECTED_NOTIFICATION_POSTING,
    portableTree: IOS_A11Y_EXPECTED_PORTABLE_TREE,
  };
  for (const [section, expected] of Object.entries(sectionExpectations)) {
    if (!isDeepStrictEqual(observation[section], expected)) {
      errors.push(
        `observation.${section} does not exactly match the observed UIKit runtime expectation`,
      );
    }
  }

  if (!exactKeysAndOrder(observation.elements, Object.keys(IOS_A11Y_EXPECTED_ELEMENTS), "observation.elements", errors)) {
    return;
  }
  for (const [nodeId, expected] of Object.entries(IOS_A11Y_EXPECTED_ELEMENTS)) {
    const actual = observation.elements[nodeId];
    if (!exactKeysAndOrder(actual, ELEMENT_KEYS, `observation.elements.${nodeId}`, errors)) {
      continue;
    }
    if (!isDeepStrictEqual(actual, expected)) {
      errors.push(
        `observation.elements.${nodeId} UIKit query fields differ from the expected fixture values`,
      );
    }
  }

  const runtime = observation.runtime;
  if (!exactKeysAndOrder(runtime, Object.keys(IOS_A11Y_EXPECTED_RUNTIME), "observation.runtime", errors)) {
    return;
  }
  if (runtime.deviceModel !== IOS_A11Y_EXPECTED_RUNTIME.deviceModel) {
    errors.push("observation.runtime.deviceModel must be iPhone");
  }
  if (!/^\d+(?:\.\d+)*$/.test(runtime.iosVersion ?? "")) {
    errors.push("observation.runtime.iosVersion must be a numeric iOS version");
  }
  if (runtime.uikitElementClassAvailable !== true) {
    errors.push("observation.runtime.uikitElementClassAvailable must be true");
  }
}

const UNSUPPORTED_CLAIM_SUBJECTS = [
  ["VoiceOver", /\bvoice[- ]?over\b/i],
  ["accessibility inspector", /\baccessibility[- ]?inspector\b|\binspector\b/i],
  ["screen reader", /\bscreen[- ]?reader\b/i],
  ["physical iOS device", /\bphysical[- ]?(?:ios[- ]?)?device\b|\biphone\b|\bipad\b/i],
];
const CLAIM_EVIDENCE = /\b(?:observed|delivered|verified|passed|certified|inspected|tested)\b/i;
const CLAIM_NEGATION = /\b(?:not|no|never|without|unobserved|uncertified|unverified)\b/i;
const SKIP_UIKIT_SUBJECT = /\b(?:UIKit|UIAccessibilityElement)\b/i;
const SKIP_UIKIT_UNAVAILABLE =
  /\bunavailable\b|\bnot\s+NativeReady\b|\bnot\s+(?:available|initialized)\b|\bno\s+UIKit\s+runtime\b/i;

function validateNoUnsupportedClaims(reason, errors) {
  const clauses = String(reason ?? "").split(/[.;\n]/);
  for (const clause of clauses) {
    if (!CLAIM_EVIDENCE.test(clause) || CLAIM_NEGATION.test(clause)) continue;
    for (const [label, subject] of UNSUPPORTED_CLAIM_SUBJECTS) {
      if (subject.test(clause)) {
        errors.push(
          `report reason claims unsupported ${label} evidence: ${clause.trim()}`,
        );
      }
    }
  }
}

function validateSkipped(report, errors) {
  if (!exactKeysAndOrder(report, TOP_LEVEL_SKIPPED_KEYS, "report", errors)) {
    return;
  }
  if (typeof report.reason !== "string" || !report.reason.startsWith("SKIP:")) {
    errors.push("skipped report must carry an explicit SKIP: reason");
  } else if (report.reason.slice(5).trim().length === 0) {
    errors.push("skipped report SKIP: reason must be non-empty");
  } else {
    const body = report.reason.slice(5).trim();
    if (
      !SKIP_UIKIT_SUBJECT.test(body) ||
      !SKIP_UIKIT_UNAVAILABLE.test(body)
    ) {
      errors.push(
        "skipped report reason must state that the UIKit runtime is genuinely unavailable",
      );
    }
    validateNoUnsupportedClaims(report.reason, errors);
  }
}

export function validateIosA11yReport(report, rawText = null) {
  const errors = [];
  if (!isObject(report)) {
    return { errors: ["iOS accessibility report must be a JSON object"], status: null };
  }
  const text =
    rawText ?? JSON.stringify(report);
  if (!compactJsonText(text)) {
    errors.push("iOS accessibility report must be emitted as compact deterministic JSON");
  }
  if (report.schemaVersion !== 1) {
    errors.push("schemaVersion must be 1");
  }
  if (report.kind !== "moui-sun-ios-a11y-proof") {
    errors.push("kind must be moui-sun-ios-a11y-proof");
  }
  if (report.evidenceBoundary !== IOS_A11Y_BOUNDARY) {
    errors.push(`evidenceBoundary must be exactly ${IOS_A11Y_BOUNDARY}`);
  }
  if (report.status === "passed") {
    validatePassed(report, text, errors);
  } else if (report.status === "skipped") {
    validateSkipped(report, errors);
  } else {
    errors.push(`status must be passed or skipped, got ${report.status ?? "missing"}`);
  }
  return { errors, status: report.status ?? null };
}

function readReport(path, label) {
  if (!existsSync(path)) {
    throw new Error(`${label} does not exist: ${path}`);
  }
  const bytes = readFileSync(path);
  const text = bytes.toString("utf8");
  let report;
  try {
    report = JSON.parse(text);
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${error.message}`);
  }
  return { bytes, report, text };
}

export function parseArgs(argv) {
  const args = { reportPath: null, repeatPath: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--repeat") {
      if (args.repeatPath !== null) {
        throw new Error("--repeat may be supplied only once");
      }
      if (argv[index + 1] === undefined) {
        throw new Error("--repeat requires a path");
      }
      args.repeatPath = argv[index + 1];
      index += 1;
    } else if (!arg.startsWith("--") && args.reportPath === null) {
      args.reportPath = arg;
    } else {
      throw new Error(`unrecognized argument: ${arg}`);
    }
  }
  if (!args.reportPath) {
    throw new Error(
      "usage: validate-ios-a11y-report.mjs <report.json> [--repeat <repeat-report.json>]",
    );
  }
  return args;
}

export function runCli(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  let first;
  try {
    first = readReport(resolve(args.reportPath), "iOS accessibility report");
  } catch (error) {
    console.error(error.message);
    return 1;
  }
  const errors = [...validateIosA11yReport(first.report, first.text).errors];
  if (args.repeatPath !== null) {
    try {
      const repeat = readReport(resolve(args.repeatPath), "repeat iOS accessibility report");
      errors.push(...validateIosA11yReport(repeat.report, repeat.text).errors);
      if (!first.bytes.equals(repeat.bytes)) {
        errors.push("repeat accessibility report bytes are not identical");
      }
    } catch (error) {
      errors.push(error.message);
    }
  }
  if (errors.length > 0) {
    for (const error of errors) console.error(`invalid: ${error}`);
    return 1;
  }
  if (first.report.status === "passed") {
    console.log(
      `iOS accessibility runtime report valid: status=passed boundary=${first.report.evidenceBoundary} digest=${first.report.repeatDigest}`,
    );
  } else {
    console.log(
      `iOS accessibility runtime report valid: status=skipped reason=${first.report.reason}`,
    );
  }
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.exitCode = runCli();
}
