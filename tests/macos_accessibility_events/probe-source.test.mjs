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
