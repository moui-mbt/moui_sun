#!/usr/bin/env node

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { spawn as nodeSpawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  CLEAR_CLAIMS,
  CLIENT_EXECUTABLE_NAME,
  CLIENT_RESULT_KIND,
  EVIDENCE_BOUNDARY,
  EXPECTED_PAYLOADS,
  HOST_EXECUTABLE_NAME,
  HOST_READY_KIND,
  HOST_RESULT_KIND,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  SKIP_BOUNDARY,
  canonicalCallbackJson,
  normalizedReportBytes,
  reportCommandForRun,
} from "./windows-uia-delivery-report-schema.mjs";
import {
  compareDeliveryReports,
  parseCallbackLines,
  validateClientResult,
  validateDeliveryReport,
  validateHostResult,
} from "./validate-windows-uia-delivery-report.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = resolve(scriptDir, "../..");

export const DEFAULT_HOST_BINARY_RELATIVE =
  "artifacts/windows-accessibility-events/build/windows-uia-delivered-events-host.exe";
export const DEFAULT_CLIENT_BINARY_RELATIVE =
  "artifacts/windows-accessibility-events/build/windows-uia-delivered-events-client.exe";
export const DEFAULT_OUT_RELATIVE =
  "artifacts/windows-accessibility-events/probe";
export const DEFAULT_TIMEOUT_MS = 40_000;
export const REQUIRED_RUNS = 2;

const OBSERVATION_BASE = Object.freeze({
  notificationDeliveredObserved: false,
  focusChangedDeliveredObserved: false,
  focusStatePropertyDeliveredObserved: false,
  focusDeliveredObserved: false,
  separateUiaClientProcessObserved: false,
  attachedHiddenHostHwndObserved: false,
  hostWindowHidden: false,
  providerRaisedNotificationObserved: false,
  providerRaisedFocusStateObserved: false,
  osKeyboardFocusObserved: false,
  screenReaderObserved: false,
  inspectorObserved: false,
  physicalDesktopL3Observed: false,
  windowPresented: false,
});

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const delay = milliseconds =>
  new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds));

function canonicalFailureReason(detail) {
  const text = String(detail ?? "").trim();
  if (text.startsWith("FAIL:") && text !== "FAIL:") {
    return text;
  }
  return `FAIL: ${text || "Windows UIA delivered-events probe failed"}`;
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function syntheticEnvironment(platform) {
  return {
    platform,
    hostExecutableName: null,
    clientExecutableName: null,
    hostProcessId: null,
    clientProcessId: null,
    hostHwndHex: null,
    hostHwndDecimal: null,
    providerReturnResultHex: null,
    providerReturnResultDecimal: null,
    hostReadyRead: false,
    distinctExecutablePid: false,
    distinctHostClientExecutables: false,
    hostExitCode: null,
    clientExitCode: null,
    cleanupComplete: false,
  };
}

function runtimeEnvironment(hostResult, clientResult, hostExitCode, clientExitCode) {
  const host = isRecord(hostResult) ? hostResult : {};
  const client = isRecord(clientResult) ? clientResult : {};
  const hostCleanup = isRecord(host.cleanup) ? host.cleanup : {};
  const clientCleanup = isRecord(client.cleanup) ? client.cleanup : {};
  return {
    platform: isNonEmptyString(host.platform) ? host.platform : "windows",
    hostExecutableName:
      typeof host.hostExecutableName === "string"
        ? host.hostExecutableName
        : typeof client.hostExecutableName === "string"
          ? client.hostExecutableName
          : null,
    clientExecutableName:
      typeof client.clientExecutableName === "string"
        ? client.clientExecutableName
        : null,
    hostProcessId: Number.isInteger(host.hostProcessId) && host.hostProcessId > 0
      ? host.hostProcessId
      : null,
    clientProcessId:
      Number.isInteger(client.clientProcessId) && client.clientProcessId > 0
        ? client.clientProcessId
        : null,
    hostHwndHex: typeof host.hostHwndHex === "string" ? host.hostHwndHex : null,
    hostHwndDecimal:
      typeof host.hostHwndDecimal === "string" ? host.hostHwndDecimal : null,
    providerReturnResultHex:
      typeof host.providerReturnResultHex === "string"
        ? host.providerReturnResultHex
        : null,
    providerReturnResultDecimal:
      typeof host.providerReturnResultDecimal === "string"
        ? host.providerReturnResultDecimal
        : null,
    hostReadyRead: client.hostReadyRead === true,
    distinctExecutablePid:
      client.distinctExecutablePid === true ||
      (Number.isInteger(client.clientProcessId) &&
        client.clientProcessId > 0 &&
        Number.isInteger(client.hostProcessId) &&
        client.hostProcessId > 0 &&
        client.clientProcessId !== client.hostProcessId),
    distinctHostClientExecutables: client.distinctHostClientExecutables === true,
    hostExitCode: Number.isInteger(hostExitCode) ? hostExitCode : null,
    clientExitCode: Number.isInteger(clientExitCode) ? clientExitCode : null,
    cleanupComplete:
      hostCleanup.cleanupComplete === true &&
      clientCleanup.cleanupComplete === true,
  };
}

function reportEnvelope({
  status,
  runId,
  stage,
  reason,
  generatedAt,
  command,
  environment,
  attachment = null,
  registration = null,
  actions = null,
  cleanup = null,
  deliveredEvents = null,
  callbacks = null,
  observation = OBSERVATION_BASE,
  normalizedStable = true,
  claims = CLEAR_CLAIMS,
}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status,
    evidenceBoundary:
      status === "passed" ? EVIDENCE_BOUNDARY : SKIP_BOUNDARY,
    skipBoundary: SKIP_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    command,
    environment,
    attachment,
    registration,
    actions,
    cleanup,
    deliveredEvents,
    callbacks,
    expectedPayloads: structuredClone(EXPECTED_PAYLOADS),
    observation: { ...observation },
    repeat: {
      attemptedRuns: REQUIRED_RUNS,
      normalizedStable: normalizedStable === true,
    },
    claims: { ...claims },
  };
}

export function buildEnvironmentSkipReport({
  platform,
  reason,
  stage = "environment",
  runId,
  generatedAt,
}) {
  return reportEnvelope({
    status: "skipped",
    runId,
    stage,
    reason,
    generatedAt,
    command: reportCommandForRun(runId),
    environment: syntheticEnvironment(platform),
  });
}

function failedReport({
  reason,
  stage,
  runId,
  generatedAt,
  command,
  environment,
  attachment = null,
  registration = null,
  actions = null,
  cleanup = null,
  deliveredEvents = null,
  callbacks = null,
  normalizedStable = false,
}) {
  return reportEnvelope({
    status: "failed",
    runId,
    stage: isNonEmptyString(stage) ? stage : "delivery-evidence",
    reason: canonicalFailureReason(reason),
    generatedAt,
    command,
    environment,
    attachment,
    registration,
    actions,
    cleanup,
    deliveredEvents,
    callbacks,
    observation: OBSERVATION_BASE,
    normalizedStable,
    claims: CLEAR_CLAIMS,
  });
}

function buildAttachment(hostResult, clientResult) {
  const host = isRecord(hostResult) ? hostResult : {};
  const client = isRecord(clientResult) ? clientResult : {};
  return {
    api: client.attachmentApi,
    elementFromHandleHr: client.elementFromHandleHr,
    elementReturned: client.elementReturned,
    hostWindowCreated: host.windowCreated,
    hostWindowShown: host.windowShown,
    hostWindowVisible: host.windowVisible,
    hostWindowPresented: host.windowPresented,
    wmGetObjectObserved: host.wmGetObjectObserved,
    providerReturnResultHex: host.providerReturnResultHex,
    providerReturnResultDecimal: host.providerReturnResultDecimal,
    providerBoundary: host.providerBoundary,
    autoSetFocus: {
      queryHr: client.autoSetFocusQueryHr,
      beforeHr: client.autoSetFocusBeforeHr,
      beforeEnabled: client.autoSetFocusBeforeEnabled,
      disableHr: client.autoSetFocusDisableHr,
      afterHr: client.autoSetFocusAfterHr,
      afterEnabled: client.autoSetFocusAfterEnabled,
    },
    explicitSetFocusCalled: client.explicitSetFocusCalled,
  };
}

function buildRegistration(hostResult, clientResult) {
  const host = isRecord(hostResult) ? hostResult : {};
  const client = isRecord(clientResult) ? clientResult : {};
  const actions = isRecord(host.actions) ? host.actions : {};
  const registration = isRecord(client.registration) ? client.registration : {};
  const markerContent = client.registrationMarkerContent;
  return {
    notificationHandler: registration.notificationHandler,
    focusChangedHandler: registration.focusChangedHandler,
    focusStatePropertyHandler: registration.focusStatePropertyHandler,
    notificationUnavailableReason: client.notificationUnavailableReason,
    focusUnavailableReason: client.focusUnavailableReason,
    markerWritten: client.registrationMarkerWritten,
    markerContent,
    handlerRegistrationBeforeHostActions:
      actions.hostActionsAfterRegistration === true &&
      (markerContent === "REGISTERED" || markerContent === "REGISTERED_PARTIAL"),
  };
}

function buildCallbacks(parsedCallbacks, clientResult) {
  const client = isRecord(clientResult) ? clientResult : {};
  const notification = parsedCallbacks.filter(
    callback => callback.channel === "notification",
  );
  const focusChanged = parsedCallbacks.filter(
    callback => callback.channel === "focusChanged",
  );
  const focusStateProperty = parsedCallbacks.filter(
    callback => callback.channel === "focusStateProperty",
  );
  const counts = {
    notification: notification.length,
    focusChanged: focusChanged.length,
    focusStateProperty: focusStateProperty.length,
  };
  return {
    notification,
    focusChanged,
    focusStateProperty,
    unrelatedFocusChangedCallbacks: Array.isArray(
      client.unrelatedFocusChangedCallbacks,
    )
      ? client.unrelatedFocusChangedCallbacks.map(callback => ({
          ...callback,
        }))
      : [],
    callbackCounts: counts,
    callbackWrites: { ...counts },
    callbackErrors: Array.isArray(client.callbackErrors)
      ? [...client.callbackErrors]
      : [],
  };
}

function buildDeliveredEvents(callbacks, clientResult, clientStatus) {
  const client = isRecord(clientResult) ? clientResult : {};
  const registration = isRecord(client.registration) ? client.registration : {};
  const notificationHandler = isRecord(registration.notificationHandler)
    ? registration.notificationHandler
    : {};
  const focusChangedHandler = isRecord(registration.focusChangedHandler)
    ? registration.focusChangedHandler
    : {};
  const focusStateHandler = isRecord(registration.focusStatePropertyHandler)
    ? registration.focusStatePropertyHandler
    : {};
  const notificationDelivered =
    notificationHandler.registered === true &&
    callbacks.notification.length === 1;
  const focusChangedDelivered =
    focusChangedHandler.registered === true &&
    callbacks.focusChanged.length === 1;
  const focusStateDelivered =
    focusStateHandler.registered === true &&
    callbacks.focusStateProperty.length === 1;
  const focusUnavailable = client.focusUnavailableReason !== null;
  const focusDelivered =
    !focusUnavailable && (focusChangedDelivered || focusStateDelivered);
  const deliveredNotification =
    clientStatus === "passed" || clientStatus === "partial"
      ? notificationDelivered
      : false;
  const deliveredFocus =
    clientStatus === "passed" || clientStatus === "partial"
      ? focusDelivered
      : false;
  return {
    notification: {
      delivered: deliveredNotification,
      count: callbacks.notification.length,
      writes: callbacks.notification.length,
      callbacks: callbacks.notification,
      callbackErrors: callbacks.callbackErrors,
    },
    focus: {
      delivered: deliveredFocus,
      focusChanged: {
        delivered: focusChangedDelivered,
        count: callbacks.focusChanged.length,
        writes: callbacks.focusChanged.length,
        callbacks: callbacks.focusChanged,
      },
      focusStateProperty: {
        delivered: focusStateDelivered,
        count: callbacks.focusStateProperty.length,
        writes: callbacks.focusStateProperty.length,
        callbacks: callbacks.focusStateProperty,
      },
      unavailableReason: client.focusUnavailableReason,
    },
  };
}

function buildObservation(hostResult, clientResult, callbacks, delivered) {
  const host = isRecord(hostResult) ? hostResult : {};
  const client = isRecord(clientResult) ? clientResult : {};
  const hiddenWindow =
    host.windowCreated === true &&
    host.windowShown === false &&
    host.windowVisible === false &&
    host.windowPresented === false;
  const attached =
    hiddenWindow &&
    host.wmGetObjectObserved === true &&
    host.providerReturnResultDecimal !== "0" &&
    host.providerReturnResultHex !== "0x0000000000000000" &&
    client.elementFromHandleHr === "S_OK" &&
    client.elementReturned === true;
  const separateProcess =
    client.hostReadyRead === true &&
    client.distinctExecutablePid === true &&
    client.distinctHostClientExecutables === true;
  return {
    notificationDeliveredObserved: delivered.notification.delivered === true,
    focusChangedDeliveredObserved:
      delivered.focus.focusChanged.delivered === true,
    focusStatePropertyDeliveredObserved:
      delivered.focus.focusStateProperty.delivered === true,
    focusDeliveredObserved: delivered.focus.delivered === true,
    separateUiaClientProcessObserved: separateProcess,
    attachedHiddenHostHwndObserved: attached,
    hostWindowHidden: hiddenWindow,
    providerRaisedNotificationObserved:
      delivered.notification.delivered === true,
    providerRaisedFocusStateObserved:
      delivered.focus.focusStateProperty.delivered === true,
    osKeyboardFocusObserved: false,
    screenReaderObserved: false,
    inspectorObserved: false,
    physicalDesktopL3Observed: false,
    windowPresented: false,
  };
}

function passedClaims(observation) {
  return {
    ...CLEAR_CLAIMS,
    notificationDeliveredObserved: true,
    focusDeliveredObserved: true,
    separateUiaClientObserved: true,
    attachedHiddenHostHwndObserved: true,
    providerRaisedNotificationObserved: true,
    providerRaisedFocusStateObserved:
      observation.providerRaisedFocusStateObserved === true,
  };
}

function collectCrossCheckErrors({
  hostResult,
  clientResult,
  expectedRunId,
  callbackCounts,
  callbackErrors,
  hostExitCode,
  clientExitCode,
  runtimeSkip,
}) {
  const errors = [];
  const add = message => errors.push(message);
  if (!isRecord(hostResult)) {
    add("host result is not an object");
  }
  if (!isRecord(clientResult)) {
    add("client result is not an object");
  }
  if (errors.length > 0) {
    return errors;
  }
  if (hostResult.kind !== HOST_RESULT_KIND) {
    add("host result kind does not match the host executable contract");
  }
  if (clientResult.kind !== CLIENT_RESULT_KIND) {
    add("client result kind does not match the separate client contract");
  }
  if (hostResult.runId !== clientResult.runId ||
      hostResult.runId !== expectedRunId) {
    add("host/client run IDs do not match the invocation run ID");
  }
  if (clientResult.hostReadyRead !== true) {
    add("separate client did not record the host-ready handoff");
  }
  if (hostResult.hostProcessId !== clientResult.hostProcessId) {
    add("separate client host PID does not match the host result PID");
  }
  if (hostResult.hostExecutableName !== clientResult.hostExecutableName) {
    add("host executable identity does not match across host and client results");
  }
  if (hostResult.hostHwndHex !== clientResult.hostHwndHex ||
      hostResult.hostHwndDecimal !== clientResult.hostHwndDecimal) {
    add("host HWND identity does not match across host and client results");
  }
  if (hostResult.windowCreated !== true ||
      hostResult.windowShown !== false ||
      hostResult.windowVisible !== false ||
      hostResult.windowPresented !== false) {
    add("host window was not a hidden off-screen host HWND");
  }
  if (!Array.isArray(clientResult.callbackErrors) ||
      clientResult.callbackErrors.length !== 0 ||
      callbackErrors.length !== 0) {
    add("callback errors were recorded by the separate client");
  }
  if (!Array.isArray(clientResult.unrelatedFocusChangedCallbacks)) {
    add("client unrelated focus callback diagnostics are missing");
  }
  for (const channel of ["notification", "focusChanged", "focusStateProperty"]) {
    if (clientResult.callbackCounts?.[channel] !== callbackCounts[channel] ||
        clientResult.callbackWrites?.[channel] !== callbackCounts[channel]) {
      add(`client ${channel} callback count/writes do not match parsed JSONL`);
    }
  }
  if (!Number.isInteger(hostExitCode) || hostExitCode !== 0) {
    add("host process did not exit zero");
  }
  if (!Number.isInteger(clientExitCode) || clientExitCode !== 0) {
    add("separate client process did not exit zero");
  }
  if (clientResult.registrationMarkerContent !==
      hostResult.actions?.registrationMarkerContent) {
    add("host and client registration marker content does not match");
  }
  if (runtimeSkip) {
    if (callbackCounts.notification !== 0 ||
        callbackCounts.focusChanged !== 0 ||
        callbackCounts.focusStateProperty !== 0) {
      add("runtime SKIP must not contain callback lines");
    }
    if (!clientResult.registrationMarkerContent?.startsWith(
      "NOT_REGISTERED: SKIP:",
    )) {
      add("runtime SKIP must retain the explicit non-registration marker");
    }
    return errors;
  }
  if (hostResult.actions?.registrationMarkerObserved !== true ||
      hostResult.actions?.hostActionsAfterRegistration !== true) {
    add("host actions were not proven to follow client handler registration");
  }
  if (clientResult.actionMarkerObserved !== true ||
      clientResult.actionMarkerContent !== "ACTIONS_DONE") {
    add("separate client did not observe the ACTIONS_DONE host marker");
  }
  if (hostResult.wmGetObjectObserved !== true ||
      hostResult.providerReturnResultHex === "0x0000000000000000" ||
      hostResult.providerReturnResultDecimal === "0") {
    add("WM_GETOBJECT(UiaRootObjectId) did not return a nonzero provider key");
  }
  if (clientResult.elementFromHandleHr !== "S_OK" ||
      clientResult.elementReturned !== true) {
    add("separate client did not attach with ElementFromHandle");
  }
  return errors;
}

export function buildDeliveryReport({
  hostResult,
  clientResult,
  callbacksContent,
  runId,
  generatedAt,
  command,
  hostExitCode,
  clientExitCode,
}) {
  const environment = runtimeEnvironment(
    hostResult,
    clientResult,
    hostExitCode,
    clientExitCode,
  );
  const errors = [];
  const hostValidation = validateHostResult(hostResult);
  errors.push(...hostValidation.errors.map(error => `hostResult: ${error}`));
  const clientValidation = validateClientResult(clientResult);
  errors.push(...clientValidation.errors.map(error => `clientResult: ${error}`));
  const parsed = parseCallbackLines(callbacksContent);
  errors.push(...parsed.errors.map(error => `callbacks: ${error}`));
  const parsedByChannel = { notification: [], focusChanged: [], focusStateProperty: [] };
  for (const callback of parsed.callbacks) {
    parsedByChannel[callback.channel].push(callback);
  }
  const callbackCounts = {
    notification: parsedByChannel.notification.length,
    focusChanged: parsedByChannel.focusChanged.length,
    focusStateProperty: parsedByChannel.focusStateProperty.length,
  };
  if (!isRecord(hostResult) || !isRecord(clientResult)) {
    errors.push("host/client results must be JSON objects");
  } else {
    const runtimeSkip =
      hostResult.hostStatus === "skipped" &&
      clientResult.clientStatus === "skipped";
    errors.push(...collectCrossCheckErrors({
      hostResult,
      clientResult,
      expectedRunId: runId,
      callbackCounts,
      callbackErrors: parsed.errors,
      hostExitCode,
      clientExitCode,
      runtimeSkip,
    }));
  }
  if (errors.length > 0) {
    const failed = failedReport({
      reason: `FAIL: delivered-events probe failed closed: ${errors.join("; ")}`,
      stage: "probe-observations",
      runId,
      generatedAt,
      command,
      environment,
      attachment: buildAttachment(hostResult, clientResult),
      registration: buildRegistration(hostResult, clientResult),
      actions: isRecord(hostResult) ? hostResult.actions : null,
      cleanup:
        isRecord(hostResult) && isRecord(clientResult)
          ? { host: hostResult.cleanup, client: clientResult.cleanup }
          : null,
      callbacks: buildCallbacks(parsed.callbacks, clientResult),
    });
    return { report: failed, errors, valid: false };
  }

  const hostStatus = hostResult.hostStatus;
  const clientStatus = clientResult.clientStatus;
  if (hostStatus === "skipped" && clientStatus === "skipped") {
    const skipped = reportEnvelope({
      status: "skipped",
      runId,
      stage: clientResult.stage ?? "runtime-skip",
      reason: clientResult.reason,
      generatedAt,
      command,
      environment,
      attachment: buildAttachment(hostResult, clientResult),
      registration: buildRegistration(hostResult, clientResult),
      actions: hostResult.actions,
      cleanup: { host: hostResult.cleanup, client: clientResult.cleanup },
    });
    const validation = validateDeliveryReport(skipped);
    if (!validation.valid) {
      errors.push(...validation.errors.map(error => `report: ${error}`));
      return {
        report: failedReport({
          reason: `FAIL: runtime SKIP report failed schema validation: ${validation.errors.join("; ")}`,
          stage: "validation",
          runId,
          generatedAt,
          command,
          environment,
          attachment: buildAttachment(hostResult, clientResult),
          registration: buildRegistration(hostResult, clientResult),
          actions: hostResult.actions,
          cleanup: { host: hostResult.cleanup, client: clientResult.cleanup },
        }),
        errors,
        valid: false,
      };
    }
    return { report: skipped, errors: [], valid: true };
  }

  const observedCallbacks = buildCallbacks(parsed.callbacks, clientResult);
  const candidateStatus =
    hostStatus === "completed" && clientStatus === "passed"
      ? "passed"
      : hostStatus === "completed" && clientStatus === "partial"
        ? "partial"
        : "failed";
  if (candidateStatus === "failed") {
    return {
      report: failedReport({
        reason: `FAIL: host/client statuses do not prove delivered evidence (host=${hostStatus}, client=${clientStatus})`,
        stage: "status",
        runId,
        generatedAt,
        command,
        environment,
        attachment: buildAttachment(hostResult, clientResult),
        registration: buildRegistration(hostResult, clientResult),
        actions: hostResult.actions,
        cleanup: { host: hostResult.cleanup, client: clientResult.cleanup },
        deliveredEvents: buildDeliveredEvents(
          observedCallbacks,
          clientResult,
          clientStatus,
        ),
        callbacks: observedCallbacks,
      }),
      errors: ["host/client statuses do not prove delivered evidence"],
      valid: false,
    };
  }

  const delivered = buildDeliveredEvents(
    observedCallbacks,
    clientResult,
    candidateStatus,
  );
  if (candidateStatus === "passed") {
    if (observedCallbacks.notification.length !== 1 ||
        observedCallbacks.focusChanged.length > 1 ||
        observedCallbacks.focusStateProperty.length > 1 ||
        observedCallbacks.focusChanged.length +
          observedCallbacks.focusStateProperty.length < 1) {
      errors.push("passed candidate lacks one notification and at least one non-duplicate focus callback");
    }
  } else if (candidateStatus === "partial") {
    const notificationObserved = observedCallbacks.notification.length === 1;
    const focusObserved =
      observedCallbacks.focusChanged.length === 1 ||
      observedCallbacks.focusStateProperty.length === 1;
    if (notificationObserved === focusObserved ||
        observedCallbacks.notification.length > 1 ||
        observedCallbacks.focusChanged.length > 1 ||
        observedCallbacks.focusStateProperty.length > 1) {
      errors.push("partial candidate must deliver exactly one channel with no duplicates");
    }
  } else {
    errors.push("candidate status is not passed or partial");
  }
  const observation = buildObservation(
    hostResult,
    clientResult,
    observedCallbacks,
    delivered,
  );
  if (errors.length > 0) {
    return {
      report: failedReport({
        reason: `FAIL: callback channel evidence contradicted the client status: ${errors.join("; ")}`,
        stage: "callback-evidence",
        runId,
        generatedAt,
        command,
        environment,
        attachment: buildAttachment(hostResult, clientResult),
        registration: buildRegistration(hostResult, clientResult),
        actions: hostResult.actions,
        cleanup: { host: hostResult.cleanup, client: clientResult.cleanup },
        deliveredEvents: delivered,
        callbacks: observedCallbacks,
      }),
      errors,
      valid: false,
    };
  }
  const candidate = reportEnvelope({
    status: candidateStatus,
    runId,
    stage: candidateStatus === "passed" ? null : clientResult.stage,
    reason:
      candidateStatus === "passed"
        ? "PASSED: separate UIA client observed Sun adapter notification (event 20035) and focus/focus-state callback(s) on the attached hidden host HWND; not OS keyboard focus, screen-reader delivery, inspector observation, physical desktop L3, or accessibility parity"
        : clientResult.reason,
    generatedAt,
    command,
    environment,
    attachment: buildAttachment(hostResult, clientResult),
    registration: buildRegistration(hostResult, clientResult),
    actions: hostResult.actions,
    cleanup: { host: hostResult.cleanup, client: clientResult.cleanup },
    deliveredEvents: delivered,
    callbacks: observedCallbacks,
    observation,
    normalizedStable: true,
    claims: candidateStatus === "passed" ? passedClaims(observation) : CLEAR_CLAIMS,
  });
  const validation = validateDeliveryReport(candidate);
  if (!validation.valid) {
    errors.push(...validation.errors.map(error => `report: ${error}`));
    const failed = failedReport({
      reason: `FAIL: assembled delivery report contradicted the schema: ${validation.errors.join("; ")}`,
      stage: "validation",
      runId,
      generatedAt,
      command,
      environment,
      attachment: buildAttachment(hostResult, clientResult),
      registration: buildRegistration(hostResult, clientResult),
      actions: hostResult.actions,
      cleanup: { host: hostResult.cleanup, client: clientResult.cleanup },
      deliveredEvents: delivered,
      callbacks: observedCallbacks,
    });
    return {
      report: failed,
      errors,
      valid: false,
    };
  }
  return { report: candidate, errors: [], valid: true };
}

function launchChild(spawnChild, command, args, cwd, timeoutMs) {
  let child;
  try {
    child = spawnChild(command, args, {
      cwd,
      timeout: timeoutMs,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    return {
      child: null,
      state: {
        done: true,
        pid: null,
        stdout: "",
        stderr: "",
        exitInfo: {
          status: null,
          signal: null,
          error,
          timedOut: false,
        },
        completion: Promise.resolve({
          status: null,
          signal: null,
          error,
          timedOut: false,
        }),
      },
    };
  }
  const state = {
    done: false,
    pid: Number.isInteger(child.pid) ? child.pid : null,
    stdout: "",
    stderr: "",
    exitInfo: null,
    completion: null,
  };
  state.completion = new Promise(resolveCompletion => {
    let settled = false;
    let timer = null;
    const finish = info => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      state.done = true;
      state.exitInfo = info;
      resolveCompletion(info);
    };
    if (child.stdout) {
      child.stdout.on("data", chunk => {
        state.stdout += chunk.toString("utf8");
      });
    }
    if (child.stderr) {
      child.stderr.on("data", chunk => {
        state.stderr += chunk.toString("utf8");
      });
    }
    child.on("error", error => {
      finish({ status: null, signal: null, error, timedOut: false });
    });
    child.on("exit", (status, signal) => {
      finish({ status, signal, error: null, timedOut: false });
    });
    timer = setTimeout(() => {
      const timedOut = true;
      if (typeof child.kill === "function") {
        try {
          child.kill();
        } catch {
          // The timeout remains authoritative even if the kill call fails.
        }
      }
      finish({ status: null, signal: null, error: null, timedOut });
    }, timeoutMs);
  });
  return { child, state };
}

async function waitForPath(path, timeoutMs, childState) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (existsSync(path)) {
      return true;
    }
    if (childState?.done === true) {
      await delay(25);
      return existsSync(path);
    }
    await delay(25);
  }
  return existsSync(path);
}

function readOptionalText(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function parseJsonFile(path) {
  const content = readOptionalText(path);
  if (content === null) {
    return { value: null, error: `${path} is missing` };
  }
  try {
    return { value: JSON.parse(content), error: null };
  } catch (error) {
    return {
      value: null,
      error: `${path} is malformed JSON: ${error.message}`,
    };
  }
}

function processFailureReport({
  runId,
  generatedAt,
  command,
  stage,
  reason,
  hostState,
  clientState,
  hostResult,
  clientResult,
}) {
  const environment = runtimeEnvironment(
    hostResult,
    clientResult,
    hostState?.exitInfo?.status ?? null,
    clientState?.exitInfo?.status ?? null,
  );
  if (environment.hostProcessId === null && hostState?.pid) {
    environment.hostProcessId = hostState.pid;
  }
  if (environment.clientProcessId === null && clientState?.pid) {
    environment.clientProcessId = clientState.pid;
  }
  return failedReport({
    reason,
    stage,
    runId,
    generatedAt,
    command,
    environment,
    attachment:
      isRecord(hostResult) || isRecord(clientResult)
        ? buildAttachment(hostResult, clientResult)
        : null,
    registration:
      isRecord(hostResult) || isRecord(clientResult)
        ? buildRegistration(hostResult, clientResult)
        : null,
    actions: isRecord(hostResult) ? hostResult.actions : null,
    cleanup:
      isRecord(hostResult) && isRecord(clientResult)
        ? { host: hostResult.cleanup, client: clientResult.cleanup }
        : null,
  });
}

async function runOneRuntimeSession({
  outDir,
  runId,
  generatedAt,
  command,
  hostBinary,
  clientBinary,
  timeoutMs,
  spawnChild,
}) {
  const ipcDir = join(outDir, "ipc", runId.replaceAll(/[^A-Za-z0-9._-]/g, "_"));
  rmSync(ipcDir, { recursive: true, force: true });
  mkdirSync(ipcDir, { recursive: true });
  const paths = {
    hostReady: join(ipcDir, "host-ready.json"),
    registration: join(ipcDir, "client-registration.marker"),
    actions: join(ipcDir, "host-actions.marker"),
    clientResult: join(ipcDir, "client-result.json"),
    hostResult: join(ipcDir, "host-result.json"),
    callbacks: join(ipcDir, "client-callbacks.jsonl"),
    hostLog: join(outDir, `${runId}.host.log`),
    clientLog: join(outDir, `${runId}.client.log`),
  };
  const commonArgs = [
    "--run-id", runId,
    "--timeout-ms", String(timeoutMs),
  ];
  const hostLaunch = launchChild(
    spawnChild,
    hostBinary,
    [
      ...commonArgs,
      "--ipc-dir", ipcDir,
      "--host-ready", paths.hostReady,
      "--client-registered", paths.registration,
      "--actions-done", paths.actions,
      "--client-result", paths.clientResult,
      "--host-result", paths.hostResult,
    ],
    outDir,
    timeoutMs,
  );
  const hostReadyObserved = await waitForPath(
    paths.hostReady,
    timeoutMs,
    hostLaunch.state,
  );
  let clientLaunch = null;
  if (!hostReadyObserved) {
    const exit = await hostLaunch.state.completion;
    writeFileSync(
      paths.hostLog,
      `exit=${JSON.stringify(exit)}\nstdout:\n${hostLaunch.state.stdout}\nstderr:\n${hostLaunch.state.stderr}\n`,
    );
    return {
      report: processFailureReport({
        runId,
        generatedAt,
        command,
        stage: "host-ready",
        reason: `FAIL: host did not produce a valid host-ready handoff within ${timeoutMs}ms`,
        hostState: hostLaunch.state,
        clientState: null,
        hostResult: null,
        clientResult: null,
      }),
      errors: ["host-ready handoff timed out or failed"],
      logs: [
        `${runId}.host.log`,
        `${runId}.client.log`,
      ],
    };
  }
  clientLaunch = launchChild(
    spawnChild,
    clientBinary,
    [
      ...commonArgs,
      "--host-ready", paths.hostReady,
      "--client-registered", paths.registration,
      "--actions-done", paths.actions,
      "--client-result", paths.clientResult,
      "--callbacks", paths.callbacks,
    ],
    outDir,
    timeoutMs,
  );
  const registrationObserved = await waitForPath(
    paths.registration,
    timeoutMs,
    clientLaunch.state,
  );
  const hostExit = await hostLaunch.state.completion;
  const clientExit = await clientLaunch.state.completion;
  writeFileSync(
    paths.hostLog,
    `runId=${runId}\nexit=${JSON.stringify(hostExit)}\nstdout:\n${hostLaunch.state.stdout}\nstderr:\n${hostLaunch.state.stderr}\n`,
  );
  writeFileSync(
    paths.clientLog,
    `runId=${runId}\nexit=${JSON.stringify(clientExit)}\nstdout:\n${clientLaunch.state.stdout}\nstderr:\n${clientLaunch.state.stderr}\n`,
  );
  const logs = [`${runId}.host.log`, `${runId}.client.log`];
  if (!registrationObserved) {
    return {
      report: processFailureReport({
        runId,
        generatedAt,
        command,
        stage: "client-registration",
        reason: `FAIL: separate client did not write a handler-registration marker within ${timeoutMs}ms`,
        hostState: hostLaunch.state,
        clientState: clientLaunch.state,
        hostResult: parseJsonFile(paths.hostResult).value,
        clientResult: parseJsonFile(paths.clientResult).value,
      }),
      errors: ["client handler registration confirmation was not observed"],
      logs,
    };
  }
  for (const [label, exit] of [["host", hostExit], ["client", clientExit]]) {
    if (exit.timedOut || exit.error || exit.status !== 0) {
      return {
        report: processFailureReport({
          runId,
          generatedAt,
          command,
          stage: `${label}-process`,
          reason: exit.timedOut
            ? `FAIL: ${label} process timed out after ${timeoutMs}ms`
            : exit.error
              ? `FAIL: ${label} process launch/execution error: ${exit.error.message ?? exit.error.code ?? String(exit.error)}`
              : `FAIL: ${label} process exited nonzero (exit=${exit.status}, signal=${exit.signal ?? "none"})`,
          hostState: hostLaunch.state,
          clientState: clientLaunch.state,
          hostResult: parseJsonFile(paths.hostResult).value,
          clientResult: parseJsonFile(paths.clientResult).value,
        }),
        errors: [`${label} process did not exit cleanly`],
        logs,
      };
    }
  }
  const hostParsed = parseJsonFile(paths.hostResult);
  if (hostParsed.error) {
    return {
      report: processFailureReport({
        runId,
        generatedAt,
        command,
        stage: "host-result",
        reason: `FAIL: ${hostParsed.error}`,
        hostState: hostLaunch.state,
        clientState: clientLaunch.state,
        hostResult: null,
        clientResult: parseJsonFile(paths.clientResult).value,
      }),
      errors: [hostParsed.error],
      logs,
    };
  }
  const clientParsed = parseJsonFile(paths.clientResult);
  if (clientParsed.error) {
    return {
      report: processFailureReport({
        runId,
        generatedAt,
        command,
        stage: "client-result",
        reason: `FAIL: ${clientParsed.error}`,
        hostState: hostLaunch.state,
        clientState: clientLaunch.state,
        hostResult: hostParsed.value,
        clientResult: null,
      }),
      errors: [clientParsed.error],
      logs,
    };
  }
  const callbackContent = readOptionalText(paths.callbacks) ?? "";
  const assembled = buildDeliveryReport({
    hostResult: hostParsed.value,
    clientResult: clientParsed.value,
    callbacksContent: callbackContent,
    runId,
    generatedAt,
    command,
    hostExitCode: hostExit.status,
    clientExitCode: clientExit.status,
  });
  return {
    report: assembled.report,
    errors: assembled.errors,
    logs,
  };
}

function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function normalizeOutDir(outDir, repoRoot) {
  const resolved = resolve(outDir);
  rmSync(join(resolved, "report.json"), { force: true });
  rmSync(join(resolved, "repeat-report.json"), { force: true });
  rmSync(join(resolved, "summary.json"), { force: true });
  rmSync(join(resolved, "ipc"), { recursive: true, force: true });
  mkdirSync(resolved, { recursive: true });
  return resolved;
}

export async function runWindowsDeliveryProbe({
  outDir,
  repoRoot = defaultRepoRoot,
  hostBinary = resolve(repoRoot, DEFAULT_HOST_BINARY_RELATIVE),
  clientBinary = resolve(repoRoot, DEFAULT_CLIENT_BINARY_RELATIVE),
  baseRunId = "run",
  runs = REQUIRED_RUNS,
  hostPlatform = process.platform === "win32" ? "windows" : process.platform,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  now = () => new Date().toISOString(),
  spawnChild = nodeSpawn,
}) {
  if (runs !== REQUIRED_RUNS) {
    throw new Error(`the delivery probe requires exactly ${REQUIRED_RUNS} runs`);
  }
  const resolvedOut = normalizeOutDir(outDir, repoRoot);
  const resolvedHost = resolve(hostBinary);
  const resolvedClient = resolve(clientBinary);
  const command = reportCommandForRun(baseRunId);
  const syntheticReason =
    hostPlatform !== "windows"
      ? `SKIP: Windows UIA separate-client delivered notification/focus observation requires Windows; current host is ${hostPlatform}`
      : !existsSync(resolvedHost) || !existsSync(resolvedClient)
        ? "SKIP: Windows UIA delivered-events host/client executables are unavailable; the Windows build route did not produce them"
        : null;
  if (syntheticReason !== null) {
    const reports = [];
    const reportPaths = [];
    for (let index = 1; index <= runs; index += 1) {
      const runId = `${baseRunId}-run-${index}`;
      const report = buildEnvironmentSkipReport({
        platform: hostPlatform,
        reason: syntheticReason,
        stage: hostPlatform !== "windows" ? "platform" : "environment",
        runId,
        generatedAt: now(),
      });
      const validation = validateDeliveryReport(report);
      if (!validation.valid) {
        throw new Error(
          `environment SKIP report failed validator: ${validation.errors.join("; ")}`,
        );
      }
      reports.push(report);
      reportPaths.push(join(resolvedOut, index === 1 ? "report.json" : "repeat-report.json"));
      writeJson(reportPaths[reportPaths.length - 1], report);
    }
    const comparison = compareDeliveryReports(reports[0], reports[1]);
    if (!comparison.valid) {
      throw new Error(`environment SKIP repeat is not stable: ${comparison.errors.join("; ")}`);
    }
    const normalizedBytes = normalizedReportBytes(reports[0]);
    const summary = {
      schemaVersion: 1,
      kind: "moui-sun-accessibility-windows-uia-delivered-events-probe-summary",
      status: "skipped",
      exitCode: 0,
      baseRunId,
      runs,
      report: "report.json",
      repeatReport: "repeat-report.json",
      repeatStable: true,
      normalizedStable: true,
      normalizedSha256: sha256(normalizedBytes),
      normalizedBytesLength: Buffer.byteLength(normalizedBytes, "utf8"),
      evidenceBoundary: SKIP_BOUNDARY,
      reason: syntheticReason,
      statuses: reports.map(report => report.status),
      reasons: reports.map(report => report.reason),
      runIds: reports.map(report => report.runId),
      logs: [],
      validationErrors: [],
      pairValidationErrors: comparison.errors,
    };
    writeJson(join(resolvedOut, "summary.json"), summary);
    return {
      status: "skipped",
      exitCode: 0,
      reports,
      reportPaths,
      logs: [],
      summary,
    };
  }

  const sessionResults = [];
  for (let index = 1; index <= runs; index += 1) {
    const runId = `${baseRunId}-run-${index}`;
    sessionResults.push(await runOneRuntimeSession({
      outDir: resolvedOut,
      runId,
      generatedAt: now(),
      command,
      hostBinary: resolvedHost,
      clientBinary: resolvedClient,
      timeoutMs,
      spawnChild,
    }));
  }
  let reports = sessionResults.map(result => result.report);
  let comparison = compareDeliveryReports(reports[0], reports[1]);
  let freshRunDrift = false;
  if (!comparison.valid && reports[0].status !== "failed" &&
      reports[1].status !== "failed") {
    freshRunDrift = true;
    const failedReports = reports.map((report, index) => failedReport({
      reason: `FAIL: normalized delivery report drifted between fresh runs; ${comparison.errors.join("; ")}`,
      stage: "repeat-drift",
      runId: report.runId,
      generatedAt: report.generatedAt,
      command,
      environment: report.environment,
      normalizedStable: false,
    }));
    reports = failedReports;
    comparison = compareDeliveryReports(reports[0], reports[1]);
  }
  const reportPaths = [
    join(resolvedOut, "report.json"),
    join(resolvedOut, "repeat-report.json"),
  ];
  reports.forEach((report, index) => writeJson(reportPaths[index], report));
  const pairValid =
    comparison.valid &&
    reports.every(report => validateDeliveryReport(report).valid);
  const acceptedStatus = reports[0].status;
  const exitCode = pairValid && acceptedStatus !== "failed" ? 0 : 1;
  const normalizedBytes =
    pairValid && !freshRunDrift ? normalizedReportBytes(reports[0]) : null;
  const summary = {
    schemaVersion: 1,
    kind: "moui-sun-accessibility-windows-uia-delivered-events-probe-summary",
    status: pairValid && acceptedStatus !== "failed" ? acceptedStatus : "failed",
    exitCode,
    baseRunId,
    runs,
    report: "report.json",
    repeatReport: "repeat-report.json",
    repeatStable: comparison.valid,
    normalizedStable: !freshRunDrift && comparison.valid,
    normalizedSha256: normalizedBytes === null ? null : sha256(normalizedBytes),
    normalizedBytesLength:
      normalizedBytes === null ? 0 : Buffer.byteLength(normalizedBytes, "utf8"),
    evidenceBoundary:
      acceptedStatus === "passed" && pairValid ? EVIDENCE_BOUNDARY : SKIP_BOUNDARY,
    statuses: reports.map(report => report.status),
    reasons: reports.map(report => report.reason),
    runIds: reports.map(report => report.runId),
    logs: sessionResults.flatMap(result => result.logs),
    validationErrors: sessionResults.flatMap(result => result.errors),
    pairValidationErrors: comparison.errors,
  };
  writeJson(join(resolvedOut, "summary.json"), summary);
  return {
    status: summary.status,
    exitCode,
    reports,
    reportPaths,
    logs: summary.logs,
    summary,
  };
}

function parseCliArgs(argv) {
  const options = {
    out: DEFAULT_OUT_RELATIVE,
    hostBinary: DEFAULT_HOST_BINARY_RELATIVE,
    clientBinary: DEFAULT_CLIENT_BINARY_RELATIVE,
    runs: REQUIRED_RUNS,
    runId: "local",
    timeoutMs: DEFAULT_TIMEOUT_MS,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    const valueIndex = index + 1;
    if (
      ["--out", "--host-binary", "--client-binary", "--runs", "--run-id", "--timeout-ms"].includes(key) &&
      valueIndex < argv.length
    ) {
      const value = argv[valueIndex];
      index += 1;
      if (key === "--out") {
        options.out = value;
      } else if (key === "--host-binary") {
        options.hostBinary = value;
      } else if (key === "--client-binary") {
        options.clientBinary = value;
      } else if (key === "--runs") {
        const parsed = Number(value);
        if (!Number.isInteger(parsed)) {
          throw new Error("--runs must be an integer");
        }
        options.runs = parsed;
      } else if (key === "--run-id") {
        options.runId = value;
      } else {
        const parsed = Number(value);
        if (!Number.isInteger(parsed) || parsed <= 0) {
          throw new Error("--timeout-ms must be a positive integer");
        }
        options.timeoutMs = parsed;
      }
    } else {
      throw new Error(`unknown argument: ${key}`);
    }
  }
  if (!isNonEmptyString(options.runId)) {
    throw new Error("--run-id must be non-empty");
  }
  if (options.runs !== REQUIRED_RUNS) {
    throw new Error(`--runs must be ${REQUIRED_RUNS}`);
  }
  return options;
}

async function main() {
  let options;
  try {
    options = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(
      `usage: windows-uia-delivery-probe.mjs --out <dir> --runs 2 ` +
        `--host-binary <exe> --client-binary <exe> --run-id <id> ` +
        `[--timeout-ms <ms>] (${error.message})`,
    );
    return 2;
  }
  const repoRoot = defaultRepoRoot;
  const result = await runWindowsDeliveryProbe({
    outDir: resolve(process.cwd(), options.out),
    repoRoot,
    hostBinary: resolve(process.cwd(), options.hostBinary),
    clientBinary: resolve(process.cwd(), options.clientBinary),
    baseRunId: options.runId,
    runs: options.runs,
    timeoutMs: options.timeoutMs,
  });
  console.log(
    `Windows UIA delivered-events probe: status=${result.status}; exit=${result.exitCode}; ` +
      `repeatStable=${result.summary.repeatStable}; normalizedSha256=${result.summary.normalizedSha256 ?? "null"}`,
  );
  if (result.summary.validationErrors?.length > 0) {
    for (const error of result.summary.validationErrors) {
      console.error(error);
    }
  }
  if (result.summary.pairValidationErrors?.length > 0) {
    for (const error of result.summary.pairValidationErrors) {
      console.error(error);
    }
  }
  return result.exitCode;
}

const isMain = process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().then(
    exitCode => {
      process.exitCode = exitCode;
    },
    error => {
      console.error(`FAIL: ${error.message}`);
      process.exitCode = 1;
    },
  );
}
