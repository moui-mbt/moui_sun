#!/usr/bin/env node

// Fail-closed validation for the bounded in-simulator iOS UIKit UITextInput
// IME proof report. The validator checks compact JSON, duplicate object keys,
// exact top-level and observation shapes, the real UIKit/UITextInput
// composition sequence, runtime identifiers, cleanup invariants, both
// FNV-1a64 checksums, the honest skip branch, and unsupported-claim promotion.
import {
  existsSync,
  readFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import {
  IOS_IME_ANCHOR_KEYS,
  IOS_IME_ANCHOR_SOURCE,
  IOS_IME_BRIDGE_KEYS,
  IOS_IME_CLEANUP_BOUNDARY,
  IOS_IME_CLEANUP_KEYS,
  IOS_IME_COMPOSITION_KEYS,
  IOS_IME_CURRENT_KEYS,
  IOS_IME_EVIDENCE_STATUSES,
  IOS_IME_LIFECYCLE_KEYS,
  IOS_IME_MAPPED_CALLBACK_COUNT_KEYS,
  IOS_IME_OBSERVATION_KEYS,
  IOS_IME_PASS_BOUNDARY,
  IOS_IME_REPORT_KIND,
  IOS_IME_REPORT_SCHEMA_VERSION,
  IOS_IME_RUNTIME_CONSTANTS,
  IOS_IME_RUNTIME_KEYS,
  IOS_IME_SHARED_ENGINE,
  IOS_IME_SKIP_BOUNDARY,
  IOS_IME_STEP_KEYS,
  IOS_IME_TOP_LEVEL_PASSED_KEYS,
  IOS_IME_TOP_LEVEL_SKIPPED_KEYS,
} from "./report-schema.mjs";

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
  for (const character of rawText) {
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === "\"") {
        inString = false;
      }
      continue;
    }
    if (character === "\"") {
      inString = true;
      continue;
    }
    if (
      character === " " ||
      character === "\n" ||
      character === "\r" ||
      character === "\t"
    ) {
      return false;
    }
  }
  return true;
}

// JSON.parse accepts duplicate object members by keeping the last value. A
// strict recursive scan rejects duplicates at every object depth, including
// escaped-equivalent keys, so partial or contradictory payloads cannot hide.
function assertNoDuplicateJsonKeys(rawText) {
  let index = 0;

  function skipWhitespace() {
    while (
      index < rawText.length &&
      (" \t\r\n".includes(rawText[index]))
    ) {
      index += 1;
    }
  }

  function parseString() {
    if (rawText[index] !== "\"") {
      throw new Error(`expected string at byte ${index}`);
    }
    const start = index;
    index += 1;
    while (index < rawText.length) {
      const character = rawText[index];
      if (character === "\\") {
        index += 2;
        continue;
      }
      if (character === "\"") {
        index += 1;
        return JSON.parse(rawText.slice(start, index));
      }
      index += 1;
    }
    throw new Error("unterminated JSON string");
  }

  function parseNumber() {
    const match = rawText.slice(index).match(
      /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/,
    );
    if (!match) throw new Error(`invalid JSON number at byte ${index}`);
    index += match[0].length;
  }

  function parseValue() {
    skipWhitespace();
    const character = rawText[index];
    if (character === "{") {
      parseObject();
      return;
    }
    if (character === "[") {
      parseArray();
      return;
    }
    if (character === "\"") {
      parseString();
      return;
    }
    if (rawText.startsWith("true", index)) {
      index += 4;
      return;
    }
    if (rawText.startsWith("false", index)) {
      index += 5;
      return;
    }
    if (rawText.startsWith("null", index)) {
      index += 4;
      return;
    }
    parseNumber();
  }

  function parseArray() {
    index += 1;
    skipWhitespace();
    if (rawText[index] === "]") {
      index += 1;
      return;
    }
    while (index < rawText.length) {
      parseValue();
      skipWhitespace();
      if (rawText[index] === ",") {
        index += 1;
        continue;
      }
      if (rawText[index] === "]") {
        index += 1;
        return;
      }
      throw new Error(`invalid JSON array at byte ${index}`);
    }
  }

  function parseObject() {
    index += 1;
    skipWhitespace();
    if (rawText[index] === "}") {
      index += 1;
      return;
    }
    const keys = new Set();
    while (index < rawText.length) {
      skipWhitespace();
      const key = parseString();
      if (keys.has(key)) {
        throw new Error(`duplicate JSON object key ${JSON.stringify(key)}`);
      }
      keys.add(key);
      skipWhitespace();
      if (rawText[index] !== ":") {
        throw new Error(`expected colon at byte ${index}`);
      }
      index += 1;
      parseValue();
      skipWhitespace();
      if (rawText[index] === ",") {
        index += 1;
        continue;
      }
      if (rawText[index] === "}") {
        index += 1;
        return;
      }
      throw new Error(`invalid JSON object at byte ${index}`);
    }
    throw new Error("unterminated JSON object");
  }

  parseValue();
  skipWhitespace();
  if (index !== rawText.length) {
    throw new Error(`trailing JSON bytes at byte ${index}`);
  }
}

function range(location, length) {
  return { location, length };
}

function rect(x, y, width, height) {
  return { x, y, width, height };
}

function step(
  eventKind,
  hasMarkedText,
  markedRange,
  markedText,
  selectedRange,
  selectedText,
) {
  return {
    actualRange: range(0, 1),
    callbackStatus: 0,
    eventKind,
    firstRect: rect(10, 20, 40, 18),
    hasMarkedText,
    markedRange,
    markedText,
    selectedRange,
    selectedText,
  };
}

export const IOS_IME_EXPECTED_BRIDGE = {
  attached: true,
  callbackErrorCount: 0,
  detachCount: 0,
  mappedCallbackCounts: {
    firstRect: 1,
    insertText: 1,
    markedRange: 2,
    selectedRange: 1,
    setMarkedText: 3,
    unmarkText: 1,
  },
  responderClass: "MouiSunIosImeProofResponder",
  responderConformsToUITextInput: true,
};

export const IOS_IME_EXPECTED_CURRENT = {
  actualRange: range(0, 1),
  firstRect: rect(10, 20, 40, 18),
  hasMarkedText: false,
  markedRange: null,
  markedText: "",
  selectedRange: range(11, 0),
  selectedText: "",
};

export const IOS_IME_EXPECTED_RUNTIME = {
  deviceModel: "iPhone",
  iosVersion: "26.2",
  simulatorDeviceName: "iPhone 16",
  simulatorRuntimeIdentifier:
    "com.apple.CoreSimulator.SimRuntime.iOS-26-2",
  ...IOS_IME_RUNTIME_CONSTANTS,
};

export const IOS_IME_EXPECTED_STEPS = [
  step("start", false, null, "", range(6, 0), ""),
  step("update", true, range(0, 2), "ni", range(0, 2), "ni"),
  step("update", true, range(0, 5), "nihao", range(0, 5), "nihao"),
  step("anchor", true, range(0, 5), "nihao", range(0, 5), "nihao"),
  step("commit", false, null, "", range(11, 0), ""),
  step("start", false, null, "", range(11, 0), ""),
  step("update", true, range(0, 2), "yo", range(0, 2), "yo"),
  step("cancel", false, null, "", range(11, 0), ""),
  step("selected-range", false, null, "", range(11, 0), ""),
];

export const IOS_IME_EXPECTED_ANCHOR = {
  candidateUiRendered: false,
  firstRectMatchesLocal: true,
  localRect: [10, 20, 40, 18],
  screenRect: [110, 70, 40, 18],
  source: IOS_IME_ANCHOR_SOURCE,
  surface: [100, 50, 720],
};

export const IOS_IME_EXPECTED_CLEANUP = {
  bridgeDisposed: true,
  callbackErrorCount: 0,
  detachObserved: true,
  disposedHandleCount: 0,
  processCleanupBoundary: IOS_IME_CLEANUP_BOUNDARY,
  registryRemoved: true,
  retainedBridgeObjectCount: 0,
  retainedHandleCount: 0,
  retainedResponderObjectCount: 0,
};

export const IOS_IME_EXPECTED_COMPOSITION = {
  cancelCancelledSecondPreedit: true,
  commitText: "hello nihao",
  commitViaInsertText: true,
  finalActive: false,
  finalCaret: 11,
  finalPreedit: "",
  finalRevision: 9,
  finalSelection: [11, 11],
  initialDocument: "hello ",
  preeditSequence: ["ni", "nihao"],
  secondPreedit: "yo",
  selectedRangeQuery: true,
  sharedEngine: IOS_IME_SHARED_ENGINE,
  unmarkViaUITextInput: true,
};

export const IOS_IME_EXPECTED_LIFECYCLE = {
  adapterCreated: true,
  adapterDisposed: true,
  bridgeAttached: true,
  bridgeDetached: true,
  callbackErrorCount: 0,
  nativeHandleZeroAfterDispose: true,
  portableFallbackClaimed: false,
  systemKeyboardDelivered: false,
  uikitRuntimeObserved: true,
};

export const IOS_IME_EXPECTED_OBSERVATION = {
  bridge: IOS_IME_EXPECTED_BRIDGE,
  current: IOS_IME_EXPECTED_CURRENT,
  runtime: IOS_IME_EXPECTED_RUNTIME,
  steps: IOS_IME_EXPECTED_STEPS,
  anchor: IOS_IME_EXPECTED_ANCHOR,
  cleanup: IOS_IME_EXPECTED_CLEANUP,
  composition: IOS_IME_EXPECTED_COMPOSITION,
  lifecycle: IOS_IME_EXPECTED_LIFECYCLE,
};

const UNSUPPORTED_CLAIM_SUBJECTS = [
  ["system keyboard delivery", /\bsystem[- ]?keyboard\b/i],
  ["external input-method session", /\bexternal[- ]?(?:ime|input[- ]?method)\b/i],
  ["candidate-window UI", /\bcandidate[- ]?(?:window|ui)\b/i],
  ["VoiceOver", /\bvoice[- ]?over\b/i],
  ["physical-device L3", /\bphysical[- ]?(?:ios[- ]?)?device\b|\bhardware[- ]?device\b/i],
  ["timing evidence", /\b(?:timing|latency|benchmark)\b/i],
  ["ADR 0084 gate", /\bADR\s*0084\b|\bgate[- ]?pass\b/i],
  ["competitor superiority", /\b(?:competitor|parity|superiority)\b/i],
  ["full mobile input parity", /\bfull[- ]?mobile[- ]?input[- ]?parity\b/i],
];
const CLAIM_EVIDENCE =
  /\b(?:observed|delivered|rendered|verified|passed|certified|tested|supported|enabled)\b/i;
const CLAIM_NEGATION =
  /\b(?:not|no|never|without|unobserved|uncertified|unverified|unavailable)\b/i;

function validateNoUnsupportedClaims(reason, errors) {
  const clauses = String(reason ?? "").split(/[.;,\n]|\bbut\b/i);
  for (const clause of clauses) {
    if (!CLAIM_EVIDENCE.test(clause) || CLAIM_NEGATION.test(clause)) continue;
    for (const [label, subject] of UNSUPPORTED_CLAIM_SUBJECTS) {
      if (subject.test(clause)) {
        errors.push(
          `report claims unsupported ${label} evidence: ${clause.trim()}`,
        );
      }
    }
  }
}

function validateRuntime(runtime, errors) {
  if (!exactKeysAndOrder(runtime, IOS_IME_RUNTIME_KEYS, "observation.runtime", errors)) {
    return;
  }
  for (const [key, expected] of Object.entries(IOS_IME_RUNTIME_CONSTANTS)) {
    if (!isDeepStrictEqual(runtime[key], expected)) {
      errors.push(
        `observation.runtime.${key} must be exactly ${JSON.stringify(expected)}`,
      );
    }
  }
  if (
    typeof runtime.deviceModel !== "string" ||
    !runtime.deviceModel.startsWith("iPhone")
  ) {
    errors.push("observation.runtime.deviceModel must identify an iPhone simulator model");
  }
  if (!/^[0-9]+(?:\.[0-9]+)*$/.test(runtime.iosVersion ?? "")) {
    errors.push("observation.runtime.iosVersion must be a numeric iOS version");
  }
  for (const key of ["simulatorDeviceName", "simulatorRuntimeIdentifier"]) {
    if (
      typeof runtime[key] !== "string" ||
      runtime[key].trim().length === 0 ||
      runtime[key] === "unset"
    ) {
      errors.push(`observation.runtime.${key} must be a non-empty runtime identifier`);
    }
  }
  if (
    typeof runtime.simulatorRuntimeIdentifier === "string" &&
    runtime.simulatorRuntimeIdentifier.trim().length > 0 &&
    runtime.simulatorRuntimeIdentifier !== "unset" &&
    !/^com\.apple\.CoreSimulator\.SimRuntime\.iOS-[0-9]+(?:-[0-9]+)*$/.test(
      runtime.simulatorRuntimeIdentifier,
    )
  ) {
    errors.push(
      "observation.runtime.simulatorRuntimeIdentifier must be a CoreSimulator iOS runtime identifier",
    );
  }
}

function validateObservation(observation, errors) {
  if (!exactKeysAndOrder(observation, IOS_IME_OBSERVATION_KEYS, "observation", errors)) {
    return;
  }

  const bridge = observation.bridge;
  if (exactKeysAndOrder(bridge, IOS_IME_BRIDGE_KEYS, "observation.bridge", errors)) {
    if (
      !exactKeysAndOrder(
        bridge.mappedCallbackCounts,
        IOS_IME_MAPPED_CALLBACK_COUNT_KEYS,
        "observation.bridge.mappedCallbackCounts",
        errors,
      )
    ) {
      return;
    }
    if (!isDeepStrictEqual(bridge, IOS_IME_EXPECTED_BRIDGE)) {
      errors.push(
        "observation.bridge does not exactly match the UIKit UITextInput bridge expectations",
      );
    }
  }

  if (
    exactKeysAndOrder(
      observation.current,
      IOS_IME_CURRENT_KEYS,
      "observation.current",
      errors,
    ) &&
    !isDeepStrictEqual(observation.current, IOS_IME_EXPECTED_CURRENT)
  ) {
    errors.push(
      "observation.current does not exactly match the final UIKit UITextInput queries",
    );
  }

  validateRuntime(observation.runtime, errors);

  if (!Array.isArray(observation.steps)) {
    errors.push("observation.steps must be an array");
  } else if (observation.steps.length !== IOS_IME_EXPECTED_STEPS.length) {
    errors.push(
      `observation.steps must contain exactly ${IOS_IME_EXPECTED_STEPS.length} mapped UIKit steps`,
    );
  } else {
    for (let index = 0; index < IOS_IME_EXPECTED_STEPS.length; index += 1) {
      const actual = observation.steps[index];
      if (!exactKeysAndOrder(actual, IOS_IME_STEP_KEYS, `observation.steps[${index}]`, errors)) {
        continue;
      }
      if (!isDeepStrictEqual(actual, IOS_IME_EXPECTED_STEPS[index])) {
        errors.push(
          `observation.steps[${index}] differs from the expected UIKit UITextInput sequence`,
        );
      }
    }
  }

  const anchors = [
    ["anchor", IOS_IME_ANCHOR_KEYS, IOS_IME_EXPECTED_ANCHOR],
    ["cleanup", IOS_IME_CLEANUP_KEYS, IOS_IME_EXPECTED_CLEANUP],
    ["composition", IOS_IME_COMPOSITION_KEYS, IOS_IME_EXPECTED_COMPOSITION],
    ["lifecycle", IOS_IME_LIFECYCLE_KEYS, IOS_IME_EXPECTED_LIFECYCLE],
  ];
  for (const [section, keys, expected] of anchors) {
    if (
      exactKeysAndOrder(
        observation[section],
        keys,
        `observation.${section}`,
        errors,
      ) &&
      !isDeepStrictEqual(observation[section], expected)
    ) {
      errors.push(
        `observation.${section} does not exactly match the observed Sun UIKit bridge facts`,
      );
    }
  }
}

function validatePassedChecksums(report, rawText, errors) {
  const observationMarker = ",\"observation\":";
  const checksumMarker = ",\"observationChecksum\":";
  const observationStart = rawText.indexOf(observationMarker);
  if (observationStart < 0) {
    errors.push("passed report is missing the compact observation member");
    return;
  }
  const rawObservationStart =
    observationStart + observationMarker.length;
  const checksumStart = rawText.indexOf(
    checksumMarker,
    rawObservationStart,
  );
  if (checksumStart < 0) {
    errors.push("passed report is missing its observationChecksum member");
    return;
  }
  const rawObservation = rawText.slice(
    rawObservationStart,
    checksumStart,
  );
  try {
    if (!isDeepStrictEqual(JSON.parse(rawObservation), report.observation)) {
      errors.push(
        "passed report observation bytes do not equal its parsed observation object",
      );
    }
  } catch (error) {
    errors.push(`passed report observation bytes are malformed JSON: ${error.message}`);
    return;
  }
  const expectedObservationChecksum =
    `fnv1a64:${fnv1a64(Buffer.from(rawObservation, "utf8")).toString()}`;
  if (
    !/^fnv1a64:(?:0|[1-9][0-9]*)$/.test(
      report.observationChecksum ?? "",
    )
  ) {
    errors.push("observationChecksum must be fnv1a64:<canonical decimal>");
  } else if (report.observationChecksum !== expectedObservationChecksum) {
    errors.push(
      `observationChecksum mismatch: expected ${expectedObservationChecksum}, got ${report.observationChecksum}`,
    );
  }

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
  const expectedRepeatDigest =
    `fnv1a64:${fnv1a64(Buffer.from(payload, "utf8")).toString()}`;
  if (report.repeatDigest !== expectedRepeatDigest) {
    errors.push(
      `repeatDigest mismatch: expected ${expectedRepeatDigest}, got ${report.repeatDigest}`,
    );
  }
}

function validatePassed(report, rawText, errors) {
  if (!exactKeysAndOrder(report, IOS_IME_TOP_LEVEL_PASSED_KEYS, "report", errors)) {
    return;
  }
  if (report.evidenceBoundary !== IOS_IME_PASS_BOUNDARY) {
    errors.push(
      `passed report evidenceBoundary must be exactly ${IOS_IME_PASS_BOUNDARY}`,
    );
  }
  if (report.reason !== "") {
    errors.push("passed report reason must be empty");
  }
  validateObservation(report.observation, errors);
  validatePassedChecksums(report, rawText, errors);
}

function validateSkipped(report, errors) {
  if (!exactKeysAndOrder(report, IOS_IME_TOP_LEVEL_SKIPPED_KEYS, "report", errors)) {
    return;
  }
  if (report.evidenceBoundary !== IOS_IME_SKIP_BOUNDARY) {
    errors.push(
      `skipped report evidenceBoundary must be exactly ${IOS_IME_SKIP_BOUNDARY}`,
    );
  }
  if (
    report.observation !== null ||
    report.observationChecksum !== null ||
    report.repeatDigest !== null
  ) {
    errors.push(
      "skipped report must carry null observation, observationChecksum, and repeatDigest",
    );
  }
  if (typeof report.reason !== "string" || !report.reason.startsWith("SKIP:")) {
    errors.push("skipped report must carry an explicit SKIP: reason");
    return;
  }
  if (
    report.reason.length > 512 ||
    /[\r\n]/.test(report.reason)
  ) {
    errors.push("skipped report reason must be a bounded single-line explanation");
  }
  const body = report.reason.slice(5).trim();
  if (body.length === 0) {
    errors.push("skipped report SKIP: reason must be non-empty");
    return;
  }
  const availability =
    /^(?:iOS\s+)?UIKit\s+UITextInput\s+(?:runtime|proof\s+responder)\s+is\s+unavailable\s+on\s+this\s+host\b/i;
  if (!availability.test(body)) {
    errors.push(
      "skipped report reason must state that the UIKit UITextInput runtime or proof responder is unavailable on this host",
    );
  }
  validateNoUnsupportedClaims(report.reason, errors);
}

export function validateIosImeReport(report, rawText = null) {
  const errors = [];
  if (!isObject(report)) {
    return {
      errors: ["iOS IME report must be a JSON object"],
      status: null,
    };
  }
  const text = rawText ?? JSON.stringify(report);
  if (!compactJsonText(text)) {
    errors.push(
      "iOS IME report must be emitted as compact deterministic JSON",
    );
  }
  try {
    assertNoDuplicateJsonKeys(text);
  } catch (error) {
    errors.push(`iOS IME report JSON is malformed: ${error.message}`);
  }
  if (report.schemaVersion !== IOS_IME_REPORT_SCHEMA_VERSION) {
    errors.push(
      `schemaVersion must be ${IOS_IME_REPORT_SCHEMA_VERSION}`,
    );
  }
  if (report.kind !== IOS_IME_REPORT_KIND) {
    errors.push(`kind must be ${IOS_IME_REPORT_KIND}`);
  }
  if (!IOS_IME_EVIDENCE_STATUSES.includes(report.status)) {
    errors.push(
      `status must be passed or skipped, got ${report.status ?? "missing"}`,
    );
    return { errors, status: report.status ?? null };
  }
  if (report.status === "passed") {
    validatePassed(report, text, errors);
  } else {
    validateSkipped(report, errors);
  }
  return { errors, status: report.status };
}

function readReport(path, label) {
  if (!existsSync(path)) {
    throw new Error(`${label} does not exist: ${path}`);
  }
  const bytes = readFileSync(path);
  let text;
  try {
    text = bytes.toString("utf8");
    if (text.includes("\uFFFD")) {
      throw new Error("invalid UTF-8 byte sequence");
    }
  } catch (error) {
    throw new Error(`${label} is not valid UTF-8: ${error.message}`);
  }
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
  if (args.reportPath === null) {
    throw new Error(
      "usage: validate-report.mjs <ios-ime.json> [--repeat <repeat-ios-ime.json>]",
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
    first = readReport(resolve(args.reportPath), "iOS IME report");
  } catch (error) {
    console.error(error.message);
    return 1;
  }
  const errors = [
    ...validateIosImeReport(first.report, first.text).errors,
  ];
  if (args.repeatPath !== null) {
    try {
      const repeat = readReport(
        resolve(args.repeatPath),
        "repeat iOS IME report",
      );
      errors.push(
        ...validateIosImeReport(repeat.report, repeat.text).errors,
      );
      if (first.report.status !== repeat.report.status) {
        errors.push(
          "repeat iOS IME report statuses differ from the first run",
        );
      }
      if (!first.bytes.equals(repeat.bytes)) {
        errors.push(
          "repeat iOS IME report bytes are not identical across simulator launches",
        );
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
      `iOS IME report valid: status=passed boundary=${first.report.evidenceBoundary} observationChecksum=${first.report.observationChecksum} repeatDigest=${first.report.repeatDigest}`,
    );
  } else {
    console.log(
      `iOS IME report valid: status=skipped boundary=${first.report.evidenceBoundary} reason=${first.report.reason}`,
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

