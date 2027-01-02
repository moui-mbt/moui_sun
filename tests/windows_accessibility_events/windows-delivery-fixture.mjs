import {
  CLIENT_EXECUTABLE_NAME,
  CLIENT_RESULT_KIND,
  EXPECTED_FOCUS_CHANGED_PAYLOAD,
  EXPECTED_FOCUS_STATE_PAYLOAD,
  EXPECTED_NOTIFICATION_PAYLOAD,
  FOCUS_STATE_PROPERTY_CHANNEL,
  HOST_EXECUTABLE_NAME,
  HOST_RESULT_KIND,
  canonicalCallbackJson,
} from "../../scripts/windows-accessibility-events/windows-uia-delivery-report-schema.mjs";
import { buildDeliveryReport } from "../../scripts/windows-accessibility-events/windows-uia-delivery-probe.mjs";

export const PASS_HOST_REASON =
  "host attached the bounded provider root to the hidden HWND, waited for separate-client handler registration, raised Sun adapter notification and provider automation focus/focus-state events, and observed clean provider cleanup; OS keyboard focus is not observed";
export const PASS_CLIENT_REASON =
  "separate UIA client received one Sun adapter notification callback and focus/focus-state callback(s) with expected sender identity; no screen reader, inspector, OS keyboard focus, or physical desktop L3 observation claimed";
export const FOCUS_SUCCESS_REASON =
  "validated focus raised provider automation focus-changed plus HasKeyboardFocus false-to-true notifications for the Sun node; OS keyboard focus is not observed";

export function callbackLines(channels = ["notification", "focusChanged", "focusStateProperty"]) {
  const lines = [];
  if (channels.includes("notification")) {
    lines.push(canonicalCallbackJson({ ...EXPECTED_NOTIFICATION_PAYLOAD }));
  }
  if (channels.includes("focusChanged")) {
    lines.push(canonicalCallbackJson({ ...EXPECTED_FOCUS_CHANGED_PAYLOAD }));
  }
  if (channels.includes(FOCUS_STATE_PROPERTY_CHANNEL)) {
    lines.push(canonicalCallbackJson({ ...EXPECTED_FOCUS_STATE_PAYLOAD }));
  }
  return lines.length === 0 ? "" : lines.join("\n") + "\n";
}

export function unrelatedFocusCallback({
  senderAutomationId = "Text Area",
  senderName = "Text Area",
} = {}) {
  return {
    classification: "unrelated-global-focus",
    eventId: 20005,
    callbackApi: "IUIAutomationFocusChangedEventHandler::HandleFocusChangedEvent",
    registrationApi: "IUIAutomation::AddFocusChangedEventHandler",
    senderAutomationId,
    senderName,
    callbackHr: "S_OK",
    senderAutomationIdHr: "S_OK",
    senderNameHr: "S_OK",
  };
}

export function makeHostResult({
  runId = "fixture-run",
  hostProcessId = 4100,
  hostHwndHex = "0x0000000000001234",
  hostHwndDecimal = "4660",
  providerReturnResultHex = "0x0000000000005678",
  providerReturnResultDecimal = "22136",
  markerContent = "REGISTERED",
  treeRevision = 7,
  hostStatus = "completed",
  stage = null,
  reason = PASS_HOST_REASON,
} = {}) {
  const skipped = hostStatus === "skipped";
  return {
    schemaVersion: 1,
    kind: HOST_RESULT_KIND,
    runId,
    platform: "windows",
    hostExecutableName: HOST_EXECUTABLE_NAME,
    hostProcessId,
    hostStatus,
    stage: skipped ? "host-registration" : stage,
    reason: skipped ? "SKIP: runtime UIA event handlers were unavailable" : reason,
    hostHwndHex,
    hostHwndDecimal,
    windowCreated: true,
    windowClassName: "MoUI.Sun.UiaEventsHost",
    windowShown: false,
    windowVisible: false,
    windowPresented: false,
    wmGetObjectObserved: true,
    providerReturnResultHex,
    providerReturnResultDecimal,
    providerBoundary: {
      attachCalled: true,
      publishCode: 0,
      rootHostRawBeforeAttachHr: "S_OK",
      rootHostRawBeforeAttachNull: true,
      rootHostRawAfterAttachHr: "S_OK",
      rootHostRawAfterAttachNonNull: true,
      childHostRawElementProviderHr: "S_OK",
      childHostRawElementProviderNull: true,
      attachHwndCode: 0,
      attachHwndReason: "bounded UIA provider root attached to a host HWND",
    },
    actions: {
      registrationMarkerObserved: true,
      registrationMarkerContent: skipped
        ? "NOT_REGISTERED: SKIP: runtime UIA event handlers were unavailable"
        : markerContent,
      hostActionsAfterRegistration: skipped ? false : true,
      engineAnnouncementCode: skipped ? null : 0,
      nativeAnnounceCode: skipped ? null : 0,
      announcementReason: skipped
        ? null
        : "UiaRaiseNotificationEvent accepted the notification; no screen-reader delivery claimed",
      engineFocusCode: skipped ? null : 0,
      nativeFocusCode: skipped ? null : 0,
      focusReason: skipped ? null : FOCUS_SUCCESS_REASON,
      announcementsQueuedDelta: skipped ? 0 : 1,
      focusRequestsQueuedDelta: skipped ? 0 : 1,
      actionRequestsQueuedDelta: 0,
      treeRevisionBefore: skipped ? null : treeRevision,
      treeRevisionAfter: skipped ? null : treeRevision,
      liveNodeCountBefore: skipped ? null : 3,
      liveNodeCountAfter: skipped ? null : 3,
      treeFingerprintBeforeHex: skipped ? null : "0x00000000000000AA",
      treeFingerprintAfterHex: skipped ? null : "0x00000000000000AA",
      treeUnchanged: skipped ? false : true,
      targetNodeIdentity: "focus-target",
      targetEnabled: skipped ? null : true,
      targetKeyboardFocusable: skipped ? null : true,
      targetEnabledHr: skipped ? null : "S_OK",
      targetKeyboardFocusableHr: skipped ? null : "S_OK",
      hasKeyboardFocusBefore: skipped ? null : false,
      hasKeyboardFocusBeforeHr: skipped ? null : "S_OK",
      hasKeyboardFocusAfter: skipped ? null : true,
      hasKeyboardFocusAfterHr: skipped ? null : "S_OK",
      focusStateProviderRaised: skipped ? false : true,
      clientResultObserved: true,
    },
    cleanup: makeHostCleanup(),
  };
}

export function makeHostCleanup() {
  return {
    uiaDisconnectProviderCalled: true,
    uiaDisconnectProviderBeforeDestroy: true,
    uiaDisconnectProviderHr: "S_OK",
    providerReleaseWaitTimedOut: false,
    totalRefCountBeforeOwnerRelease: 2,
    wmDestroyDetachObserved: true,
    wmDestroyDetachResultHex: "0x0000000000000000",
    windowDestroyed: true,
    bridgeDisposed: true,
    rootProviderOwnerReleaseRemaining: 0,
    engineDisposed: true,
    windowClassUnregistered: true,
    comUninitialized: true,
    cleanupComplete: true,
    cleanupErrors: [],
  };
}

export function makeClientResult({
  runId = "fixture-run",
  hostProcessId = 4100,
  clientProcessId = 5200,
  hostHwndHex = "0x0000000000001234",
  hostHwndDecimal = "4660",
  channels = ["notification", "focusChanged", "focusStateProperty"],
  registeredChannels = channels,
  clientStatus = "passed",
  markerContent = "REGISTERED",
  stage = null,
  reason = PASS_CLIENT_REASON,
  unrelatedFocusChangedCallbacks = [],
} = {}) {
  const notificationDelivered = channels.includes("notification");
  const focusChangedDelivered = channels.includes("focusChanged");
  const focusStateDelivered = channels.includes(FOCUS_STATE_PROPERTY_CHANNEL);
  const notificationRegistered = registeredChannels.includes("notification");
  const focusChangedRegistered = registeredChannels.includes("focusChanged");
  const focusStateRegistered = registeredChannels.includes(FOCUS_STATE_PROPERTY_CHANNEL);
  const partial = clientStatus === "partial";
  const skipped = clientStatus === "skipped";
  const notificationUnavailable = skipped
    ? {
        kind: "environment-unavailable",
        api: "IUIAutomation5::AddNotificationEventHandler",
        hr: "E_NOINTERFACE",
        detail: "IUIAutomation5 notification registration is unavailable",
      }
    : partial && !notificationRegistered
      ? {
          kind: "uia-interface-unavailable",
          api: "IUIAutomation5::QueryInterface",
          hr: "E_NOINTERFACE",
          detail: "IUIAutomation5 is unavailable for notification registration",
        }
      : null;
  const focusUnavailable = skipped
    ? {
        kind: "environment-unavailable",
        api: "IUIAutomation::AddFocusChangedEventHandler",
        hr: "E_NOTIMPL",
        detail: "focus and focus-state UIA event registration is unavailable",
      }
    : partial && notificationRegistered
      ? {
          kind: "uia-capability-unavailable",
          api: "IUIAutomation::AddPropertyChangedEventHandler",
          hr: "E_NOTIMPL",
          detail: "focus and focus-state UIA event registration is unavailable",
        }
      : null;
  const marker = skipped
    ? "NOT_REGISTERED: SKIP: runtime UIA event handlers were unavailable"
    : markerContent;
  return {
    schemaVersion: 1,
    kind: CLIENT_RESULT_KIND,
    runId,
    platform: "windows",
    clientExecutableName: CLIENT_EXECUTABLE_NAME,
    clientProcessId,
    hostProcessId,
    hostExecutableName: HOST_EXECUTABLE_NAME,
    hostHwndHex,
    hostHwndDecimal,
    hostReadyRead: true,
    distinctExecutablePid: true,
    distinctHostClientExecutables: true,
    comApartment: "STA",
    coInitializeExResult: "S_OK",
    coCreateInstanceResult: "S_OK",
    automationObjectReturned: true,
    autoSetFocusQueryHr: "S_OK",
    autoSetFocusBeforeHr: "S_OK",
    autoSetFocusBeforeEnabled: true,
    autoSetFocusDisableHr: "S_OK",
    autoSetFocusAfterHr: "S_OK",
    autoSetFocusAfterEnabled: false,
    explicitSetFocusCalled: false,
    attachmentApi: "IUIAutomation::ElementFromHandle",
    elementFromHandleHr: "S_OK",
    elementReturned: true,
    registration: {
      notificationHandler: {
        api: "IUIAutomation5::AddNotificationEventHandler",
        queryInterfaceHr: notificationRegistered ? "S_OK" : "E_NOINTERFACE",
        handlerRegistrationHr: notificationRegistered ? "S_OK" : null,
        registered: notificationRegistered,
        scope: "TreeScope_Subtree",
      },
      focusChangedHandler: {
        api: "IUIAutomation::AddFocusChangedEventHandler",
        handlerRegistrationHr: focusChangedRegistered ? "S_OK" : "E_NOTIMPL",
        registered: focusChangedRegistered,
        scope: "global",
      },
      focusStatePropertyHandler: {
        api: "IUIAutomation::AddPropertyChangedEventHandler",
        handlerRegistrationHr: focusStateRegistered ? "S_OK" : "E_NOTIMPL",
        registered: focusStateRegistered,
        scope: "TreeScope_Subtree",
      },
    },
    notificationUnavailableReason: notificationUnavailable,
    focusUnavailableReason: focusUnavailable,
    registrationMarkerWritten: true,
    registrationMarkerContent: marker,
    actionMarkerObserved: true,
    actionMarkerContent: skipped
      ? "ACTIONS_FAILED: skipped: SKIP: runtime UIA event handlers were unavailable"
      : "ACTIONS_DONE",
    callbackWaitMs: 2500,
    callbackCounts: {
      notification: notificationDelivered ? 1 : 0,
      focusChanged: focusChangedDelivered ? 1 : 0,
      focusStateProperty: focusStateDelivered ? 1 : 0,
    },
    callbackWrites: {
      notification: notificationDelivered ? 1 : 0,
      focusChanged: focusChangedDelivered ? 1 : 0,
      focusStateProperty: focusStateDelivered ? 1 : 0,
    },
    callbackErrors: [],
    unrelatedFocusChangedCallbacks: unrelatedFocusChangedCallbacks.map(
      callback => ({ ...callback }),
    ),
    clientStatus,
    stage: skipped
      ? "registration-unavailable"
      : partial
        ? notificationRegistered
          ? "focus-channel"
          : "notification-channel"
        : stage,
    reason: skipped
      ? "SKIP: runtime UIA event handlers were unavailable"
      : partial
        ? notificationRegistered
          ? "PARTIAL: Sun adapter notification delivered; focus event registration was unavailable"
          : "PARTIAL: focus event delivered; notification handler registration was unavailable"
        : reason,
    cleanup: makeClientCleanup({
      notificationRegistered,
      focusChangedRegistered,
      focusStateRegistered,
    }),
  };
}

export function makeClientCleanup({
  notificationRegistered = true,
  focusChangedRegistered = true,
  focusStateRegistered = true,
} = {}) {
  return {
    notificationHandlerRemoveHr: notificationRegistered ? "S_OK" : null,
    focusChangedHandlerRemoveHr: focusChangedRegistered ? "S_OK" : null,
    focusStatePropertyHandlerRemoveHr: focusStateRegistered ? "S_OK" : null,
    notificationHandlerOwnerReleaseRemaining: 0,
    focusChangedHandlerOwnerReleaseRemaining: 0,
    focusStatePropertyHandlerOwnerReleaseRemaining: 0,
    rootElementReleaseRemaining: 0,
    automation2ReleaseRemaining: 0,
    automationReleaseRemaining: 0,
    comUninitialized: true,
    cleanupComplete: true,
    cleanupErrors: [],
  };
}

export function buildFixtureReport({
  runId = "fixture-run",
  generatedAt = "2026-01-01T00:00:00.000Z",
  command = "node fixture --run-id fixture-run",
  hostResult = makeHostResult({ runId }),
  clientResult = makeClientResult({ runId }),
  callbacksContent = callbackLines(),
  hostExitCode = 0,
  clientExitCode = 0,
} = {}) {
  return buildDeliveryReport({
    hostResult,
    clientResult,
    callbacksContent,
    runId,
    generatedAt,
    command,
    hostExitCode,
    clientExitCode,
  });
}
