#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ANNOUNCEMENT_TEXT,
  CHECKSUM_ALGORITHM,
  CLAIM_KEYS,
  CLEAR_BOUNDARY_FLAGS,
  COMMAND,
  DBUS_WRAPPER,
  EVIDENCE_BOUNDARY,
  EVENT_INTERFACE,
  EVENT_SIGNATURE,
  EXPECTED_CANONICAL_FACTS,
  EXPECTED_DELIVERED_CANONICAL,
  EXPECTED_NORMALIZED_PROBE_LINES,
  EXPECTED_PATHS,
  EXACT_EXPECTED_OBJECTS,
  FOCUS_NODE_ID,
  GET_ADDRESS_METHOD,
  OBSERVATION_KEYS,
  REPORT_KEYS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_BOUNDARY_FLAGS,
  REQUIRED_RUNS,
  SKIP_BOUNDARY,
  SKIP_STAGES,
  STATUS_NODE_ID,
  SUBSCRIPTION_SCOPE,
  SUMMARY_KIND,
  UNIQUE_BUS_NAME_PATTERN,
  XVFB_SCREEN,
  XVFB_WRAPPER,
  canonicalJson,
  factsChecksum,
  observationChecksum,
} from "./report-schema.mjs";

const PROBE_KEYS = Object.freeze([
  "availability",
  "sender",
  "senderKind",
  "exitCode",
  "stdoutLines",
  "normalizedLines",
  "paths",
  "publish",
  "focus",
  "announcement",
  "post",
  "dispose",
  "done",
]);
const LISTENER_KEYS = Object.freeze([
  "pid",
  "subscribed",
  "readyAt",
  "subscriptionScope",
  "readyBeforeProbeStart",
]);
const DELIVERED_EVENT_KEYS = Object.freeze([
  "sender",
  "path",
  "interface",
  "member",
  "signature",
  "args",
]);
const SENDER_PROVENANCE_KEYS = Object.freeze([
  "probeReportedSender",
  "focusStateSender",
  "announcementSender",
  "matchesProbeReportedSender",
  "senderKind",
]);
const CANONICAL_FACT_KEYS = Object.freeze([
  "normalizedProbeLines",
  "deliveredEvents",
]);
const ENVIRONMENT_KEYS = Object.freeze([
  "xvfb",
  "dbus",
  "runtime",
  "versions",
  "processes",
  "cleanup",
]);
const XVFB_KEYS = Object.freeze([
  "wrapper",
  "version",
  "display",
  "screen",
  "private",
]);
const DBUS_KEYS = Object.freeze([
  "wrapper",
  "version",
  "sessionBusAddress",
  "sessionBusPrivate",
  "parentSessionBusAddress",
  "childSessionBusAddressDiffersFromParent",
  "accessibilityBusAddress",
  "accessibilityBusAddressKind",
  "accessibilityBusAddressUnderPrivateRuntimeDir",
  "getAddressMethod",
  "registryActive",
  "accessibilityDaemonPids",
  "registryDaemonPids",
]);
const RUNTIME_KEYS = Object.freeze([
  "privateRuntimeDir",
  "removedAfterRun",
  "leftoverPidsAfterExit",
]);
const VERSION_KEYS = Object.freeze([
  "toolkitName",
  "toolkitVersion",
  "atspiVersion",
  "giVersion",
  "pythonVersion",
]);
const PROCESS_KEYS = Object.freeze([
  "helperPid",
  "listenerPid",
  "probePid",
  "separateListenerProcess",
  "helperStartedBeforeListener",
  "listenerSubscribedBeforeProbe",
  "listenerReadyAt",
  "probeStartedAt",
  "probeStderr",
  "listenerExitCode",
  "helperExitCode",
  "probeExitCode",
]);
const CLEANUP_KEYS = Object.freeze([
  "complete",
  "cleanupComplete",
  "killedPids",
  "sessionLeftoverPids",
]);
const SUMMARY_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "status",
  "evidenceBoundary",
  "generatedAt",
  "reports",
  "repeatCount",
  "repeatIdentity",
  "checksumAlgorithm",
  "checksum",
  "reportChecksum",
  "repeatChecksum",
  "reason",
  "claims",
]);
const RAW_EVENT_KEYS = Object.freeze([
  "arrivalOrder",
  "receivedAt",
  "sender",
  "path",
  "interface",
  "member",
  "signature",
  "args",
]);

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const isPositiveInteger = value => Number.isInteger(value) && value > 0;
const isNonNegativeInteger = value => Number.isInteger(value) && value >= 0;
const hasValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));
const sameJson = (left, right) => canonicalJson(left) === canonicalJson(right);

const exactKeys = (value, keys, path, errors) => {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object`);
    return false;
  }
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) {
      errors.push(`${path}.${key} is missing`);
    }
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) {
      errors.push(`${path}.${key} is not part of the schema`);
    }
  }
  return true;
};

const validateExactJson = (observed, expected, path, errors) => {
  if (!sameJson(observed, expected)) {
    errors.push(`${path} does not match the adapter contract`);
  }
};

const validateStringArray = (value, path, errors, options = {}) => {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`${path} must be a non-empty array`);
    return false;
  }
  for (let index = 0; index < value.length; index++) {
    if (!isNonEmptyString(value[index])) {
      errors.push(`${path}[${index}] must be a non-empty string`);
    }
    if (
      options.sorted &&
      index > 0 &&
      Number.isInteger(value[index]) &&
      Number.isInteger(value[index - 1]) &&
      value[index - 1] >= value[index]
    ) {
      errors.push(`${path} must be sorted in strictly ascending order`);
    }
  }
  return true;
};

const validatePidArray = (value, path, errors) => {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`${path} must be a non-empty array`);
    return false;
  }
  for (let index = 0; index < value.length; index++) {
    if (!isPositiveInteger(value[index])) {
      errors.push(`${path}[${index}] must be a positive integer`);
    }
    if (index > 0 && value[index - 1] >= value[index]) {
      errors.push(`${path} must be sorted in strictly ascending order`);
    }
  }
  return true;
};

const validateKilledPidArray = (value, path, errors) => {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array`);
    return;
  }
  for (let index = 0; index < value.length; index++) {
    if (!isPositiveInteger(value[index])) {
      errors.push(`${path}[${index}] must be a positive integer`);
    }
    if (index > 0 && value[index - 1] >= value[index]) {
      errors.push(`${path} must be sorted in strictly ascending order`);
    }
  }
};

const validateClaims = (claims, expected, errors) => {
  if (!exactKeys(claims, CLAIM_KEYS, "report.claims", errors)) {
    return;
  }
  for (const key of CLAIM_KEYS) {
    if (claims[key] !== expected[key]) {
      errors.push(
        `report.claims.${key} must be ${JSON.stringify(expected[key])}`,
      );
    }
  }
};

const validateRawEvent = (event, path, errors) => {
  if (!exactKeys(event, RAW_EVENT_KEYS, path, errors)) {
    return;
  }
  if (event.arrivalOrder !== undefined && !isNonNegativeInteger(event.arrivalOrder)) {
    errors.push(`${path}.arrivalOrder must be a non-negative integer`);
  }
  if (!hasValidDate(event.receivedAt) && isNonEmptyString(event.receivedAt)) {
    errors.push(`${path}.receivedAt must be a valid date`);
  }
  if (!isNonEmptyString(event.receivedAt)) {
    errors.push(`${path}.receivedAt must be a non-empty timestamp`);
  }
  if (!isNonEmptyString(event.sender)) {
    errors.push(`${path}.sender must be a non-empty string`);
  }
  if (!isNonEmptyString(event.path) || !event.path.startsWith("/")) {
    errors.push(`${path}.path must be an absolute object path`);
  }
  if (!isNonEmptyString(event.interface)) {
    errors.push(`${path}.interface must be a non-empty string`);
  }
  if (!isNonEmptyString(event.member)) {
    errors.push(`${path}.member must be a non-empty string`);
  }
  if (!isNonEmptyString(event.signature)) {
    errors.push(`${path}.signature must be a non-empty string`);
  }
  if (!Array.isArray(event.args)) {
    errors.push(`${path}.args must be an array`);
  }
};

function validateObservation(observation, errors) {
  if (!exactKeys(observation, OBSERVATION_KEYS, "report.observation", errors)) {
    return;
  }
  const { probe, listener, deliveredEvents, senderProvenance } = observation;

  if (exactKeys(probe, PROBE_KEYS, "report.observation.probe", errors)) {
    if (probe.availability !== "native-ready") {
      errors.push("report.observation.probe.availability must be native-ready");
    }
    if (
      !isNonEmptyString(probe.sender) ||
      !UNIQUE_BUS_NAME_PATTERN.test(probe.sender)
    ) {
      errors.push(
        "report.observation.probe.sender must be a unique D-Bus bus name",
      );
    }
    if (probe.senderKind !== "unique-dbus-bus-name") {
      errors.push(
        "report.observation.probe.senderKind must be unique-dbus-bus-name",
      );
    }
    if (probe.exitCode !== 0) {
      errors.push("report.observation.probe.exitCode must be 0");
    }
    if (probe.done !== true) {
      errors.push("report.observation.probe.done must be true");
    }
    validateExactJson(
      probe.paths,
      EXACT_EXPECTED_OBJECTS.probePaths,
      "report.observation.probe.paths",
      errors,
    );
    validateExactJson(
      probe.publish,
      EXACT_EXPECTED_OBJECTS.publish,
      "report.observation.probe.publish",
      errors,
    );
    validateExactJson(
      probe.focus,
      EXACT_EXPECTED_OBJECTS.focus,
      "report.observation.probe.focus",
      errors,
    );
    validateExactJson(
      probe.announcement,
      EXACT_EXPECTED_OBJECTS.announcement,
      "report.observation.probe.announcement",
      errors,
    );
    validateExactJson(
      probe.post,
      EXACT_EXPECTED_OBJECTS.post,
      "report.observation.probe.post",
      errors,
    );
    validateExactJson(
      probe.dispose,
      EXACT_EXPECTED_OBJECTS.dispose,
      "report.observation.probe.dispose",
      errors,
    );
    if (!Array.isArray(probe.stdoutLines) || probe.stdoutLines.length !== 10) {
      errors.push("report.observation.probe.stdoutLines must contain 10 lines");
    } else if (isNonEmptyString(probe.sender)) {
      const expectedRaw = [
        `NATIVE_PROBE availability=native-ready sender=${probe.sender}`,
        ...EXPECTED_NORMALIZED_PROBE_LINES.slice(1),
      ];
      validateExactJson(
        probe.stdoutLines,
        expectedRaw,
        "report.observation.probe.stdoutLines",
        errors,
      );
    }
    validateExactJson(
      probe.normalizedLines,
      EXPECTED_NORMALIZED_PROBE_LINES,
      "report.observation.probe.normalizedLines",
      errors,
    );
  }

  if (exactKeys(listener, LISTENER_KEYS, "report.observation.listener", errors)) {
    if (!isPositiveInteger(listener.pid)) {
      errors.push("report.observation.listener.pid must be a positive integer");
    }
    if (listener.subscribed !== true) {
      errors.push("report.observation.listener.subscribed must be true");
    }
    if (listener.subscriptionScope !== SUBSCRIPTION_SCOPE) {
      errors.push(
        `report.observation.listener.subscriptionScope must be "${SUBSCRIPTION_SCOPE}"`,
      );
    }
    if (listener.readyBeforeProbeStart !== true) {
      errors.push(
        "report.observation.listener.readyBeforeProbeStart must be true",
      );
    }
    if (!hasValidDate(listener.readyAt)) {
      errors.push("report.observation.listener.readyAt must be a valid date");
    }
  }

  if (
    exactKeys(
      deliveredEvents,
      ["focusState", "announcement"],
      "report.observation.deliveredEvents",
      errors,
    )
  ) {
    for (const slot of ["focusState", "announcement"]) {
      const eventPath = `report.observation.deliveredEvents.${slot}`;
      const event = deliveredEvents[slot];
      if (exactKeys(event, DELIVERED_EVENT_KEYS, eventPath, errors)) {
        const expected = EXPECTED_DELIVERED_CANONICAL[slot];
        validateExactJson(
          {
            path: event.path,
            interface: event.interface,
            member: event.member,
            signature: event.signature,
            args: event.args,
          },
          expected,
          eventPath,
          errors,
        );
        if (event.sender !== probe?.sender) {
          errors.push(`${eventPath}.sender must equal the probe-reported sender`);
        }
      }
    }
  }

  if (
    exactKeys(
      senderProvenance,
      SENDER_PROVENANCE_KEYS,
      "report.observation.senderProvenance",
      errors,
    )
  ) {
    if (!isNonEmptyString(senderProvenance.probeReportedSender)) {
      errors.push("senderProvenance.probeReportedSender is missing");
    }
    if (senderProvenance.focusStateSender !== senderProvenance.probeReportedSender) {
      errors.push("senderProvenance.focusStateSender must match the probe sender");
    }
    if (
      senderProvenance.announcementSender !==
      senderProvenance.probeReportedSender
    ) {
      errors.push(
        "senderProvenance.announcementSender must match the probe sender",
      );
    }
    if (senderProvenance.matchesProbeReportedSender !== true) {
      errors.push("senderProvenance.matchesProbeReportedSender must be true");
    }
    if (senderProvenance.senderKind !== "unique-dbus-bus-name") {
      errors.push("senderProvenance.senderKind must be unique-dbus-bus-name");
    }
  }

  if (!Array.isArray(observation.callbackErrors)) {
    errors.push("report.observation.callbackErrors must be an array");
  } else if (observation.callbackErrors.length !== 0) {
    errors.push("report.observation.callbackErrors must be empty");
  }
  if (!isNonNegativeInteger(observation.rawEventCount)) {
    errors.push("report.observation.rawEventCount must be a non-negative integer");
  }
  if (!isNonNegativeInteger(observation.unrelatedEventCount)) {
    errors.push(
      "report.observation.unrelatedEventCount must be a non-negative integer",
    );
  }
  if (!Array.isArray(observation.unrelatedEvents)) {
    errors.push("report.observation.unrelatedEvents must be an array");
  } else {
    const expectedStored = Math.min(observation.unrelatedEventCount, 64);
    if (observation.unrelatedEvents.length !== expectedStored) {
      errors.push(
        `report.observation.unrelatedEvents must store ${expectedStored} event(s)`,
      );
    }
    observation.unrelatedEvents.forEach((event, index) =>
      validateRawEvent(
        event,
        `report.observation.unrelatedEvents[${index}]`,
        errors,
      ),
    );
    if (
      isNonEmptyString(probe?.sender) &&
      observation.unrelatedEvents.some(event => event.sender === probe.sender)
    ) {
      errors.push(
        "report.observation.unrelatedEvents must not contain probe-sender events",
      );
    }
  }
  if (observation.unrelatedEventsTruncated !== observation.unrelatedEventCount > 64) {
    errors.push(
      "report.observation.unrelatedEventsTruncated contradicts unrelatedEventCount",
    );
  }
  if (!Array.isArray(observation.unexpectedSunEvents)) {
    errors.push("report.observation.unexpectedSunEvents must be an array");
  } else if (observation.unexpectedSunEvents.length !== 0) {
    errors.push("report.observation.unexpectedSunEvents must be empty");
  }
  if (
    isNonNegativeInteger(observation.rawEventCount) &&
    isNonNegativeInteger(observation.unrelatedEventCount) &&
    observation.rawEventCount !== observation.unrelatedEventCount + 2
  ) {
    errors.push(
      "report.observation.rawEventCount must equal unrelatedEventCount + 2 delivered events",
    );
  }

  if (
    exactKeys(
      observation.canonicalFacts,
      CANONICAL_FACT_KEYS,
      "report.observation.canonicalFacts",
      errors,
    )
  ) {
    validateExactJson(
      observation.canonicalFacts,
      EXPECTED_CANONICAL_FACTS,
      "report.observation.canonicalFacts",
      errors,
    );
  }
}

function validateEnvironment(environment, observation, errors) {
  if (!exactKeys(environment, ENVIRONMENT_KEYS, "report.environment", errors)) {
    return;
  }
  const xvfb = environment.xvfb;
  if (exactKeys(xvfb, XVFB_KEYS, "report.environment.xvfb", errors)) {
    if (xvfb.wrapper !== "xvfb-run") {
      errors.push("report.environment.xvfb.wrapper must be xvfb-run");
    }
    if (!isNonEmptyString(xvfb.version)) {
      errors.push("report.environment.xvfb.version must be recorded");
    }
    if (!isNonEmptyString(xvfb.display) || !xvfb.display.startsWith(":")) {
      errors.push("report.environment.xvfb.display must be a private display");
    }
    if (xvfb.screen !== XVFB_SCREEN) {
      errors.push(`report.environment.xvfb.screen must be ${XVFB_SCREEN}`);
    }
    if (xvfb.private !== true) {
      errors.push("report.environment.xvfb.private must be true");
    }
  }
  const dbus = environment.dbus;
  if (exactKeys(dbus, DBUS_KEYS, "report.environment.dbus", errors)) {
    if (dbus.wrapper !== DBUS_WRAPPER) {
      errors.push(`report.environment.dbus.wrapper must be ${DBUS_WRAPPER}`);
    }
    if (!isNonEmptyString(dbus.version)) {
      errors.push("report.environment.dbus.version must be recorded");
    }
    if (!isNonEmptyString(dbus.sessionBusAddress)) {
      errors.push("report.environment.dbus.sessionBusAddress must be recorded");
    }
    if (dbus.sessionBusPrivate !== true) {
      errors.push("report.environment.dbus.sessionBusPrivate must be true");
    }
    if (dbus.childSessionBusAddressDiffersFromParent !== true) {
      errors.push(
        "report.environment.dbus.childSessionBusAddressDiffersFromParent must be true",
      );
    }
    if (
      !isNonEmptyString(dbus.accessibilityBusAddress) ||
      !dbus.accessibilityBusAddress.startsWith("unix:path=")
    ) {
      errors.push(
        "report.environment.dbus.accessibilityBusAddress must be a unix:path address",
      );
    }
    if (dbus.accessibilityBusAddressKind !== "unix:path") {
      errors.push("report.environment.dbus.accessibilityBusAddressKind is wrong");
    }
    if (dbus.accessibilityBusAddressUnderPrivateRuntimeDir !== true) {
      errors.push(
        "report.environment.dbus.accessibilityBusAddressUnderPrivateRuntimeDir must be true",
      );
    }
    if (dbus.getAddressMethod !== GET_ADDRESS_METHOD) {
      errors.push(
        `report.environment.dbus.getAddressMethod must be ${GET_ADDRESS_METHOD}`,
      );
    }
    if (dbus.registryActive !== true) {
      errors.push("report.environment.dbus.registryActive must be true");
    }
    validatePidArray(
      dbus.accessibilityDaemonPids,
      "report.environment.dbus.accessibilityDaemonPids",
      errors,
    );
    validatePidArray(
      dbus.registryDaemonPids,
      "report.environment.dbus.registryDaemonPids",
      errors,
    );
  }
  const runtime = environment.runtime;
  if (exactKeys(runtime, RUNTIME_KEYS, "report.environment.runtime", errors)) {
    if (!isNonEmptyString(runtime.privateRuntimeDir)) {
      errors.push("report.environment.runtime.privateRuntimeDir must be recorded");
    }
    if (runtime.removedAfterRun !== true) {
      errors.push("report.environment.runtime.removedAfterRun must be true");
    }
    if (!Array.isArray(runtime.leftoverPidsAfterExit)) {
      errors.push("report.environment.runtime.leftoverPidsAfterExit must be an array");
    } else if (runtime.leftoverPidsAfterExit.length !== 0) {
      errors.push("report.environment.runtime.leftoverPidsAfterExit must be empty");
    }
  }
  const versions = environment.versions;
  if (exactKeys(versions, VERSION_KEYS, "report.environment.versions", errors)) {
    if (versions.toolkitName !== "gtk") {
      errors.push("report.environment.versions.toolkitName must be gtk");
    }
    for (const key of VERSION_KEYS) {
      if (!isNonEmptyString(versions[key])) {
        errors.push(`report.environment.versions.${key} must be non-empty`);
      }
    }
  }
  const processes = environment.processes;
  if (
    exactKeys(processes, PROCESS_KEYS, "report.environment.processes", errors)
  ) {
    for (const key of ["helperPid", "listenerPid", "probePid"]) {
      if (!isPositiveInteger(processes[key])) {
        errors.push(`report.environment.processes.${key} must be a positive integer`);
      }
    }
    if (
      processes.listenerPid === processes.probePid ||
      processes.helperPid === processes.probePid ||
      processes.helperPid === processes.listenerPid
    ) {
      errors.push("helper, listener, and probe must be separate processes");
    }
    if (processes.separateListenerProcess !== true) {
      errors.push("report.environment.processes.separateListenerProcess must be true");
    }
    if (processes.helperStartedBeforeListener !== true) {
      errors.push("report.environment.processes.helperStartedBeforeListener must be true");
    }
    if (processes.listenerSubscribedBeforeProbe !== true) {
      errors.push("report.environment.processes.listenerSubscribedBeforeProbe must be true");
    }
    if (!hasValidDate(processes.listenerReadyAt)) {
      errors.push("report.environment.processes.listenerReadyAt must be a valid date");
    }
    if (!hasValidDate(processes.probeStartedAt)) {
      errors.push("report.environment.processes.probeStartedAt must be a valid date");
    }
    if (
      hasValidDate(processes.listenerReadyAt) &&
      hasValidDate(processes.probeStartedAt) &&
      Date.parse(processes.listenerReadyAt) > Date.parse(processes.probeStartedAt)
    ) {
      errors.push("listenerReadyAt must not be after probeStartedAt");
    }
    if (
      observation?.listener?.pid !== undefined &&
      processes.listenerPid !== observation.listener.pid
    ) {
      errors.push("process listenerPid must match observation.listener.pid");
    }
    if (typeof processes.probeStderr !== "string") {
      errors.push("report.environment.processes.probeStderr must be recorded");
    }
    for (const key of ["listenerExitCode", "helperExitCode", "probeExitCode"]) {
      if (processes[key] !== 0) {
        errors.push(`report.environment.processes.${key} must be 0`);
      }
    }
  }
  const cleanup = environment.cleanup;
  if (exactKeys(cleanup, CLEANUP_KEYS, "report.environment.cleanup", errors)) {
    if (cleanup.complete !== true) {
      errors.push("report.environment.cleanup.complete must be true");
    }
    if (cleanup.cleanupComplete !== true) {
      errors.push("report.environment.cleanup.cleanupComplete must be true");
    }
    validateKilledPidArray(
      cleanup.killedPids,
      "report.environment.cleanup.killedPids",
      errors,
    );
    if (!Array.isArray(cleanup.sessionLeftoverPids)) {
      errors.push("report.environment.cleanup.sessionLeftoverPids must be an array");
    } else if (cleanup.sessionLeftoverPids.length !== 0) {
      errors.push("report.environment.cleanup.sessionLeftoverPids must be empty");
    }
  }
}

function validatePassedReport(report, errors) {
  if (report.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    errors.push("passed report must carry the exact pass evidence boundary");
  }
  if (report.stage !== null) {
    errors.push("passed report stage must be null");
  }
  if (!isNonEmptyString(report.reason)) {
    errors.push("passed report reason must be non-empty");
  }
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`report.checksumAlgorithm must be ${CHECKSUM_ALGORITHM}`);
  }
  validateClaims(report.claims, REQUIRED_BOUNDARY_FLAGS, errors);
  validateObservation(report.observation, errors);
  if (isRecord(report.observation)) {
    const expectedChecksum = observationChecksum(report.observation);
    if (report.checksum !== expectedChecksum) {
      errors.push(
        `report.checksum does not match the canonical observation checksum ${expectedChecksum}`,
      );
    }
    validateEnvironment(report.environment, report.observation, errors);
  }
}

function validateSkippedReport(report, errors) {
  if (report.evidenceBoundary !== SKIP_BOUNDARY) {
    errors.push("skipped report must carry the exact skip evidence boundary");
  }
  if (!SKIP_STAGES.includes(report.stage)) {
    errors.push(
      `skipped report stage must be one of ${SKIP_STAGES.join(", ")}`,
    );
  }
  if (!isNonEmptyString(report.reason) || !report.reason.startsWith("SKIP:")) {
    errors.push("skipped report reason must be an explicit SKIP: reason");
  } else if (
    /(?:NATIVE_|StateChanged|Announcement|delivered event|observed delivery|passed)/i.test(
      report.reason,
    )
  ) {
    errors.push("skipped report reason must not claim observed events or pass");
  }
  if (report.observation !== null) {
    errors.push("skipped report must keep observation/event fields null");
  }
  if (report.environment !== null) {
    errors.push("skipped report environment must be null");
  }
  if (report.checksum !== null) {
    errors.push("skipped report checksum must be null");
  }
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`report.checksumAlgorithm must be ${CHECKSUM_ALGORITHM}`);
  }
  validateClaims(report.claims, CLEAR_BOUNDARY_FLAGS, errors);
}

function validateFailedReport(report, errors) {
  if (report.evidenceBoundary !== null) {
    errors.push("failed report evidence boundary must be null");
  }
  if (report.stage !== null) {
    errors.push("failed report stage must be null");
  }
  if (!isNonEmptyString(report.reason) || report.reason.startsWith("SKIP:")) {
    errors.push("failed report must carry a non-SKIP failure reason");
  }
  if (report.observation !== null) {
    errors.push("failed report observation must be null");
  }
  if (report.environment !== null) {
    errors.push("failed report environment must be null");
  }
  if (report.checksum !== null) {
    errors.push("failed report checksum must be null");
  }
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`report.checksumAlgorithm must be ${CHECKSUM_ALGORITHM}`);
  }
  validateClaims(report.claims, CLEAR_BOUNDARY_FLAGS, errors);
}

export function validateNativeEventsReport(report) {
  const errors = [];
  if (!exactKeys(report, REPORT_KEYS, "report", errors)) {
    return { valid: false, errors };
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`report.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== REPORT_KIND) {
    errors.push(`report.kind must be ${REPORT_KIND}`);
  }
  if (!hasValidDate(report.generatedAt)) {
    errors.push("report.generatedAt must be a valid date");
  }
  if (!isNonEmptyString(report.runId)) {
    errors.push("report.runId must be non-empty");
  }
  if (report.command !== COMMAND) {
    errors.push("report.command must match the private-session command");
  }
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`report.checksumAlgorithm must be ${CHECKSUM_ALGORITHM}`);
  }

  if (report.status === "passed") {
    validatePassedReport(report, errors);
  } else if (report.status === "skipped") {
    validateSkippedReport(report, errors);
  } else if (report.status === "failed") {
    validateFailedReport(report, errors);
    if (!errors.some(error => error.startsWith("report.reason"))) {
      // A structurally failed report is valid evidence of failure and still
      // exits non-zero through the CLI status semantics.
    }
  } else {
    errors.push("report.status must be passed, skipped, or failed");
  }
  return { valid: errors.length === 0, errors };
}

export function compareNativeEventsReports(left, right, label = "reports") {
  const errors = [];
  if (!isRecord(left) || !isRecord(right)) {
    return { valid: false, errors: [`${label} must both be objects`] };
  }
  if (left.status !== right.status) {
    errors.push(
      `${label} statuses differ: ${left.status ?? "missing"} vs ${right.status ?? "missing"}`,
    );
    return { valid: false, errors };
  }
  if (left.evidenceBoundary !== right.evidenceBoundary) {
    errors.push(`${label} evidence boundaries differ`);
  }
  if (left.status === "passed") {
    if (!isRecord(left.observation) || !isRecord(right.observation)) {
      errors.push(`${label} passed reports must contain observations`);
    } else if (
      !sameJson(left.observation.canonicalFacts, right.observation.canonicalFacts)
    ) {
      errors.push(
        `${label} canonical normalized delivered-event facts are not identical`,
      );
    } else if (
      !sameJson(
        left.observation.canonicalFacts,
        EXPECTED_CANONICAL_FACTS,
      ) ||
      !sameJson(
        right.observation.canonicalFacts,
        EXPECTED_CANONICAL_FACTS,
      )
    ) {
      errors.push(`${label} canonical facts do not match the adapter contract`);
    }
  } else if (left.status === "skipped") {
    if (left.stage !== right.stage) {
      errors.push(`${label} skip stages differ`);
    }
    if (left.reason !== right.reason) {
      errors.push(`${label} skip reasons differ or are contradictory`);
    }
    if (left.observation !== null || right.observation !== null) {
      errors.push(`${label} skipped reports must keep event fields null`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function compareCanonicalFactsAcrossReports(reports, label = "reports") {
  const errors = [];
  if (!Array.isArray(reports) || reports.length === 0) {
    return { valid: false, errors: [`${label} must contain reports`] };
  }
  for (const report of reports) {
    const validation = validateNativeEventsReport(report);
    if (!validation.valid) {
      errors.push(...validation.errors.map(error => `${label}: ${error}`));
    }
  }
  if (reports.some(report => report.status === "failed")) {
    errors.push(`${label} contain a failed report`);
    return { valid: false, errors };
  }
  if (reports.length > 1) {
    for (let index = 1; index < reports.length; index++) {
      const comparison = compareNativeEventsReports(
        reports[0],
        reports[index],
        `${label}[0] vs ${label}[${index}]`,
      );
      errors.push(...comparison.errors);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateNativeEventsSummary(summary, reports) {
  const errors = [];
  if (!exactKeys(summary, SUMMARY_KEYS, "summary", errors)) {
    return { valid: false, errors };
  }
  if (summary.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`summary.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (summary.kind !== SUMMARY_KIND) {
    errors.push(`summary.kind must be ${SUMMARY_KIND}`);
  }
  if (!hasValidDate(summary.generatedAt)) {
    errors.push("summary.generatedAt must be a valid date");
  }
  if (summary.repeatCount !== REQUIRED_RUNS) {
    errors.push(`summary.repeatCount must be ${REQUIRED_RUNS}`);
  }
  validateExactJson(
    summary.reports,
    ["report.json", "repeat-report.json"],
    "summary.reports",
    errors,
  );
  if (summary.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`summary.checksumAlgorithm must be ${CHECKSUM_ALGORITHM}`);
  }
  if (!isNonEmptyString(summary.reason)) {
    errors.push("summary.reason must be non-empty");
  }
  validateClaims(summary.claims, summary.claims, errors);
  if (!Array.isArray(reports) || reports.length !== 2) {
    errors.push("summary must be validated against two reports");
    return { valid: errors.length === 0, errors };
  }
  const [first, second] = reports;
  const combined = compareCanonicalFactsAcrossReports(reports, "summary reports");
  errors.push(...combined.errors);
  if (first.status === "passed" && second.status === "passed") {
    if (summary.status !== "passed") {
      errors.push("summary.status must be passed when both runs passed");
    }
    if (summary.evidenceBoundary !== EVIDENCE_BOUNDARY) {
      errors.push("summary.evidenceBoundary must be the exact pass boundary");
    }
    if (summary.repeatIdentity !== true) {
      errors.push("summary.repeatIdentity must be true for passed repeats");
    }
    const expectedFactsChecksum = factsChecksum(EXPECTED_CANONICAL_FACTS);
    if (summary.checksum !== expectedFactsChecksum) {
      errors.push(
        `summary.checksum must equal the canonical facts checksum ${expectedFactsChecksum}`,
      );
    }
    if (summary.reportChecksum !== first.checksum) {
      errors.push("summary.reportChecksum must match report.json checksum");
    }
    if (summary.repeatChecksum !== second.checksum) {
      errors.push("summary.repeatChecksum must match repeat-report.json checksum");
    }
    validateClaims(summary.claims, REQUIRED_BOUNDARY_FLAGS, errors);
  } else if (first.status === "skipped" && second.status === "skipped") {
    if (summary.status !== "skipped") {
      errors.push("summary.status must be skipped when both runs skipped");
    }
    if (summary.evidenceBoundary !== SKIP_BOUNDARY) {
      errors.push("summary.evidenceBoundary must be the exact skip boundary");
    }
    if (summary.repeatIdentity !== true) {
      errors.push("summary.repeatIdentity must be true for consistent skips");
    }
    if (summary.checksum !== null || summary.reportChecksum !== null || summary.repeatChecksum !== null) {
      errors.push("skipped summary checksums must be null");
    }
    validateClaims(summary.claims, CLEAR_BOUNDARY_FLAGS, errors);
  } else {
    errors.push("summary.status must be failed for mixed or failed reports");
    if (summary.evidenceBoundary !== null) {
      errors.push("failed summary evidenceBoundary must be null");
    }
    if (summary.repeatIdentity !== false) {
      errors.push("failed summary repeatIdentity must be false");
    }
    if (summary.checksum !== null || summary.reportChecksum !== null || summary.repeatChecksum !== null) {
      errors.push("failed summary checksums must be null");
    }
    validateClaims(summary.claims, CLEAR_BOUNDARY_FLAGS, errors);
  }
  return { valid: errors.length === 0, errors };
}

function readJsonFile(path) {
  let text = readFileSync(path, "utf8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  return JSON.parse(text);
}

function parseCli(argv) {
  const parsed = { report: null, repeat: null, compare: null, summary: null };
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    if (!Object.hasOwn(parsed, flag.slice(2))) {
      throw new Error(`unknown option ${flag}`);
    }
    const value = argv[index + 1];
    if (!isNonEmptyString(value)) {
      throw new Error(`${flag} requires a path`);
    }
    parsed[flag.slice(2)] = resolve(value);
    index += 1;
  }
  if (!parsed.report) {
    throw new Error("--report is required");
  }
  return parsed;
}

function cliMain(argv) {
  let options;
  try {
    options = parseCli(argv);
  } catch (error) {
    console.error(`INVALID: ${error.message}`);
    return 2;
  }
  const errors = [];
  const reports = [];
  for (const [label, path] of [
    ["report", options.report],
    ["repeat", options.repeat],
    ["compare", options.compare],
  ]) {
    if (!path) {
      continue;
    }
    let report;
    try {
      report = readJsonFile(path);
    } catch (error) {
      errors.push(`${label} JSON could not be read: ${error.message}`);
      continue;
    }
    const validation = validateNativeEventsReport(report);
    if (!validation.valid) {
      errors.push(
        ...validation.errors.map(error => `${label}: ${error}`),
      );
    }
    reports.push(report);
  }
  if (options.repeat && reports.length >= 2) {
    const comparison = compareNativeEventsReports(reports[0], reports[1], "report/repeat");
    errors.push(...comparison.errors);
  }
  if (options.compare) {
    if (reports.length < 3) {
      errors.push("--compare requires report, repeat, and compare reports");
    } else {
      const all = compareCanonicalFactsAcrossReports(reports, "report/repeat/compare");
      errors.push(...all.errors);
    }
  }
  if (options.summary) {
    try {
      const summary = readJsonFile(options.summary);
      const validation = validateNativeEventsSummary(summary, reports.slice(0, 2));
      errors.push(...validation.errors.map(error => `summary: ${error}`));
    } catch (error) {
      errors.push(`summary JSON could not be read: ${error.message}`);
    }
  }

  if (errors.length > 0) {
    console.error(`INVALID: ${errors.length} validation error(s)`);
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    return 1;
  }

  const report = reports[0];
  if (report.status === "failed") {
    console.error(`FAILED: ${report.reason}`);
    return 1;
  }
  if (report.status === "skipped") {
    console.log(`SKIPPED: ${report.reason}`);
    return 0;
  }
  console.log(
    `VALID_PASS status=passed boundary=${EVIDENCE_BOUNDARY} checksum=${report.checksum}`,
  );
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = cliMain(process.argv.slice(2));
}
