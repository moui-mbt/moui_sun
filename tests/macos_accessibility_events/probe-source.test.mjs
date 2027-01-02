import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const probePath = fileURLToPath(
  new URL(
    "../../scripts/macos-accessibility-events/macos_accessibility_events_probe.mm",
    import.meta.url,
  ),
);
const source = readFileSync(probePath, "utf8");
const adapterPath = fileURLToPath(
  new URL(
    "../../moui_sun_renderer/accessibility/macos/native/macos_accessibility.mm",
    import.meta.url,
  ),
);
const adapterSource = readFileSync(adapterPath, "utf8");

test("probe window setup uses a bounded centered on-screen frame and alpha 1.0", () => {
  assert.match(source, /static const CGFloat kProbeWindowWidth = 320\.0;/);
  assert.match(source, /static const CGFloat kProbeWindowHeight = 180\.0;/);
  assert.match(source, /static const CGFloat kProbeWindowMargin = 40\.0;/);
  assert.match(source, /NSRect visible = \[screen visibleFrame\];/);
  assert.match(source, /std::min\(kProbeWindowWidth,/);
  assert.match(
    source,
    /visible\.origin\.x \+ \(visible\.size\.width - width\) \/ 2\.0;/,
  );
  assert.match(
    source,
    /visible\.origin\.y \+ \(visible\.size\.height - height\) \/ 2\.0;/,
  );
  assert.match(source, /window\.alphaValue = 1\.0;/);
  assert.doesNotMatch(source, /window\.alphaValue = 0\.0/);
  assert.doesNotMatch(source, /-10000\.0/);
});

test("probe switches to Regular policy and runs the explicit activation sequence", () => {
  assert.match(
    source,
    /\[app setActivationPolicy:NSApplicationActivationPolicyRegular\]/,
  );
  assert.match(
    source,
    /\[app activationPolicy\] != NSApplicationActivationPolicyRegular/,
  );
  assert.match(source, /static bool observedKeyWindowReady/);

  const activateRunning = source.indexOf("activateWithOptions:");
  const activateApp = source.indexOf("activateIgnoringOtherApps:YES");
  const orderFront = source.indexOf("orderFrontRegardless");
  const makeKey = source.indexOf("makeKeyAndOrderFront:nil");
  assert.ok(activateRunning >= 0, "missing NSRunningApplication activation");
  assert.ok(activateApp >= 0, "missing NSApplication activation");
  assert.ok(orderFront >= 0, "missing orderFrontRegardless");
  assert.ok(makeKey >= 0, "missing makeKeyAndOrderFront");
  assert.ok(activateRunning < activateApp);
  assert.ok(activateApp < orderFront);
  assert.ok(orderFront < makeKey);
});

test("probe activation pump is timer/deadline bounded and observed readiness is exact", () => {
  assert.match(source, /static const int32_t kActivationPumpMaxMs = 10000;/);
  assert.match(source, /static const int32_t kActivationMonitorIntervalMs = 150;/);
  assert.match(source, /static const int32_t kActivationMaxAttempts = 128;/);
  assert.match(source, /static const int32_t kActivationDiagnosticCap = 12;/);
  assert.match(source, /static const int32_t kKeyWindowRecheckMaxMs = 3000;/);
  assert.match(source, /runBoundedActivationEventLoop/);
  assert.match(source, /scheduleActivationMonitor/);
  assert.match(source, /\[NSTimer timerWithTimeInterval:/);
  assert.match(source, /\[app run\];/);
  assert.match(
    source,
    /kActivationPumpMaxMs - activationMonitorElapsedMs\(\)/,
  );
  assert.match(
    source,
    /while \(!ready && !gActivationFailed && !gActivationBudgetExhausted\)/,
  );
  assert.match(
    source,
    /window != nil && app != nil && window\.isVisible &&\s+window\.isKeyWindow && app\.keyWindow == window/,
  );
  assert.match(
    source,
    /if \(activationEvidence\.activationFailed\) \{\s+outcome = kOutcomeFailed;\s+failureStage = "runtime";/,
  );
});

test("window-session skips keep null event fields and cleanup restores activation state", () => {
  assert.match(
    source,
    /\(observation\.empty\(\) \? "null" : observation\)/,
  );
  const skippedBranch = source.slice(
    source.indexOf('} else if (outcome == kOutcomeSkipped) {'),
  );
  const nextBranch = skippedBranch.indexOf('} else {');
  assert.ok(nextBranch > 0);
  const skippedOutput = skippedBranch.slice(0, nextBranch);
  assert.match(skippedOutput, /skipEvidenceJson/);
  assert.doesNotMatch(skippedOutput, /observationJson/);
  assert.doesNotMatch(skippedOutput, /observation = /);
  assert.match(source, /cleanup\.activationMonitorInvalidated =/);
  assert.match(source, /cleanup\.activationPolicyRestored =/);
  assert.match(source, /gActivationMonitorTimer == nil/);
  assert.match(source, /gActivationDeadlineTimer == nil/);
  assert.match(source, /gActivationMonitorApp == nil && gActivationMonitorWindow == nil/);
});

test("observer registrations pass the stable callback context refcon", () => {
  const callbackStart = source.indexOf("static void observerCallback(");
  const callbackEnd = source.indexOf("\nstatic std::string payloadJson", callbackStart);
  assert.ok(callbackStart >= 0 && callbackEnd > callbackStart);
  const callbackBlock = source.slice(callbackStart, callbackEnd);
  const nullGuard = callbackBlock.indexOf("if (context == NULL)");
  const nullReturn = callbackBlock.indexOf("return;", nullGuard);
  const countIncrement = callbackBlock.indexOf("context->callbackCount += 1");
  assert.ok(nullGuard >= 0 && nullReturn > nullGuard);
  assert.ok(countIncrement > nullReturn);
  assert.match(callbackBlock, /CallbackContext \*context = static_cast<CallbackContext \*>\(refcon\);/);

  const registrationStart = source.indexOf("const char *notificationNames[2]");
  const registrationEnd = source.indexOf("bool registrationUnavailable", registrationStart);
  assert.ok(registrationStart >= 0 && registrationEnd > registrationStart);
  const registrationBlock = source.slice(registrationStart, registrationEnd);
  assert.match(registrationBlock, /AXObserverAddNotification\(\s*observer, appElement, notification,\s*&callbackContext\)/);
  assert.doesNotMatch(registrationBlock, /AXObserverAddNotification\([^;]*,\s*NULL\)/);

  const contextDeclaration = source.indexOf("CallbackContext callbackContext;");
  const observerCreation = source.indexOf("AXObserverCreateWithInfoCallback(");
  const registrationCall = source.indexOf("AXObserverAddNotification(", contextDeclaration);
  const observerRelease = source.indexOf("CFRelease(observer);", registrationCall);
  assert.ok(contextDeclaration >= 0);
  assert.ok(contextDeclaration < observerCreation);
  assert.ok(observerCreation < registrationCall);
  assert.ok(registrationCall < observerRelease);
  assert.doesNotMatch(source, /\bcallbackContext\s*=\s*CallbackContext\s*\(/);
});

test("announcement and focus registration targets match AppKit posting semantics", () => {
  const registrationStart = source.indexOf("const char *notificationNames[2]");
  const registrationEnd = source.indexOf("bool registrationUnavailable", registrationStart);
  assert.ok(registrationStart >= 0 && registrationEnd > registrationStart);
  const registrationBlock = source.slice(registrationStart, registrationEnd);
  assert.match(
    registrationBlock,
    /kAnnouncementNotification, kFocusNotification/,
  );
  assert.match(
    registrationBlock,
    /AXObserverAddNotification\(\s*observer, appElement, notification,\s*&callbackContext\)/,
  );

  const bridgeImplementation = adapterSource.indexOf(
    "@implementation MouiMacAccessibilityBridge",
  );
  assert.ok(bridgeImplementation >= 0);
  const announceStart = adapterSource.indexOf(
    "- (BOOL)announceMessage:",
    bridgeImplementation,
  );
  const announceEnd = adapterSource.indexOf("- (BOOL)requestFocusForNodeId:", announceStart);
  assert.ok(announceStart >= 0 && announceEnd > announceStart);
  const announceBlock = adapterSource.slice(announceStart, announceEnd);
  assert.match(
    announceBlock,
    /NSAccessibilityPostNotificationWithUserInfo\(\s*app, NSAccessibilityAnnouncementRequestedNotification, userInfo\)/,
  );

  const focusStart = adapterSource.indexOf(
    "- (BOOL)requestFocusForNodeId:",
    bridgeImplementation,
  );
  const focusEnd = adapterSource.indexOf("- (BOOL)performActionCode:", focusStart);
  assert.ok(focusStart >= 0 && focusEnd > focusStart);
  const focusBlock = adapterSource.slice(focusStart, focusEnd);
  assert.match(
    focusBlock,
    /NSAccessibilityPostNotification\(\s*element, NSAccessibilityFocusedUIElementChangedNotification\)/,
  );
});

test("focus payload matcher requires a present empty info dictionary", () => {
  const start = source.indexOf("static bool payloadMatchesFocus(");
  const end = source.indexOf("\nstatic bool affectedMatchesAnnounce(", start);
  assert.ok(start >= 0 && end > start);
  const matcher = source.slice(start, end);
  assert.match(matcher, /payload\.infoDictionaryPresent &&/);
  assert.doesNotMatch(matcher, /!payload\.infoDictionaryPresent/);
  assert.match(matcher, /payload\.rawKeys\.empty\(\)/);
  assert.match(matcher, /!payload\.messageObserved/);
  assert.match(matcher, /!payload\.priorityObserved/);
  assert.match(matcher, /payload\.priorityType\.empty\(\)/);
  assert.match(matcher, /payload\.priorityLevel\.empty\(\)/);
});
