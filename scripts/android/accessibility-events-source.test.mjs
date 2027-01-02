#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
  ACCESSIBILITY_EVENTS_SKIP_BOUNDARY,
  FORBIDDEN_CLAIM_FIELDS,
} from "./write-accessibility-events-proof.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const root = join(dir, "../..");

function source(path) {
  return readFileSync(join(root, path), "utf8");
}

test("Android manifest exports the harness AccessibilityService with bind permission and metadata", () => {
  const manifest = source("scripts/android/harness/AndroidManifest.xml");
  const serviceStart = manifest.indexOf(
    '<service\n        android:name=".SunAccessibilityEventsService"',
  );
  assert.notEqual(serviceStart, -1, "manifest must declare the events service");
  const service = manifest.slice(serviceStart, manifest.indexOf("</service>", serviceStart));
  assert.match(service, /android:exported="true"/);
  assert.ok(service.includes("android:permission=\"android.permission.BIND_ACCESSIBILITY_SERVICE\""));
  assert.ok(service.includes("<action android:name=\"android.accessibilityservice.AccessibilityService\" />"));
  assert.ok(service.includes('android:name="android.accessibilityservice"'));
  assert.ok(service.includes('android:resource="@xml/accessibility_service_config"'));
  assert.ok(
    manifest.includes('android:name=".SunAccessibilityEventsProofActivity"') &&
      /android:name="\.SunAccessibilityEventsProofActivity"[\s\S]*?android:exported="true"/.test(manifest),
    "the delivered-events Activity must be declared and exported",
  );
});

test("harness AccessibilityService records real callback payloads with bounded state", () => {
  const service = source(
    "scripts/android/harness/SunAccessibilityEventsService.java",
  );
  assert.ok(service.includes("public final class SunAccessibilityEventsService extends AccessibilityService"));
  assert.ok(service.includes("@Override\n  public void onServiceConnected()"));
  assert.ok(service.includes("super.onServiceConnected()"));
  assert.ok(service.includes("info.eventTypes = TARGET_EVENT_TYPES"));
  assert.ok(service.includes("info.feedbackType = FEEDBACK_TYPE"));
  assert.ok(service.includes("info.notificationTimeout = NOTIFICATION_TIMEOUT_MS"));
  assert.ok(service.includes("info.flags = CONFIGURED_FLAGS"));
  assert.ok(service.includes("setServiceInfo(info)"));
  assert.ok(service.includes("MAX_RETAINED_RECORDS = 64"));
  assert.ok(
    service.includes(
      "AccessibilityEvent.TYPE_ANNOUNCEMENT\n          | AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED",
    ),
  );

  const callbackStart = service.indexOf(
    "public void onAccessibilityEvent(AccessibilityEvent event)",
  );
  const callbackEnd = service.indexOf("public void onInterrupt()", callbackStart);
  assert.notEqual(callbackStart, -1, "onAccessibilityEvent callback must exist");
  assert.notEqual(callbackEnd, -1, "callback boundary must exist");
  const callback = service.slice(callbackStart, callbackEnd);
  assert.ok(callback.includes("event.getEventType()"));
  assert.ok(callback.includes("event.getText()"));
  assert.ok(callback.includes("event.getContentDescription()"));
  assert.ok(callback.includes("event.getPackageName()"));
  assert.ok(callback.includes("event.getClassName()"));
  assert.ok(callback.includes("event.getEventTime()"));
  assert.ok(callback.includes("records.add(new EventRecord("));
  assert.ok(callback.includes("callbackErrorCount += 1"));
  assert.ok(callback.includes("droppedCallbackCount += 1"));
  assert.ok(callback.includes("overflow = true"));
  assert.ok(!callback.includes("emitRaw"), "callbacks must be recorded, not synthetically emitted");
});

test("service metadata names only announcement and accessibility-focus event delivery", () => {
  const metadata = source(
    "scripts/android/harness/res/xml/accessibility_service_config.xml",
  );
  assert.ok(metadata.includes('android:accessibilityEventTypes="typeAnnouncement|typeViewAccessibilityFocused"'));
  assert.ok(metadata.includes('android:accessibilityFeedbackType="feedbackGeneric"'));
  assert.ok(metadata.includes('android:accessibilityFlags="flagReportViewIds"'));
  assert.ok(metadata.includes('android:canRetrieveWindowContent="false"'));
  assert.ok(metadata.includes('android:notificationTimeout="100"'));
});

test("proof Activity posts real Android announcement/focus events and emits one bounded raw report", () => {
  const activity = source(
    "scripts/android/harness/SunAccessibilityEventsProofActivity.java",
  );
  assert.ok(activity.includes("extends Activity"));
  assert.ok(activity.includes("announceForAccessibility(ANNOUNCEMENT_TEXT)"));
  assert.ok(
    activity.includes(
      "sendAccessibilityEvent(\n            AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED)",
    ),
  );
  assert.ok(activity.includes("AccessibilityManager"));
  assert.ok(activity.includes("getEnabledAccessibilityServiceList"));
  assert.ok(activity.includes("awaitTargetRecords(1)"));
  assert.ok(activity.includes("awaitTargetRecords(2)"));
  assert.ok(activity.includes("REGISTRATION_TIMEOUT_MS = 10000L"));
  assert.ok(activity.includes("PUMP_TIMEOUT_MS = 10000L"));
  assert.ok(activity.includes("DELIVERY_TIMEOUT_MS = 10000L"));
  assert.ok(activity.includes("root.removeAllViews()"));
  assert.ok(activity.includes("root.getParent()"));
  assert.ok(activity.includes("removeView(root)"));
  assert.ok(!activity.includes("setContentView(null)"));
  assert.ok(activity.includes("SunAccessibilityEventsService.clearObservation()"));
  assert.ok(activity.includes("retainedCallbackRecordCountAfterCleanup"));
  assert.ok(activity.includes("emitTransport(rawTag(), report)"));
  assert.ok(activity.includes('XPORT_PREFIX = "MOUI_A11Y_XPORT_V1|"'));
  assert.ok(activity.includes("XPORT_MAX_REPORT_BYTES = 65536"));
  assert.ok(activity.includes("XPORT_CHUNK_BASE64_CHARS = 1024"));
  assert.ok(activity.includes("XPORT_MAX_CHUNKS = 128"));
  assert.ok(activity.includes("Base64.encodeToString(bytes, Base64.NO_WRAP)"));
  assert.ok(activity.includes("MessageDigest.getInstance(\"SHA-256\")"));
  assert.ok(activity.includes('\\"observation\\":null'));
  assert.ok(activity.includes('\\"observationChecksum\\":null'));
  assert.ok(activity.includes('\\"eventFacts\\":null'));
  assert.ok(activity.includes('\\"eventFactsChecksum\\":null'));
  assert.ok(activity.includes('\\"runtimeObserved\\":false'));
  assert.ok(activity.includes("reportEmitted.compareAndSet(false, true)"));
});

test("APK build compiles the service/Activity sources and links the accessibility metadata resource", () => {
  const build = source("scripts/android/build-proof-apk.sh");
  assert.ok(build.includes('events_activity_source="$ROOT/scripts/android/harness/SunAccessibilityEventsProofActivity.java"'));
  assert.ok(build.includes('events_service_source="$ROOT/scripts/android/harness/SunAccessibilityEventsService.java"'));
  assert.ok(build.includes('events_metadata_source="$ROOT/scripts/android/harness/res/xml/accessibility_service_config.xml"'));
  assert.ok(build.includes('"$events_activity_source" "$events_service_source"'));
  assert.ok(build.includes('"$AAPT2" compile -o "$WORK_DIR/accessibility-service-resources.zip"'));
  assert.ok(build.includes('"$WORK_DIR/accessibility-service-resources.zip"'));
  assert.ok(build.includes('-R "$WORK_DIR/accessibility-service-resources.zip"'));
  assert.ok(build.includes('android.permission.BIND_ACCESSIBILITY_SERVICE'));
  assert.ok(build.includes('android.accessibilityservice.AccessibilityService'));
  assert.ok(build.includes('"accessibilityEventsService": "com.moui.sun.proof.SunAccessibilityEventsService"'));
  assert.ok(build.includes('"accessibilityEventsServiceSource": "scripts/android/harness/SunAccessibilityEventsService.java"'));
  assert.ok(build.includes('"accessibilityEventsProofActivity": "com.moui.sun.proof.SunAccessibilityEventsProofActivity"'));
  assert.ok(build.includes('"accessibilityEventsProofActivitySource": "scripts/android/harness/SunAccessibilityEventsProofActivity.java"'));
  assert.ok(build.includes('"accessibilityEventsServiceMetadata": "scripts/android/harness/res/xml/accessibility_service_config.xml"'));
});

test("runner enables, observes twice independently, verifies cleanup, and fails closed as honest SKIP", () => {
  const runner = source("scripts/android/run-emulator-proof.sh");
  assert.ok(runner.includes('settings get secure "$key"'));
  assert.ok(runner.includes("events_read_setting enabled_accessibility_services"));
  assert.ok(runner.includes("events_read_setting accessibility_enabled"));
  assert.ok(runner.includes("settings put secure"));
  assert.ok(runner.includes('enabled_accessibility_services "$combined"'));
  assert.ok(runner.includes("accessibility_enabled 1"));
  assert.ok(runner.includes("shell dumpsys accessibility"));
  assert.ok(runner.includes("grep -Eq \"$EVENTS_SERVICE_CLASS|SunAccessibilityEventsService\""));
  assert.ok(runner.includes("EVENTS_SERVICE_SETTINGS_VERIFIED"));
  assert.ok(runner.includes("EVENTS_DUMPSYS_SERVICE_OBSERVED"));
  assert.ok(runner.includes("events_launch_observation 1"));
  assert.ok(runner.includes("events_launch_observation 2"));
  assert.ok(runner.includes('--ei observationIndex "$index"'));
  assert.ok(runner.includes("MOUI_ANDROID_A11Y_EVENTS_RAW_${index}"));
  assert.ok(runner.includes("EVENTS_TIMEOUT"));
  assert.ok(runner.includes("events_wait_observation_raw"));
  assert.ok(runner.includes('events_finish_skipped "service-enable-read"'));
  assert.ok(runner.includes('events_finish_skipped "service-enable-verification"'));
  assert.ok(runner.includes('events_finish_skipped "activity-launch"'));
  assert.ok(runner.includes('events_finish_skipped "observation-timeout"'));
  assert.ok(runner.includes('events_finish_skipped "script-deadline"'));
  assert.ok(runner.includes("settings delete secure"));
  assert.ok(runner.includes('enabled_accessibility_services "$EVENTS_ENABLED_BEFORE"'));
  assert.ok(runner.includes('accessibility_enabled "$EVENTS_ACCESSIBILITY_BEFORE"'));
  assert.ok(runner.includes('shell am force-stop "$APP_PACKAGE"'));
  assert.ok(runner.includes("events_restore_settings"));
  assert.ok(runner.includes("if [[ \"$EVENTS_CLEANUP_SETTINGS_RESTORED\" == \"1\""));
  assert.ok(runner.includes("MOUI_A11Y_EVENTS_MODE"));
  assert.ok(runner.includes("A11Y_EVENTS_WRITER"));
  assert.ok(runner.includes("A11Y_TRANSPORT"));
  assert.ok(runner.includes('node "$A11Y_TRANSPORT" --out "$A11Y_FILTERED_LOGCAT"'));
  assert.ok(runner.includes('node "$A11Y_TRANSPORT" --out "$A11Y_EVENTS_FILTERED_LOGCAT"'));
  assert.ok(runner.includes("A11Y_EVENTS_TRANSPORT_CHECK_TMP"));
  assert.ok(runner.includes('grep -q "^${tag}: " "$A11Y_EVENTS_TRANSPORT_CHECK_TMP"'));
  assert.ok(runner.includes("events_phase"));
  assert.ok(runner.includes("PROVIDER_EVIDENCE_CAPTURED=1"));
});

test("provider raw reports keep the same JSON/boundary and use bounded chunk transport", () => {
  const provider = source("scripts/android/harness/DeviceProofActivity.java");
  assert.ok(provider.includes('A11Y_XPORT_PREFIX = "MOUI_A11Y_XPORT_V1|"'));
  assert.ok(provider.includes("A11Y_XPORT_MAX_REPORT_BYTES = 65536"));
  assert.ok(provider.includes("A11Y_XPORT_CHUNK_BASE64_CHARS = 1024"));
  assert.ok(provider.includes("A11Y_XPORT_MAX_CHUNKS = 128"));
  assert.ok(provider.includes("Base64.encodeToString(bytes, Base64.NO_WRAP)"));
  assert.ok(provider.includes("MessageDigest.getInstance(\"SHA-256\")"));
  assert.ok(provider.includes("emitAccessibilityTransport(tag, json)"));
  assert.ok(provider.includes("emitAccessibilityTransport(A11Y_TAG, json)"));
  assert.ok(provider.includes("emitAccessibilityTransport(A11Y_TAG, json.toString())"));
  assert.ok(!provider.includes("Log.i(tag, json)"));
  assert.ok(
    provider.includes(
      '"android-emulator-accessibility-node-provider-in-process-query-action-"',
    ),
  );
  assert.ok(provider.includes('\\"status\\":\\"failed\\"'));
});

test("writer and validator use exact pass/SKIP boundaries, null SKIP facts, and forbidden claim checks", () => {
  assert.equal(
    ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
    "android-emulator-accessibility-service-delivered-announcement-focus-events-not-talkback-not-inspector-not-physical-device-L3",
  );
  assert.equal(
    ACCESSIBILITY_EVENTS_SKIP_BOUNDARY,
    "android-emulator-accessibility-service-delivered-events-not-observed-on-host",
  );
  assert.ok(FORBIDDEN_CLAIM_FIELDS.includes("talkback"));
  assert.ok(FORBIDDEN_CLAIM_FIELDS.includes("inspector"));
  assert.ok(FORBIDDEN_CLAIM_FIELDS.includes("physicaldevicel3"));
  const writer = source("scripts/android/write-accessibility-events-proof.mjs");
  assert.ok(writer.includes("normalizeObservationForRepeat"));
  assert.ok(writer.includes("observationChecksumFor"));
  assert.ok(writer.includes("eventFactsChecksumFor"));
  assert.ok(writer.includes("callbackErrorCount !== 0"));
  assert.ok(writer.includes("overflow !== false"));
  assert.ok(writer.includes("droppedCallbackCount !== 0"));
  assert.ok(writer.includes("repeat-identical"));
  assert.ok(writer.includes("skipped report ${field} must be null"));
  assert.ok(writer.includes("report.${field} must be null for a skipped observation"));
  assert.ok(writer.includes("boundedDeliveryClaim"));
  assert.ok(writer.includes("claims.status is not partial"));
});

test("CI runs the source/validator suites, gate, and dedicated events evidence upload", () => {
  const ci = source(".github/workflows/ci.yml");
  assert.ok(ci.includes("scripts/android/write-accessibility-events-proof.test.mjs"));
  assert.ok(ci.includes("scripts/android/accessibility-events-source.test.mjs"));
  assert.ok(ci.includes("scripts/android/reassemble-accessibility-logcat.test.mjs"));
  assert.ok(ci.includes("node scripts/android/check-accessibility-events-proof.mjs artifacts/android/accessibility-events-proof.json"));
  assert.ok(ci.includes("artifacts/android/accessibility-events-proof.json"));
  assert.ok(ci.includes("artifacts/android/accessibility-events-proof.logcat-filtered.txt"));
  assert.ok(ci.includes("artifacts/android/accessibility-events-proof.logcat.txt"));
  assert.ok(ci.includes("name: moui-sun-android-accessibility-events-evidence"));
  assert.ok(ci.includes("name: moui-sun-android-device-proof"), "existing device artifact remains");
  assert.ok(ci.includes("node scripts/android/check-accessibility-proof.mjs artifacts/android/accessibility-proof.json"), "existing provider gate remains");
});
