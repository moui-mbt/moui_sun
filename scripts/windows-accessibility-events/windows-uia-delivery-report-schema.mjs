export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND =
  "moui-sun-accessibility-windows-uia-delivered-events";
export const HOST_RESULT_KIND =
  "moui-sun-accessibility-windows-uia-delivered-events-host";
export const CLIENT_RESULT_KIND =
  "moui-sun-accessibility-windows-uia-delivered-events-client";
export const HOST_READY_KIND =
  "moui-sun-accessibility-windows-uia-delivered-events-host-ready";

export const EVIDENCE_BOUNDARY =
  "windows-hosted-runner-sun-uia-adapter-delivered-notification-focus-events-not-screen-reader-not-inspector-not-physical-desktop-L3";
export const SKIP_BOUNDARY =
  "windows-uia-adapter-delivered-events-not-observed-on-host";

export const HOST_EXECUTABLE_NAME =
  "windows-uia-delivered-events-host.exe";
export const CLIENT_EXECUTABLE_NAME =
  "windows-uia-delivered-events-client.exe";

export const ROOT_NODE_IDENTITY = "root";
export const ROOT_NODE_LABEL = "MoUI Sun bounded UIA event host";
export const STATUS_NODE_IDENTITY = "status";
export const STATUS_NODE_LABEL = "Status";
export const FOCUS_TARGET_NODE_IDENTITY = "focus-target";
export const FOCUS_TARGET_NODE_LABEL = "Focus target";
export const ANNOUNCEMENT_DISPLAY_STRING =
  "MoUI Sun polite live-region announcement: Saved";
export const ANNOUNCEMENT_ACTIVITY_ID =
  "moui.sun.accessibility.Announcement";

export const NOTIFICATION_EVENT_ID = 20035;
export const AUTOMATION_FOCUS_CHANGED_EVENT_ID = 20005;
export const AUTOMATION_PROPERTY_CHANGED_EVENT_ID = 20004;
export const HAS_KEYBOARD_FOCUS_PROPERTY_ID = 30008;
export const HAS_KEYBOARD_FOCUS_PROPERTY_NAME = "HasKeyboardFocus";
export const NOTIFICATION_KIND_ACTION_COMPLETED = 2;
export const NOTIFICATION_PROCESSING_ALL = 2;

export const NOTIFICATION_CHANNEL = "notification";
export const FOCUS_CHANGED_CHANNEL = "focusChanged";
export const FOCUS_STATE_PROPERTY_CHANNEL = "focusStateProperty";
export const UNRELATED_FOCUS_CLASSIFICATION = "unrelated-global-focus";

export const NOTIFICATION_REGISTRATION_API =
  "IUIAutomation5::AddNotificationEventHandler";
export const NOTIFICATION_CALLBACK_API =
  "IUIAutomationNotificationEventHandler::HandleNotificationEvent";
export const FOCUS_REGISTRATION_API =
  "IUIAutomation::AddFocusChangedEventHandler";
export const FOCUS_CALLBACK_API =
  "IUIAutomationFocusChangedEventHandler::HandleFocusChangedEvent";
export const PROPERTY_REGISTRATION_API =
  "IUIAutomation::AddPropertyChangedEventHandler";
export const PROPERTY_CALLBACK_API =
  "IUIAutomationPropertyChangedEventHandler::HandlePropertyChangedEvent";
export const ATTACHMENT_API = "IUIAutomation::ElementFromHandle";

export const REGISTERED_MARKER = "REGISTERED";
export const REGISTERED_PARTIAL_MARKER = "REGISTERED_PARTIAL";
export const ACTIONS_DONE_MARKER = "ACTIONS_DONE";

export const NOTIFICATION_CALLBACK_KEYS = Object.freeze([
  "channel",
  "eventId",
  "callbackApi",
  "registrationApi",
  "senderAutomationId",
  "senderName",
  "notificationKind",
  "notificationKindName",
  "notificationProcessing",
  "notificationProcessingName",
  "displayString",
  "activityId",
  "callbackHr",
  "senderAutomationIdHr",
  "senderNameHr",
]);
export const FOCUS_CHANGED_CALLBACK_KEYS = Object.freeze([
  "channel",
  "eventId",
  "callbackApi",
  "registrationApi",
  "senderAutomationId",
  "senderName",
  "callbackHr",
  "senderAutomationIdHr",
  "senderNameHr",
]);
export const FOCUS_STATE_CALLBACK_KEYS = Object.freeze([
  "channel",
  "eventId",
  "callbackApi",
  "registrationApi",
  "senderAutomationId",
  "senderName",
  "propertyId",
  "propertyName",
  "newValueType",
  "newValue",
  "callbackHr",
  "senderAutomationIdHr",
  "senderNameHr",
]);
export const UNRELATED_FOCUS_CHANGED_CALLBACK_KEYS = Object.freeze([
  "classification",
  "eventId",
  "callbackApi",
  "registrationApi",
  "senderAutomationId",
  "senderName",
  "callbackHr",
  "senderAutomationIdHr",
  "senderNameHr",
]);
export const CALLBACK_KEYS_BY_CHANNEL = Object.freeze({
  notification: NOTIFICATION_CALLBACK_KEYS,
  focusChanged: FOCUS_CHANGED_CALLBACK_KEYS,
  focusStateProperty: FOCUS_STATE_CALLBACK_KEYS,
});

export const EXPECTED_NOTIFICATION_PAYLOAD = Object.freeze({
  channel: NOTIFICATION_CHANNEL,
  eventId: NOTIFICATION_EVENT_ID,
  callbackApi: NOTIFICATION_CALLBACK_API,
  registrationApi: NOTIFICATION_REGISTRATION_API,
  senderAutomationId: ROOT_NODE_IDENTITY,
  senderName: ROOT_NODE_LABEL,
  notificationKind: NOTIFICATION_KIND_ACTION_COMPLETED,
  notificationKindName: "ActionCompleted",
  notificationProcessing: NOTIFICATION_PROCESSING_ALL,
  notificationProcessingName: "All",
  displayString: ANNOUNCEMENT_DISPLAY_STRING,
  activityId: ANNOUNCEMENT_ACTIVITY_ID,
  callbackHr: "S_OK",
  senderAutomationIdHr: "S_OK",
  senderNameHr: "S_OK",
});
export const EXPECTED_FOCUS_CHANGED_PAYLOAD = Object.freeze({
  channel: FOCUS_CHANGED_CHANNEL,
  eventId: AUTOMATION_FOCUS_CHANGED_EVENT_ID,
  callbackApi: FOCUS_CALLBACK_API,
  registrationApi: FOCUS_REGISTRATION_API,
  senderAutomationId: FOCUS_TARGET_NODE_IDENTITY,
  senderName: FOCUS_TARGET_NODE_LABEL,
  callbackHr: "S_OK",
  senderAutomationIdHr: "S_OK",
  senderNameHr: "S_OK",
});
export const EXPECTED_FOCUS_STATE_PAYLOAD = Object.freeze({
  channel: FOCUS_STATE_PROPERTY_CHANNEL,
  eventId: AUTOMATION_PROPERTY_CHANGED_EVENT_ID,
  callbackApi: PROPERTY_CALLBACK_API,
  registrationApi: PROPERTY_REGISTRATION_API,
  senderAutomationId: FOCUS_TARGET_NODE_IDENTITY,
  senderName: FOCUS_TARGET_NODE_LABEL,
  propertyId: HAS_KEYBOARD_FOCUS_PROPERTY_ID,
  propertyName: HAS_KEYBOARD_FOCUS_PROPERTY_NAME,
  newValueType: "boolean",
  newValue: true,
  callbackHr: "S_OK",
  senderAutomationIdHr: "S_OK",
  senderNameHr: "S_OK",
});

export const EXPECTED_PAYLOADS = Object.freeze({
  notificationDisplayString: ANNOUNCEMENT_DISPLAY_STRING,
  activityId: ANNOUNCEMENT_ACTIVITY_ID,
  notificationKind: NOTIFICATION_KIND_ACTION_COMPLETED,
  notificationProcessing: NOTIFICATION_PROCESSING_ALL,
  notificationEventId: NOTIFICATION_EVENT_ID,
  focusChangedEventId: AUTOMATION_FOCUS_CHANGED_EVENT_ID,
  focusStatePropertyEventId: AUTOMATION_PROPERTY_CHANGED_EVENT_ID,
  focusStatePropertyId: HAS_KEYBOARD_FOCUS_PROPERTY_ID,
  focusTargetNodeIdentity: FOCUS_TARGET_NODE_IDENTITY,
  focusTargetNodeLabel: FOCUS_TARGET_NODE_LABEL,
});

export const CLAIM_KEYS = Object.freeze([
  "notificationDeliveredObserved",
  "focusDeliveredObserved",
  "separateUiaClientObserved",
  "attachedHiddenHostHwndObserved",
  "providerRaisedNotificationObserved",
  "providerRaisedFocusStateObserved",
  "osKeyboardFocusDelivered",
  "screenReaderObserved",
  "inspectorObserved",
  "physicalDesktopL3Observed",
  "windowPresented",
  "timingClaimed",
  "gatePassClaimed",
  "releaseApprovalClaimed",
  "superiorityClaimed",
  "accessibilityPromoted",
  "competitorParityClaimed",
  "quietHostClaimed",
  "presentMsClaimed",
]);
export const CLEAR_CLAIMS = Object.freeze(
  Object.fromEntries(CLAIM_KEYS.map(key => [key, false])),
);
export const FORBIDDEN_CLAIM_KEYS = Object.freeze(
  CLAIM_KEYS.filter(
    key =>
      ![
        "notificationDeliveredObserved",
        "focusDeliveredObserved",
        "separateUiaClientObserved",
        "attachedHiddenHostHwndObserved",
        "providerRaisedNotificationObserved",
        "providerRaisedFocusStateObserved",
      ].includes(key),
  ),
);
export const PASSED_CLAIM_FLAGS = Object.freeze({
  notificationDeliveredObserved: true,
  focusDeliveredObserved: true,
  separateUiaClientObserved: true,
  attachedHiddenHostHwndObserved: true,
  providerRaisedNotificationObserved: true,
  providerRaisedFocusStateObserved: true,
  osKeyboardFocusDelivered: false,
  screenReaderObserved: false,
  inspectorObserved: false,
  physicalDesktopL3Observed: false,
  windowPresented: false,
  timingClaimed: false,
  gatePassClaimed: false,
  releaseApprovalClaimed: false,
  superiorityClaimed: false,
  accessibilityPromoted: false,
  competitorParityClaimed: false,
  quietHostClaimed: false,
  presentMsClaimed: false,
});

export const OBSERVATION_KEYS = Object.freeze([
  "notificationDeliveredObserved",
  "focusChangedDeliveredObserved",
  "focusStatePropertyDeliveredObserved",
  "focusDeliveredObserved",
  "separateUiaClientProcessObserved",
  "attachedHiddenHostHwndObserved",
  "hostWindowHidden",
  "providerRaisedNotificationObserved",
  "providerRaisedFocusStateObserved",
  "osKeyboardFocusObserved",
  "screenReaderObserved",
  "inspectorObserved",
  "physicalDesktopL3Observed",
  "windowPresented",
]);

export const EPHEMERAL_KEYS = Object.freeze([
  "generatedAt",
  "runId",
  "command",
  "hostProcessId",
  "clientProcessId",
  "hostHwndHex",
  "hostHwndDecimal",
  "providerReturnResultHex",
  "providerReturnResultDecimal",
  "artifactPath",
  "outputPath",
  "logPath",
  "startedAt",
  "finishedAt",
  "durationMs",
]);

export const REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "status",
  "evidenceBoundary",
  "skipBoundary",
  "generatedAt",
  "runId",
  "stage",
  "reason",
  "command",
  "environment",
  "attachment",
  "registration",
  "actions",
  "cleanup",
  "deliveredEvents",
  "callbacks",
  "expectedPayloads",
  "observation",
  "repeat",
  "claims",
]);

export const ENVIRONMENT_KEYS = Object.freeze([
  "platform",
  "hostExecutableName",
  "clientExecutableName",
  "hostProcessId",
  "clientProcessId",
  "hostHwndHex",
  "hostHwndDecimal",
  "providerReturnResultHex",
  "providerReturnResultDecimal",
  "hostReadyRead",
  "distinctExecutablePid",
  "distinctHostClientExecutables",
  "hostExitCode",
  "clientExitCode",
  "cleanupComplete",
]);

export const CALLBACK_ERROR_KEYS = Object.freeze([
  "notification",
  "focusChanged",
  "focusStateProperty",
]);

export const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(item => canonicalJson(item)).join(",")}]`;
  }
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function removeEphemeralFields(value, keys) {
  if (Array.isArray(value)) {
    return value.map(item => removeEphemeralFields(item, keys));
  }
  if (!isRecord(value)) {
    return value;
  }
  const result = {};
  for (const [key, child] of Object.entries(value)) {
    if (keys.has(key)) {
      continue;
    }
    result[key] = removeEphemeralFields(child, keys);
  }
  return result;
}

export function normalizeForRepeat(report) {
  if (!isRecord(report)) {
    throw new TypeError("delivery report must be an object");
  }
  const keys = new Set(EPHEMERAL_KEYS);
  return removeEphemeralFields(structuredClone(report), keys);
}

export function normalizedReportBytes(report) {
  return `${canonicalJson(normalizeForRepeat(report))}\n`;
}

export function canonicalCallbackJson(callback) {
  if (!isRecord(callback)) {
    throw new TypeError("callback must be an object");
  }
  const keys = CALLBACK_KEYS_BY_CHANNEL[callback.channel];
  if (!keys) {
    throw new Error(`unknown callback channel: ${String(callback.channel)}`);
  }
  const ordered = {};
  for (const key of keys) {
    if (!Object.hasOwn(callback, key)) {
      throw new Error(`callback channel ${callback.channel} is missing ${key}`);
    }
    ordered[key] = callback[key];
  }
  if (Object.keys(callback).length !== keys.length) {
    throw new Error(
      `callback channel ${callback.channel} has unexpected fields`,
    );
  }
  return JSON.stringify(ordered);
}

export function reportCommandForRun(runId) {
  return `node scripts/windows-accessibility-events/windows-uia-delivery-probe.mjs --out artifacts/windows-accessibility-events/<invocation> --runs 2 --host-binary artifacts/windows-accessibility-events/build/${HOST_EXECUTABLE_NAME} --client-binary artifacts/windows-accessibility-events/build/${CLIENT_EXECUTABLE_NAME} --run-id ${runId}`;
}
