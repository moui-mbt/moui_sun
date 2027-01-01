#!/usr/bin/env node
// Assemble artifacts/android/accessibility-events-proof.json from the managed
// Android emulator runner metadata and two independent raw logcat reports:
// MOUI_ANDROID_A11Y_EVENTS_RAW_1 and MOUI_ANDROID_A11Y_EVENTS_RAW_2.
// A pass requires an enabled harness AccessibilityService, real delivered
// announcement and focus callbacks with exact payload/provenance/order,
// normalized repeat identity, zero retained cleanup, and validator success.
// Missing delivery is an explicit SKIP with null observation/checksum/event
// facts; malformed or mismatched evidence fails closed.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const ACCESSIBILITY_EVENTS_PROOF_KIND =
  "moui-sun-android-a11y-events-proof";
export const ACCESSIBILITY_EVENTS_RAW_KIND =
  "moui-sun-android-a11y-events-raw";
export const ACCESSIBILITY_EVENTS_PASS_BOUNDARY =
  "android-emulator-accessibility-service-delivered-announcement-focus-" +
  "events-not-talkback-not-inspector-not-physical-device-L3";
export const ACCESSIBILITY_EVENTS_SKIP_BOUNDARY =
  "android-emulator-accessibility-service-delivered-events-not-observed-" +
  "on-host";
export const ACCESSIBILITY_EVENTS_RAW_1_TAG =
  "MOUI_ANDROID_A11Y_EVENTS_RAW_1";
export const ACCESSIBILITY_EVENTS_RAW_2_TAG =
  "MOUI_ANDROID_A11Y_EVENTS_RAW_2";
export const ACCESSIBILITY_EVENTS_REPEAT_MODE =
  "two-independent-managed-emulator-accessibility-service-" +
  "announcement-focus-observations";
export const ACCESSIBILITY_EVENTS_SERVICE_COMPONENT =
  "com.moui.sun.proof/com.moui.sun.proof.SunAccessibilityEventsService";
export const ACCESSIBILITY_EVENTS_SERVICE_CLASS =
  "com.moui.sun.proof.SunAccessibilityEventsService";
export const FORBIDDEN_CLAIM_FIELDS = [
  "talkback",
  "servicebinding",
  "inspector",
  "screenreader",
  "physicaldevicel3",
  "mobileaccessibilityparity",
  "accessibilitysupported",
];

const EXPECTED_EVENT_TYPES = 49152;
const EXPECTED_FEEDBACK_TYPE = 16;
const EXPECTED_NOTIFICATION_TIMEOUT = 100;
const EXPECTED_FLAGS = 272;
const EXPECTED_MAX_RETAINED_RECORDS = 64;
const EXPECTED_BOUNDED_PUMP_TIMEOUT_MS = 10000;
const EXPECTED_DELIVERY_TIMEOUT_MS = 10000;
const EXPECTED_ANNOUNCEMENT_TEXT = "Sun announcement: Status ready";
const EXPECTED_FOCUS_DESCRIPTION = "Sun focus: Name field";
const EXPECTED_ANNOUNCEMENT_CLASS = "android.widget.TextView";
const EXPECTED_FOCUS_CLASS = "android.widget.Button";
const EXPECTED_ANNOUNCEMENT_ROUTE =
  "android.view.View.announceForAccessibility";
const EXPECTED_FOCUS_ROUTE =
  "android.view.View.sendAccessibilityEvent(" +
  "AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED)";
const EXPECTED_CLEANUP_BOUNDARY =
  "activity-detaches-posted-views-and-clears-bounded-service-records";
const CLAIMS = {
  status: "partial",
  talkbackDeliveredClaim: false,
  realScreenReaderDeliveredClaim: false,
  inspectorObservationClaim: false,
  physicalDeviceL3Claim: false,
  hardwareGpuClaim: false,
  timingOrPresentMsClaim: false,
  quietHostClaim: false,
  adr0084GatePassClaim: false,
  competitorParityOrSuperiorityClaim: false,
  promotionOrReleaseApprovalClaim: false,
};

function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function positiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizedClaimKey(key) {
  return String(key).replace(/[^A-Za-z0-9]/g, "").toLowerCase();
}

function collectClaimFields(value, path, errors) {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      collectClaimFields(value[index], `${path}[${index}]`, errors);
    }
    return;
  }
  if (!isPlainObject(value)) {
    return;
  }
  for (const [key, nested] of Object.entries(value)) {
    const normalized = normalizedClaimKey(key);
    if (FORBIDDEN_CLAIM_FIELDS.includes(normalized)) {
      errors.push(`forbidden capability claim field ${path}.${key} is present`);
    }
    collectClaimFields(nested, `${path}.${key}`, errors);
  }
}

function exactKeys(value, expected, prefix, errors) {
  if (!isPlainObject(value)) {
    return false;
  }
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  if (actual.length !== wanted.length ||
      actual.some((key, index) => key !== wanted[index])) {
    errors.push(
      `${prefix} keys must be exactly ${wanted.join(",")}; got ${actual.join(",")}`,
    );
    return false;
  }
  return true;
}

function fnv1a64BigInt(input) {
  const bytes = Buffer.isBuffer(input)
    ? input
    : Buffer.from(String(input), "utf8");
  let hash = 14695981039346656037n;
  const prime = 1099511628211n;
  const mask = 0xffffffffffffffffn;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash;
}

function fnv1a64Checksum(text) {
  return `fnv1a64:${fnv1a64BigInt(text).toString(10)}`;
}

function looksLikeFnvChecksum(value) {
  return typeof value === "string" && /^fnv1a64:[0-9]+$/.test(value);
}

function sha256(text) {
  return createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

function stringsEqual(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    actual.every((value, index) => value === expected[index])
  );
}

function canonicalEvent(event) {
  return {
    order: event.order,
    eventType: event.eventType,
    eventTypeName: event.eventTypeName,
    text: event.text,
    contentDescription: event.contentDescription,
    packageName: event.packageName,
    className: event.className,
    eventTimePresent: event.eventTimePresent,
    callbackError: event.callbackError,
  };
}

export function normalizeObservationForRepeat(observation) {
  return {
    service: {
      className: observation.service.className,
      isAccessibilityServiceSubclass:
        observation.service.isAccessibilityServiceSubclass,
      connected: observation.service.connected,
      onServiceConnectedCalls: observation.service.onServiceConnectedCalls,
      serviceInfoApplied: observation.service.serviceInfoApplied,
      packageName: observation.service.packageName,
      componentName: observation.service.componentName,
      eventTypes: observation.service.eventTypes,
      feedbackType: observation.service.feedbackType,
      notificationTimeout: observation.service.notificationTimeout,
      flags: observation.service.flags,
    },
    posting: {
      announcementRoute: observation.posting.announcementRoute,
      announcementPayloadText: observation.posting.announcementPayloadText,
      announcementSourceClassName:
        observation.posting.announcementSourceClassName,
      focusRoute: observation.posting.focusRoute,
      focusPayloadContentDescription:
        observation.posting.focusPayloadContentDescription,
      focusSourceClassName: observation.posting.focusSourceClassName,
      announcementAttempts: observation.posting.announcementAttempts,
      focusAttempts: observation.posting.focusAttempts,
      focusSendInvoked: observation.posting.focusSendInvoked,
      boundedPumpTimeoutMs: observation.posting.boundedPumpTimeoutMs,
      deliveryTimeoutMs: observation.posting.deliveryTimeoutMs,
    },
    events: observation.events.map(canonicalEvent),
    counts: {
      callbackCount: observation.counts.callbackCount,
      targetCallbackCount: observation.counts.targetCallbackCount,
      ignoredCallbackCount: observation.counts.ignoredCallbackCount,
      retainedCallbackRecordCount:
        observation.counts.retainedCallbackRecordCount,
      droppedCallbackCount: observation.counts.droppedCallbackCount,
      overflow: observation.counts.overflow,
      callbackErrorCount: observation.counts.callbackErrorCount,
      callbackErrorMessages: observation.counts.callbackErrorMessages,
      maxRetainedRecords: observation.counts.maxRetainedRecords,
    },
    ordering: {
      sequenceAscending: observation.ordering.sequenceAscending,
      eventTimesNonDecreasing: observation.ordering.eventTimesNonDecreasing,
      announcementBeforeFocus: observation.ordering.announcementBeforeFocus,
    },
    runtime: {
      androidRelease: observation.runtime.androidRelease,
      sdkInt: observation.runtime.sdkInt,
      process: observation.runtime.process,
      boundary: observation.runtime.boundary,
    },
    cleanup: {
      postedViewsDetached: observation.cleanup.postedViewsDetached,
      serviceStateCleared: observation.cleanup.serviceStateCleared,
      retainedCallbackRecordCountAfterCleanup:
        observation.cleanup.retainedCallbackRecordCountAfterCleanup,
      retainedEventObjectCount: observation.cleanup.retainedEventObjectCount,
      leakedProcessesObserved: observation.cleanup.leakedProcessesObserved,
      cleanupBoundary: observation.cleanup.cleanupBoundary,
    },
    accessibilityManager: {
      managerEnabled: observation.accessibilityManager.managerEnabled,
      installedServiceContainsHarness:
        observation.accessibilityManager.installedServiceContainsHarness,
      enabledServiceContainsHarness:
        observation.accessibilityManager.enabledServiceContainsHarness,
      harnessServiceComponent:
        observation.accessibilityManager.harnessServiceComponent,
    },
  };
}

export function observationChecksumFor(observation) {
  const canonical = normalizeObservationForRepeat(observation);
  return fnv1a64Checksum(JSON.stringify(canonical));
}

export function eventFactsChecksumFor(eventFacts) {
  return fnv1a64Checksum(JSON.stringify(eventFacts));
}

function parseTaggedJson(logText, tag) {
  const lines = String(logText)
    .split(/\r?\n/)
    .filter((line) => line.includes(tag));
  if (lines.length === 0) {
    return { tag, count: 0, parsed: null, rawText: null, parseError: null };
  }
  if (lines.length !== 1) {
    return {
      tag,
      count: lines.length,
      parsed: null,
      rawText: null,
      parseError: `expected exactly one ${tag} line, found ${lines.length}`,
    };
  }
  const line = lines[0];
  const tagIndex = line.indexOf(tag);
  const start = line.indexOf("{", tagIndex);
  const end = line.lastIndexOf("}");
  if (start < 0 || end < start) {
    return {
      tag,
      count: 1,
      parsed: null,
      rawText: null,
      parseError: `${tag} logcat line did not contain one JSON object`,
    };
  }
  const rawText = line.slice(start, end + 1);
  try {
    return {
      tag,
      count: 1,
      parsed: JSON.parse(rawText),
      rawText,
      parseError: null,
    };
  } catch (error) {
    return {
      tag,
      count: 1,
      parsed: null,
      rawText,
      parseError: `${tag} JSON did not parse: ${error.message}`,
    };
  }
}

function validateService(service, errors) {
  const prefix = "observation.service";
  exactKeys(
    service,
    [
      "className",
      "isAccessibilityServiceSubclass",
      "connected",
      "onServiceConnectedCalls",
      "serviceInfoApplied",
      "packageName",
      "componentName",
      "eventTypes",
      "feedbackType",
      "notificationTimeout",
      "flags",
    ],
    prefix,
    errors,
  );
  if (!isPlainObject(service)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  if (service.className !== ACCESSIBILITY_EVENTS_SERVICE_CLASS) {
    errors.push(`${prefix}.className is not the harness AccessibilityService`);
  }
  if (service.isAccessibilityServiceSubclass !== true) {
    errors.push(`${prefix}.isAccessibilityServiceSubclass is not true`);
  }
  if (service.connected !== true) {
    errors.push(`${prefix}.connected is not true`);
  }
  if (service.onServiceConnectedCalls !== 1) {
    errors.push(`${prefix}.onServiceConnectedCalls is not 1`);
  }
  if (service.serviceInfoApplied !== true) {
    errors.push(`${prefix}.serviceInfoApplied is not true`);
  }
  if (service.packageName !== "com.moui.sun.proof") {
    errors.push(`${prefix}.packageName is not com.moui.sun.proof`);
  }
  if (service.componentName !== ACCESSIBILITY_EVENTS_SERVICE_COMPONENT) {
    errors.push(`${prefix}.componentName is not the harness component`);
  }
  if (service.eventTypes !== EXPECTED_EVENT_TYPES) {
    errors.push(`${prefix}.eventTypes is not announcement|focus`);
  }
  if (service.feedbackType !== EXPECTED_FEEDBACK_TYPE) {
    errors.push(`${prefix}.feedbackType is not FEEDBACK_GENERIC`);
  }
  if (service.notificationTimeout !== EXPECTED_NOTIFICATION_TIMEOUT) {
    errors.push(`${prefix}.notificationTimeout is not 100`);
  }
  if (service.flags !== EXPECTED_FLAGS) {
    errors.push(`${prefix}.flags is not reportViewIds|requestAccessibilityFocus`);
  }
}

function validatePosting(posting, errors) {
  const prefix = "observation.posting";
  exactKeys(
    posting,
    [
      "announcementRoute",
      "announcementPayloadText",
      "announcementSourceClassName",
      "focusRoute",
      "focusPayloadContentDescription",
      "focusSourceClassName",
      "announcementAttempts",
      "focusAttempts",
      "focusSendInvoked",
      "boundedPumpTimeoutMs",
      "deliveryTimeoutMs",
    ],
    prefix,
    errors,
  );
  if (!isPlainObject(posting)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  if (posting.announcementRoute !== EXPECTED_ANNOUNCEMENT_ROUTE) {
    errors.push(`${prefix}.announcementRoute mismatch`);
  }
  if (posting.announcementPayloadText !== EXPECTED_ANNOUNCEMENT_TEXT) {
    errors.push(`${prefix}.announcementPayloadText mismatch`);
  }
  if (posting.announcementSourceClassName !== EXPECTED_ANNOUNCEMENT_CLASS) {
    errors.push(`${prefix}.announcementSourceClassName mismatch`);
  }
  if (posting.focusRoute !== EXPECTED_FOCUS_ROUTE) {
    errors.push(`${prefix}.focusRoute mismatch`);
  }
  if (posting.focusPayloadContentDescription !== EXPECTED_FOCUS_DESCRIPTION) {
    errors.push(`${prefix}.focusPayloadContentDescription mismatch`);
  }
  if (posting.focusSourceClassName !== EXPECTED_FOCUS_CLASS) {
    errors.push(`${prefix}.focusSourceClassName mismatch`);
  }
  if (posting.announcementAttempts !== 1) {
    errors.push(`${prefix}.announcementAttempts is not 1`);
  }
  if (posting.focusAttempts !== 1) {
    errors.push(`${prefix}.focusAttempts is not 1`);
  }
  if (posting.focusSendInvoked !== true) {
    errors.push(`${prefix}.focusSendInvoked is not true`);
  }
  if (posting.boundedPumpTimeoutMs !== EXPECTED_BOUNDED_PUMP_TIMEOUT_MS) {
    errors.push(`${prefix}.boundedPumpTimeoutMs mismatch`);
  }
  if (posting.deliveryTimeoutMs !== EXPECTED_DELIVERY_TIMEOUT_MS) {
    errors.push(`${prefix}.deliveryTimeoutMs mismatch`);
  }
}

function validateDeliveredEvent(event, index, errors) {
  const prefix = `observation.events[${index}]`;
  exactKeys(
    event,
    [
      "order",
      "eventType",
      "eventTypeName",
      "text",
      "contentDescription",
      "packageName",
      "className",
      "eventTimeMs",
      "eventTimePresent",
      "callbackError",
    ],
    prefix,
    errors,
  );
  if (!isPlainObject(event)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  if (event.order !== index + 1) {
    errors.push(`${prefix}.order is not ${index + 1}`);
  }
  if (index === 0) {
    if (event.eventType !== 16384) {
      errors.push(`${prefix}.eventType is not TYPE_ANNOUNCEMENT`);
    }
    if (event.eventTypeName !== "TYPE_ANNOUNCEMENT") {
      errors.push(`${prefix}.eventTypeName is not TYPE_ANNOUNCEMENT`);
    }
    if (!stringsEqual(event.text, [EXPECTED_ANNOUNCEMENT_TEXT])) {
      errors.push(`${prefix}.text is not the delivered announcement text`);
    }
    if (event.contentDescription !== null) {
      errors.push(`${prefix}.contentDescription must be null`);
    }
    if (event.className !== EXPECTED_ANNOUNCEMENT_CLASS) {
      errors.push(`${prefix}.className is not the announcement source class`);
    }
  } else {
    if (event.eventType !== 32768) {
      errors.push(`${prefix}.eventType is not TYPE_VIEW_ACCESSIBILITY_FOCUSED`);
    }
    if (event.eventTypeName !== "TYPE_VIEW_ACCESSIBILITY_FOCUSED") {
      errors.push(
        `${prefix}.eventTypeName is not TYPE_VIEW_ACCESSIBILITY_FOCUSED`,
      );
    }
    if (!stringsEqual(event.text, [])) {
      errors.push(`${prefix}.text is not the empty focus payload`);
    }
    if (event.contentDescription !== EXPECTED_FOCUS_DESCRIPTION) {
      errors.push(`${prefix}.contentDescription is not the focus description`);
    }
    if (event.className !== EXPECTED_FOCUS_CLASS) {
      errors.push(`${prefix}.className is not the focus source class`);
    }
  }
  if (event.packageName !== "com.moui.sun.proof") {
    errors.push(`${prefix}.packageName is not com.moui.sun.proof`);
  }
  if (!positiveInteger(event.eventTimeMs)) {
    errors.push(`${prefix}.eventTimeMs is not a positive event time`);
  }
  if (event.eventTimePresent !== true) {
    errors.push(`${prefix}.eventTimePresent is not true`);
  }
  if (event.callbackError !== null) {
    errors.push(`${prefix}.callbackError must be null`);
  }
}

function validateEvents(events, errors) {
  if (!Array.isArray(events) || events.length !== 2) {
    errors.push("observation.events must contain exactly 2 delivered events");
    return;
  }
  validateDeliveredEvent(events[0], 0, errors);
  validateDeliveredEvent(events[1], 1, errors);
  if (
    isPlainObject(events[0]) &&
    isPlainObject(events[1]) &&
    finiteNumber(events[0].eventTimeMs) &&
    finiteNumber(events[1].eventTimeMs) &&
    events[1].eventTimeMs < events[0].eventTimeMs
  ) {
    errors.push("observation.events event times are not non-decreasing");
  }
}

function validateCounts(counts, errors) {
  const prefix = "observation.counts";
  exactKeys(
    counts,
    [
      "callbackCount",
      "targetCallbackCount",
      "ignoredCallbackCount",
      "retainedCallbackRecordCount",
      "droppedCallbackCount",
      "overflow",
      "callbackErrorCount",
      "callbackErrorMessages",
      "maxRetainedRecords",
    ],
    prefix,
    errors,
  );
  if (!isPlainObject(counts)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  if (counts.callbackCount !== 2) errors.push(`${prefix}.callbackCount is not 2`);
  if (counts.targetCallbackCount !== 2) {
    errors.push(`${prefix}.targetCallbackCount is not 2`);
  }
  if (counts.ignoredCallbackCount !== 0) {
    errors.push(`${prefix}.ignoredCallbackCount is not 0`);
  }
  if (counts.retainedCallbackRecordCount !== 2) {
    errors.push(`${prefix}.retainedCallbackRecordCount is not 2`);
  }
  if (counts.droppedCallbackCount !== 0) {
    errors.push(`${prefix}.droppedCallbackCount is not 0`);
  }
  if (counts.overflow !== false) errors.push(`${prefix}.overflow must be false`);
  if (counts.callbackErrorCount !== 0) {
    errors.push(`${prefix}.callbackErrorCount is not 0`);
  }
  if (!stringsEqual(counts.callbackErrorMessages, [])) {
    errors.push(`${prefix}.callbackErrorMessages must be empty`);
  }
  if (counts.maxRetainedRecords !== EXPECTED_MAX_RETAINED_RECORDS) {
    errors.push(`${prefix}.maxRetainedRecords mismatch`);
  }
}

function validateOrdering(ordering, errors) {
  const prefix = "observation.ordering";
  exactKeys(
    ordering,
    ["sequenceAscending", "eventTimesNonDecreasing", "announcementBeforeFocus"],
    prefix,
    errors,
  );
  if (!isPlainObject(ordering)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  for (const field of [
    "sequenceAscending",
    "eventTimesNonDecreasing",
    "announcementBeforeFocus",
  ]) {
    if (ordering[field] !== true) {
      errors.push(`${prefix}.${field} is not true`);
    }
  }
}

function validateRuntime(runtime, errors) {
  const prefix = "observation.runtime";
  exactKeys(
    runtime,
    ["androidRelease", "sdkInt", "process", "boundary"],
    prefix,
    errors,
  );
  if (!isPlainObject(runtime)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  if (
    typeof runtime.androidRelease !== "string" ||
    runtime.androidRelease.trim().length === 0
  ) {
    errors.push(`${prefix}.androidRelease is empty`);
  }
  if (!positiveInteger(runtime.sdkInt)) {
    errors.push(`${prefix}.sdkInt is not a positive integer`);
  }
  if (runtime.process !== "same-app-process") {
    errors.push(`${prefix}.process is not same-app-process`);
  }
  if (runtime.boundary !== ACCESSIBILITY_EVENTS_PASS_BOUNDARY) {
    errors.push(`${prefix}.boundary is not the bounded pass boundary`);
  }
}

function validateCleanup(cleanup, errors) {
  const prefix = "observation.cleanup";
  exactKeys(
    cleanup,
    [
      "postedViewsDetached",
      "serviceStateCleared",
      "retainedCallbackRecordCountAfterCleanup",
      "retainedEventObjectCount",
      "leakedProcessesObserved",
      "cleanupBoundary",
    ],
    prefix,
    errors,
  );
  if (!isPlainObject(cleanup)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  for (const field of ["postedViewsDetached", "serviceStateCleared"]) {
    if (cleanup[field] !== true) {
      errors.push(`${prefix}.${field} is not true`);
    }
  }
  if (cleanup.retainedCallbackRecordCountAfterCleanup !== 0) {
    errors.push(
      `${prefix}.retainedCallbackRecordCountAfterCleanup is not 0`,
    );
  }
  if (cleanup.retainedEventObjectCount !== 0) {
    errors.push(`${prefix}.retainedEventObjectCount is not 0`);
  }
  if (cleanup.leakedProcessesObserved !== false) {
    errors.push(`${prefix}.leakedProcessesObserved must be false`);
  }
  if (cleanup.cleanupBoundary !== EXPECTED_CLEANUP_BOUNDARY) {
    errors.push(`${prefix}.cleanupBoundary mismatch`);
  }
}

function validateAccessibilityManager(manager, errors) {
  const prefix = "observation.accessibilityManager";
  exactKeys(
    manager,
    [
      "managerEnabled",
      "installedServiceContainsHarness",
      "enabledServiceContainsHarness",
      "harnessServiceComponent",
    ],
    prefix,
    errors,
  );
  if (!isPlainObject(manager)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  for (const field of [
    "managerEnabled",
    "installedServiceContainsHarness",
    "enabledServiceContainsHarness",
  ]) {
    if (manager[field] !== true) {
      errors.push(`${prefix}.${field} is not true`);
    }
  }
  if (manager.harnessServiceComponent !== ACCESSIBILITY_EVENTS_SERVICE_COMPONENT) {
    errors.push(`${prefix}.harnessServiceComponent mismatch`);
  }
}

function validateObservation(observation, errors) {
  if (!isPlainObject(observation)) {
    errors.push("observation is missing or null");
    return;
  }
  exactKeys(
    observation,
    [
      "service",
      "posting",
      "events",
      "counts",
      "ordering",
      "runtime",
      "cleanup",
      "accessibilityManager",
    ],
    "observation",
    errors,
  );
  validateService(observation.service, errors);
  validatePosting(observation.posting, errors);
  validateEvents(observation.events, errors);
  validateCounts(observation.counts, errors);
  validateOrdering(observation.ordering, errors);
  validateRuntime(observation.runtime, errors);
  validateCleanup(observation.cleanup, errors);
  validateAccessibilityManager(observation.accessibilityManager, errors);
}

function validateEventFacts(eventFacts, errors) {
  const prefix = "eventFacts";
  exactKeys(
    eventFacts,
    [
      "announcementDelivered",
      "focusDelivered",
      "targetCallbackCount",
      "ignoredCallbackCount",
      "callbackErrorCount",
      "overflow",
      "droppedCallbackCount",
      "orderingValid",
      "announcementBeforeFocus",
      "eventTimesNonDecreasing",
      "payloadMatchesExpected",
      "provenanceMatchesExpected",
      "serviceRegistrationValid",
    ],
    prefix,
    errors,
  );
  if (!isPlainObject(eventFacts)) {
    errors.push(`${prefix} is missing or null`);
    return;
  }
  for (const field of [
    "announcementDelivered",
    "focusDelivered",
    "orderingValid",
    "announcementBeforeFocus",
    "eventTimesNonDecreasing",
    "payloadMatchesExpected",
    "provenanceMatchesExpected",
    "serviceRegistrationValid",
  ]) {
    if (eventFacts[field] !== true) {
      errors.push(`${prefix}.${field} is not true`);
    }
  }
  if (eventFacts.targetCallbackCount !== 2) {
    errors.push(`${prefix}.targetCallbackCount is not 2`);
  }
  if (eventFacts.ignoredCallbackCount !== 0) {
    errors.push(`${prefix}.ignoredCallbackCount is not 0`);
  }
  if (eventFacts.callbackErrorCount !== 0) {
    errors.push(`${prefix}.callbackErrorCount is not 0`);
  }
  if (eventFacts.overflow !== false) errors.push(`${prefix}.overflow must be false`);
  if (eventFacts.droppedCallbackCount !== 0) {
    errors.push(`${prefix}.droppedCallbackCount is not 0`);
  }
}

function validateRawCommon(report, errors, prefix) {
  if (!isPlainObject(report)) {
    errors.push(`${prefix} is not a JSON object`);
    return;
  }
  if (report.schemaVersion !== 1) {
    errors.push(`${prefix}.schemaVersion is not 1`);
  }
  if (report.kind !== ACCESSIBILITY_EVENTS_RAW_KIND) {
    errors.push(`${prefix}.kind is not ${ACCESSIBILITY_EVENTS_RAW_KIND}`);
  }
}

const RAW_PASS_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "reason",
  "evidenceBoundary",
  "observation",
  "eventFacts",
  "eventFactsChecksum",
  "runtimeObserved",
];
const RAW_SKIP_KEYS = [
  ...RAW_PASS_KEYS,
  "observationChecksum",
  "skippedStage",
];
const RAW_FAILED_KEYS = [
  ...RAW_PASS_KEYS.slice(0, 6),
  "observationChecksum",
  "eventFacts",
  "eventFactsChecksum",
  "runtimeObserved",
  "failureStage",
];

export function validateRawPassedReport(report) {
  const errors = [];
  validateRawCommon(report, errors, "report");
  if (!isPlainObject(report)) return errors;
  exactKeys(report, RAW_PASS_KEYS, "report", errors);
  if (report.status !== "passed") errors.push("report.status is not passed");
  if (report.reason !== "") {
    errors.push("a passed raw report must have an empty reason");
  }
  if (report.evidenceBoundary !== ACCESSIBILITY_EVENTS_PASS_BOUNDARY) {
    errors.push("report.evidenceBoundary is not the bounded pass boundary");
  }
  if (report.runtimeObserved !== true) {
    errors.push("report.runtimeObserved is not true");
  }
  collectClaimFields(report, "report", errors);
  validateObservation(report.observation, errors);
  validateEventFacts(report.eventFacts, errors);
  if (!looksLikeFnvChecksum(report.eventFactsChecksum)) {
    errors.push("report.eventFactsChecksum is not an fnv1a64 checksum");
  } else if (
    isPlainObject(report.eventFacts) &&
    report.eventFactsChecksum !== eventFactsChecksumFor(report.eventFacts)
  ) {
    errors.push(
      "report.eventFactsChecksum does not match the recomputed stable event facts",
    );
  }
  return errors;
}

export function validateRawSkippedReport(report) {
  const errors = [];
  validateRawCommon(report, errors, "report");
  if (!isPlainObject(report)) return errors;
  exactKeys(report, RAW_SKIP_KEYS, "report", errors);
  if (report.status !== "skipped") errors.push("report.status is not skipped");
  if (
    typeof report.reason !== "string" ||
    !report.reason.startsWith("SKIP:") ||
    report.reason.trim().length <= 5
  ) {
    errors.push("report.reason is not an explicit SKIP reason");
  }
  if (report.evidenceBoundary !== ACCESSIBILITY_EVENTS_SKIP_BOUNDARY) {
    errors.push("report.evidenceBoundary is not the honest SKIP boundary");
  }
  for (const field of [
    "observation",
    "observationChecksum",
    "eventFacts",
    "eventFactsChecksum",
  ]) {
    if (report[field] !== null) {
      errors.push(`report.${field} must be null for a skipped observation`);
    }
  }
  if (report.runtimeObserved !== false) {
    errors.push("report.runtimeObserved must be false for a skip");
  }
  if (
    typeof report.skippedStage !== "string" ||
    report.skippedStage.trim().length === 0
  ) {
    errors.push("report.skippedStage is missing");
  }
  collectClaimFields(report, "report", errors);
  return errors;
}

export function validateRawFailedReport(report) {
  const errors = [];
  validateRawCommon(report, errors, "report");
  if (!isPlainObject(report)) return errors;
  exactKeys(report, RAW_FAILED_KEYS, "report", errors);
  if (report.status !== "failed") errors.push("report.status is not failed");
  if (
    typeof report.reason !== "string" ||
    report.reason.trim().length === 0 ||
    report.reason.startsWith("SKIP:")
  ) {
    errors.push("report.reason is not a concrete non-SKIP failure reason");
  }
  if (report.evidenceBoundary !== ACCESSIBILITY_EVENTS_PASS_BOUNDARY) {
    errors.push("report.evidenceBoundary is not the bounded pass boundary");
  }
  for (const field of [
    "observation",
    "observationChecksum",
    "eventFacts",
    "eventFactsChecksum",
  ]) {
    if (report[field] !== null) {
      errors.push(`report.${field} must be null for a failed observation`);
    }
  }
  if (report.runtimeObserved !== false) {
    errors.push("report.runtimeObserved must be false for a failure");
  }
  if (
    typeof report.failureStage !== "string" ||
    report.failureStage.trim().length === 0
  ) {
    errors.push("report.failureStage is missing");
  }
  collectClaimFields(report, "report", errors);
  return errors;
}

function envStringOrNull(name) {
  const raw = process.env[name];
  return raw === undefined || raw === "" || raw === "null" ? null : raw;
}

function envLiteralOrNull(name) {
  const raw = process.env[name];
  return raw === undefined || raw === "" ? null : raw;
}

function envNumberOrNull(name) {
  const raw = process.env[name];
  if (raw === undefined || raw === "" || raw === "null") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function envBoolOrNull(name) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return null;
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  return null;
}

export function accessibilityEventsMetadataFromEnv() {
  return {
    emulatorApi: envNumberOrNull("MOUI_EMULATOR_API"),
    emulatorImage: envStringOrNull("MOUI_EMULATOR_IMAGE"),
    emulatorAbi: envStringOrNull("MOUI_EMULATOR_ABI"),
    avdName: envStringOrNull("MOUI_AVD_NAME"),
    bootStatus: envStringOrNull("MOUI_BOOT_STATUS"),
    bootDurationSeconds: envNumberOrNull("MOUI_BOOT_DURATION_SECONDS"),
    sysBootCompleted: envStringOrNull("MOUI_SYS_BOOT_COMPLETED"),
    accelerationMode: envStringOrNull("MOUI_ACCELERATION_MODE"),
    accelerationFlag: envStringOrNull("MOUI_ACCELERATION_FLAG"),
    accelerationEnv: envStringOrNull("MOUI_ACCELERATION_ENV"),
    accelerationReason: envStringOrNull("MOUI_ACCELERATION_REASON"),
  };
}

function defaultMetadata() {
  return {
    emulatorApi: null,
    emulatorImage: null,
    emulatorAbi: null,
    avdName: null,
    bootStatus: null,
    bootDurationSeconds: null,
    sysBootCompleted: null,
    accelerationMode: null,
    accelerationFlag: null,
    accelerationEnv: null,
    accelerationReason: null,
  };
}

function runnerFromEnv() {
  return {
    serviceComponent:
      envStringOrNull("MOUI_EVENTS_SERVICE_COMPONENT") ??
      ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
    enableAttempts: envNumberOrNull("MOUI_EVENTS_ENABLE_ATTEMPTS"),
    observationLaunches: envNumberOrNull("MOUI_EVENTS_OBSERVATION_LAUNCHES"),
    launchAttempts: envNumberOrNull("MOUI_EVENTS_LAUNCH_ATTEMPTS"),
    settingsCommandTimeoutSeconds: envNumberOrNull(
      "MOUI_EVENTS_SETTINGS_COMMAND_TIMEOUT_SECONDS",
    ),
    observationTimeoutSeconds: envNumberOrNull(
      "MOUI_EVENTS_OBSERVATION_TIMEOUT_SECONDS",
    ),
    enabledServicesBefore: envLiteralOrNull(
      "MOUI_EVENTS_ENABLED_SERVICES_BEFORE",
    ),
    enabledServicesAfterEnable: envLiteralOrNull(
      "MOUI_EVENTS_ENABLED_SERVICES_AFTER_ENABLE",
    ),
    accessibilityEnabledBefore: envLiteralOrNull(
      "MOUI_EVENTS_ACCESSIBILITY_ENABLED_BEFORE",
    ),
    accessibilityEnabledAfterEnable: envLiteralOrNull(
      "MOUI_EVENTS_ACCESSIBILITY_ENABLED_AFTER_ENABLE",
    ),
    serviceSettingsVerified: envBoolOrNull(
      "MOUI_EVENTS_SERVICE_SETTINGS_VERIFIED",
    ),
    dumpsysServiceObserved: envBoolOrNull(
      "MOUI_EVENTS_DUMPSYS_SERVICE_OBSERVED",
    ),
    cleanupAttempts: envNumberOrNull("MOUI_EVENTS_CLEANUP_ATTEMPTS"),
    enabledServicesAfterCleanup: envLiteralOrNull(
      "MOUI_EVENTS_ENABLED_SERVICES_AFTER_CLEANUP",
    ),
    accessibilityEnabledAfterCleanup: envLiteralOrNull(
      "MOUI_EVENTS_ACCESSIBILITY_ENABLED_AFTER_CLEANUP",
    ),
    cleanupSettingsRestored: envBoolOrNull(
      "MOUI_EVENTS_CLEANUP_SETTINGS_RESTORED",
    ),
    cleanupAccessibilityRestored: envBoolOrNull(
      "MOUI_EVENTS_CLEANUP_ACCESSIBILITY_RESTORED",
    ),
    cleanupServiceRemovedFromDumpsys: envBoolOrNull(
      "MOUI_EVENTS_CLEANUP_SERVICE_REMOVED",
    ),
    cleanupAppForceStopped: envBoolOrNull(
      "MOUI_EVENTS_CLEANUP_APP_FORCE_STOPPED",
    ),
  };
}

function claimsFor(status) {
  return {
    ...CLAIMS,
    boundedDeliveryClaim:
      status === "passed" ? ACCESSIBILITY_EVENTS_PASS_BOUNDARY : null,
  };
}

function baseReport(status) {
  const metadata = { ...defaultMetadata(), ...accessibilityEventsMetadataFromEnv() };
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_EVENTS_PROOF_KIND,
    status,
    evidenceBoundary:
      status === "skipped"
        ? ACCESSIBILITY_EVENTS_SKIP_BOUNDARY
        : ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
    passes: 0,
    rawReportCount: 0,
    rawReportsByteIdentical: null,
    repeatIdentity: null,
    repeatMode: null,
    rawReportSha256s: null,
    observation: null,
    observationChecksum: null,
    eventFacts: null,
    eventFactsChecksum: null,
    repeatDigest: null,
    rawNormalizedObservationChecksums: null,
    runtimeObserved: false,
    runner: runnerFromEnv(),
    ...metadata,
    claims: claimsFor(status),
  };
}

function reasonWithPrefix(prefix, reason) {
  const normalized = reason && reason.trim() ? reason.trim() : "";
  if (normalized.startsWith(prefix)) return normalized;
  return `${prefix} ${normalized || "without a concrete reason"}`;
}

function rawTagsFrom(logText) {
  return {
    raw1: parseTaggedJson(logText, ACCESSIBILITY_EVENTS_RAW_1_TAG),
    raw2: parseTaggedJson(logText, ACCESSIBILITY_EVENTS_RAW_2_TAG),
  };
}

function rawFailureContext(raw1, raw2) {
  const bothParsed = raw1.parsed !== null && raw2.parsed !== null;
  const passCount =
    bothParsed ? 2 : 0;
  const rawTextsPresent =
    raw1.rawText !== null && raw2.rawText !== null && passCount === 2;
  return {
    passCount,
    rawReportSha256s: passCount === 2
      ? [sha256(raw1.rawText), sha256(raw2.rawText)]
      : null,
    rawReportsByteIdentical: rawTextsPresent
      ? raw1.rawText === raw2.rawText
      : null,
    bothParsed,
  };
}

function finalFailure(reason, failureStage, raw1, raw2) {
  const report = baseReport("failed");
  report.reason = reasonWithPrefix("FAILED:", reason);
  report.failureStage = failureStage;
  if (raw1 && raw2) {
    const context = rawFailureContext(raw1, raw2);
    report.passes = context.passCount;
    report.rawReportCount = context.passCount;
    report.rawReportSha256s = context.rawReportSha256s;
    report.rawReportsByteIdentical = context.rawReportsByteIdentical;
  }
  return report;
}

function rawValidationErrors(raw) {
  const status = raw.parsed?.status;
  if (status === "passed") return validateRawPassedReport(raw.parsed);
  if (status === "skipped") return validateRawSkippedReport(raw.parsed);
  if (status === "failed") return validateRawFailedReport(raw.parsed);
  return [`${raw.tag} status is not passed, skipped, or failed`];
}

function finalSkippedFromRunner(reason, skippedStage) {
  const report = baseReport("skipped");
  const normalized = reason && reason.trim() ? reason.trim() : "";
  report.reason = normalized.startsWith("SKIP:")
    ? normalized
    : `SKIP: ${normalized || "delivered events were not observed on this host"}`;
  report.skippedStage = skippedStage || "runner";
  return report;
}

function finalSkippedFromRawPair(raw1, raw2, rawPair) {
  const report = baseReport("skipped");
  report.reason = rawPair.raw1.parsed.reason;
  report.skippedStage = rawPair.raw1.parsed.skippedStage;
  report.passes = 2;
  report.rawReportCount = 2;
  report.rawReportsByteIdentical = rawPair.raw1.rawText === rawPair.raw2.rawText;
  report.rawReportSha256s = [
    sha256(rawPair.raw1.rawText),
    sha256(rawPair.raw2.rawText),
  ];
  report.repeatIdentity = null;
  report.repeatMode = null;
  report.observation = null;
  report.observationChecksum = null;
  report.eventFacts = null;
  report.eventFactsChecksum = null;
  report.repeatDigest = null;
  report.rawNormalizedObservationChecksums = null;
  report.runtimeObserved = false;
  return report;
}

function finalPassed(raw1, raw2, observation, eventFacts) {
  const observationChecksum = observationChecksumFor(observation);
  const normalized1 = JSON.stringify(
    normalizeObservationForRepeat(observation),
  );
  const normalized2 = JSON.stringify(
    normalizeObservationForRepeat(raw2.parsed.observation),
  );
  const report = baseReport("passed");
  report.reason = null;
  report.passes = 2;
  report.rawReportCount = 2;
  report.rawReportsByteIdentical = raw1.rawText === raw2.rawText;
  report.repeatIdentity = normalized1 === normalized2;
  report.repeatMode = ACCESSIBILITY_EVENTS_REPEAT_MODE;
  report.rawReportSha256s = [sha256(raw1.rawText), sha256(raw2.rawText)];
  report.observation = observation;
  report.observationChecksum = observationChecksum;
  report.eventFacts = eventFacts;
  report.eventFactsChecksum = eventFactsChecksumFor(eventFacts);
  report.repeatDigest = observationChecksum;
  report.rawNormalizedObservationChecksums = [
    observationChecksumFor(raw1.parsed.observation),
    observationChecksumFor(raw2.parsed.observation),
  ];
  report.runtimeObserved = true;
  return report;
}

export function assembleAccessibilityEventsProofReport({
  mode = "activity",
  reason = "",
  skippedStage = "",
  failureStage = "",
  logText = "",
  metadata = {},
}) {
  const previous = {
    emulatorApi: process.env.MOUI_EMULATOR_API,
    emulatorImage: process.env.MOUI_EMULATOR_IMAGE,
    emulatorAbi: process.env.MOUI_EMULATOR_ABI,
    avdName: process.env.MOUI_AVD_NAME,
    bootStatus: process.env.MOUI_BOOT_STATUS,
    bootDurationSeconds: process.env.MOUI_BOOT_DURATION_SECONDS,
    sysBootCompleted: process.env.MOUI_SYS_BOOT_COMPLETED,
    accelerationMode: process.env.MOUI_ACCELERATION_MODE,
    accelerationFlag: process.env.MOUI_ACCELERATION_FLAG,
    accelerationEnv: process.env.MOUI_ACCELERATION_ENV,
    accelerationReason: process.env.MOUI_ACCELERATION_REASON,
  };
  for (const [key, value] of Object.entries(metadata)) {
    if (value !== null && value !== undefined) {
      const envName = {
        emulatorApi: "MOUI_EMULATOR_API",
        emulatorImage: "MOUI_EMULATOR_IMAGE",
        emulatorAbi: "MOUI_EMULATOR_ABI",
        avdName: "MOUI_AVD_NAME",
        bootStatus: "MOUI_BOOT_STATUS",
        bootDurationSeconds: "MOUI_BOOT_DURATION_SECONDS",
        sysBootCompleted: "MOUI_SYS_BOOT_COMPLETED",
        accelerationMode: "MOUI_ACCELERATION_MODE",
        accelerationFlag: "MOUI_ACCELERATION_FLAG",
        accelerationEnv: "MOUI_ACCELERATION_ENV",
        accelerationReason: "MOUI_ACCELERATION_REASON",
      }[key];
      if (envName) process.env[envName] = String(value);
    }
  }
  try {
    if (mode === "skipped") {
      return finalSkippedFromRunner(
        reason || "delivered events were not observed on this host",
        skippedStage || "runner",
      );
    }
    if (mode === "failed") {
      const raw = rawTagsFrom(logText);
      return finalFailure(
        reason || "delivered-events runner failed without a concrete reason",
        failureStage || "runner",
        raw.raw1,
        raw.raw2,
      );
    }
    if (mode !== "activity") {
      return finalFailure(
        `unsupported report mode ${mode}`,
        "writer-mode",
      );
    }

    const raw1 = parseTaggedJson(logText, ACCESSIBILITY_EVENTS_RAW_1_TAG);
    const raw2 = parseTaggedJson(logText, ACCESSIBILITY_EVENTS_RAW_2_TAG);
    for (const raw of [raw1, raw2]) {
      if (raw.count === 0) {
        return finalFailure(
          `missing ${raw.tag} raw delivered-events report`,
          "raw-tags",
          raw1,
          raw2,
        );
      }
      if (raw.count !== 1) {
        return finalFailure(
          raw.parseError ||
            `expected exactly one ${raw.tag} line, found ${raw.count}`,
          "raw-tags",
          raw1,
          raw2,
        );
      }
      if (raw.parsed === null) {
        return finalFailure(
          raw.parseError || `${raw.tag} raw report did not parse`,
          "raw-tags",
          raw1,
          raw2,
        );
      }
    }

    const firstErrors = rawValidationErrors(raw1);
    const secondErrors = rawValidationErrors(raw2);
    if (firstErrors.length > 0 || secondErrors.length > 0) {
      const details = [
        ...firstErrors.map((error) => `${raw1.tag}: ${error}`),
        ...secondErrors.map((error) => `${raw2.tag}: ${error}`),
      ];
      return finalFailure(
        `raw delivered-events validation failed: ${details.join("; ")}`,
        "raw-validation",
        raw1,
        raw2,
      );
    }

    const statuses = [raw1.parsed.status, raw2.parsed.status];
    if (statuses[0] === "skipped" && statuses[1] === "skipped") {
      return finalSkippedFromRawPair(raw1, raw2, { raw1, raw2 });
    }
    if (statuses[0] === "failed" || statuses[1] === "failed") {
      const detail = [
        statuses[0] === "failed" ? raw1.parsed.reason : null,
        statuses[1] === "failed" ? raw2.parsed.reason : null,
      ]
        .filter(Boolean)
        .join("; ");
      return finalFailure(
        detail || "raw delivered-events observation failed",
        "raw-observation",
        raw1,
        raw2,
      );
    }
    if (statuses[0] !== "passed" || statuses[1] !== "passed") {
      return finalFailure(
        `raw observation statuses mismatched: ${statuses.join(" and ")}`,
        "raw-status",
        raw1,
        raw2,
      );
    }

    const normalized1 = JSON.stringify(
      normalizeObservationForRepeat(raw1.parsed.observation),
    );
    const normalized2 = JSON.stringify(
      normalizeObservationForRepeat(raw2.parsed.observation),
    );
    if (normalized1 !== normalized2) {
      return finalFailure(
        "two independent delivered-events observations are not repeat-identical",
        "repeat-validation",
        raw1,
        raw2,
      );
    }
    return finalPassed(
      raw1,
      raw2,
      raw1.parsed.observation,
      raw1.parsed.eventFacts,
    );
  } finally {
    for (const envName of Object.values({
      emulatorApi: "MOUI_EMULATOR_API",
      emulatorImage: "MOUI_EMULATOR_IMAGE",
      emulatorAbi: "MOUI_EMULATOR_ABI",
      avdName: "MOUI_AVD_NAME",
      bootStatus: "MOUI_BOOT_STATUS",
      bootDurationSeconds: "MOUI_BOOT_DURATION_SECONDS",
      sysBootCompleted: "MOUI_SYS_BOOT_COMPLETED",
      accelerationMode: "MOUI_ACCELERATION_MODE",
      accelerationFlag: "MOUI_ACCELERATION_FLAG",
      accelerationEnv: "MOUI_ACCELERATION_ENV",
      accelerationReason: "MOUI_ACCELERATION_REASON",
    })) {
      if (previous[envName] === undefined) delete process.env[envName];
      else process.env[envName] = previous[envName];
    }
  }
}

function validateRunner(runner, status, errors) {
  if (!isPlainObject(runner)) {
    errors.push("runner metadata is missing");
    return;
  }
  if (runner.serviceComponent !== ACCESSIBILITY_EVENTS_SERVICE_COMPONENT) {
    errors.push("runner.serviceComponent is not the harness component");
  }
  if (status !== "passed") {
    return;
  }
  for (const field of [
    "serviceSettingsVerified",
    "dumpsysServiceObserved",
    "cleanupSettingsRestored",
    "cleanupAccessibilityRestored",
    "cleanupServiceRemovedFromDumpsys",
    "cleanupAppForceStopped",
  ]) {
    if (runner[field] !== true) {
      errors.push(`runner.${field} is not true for a passed report`);
    }
  }
  for (const field of ["enableAttempts", "cleanupAttempts"]) {
    if (!positiveInteger(runner[field])) {
      errors.push(`runner.${field} is not a positive integer`);
    }
  }
  if (runner.observationLaunches !== 2) {
    errors.push("runner.observationLaunches is not 2");
  }
  if (runner.launchAttempts !== 2) {
    errors.push("runner.launchAttempts is not 2");
  }
  if (!positiveInteger(runner.settingsCommandTimeoutSeconds)) {
    errors.push("runner.settingsCommandTimeoutSeconds is not positive");
  }
  if (!positiveInteger(runner.observationTimeoutSeconds)) {
    errors.push("runner.observationTimeoutSeconds is not positive");
  }
  if (
    typeof runner.enabledServicesBefore !== "string" ||
    !runner.enabledServicesBefore.trim().length
  ) {
    errors.push("runner.enabledServicesBefore is missing");
  }
  if (
    typeof runner.enabledServicesAfterEnable !== "string" ||
    !runner.enabledServicesAfterEnable.includes(
      ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
    )
  ) {
    errors.push("runner.enabledServicesAfterEnable lacks the harness component");
  }
  if (
    typeof runner.accessibilityEnabledBefore !== "string" ||
    !runner.accessibilityEnabledBefore.trim().length
  ) {
    errors.push("runner.accessibilityEnabledBefore is missing");
  }
  if (runner.accessibilityEnabledAfterEnable !== "1") {
    errors.push("runner.accessibilityEnabledAfterEnable is not 1");
  }
  if (
    typeof runner.enabledServicesAfterCleanup !== "string" ||
    runner.enabledServicesAfterCleanup.includes(
      ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
    )
  ) {
    errors.push("runner.enabledServicesAfterCleanup retains the harness");
  }
  if (
    typeof runner.accessibilityEnabledAfterCleanup !== "string" ||
    runner.accessibilityEnabledAfterCleanup.trim().length === 0
  ) {
    errors.push("runner.accessibilityEnabledAfterCleanup is missing");
  }
}

function validateClaims(claims, status, errors) {
  if (!isPlainObject(claims)) {
    errors.push("claims is missing");
    return;
  }
  if (claims.status !== "partial") {
    errors.push("claims.status is not partial");
  }
  for (const field of Object.keys(CLAIMS)) {
    if (field === "status") continue;
    if (claims[field] !== false) {
      errors.push(`claims.${field} must be false`);
    }
  }
  const expectedClaim =
    status === "passed" ? ACCESSIBILITY_EVENTS_PASS_BOUNDARY : null;
  if (claims.boundedDeliveryClaim !== expectedClaim) {
    errors.push(
      status === "passed"
        ? "claims.boundedDeliveryClaim is not the bounded pass boundary"
        : "claims.boundedDeliveryClaim must be null unless passed",
    );
  }
  if (status === "passed" &&
      claims.boundedDeliveryClaim !== ACCESSIBILITY_EVENTS_PASS_BOUNDARY) {
    errors.push("claims.boundedDeliveryClaim mismatch");
  }
}

function validateFinalSkipped(report, errors) {
  if (report.reason === null || typeof report.reason !== "string") {
    errors.push("skipped report reason is missing");
  } else if (
    !report.reason.startsWith("SKIP:") ||
    report.reason.trim().length <= 5
  ) {
    errors.push("skipped report reason is not an explicit SKIP reason");
  }
  if (report.evidenceBoundary !== ACCESSIBILITY_EVENTS_SKIP_BOUNDARY) {
    errors.push("skipped report evidenceBoundary is not the honest SKIP boundary");
  }
  for (const field of [
    "observation",
    "observationChecksum",
    "eventFacts",
    "eventFactsChecksum",
    "repeatIdentity",
    "repeatDigest",
    "rawNormalizedObservationChecksums",
  ]) {
    if (report[field] !== null) {
      errors.push(`skipped report ${field} must be null`);
    }
  }
  if (report.runtimeObserved !== false) {
    errors.push("skipped report runtimeObserved must be false");
  }
  if (report.passes === 0) {
    if (report.rawReportCount !== 0) {
      errors.push("zero-pass skipped report rawReportCount must be 0");
    }
    if (report.rawReportSha256s !== null) {
      errors.push("zero-pass skipped report rawReportSha256s must be null");
    }
    if (report.rawReportsByteIdentical !== null) {
      errors.push("zero-pass skipped report rawReportsByteIdentical must be null");
    }
    if (report.repeatMode !== null) {
      errors.push("zero-pass skipped report repeatMode must be null");
    }
  } else if (report.passes === 2) {
    if (report.rawReportCount !== 2) {
      errors.push("raw-pair skipped report rawReportCount must be 2");
    }
    if (
      !Array.isArray(report.rawReportSha256s) ||
      report.rawReportSha256s.length !== 2 ||
      !report.rawReportSha256s.every((value) =>
        typeof value === "string" && /^[0-9a-f]{64}$/.test(value),
      )
    ) {
      errors.push("raw-pair skipped report rawReportSha256s are malformed");
    }
    if (typeof report.rawReportsByteIdentical !== "boolean") {
      errors.push("raw-pair skipped report rawReportsByteIdentical is not boolean");
    }
    if (report.repeatMode !== null) {
      errors.push("raw-pair skipped report repeatMode must be null");
    }
  } else {
    errors.push("skipped report passes must be 0 or 2");
  }
  if (
    typeof report.skippedStage !== "string" ||
    report.skippedStage.trim().length === 0
  ) {
    errors.push("skipped report skippedStage is missing");
  }
}

function validateFinalFailed(report, errors) {
  if (
    typeof report.reason !== "string" ||
    report.reason.trim().length === 0 ||
    report.reason.startsWith("SKIP:")
  ) {
    errors.push("failed report reason is not a concrete non-SKIP failure");
  }
  if (report.evidenceBoundary !== ACCESSIBILITY_EVENTS_PASS_BOUNDARY) {
    errors.push("failed report evidenceBoundary is not the bounded pass boundary");
  }
  for (const field of [
    "observation",
    "observationChecksum",
    "eventFacts",
    "eventFactsChecksum",
    "repeatIdentity",
    "repeatDigest",
    "rawNormalizedObservationChecksums",
  ]) {
    if (report[field] !== null) {
      errors.push(`failed report ${field} must be null`);
    }
  }
  if (report.runtimeObserved !== false) {
    errors.push("failed report runtimeObserved must be false");
  }
  if (report.repeatMode !== null) {
    errors.push("failed report repeatMode must be null");
  }
  if (![0, 1, 2].includes(report.passes)) {
    errors.push("failed report passes is malformed");
  }
  if (report.rawReportCount !== report.passes) {
    errors.push("failed report rawReportCount does not match passes");
  }
  if (report.passes === 0) {
    if (report.rawReportSha256s !== null) {
      errors.push("zero-pass failed report rawReportSha256s must be null");
    }
    if (report.rawReportsByteIdentical !== null) {
      errors.push("zero-pass failed report rawReportsByteIdentical must be null");
    }
  } else {
    if (
      !Array.isArray(report.rawReportSha256s) ||
      report.rawReportSha256s.length !== report.passes ||
      !report.rawReportSha256s.every((value) =>
        typeof value === "string" && /^[0-9a-f]{64}$/.test(value),
      )
    ) {
      errors.push("failed report rawReportSha256s are malformed");
    }
  }
  if (
    report.passes === 2 &&
    typeof report.rawReportsByteIdentical !== "boolean"
  ) {
    errors.push("failed two-pass report rawReportsByteIdentical is not boolean");
  }
  if (
    typeof report.failureStage !== "string" ||
    report.failureStage.trim().length === 0
  ) {
    errors.push("failed report failureStage is missing");
  }
}

function validateFinalPassed(report, errors) {
  if (report.reason !== null) {
    errors.push("passed report reason must be null");
  }
  if (report.evidenceBoundary !== ACCESSIBILITY_EVENTS_PASS_BOUNDARY) {
    errors.push("passed report evidenceBoundary is not the bounded pass boundary");
  }
  if (report.passes !== 2 || report.rawReportCount !== 2) {
    errors.push("passed report must contain 2 independent raw reports");
  }
  if (report.repeatIdentity !== true) {
    errors.push("passed report repeatIdentity is not true");
  }
  if (report.repeatMode !== ACCESSIBILITY_EVENTS_REPEAT_MODE) {
    errors.push("passed report repeatMode mismatch");
  }
  if (typeof report.rawReportsByteIdentical !== "boolean") {
    errors.push("passed report rawReportsByteIdentical is not a boolean");
  }
  if (
    !Array.isArray(report.rawReportSha256s) ||
    report.rawReportSha256s.length !== 2 ||
    !report.rawReportSha256s.every((value) =>
      typeof value === "string" && /^[0-9a-f]{64}$/.test(value),
    )
  ) {
    errors.push("passed report rawReportSha256s are malformed");
  }
  validateObservation(report.observation, errors);
  validateEventFacts(report.eventFacts, errors);
  if (!looksLikeFnvChecksum(report.eventFactsChecksum)) {
    errors.push("passed report eventFactsChecksum is not an fnv1a64 checksum");
  } else if (
    isPlainObject(report.eventFacts) &&
    report.eventFactsChecksum !== eventFactsChecksumFor(report.eventFacts)
  ) {
    errors.push("passed report eventFactsChecksum mismatch");
  }
  if (!looksLikeFnvChecksum(report.observationChecksum)) {
    errors.push("passed report observationChecksum is not an fnv1a64 checksum");
  } else if (isPlainObject(report.observation)) {
    const recomputed = observationChecksumFor(report.observation);
    if (report.observationChecksum !== recomputed) {
      errors.push(
        `passed report observationChecksum is ${report.observationChecksum}, recomputed ${recomputed}`,
      );
    }
  }
  if (report.repeatDigest !== report.observationChecksum) {
    errors.push("passed report repeatDigest does not match observationChecksum");
  }
  if (
    !Array.isArray(report.rawNormalizedObservationChecksums) ||
    report.rawNormalizedObservationChecksums.length !== 2 ||
    !report.rawNormalizedObservationChecksums.every(
      (value) => value === report.observationChecksum,
    )
  ) {
    errors.push(
      "passed report rawNormalizedObservationChecksums are not repeat-identical",
    );
  }
  if (report.runtimeObserved !== true) {
    errors.push("passed report runtimeObserved is not true");
  }
  validateRunner(report.runner, "passed", errors);
}

function validateMetadata(report, errors) {
  for (const field of ["emulatorApi", "emulatorImage", "emulatorAbi", "avdName"]) {
    if (field === "emulatorApi") {
      if (report[field] !== null && !positiveInteger(report[field])) {
        errors.push(`report.${field} is malformed`);
      }
    } else if (report[field] !== null && typeof report[field] !== "string") {
      errors.push(`report.${field} is malformed`);
    }
  }
  if (
    report.bootDurationSeconds !== null &&
    !finiteNumber(report.bootDurationSeconds)
  ) {
    errors.push("report.bootDurationSeconds is malformed");
  }
  for (const field of [
    "bootStatus",
    "sysBootCompleted",
    "accelerationMode",
    "accelerationFlag",
    "accelerationEnv",
    "accelerationReason",
  ]) {
    if (report[field] !== null && typeof report[field] !== "string") {
      errors.push(`report.${field} is malformed`);
    }
  }
}

export function validateAccessibilityEventsProofReport(report) {
  const errors = [];
  if (!isPlainObject(report)) {
    return ["the accessibility-events-proof report is not a JSON object"];
  }
  collectClaimFields(report, "report", errors);
  if (report.schemaVersion !== 1) errors.push("report.schemaVersion is not 1");
  if (report.kind !== ACCESSIBILITY_EVENTS_PROOF_KIND) {
    errors.push(`report.kind is not ${ACCESSIBILITY_EVENTS_PROOF_KIND}`);
  }
  if (report.observation && report.observation !== null) collectClaimFields(report.observation, "observation", errors);
  validateClaims(report.claims, report.status, errors);
  validateMetadata(report, errors);
  validateRunner(report.runner, report.status, errors);
  if (report.status === "passed") {
    validateFinalPassed(report, errors);
  } else if (report.status === "skipped") {
    validateFinalSkipped(report, errors);
  } else if (report.status === "failed") {
    validateFinalFailed(report, errors);
  } else {
    errors.push(`report.status ${report.status} is not passed, skipped, or failed`);
  }
  return errors;
}

export async function runWriterCli() {
  const outputPath = process.argv[2] ?? "artifacts/android/accessibility-events-proof.json";
  const mode = process.env.MOUI_A11Y_EVENTS_MODE ?? "activity";
  const reason = process.env.MOUI_A11Y_EVENTS_REASON ?? "";
  const skippedStage = process.env.MOUI_EVENTS_SKIPPED_STAGE ?? "";
  const failureStage = process.env.MOUI_EVENTS_FAILURE_STAGE ?? "";
  const logPath = process.env.MOUI_A11Y_EVENTS_ACTIVITY_LOG ?? "";
  const logText = logPath && existsSync(logPath)
    ? readFileSync(logPath, "utf8")
    : "";
  const report = assembleAccessibilityEventsProofReport({
    mode,
    reason,
    skippedStage,
    failureStage,
    logText,
    metadata: accessibilityEventsMetadataFromEnv(),
  });
  const errors = validateAccessibilityEventsProofReport(report);
  report.validationErrors = errors;
  writeFileSync(outputPath, JSON.stringify(report, null, 2) + "\n");
  if (errors.length > 0) {
    console.error("Android accessibility delivered-events report FAILED validation:");
    for (const error of errors) console.error(`- ${error}`);
    return 1;
  }
  if (report.status === "failed") {
    console.error(
      `Android accessibility delivered-events observation FAILED: ` +
        `${report.reason} stage=${report.failureStage}`,
    );
    return 1;
  }
  if (report.status === "skipped") {
    console.error(
      `Android accessibility delivered events honest SKIP: ` +
        `stage=${report.skippedStage}; ${report.reason}`,
    );
    return 0;
  }
  console.log(
    `Android accessibility service delivered announcement/focus events passed: ` +
      `repeatIdentity=${report.repeatIdentity}; observationChecksum=` +
      `${report.observationChecksum}; boundary=${report.evidenceBoundary}`,
  );
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runWriterCli();
}
