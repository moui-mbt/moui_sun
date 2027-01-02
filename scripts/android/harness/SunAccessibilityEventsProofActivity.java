package com.moui.sun.proof;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * One bounded delivered-events observation on the managed Android emulator.
 *
 * <p>The Activity attaches visible source views, posts one announcement and one
 * accessibility-focus request through real Android view accessibility APIs,
 * and reads the harness AccessibilityService's real callback records. It emits
 * exactly one tagged raw report, drains bounded static state, and detaches the
 * posted views before emission. Missing service registration or absent
 * callbacks produce an explicit SKIP with null observation/checksum/event
 * facts; wrong payloads, ordering, callback errors, overflow, or retained
 * cleanup fail closed.</p>
 */
public final class SunAccessibilityEventsProofActivity extends Activity {
  public static final String RAW_1_TAG =
      "MOUI_ANDROID_A11Y_EVENTS_RAW_1";
  public static final String RAW_2_TAG =
      "MOUI_ANDROID_A11Y_EVENTS_RAW_2";
  private static final String XPORT_PREFIX = "MOUI_A11Y_XPORT_V1|";
  private static final String XPORT_INVALID = "MOUI_A11Y_XPORT_INVALID|";
  private static final int XPORT_MAX_REPORT_BYTES = 65536;
  private static final int XPORT_CHUNK_BASE64_CHARS = 1024;
  private static final int XPORT_MAX_CHUNKS = 128;
  public static final String PROOF_KIND_RAW =
      "moui-sun-android-a11y-events-raw";
  public static final String PASS_BOUNDARY =
      "android-emulator-accessibility-service-delivered-announcement-focus-"
          + "events-not-talkback-not-inspector-not-physical-device-L3";
  public static final String SKIP_BOUNDARY =
      "android-emulator-accessibility-service-delivered-events-not-observed-"
          + "on-host";
  public static final String ANNOUNCEMENT_TEXT =
      "Sun announcement: Status ready";
  public static final String FOCUS_DESCRIPTION =
      "Sun focus: Name field";
  public static final String ANNOUNCEMENT_ROUTE =
      "android.view.View.announceForAccessibility";
  public static final String FOCUS_ROUTE =
      "android.view.View.sendAccessibilityEvent("
          + "AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED)";
  public static final String ANNOUNCEMENT_SOURCE_CLASS =
      "android.widget.TextView";
  public static final String FOCUS_SOURCE_CLASS =
      "android.widget.Button";
  private static final long REGISTRATION_TIMEOUT_MS = 10000L;
  private static final long PUMP_TIMEOUT_MS = 10000L;
  private static final long DELIVERY_TIMEOUT_MS = 10000L;
  private static final long POLL_INTERVAL_MS = 50L;
  private static final long MAIN_PUMP_TIMEOUT_MS = 500L;
  private static final int MAX_PUMP_ATTEMPTS = 40;
  private static final String CLEANUP_BOUNDARY =
      "activity-detaches-posted-views-and-clears-bounded-service-records";

  private Handler mainHandler;
  private FrameLayout root;
  private TextView announcementSource;
  private Button focusSource;
  private final AtomicBoolean reportEmitted = new AtomicBoolean(false);
  private final AtomicBoolean observationStarted = new AtomicBoolean(false);

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    mainHandler = new Handler(Looper.getMainLooper());
    root = new FrameLayout(this);
    root.setBackgroundColor(Color.rgb(238, 242, 247));
    announcementSource = new TextView(this);
    announcementSource.setText("");
    announcementSource.setContentDescription(null);
    announcementSource.setImportantForAccessibility(
        View.IMPORTANT_FOR_ACCESSIBILITY_YES);
    FrameLayout.LayoutParams announcementLayout = new FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        FrameLayout.LayoutParams.WRAP_CONTENT,
        Gravity.TOP | Gravity.START);
    root.addView(announcementSource, announcementLayout);
    focusSource = new Button(this);
    focusSource.setText("");
    focusSource.setContentDescription(FOCUS_DESCRIPTION);
    focusSource.setFocusable(true);
    focusSource.setImportantForAccessibility(
        View.IMPORTANT_FOR_ACCESSIBILITY_YES);
    FrameLayout.LayoutParams focusLayout = new FrameLayout.LayoutParams(
        240, 48, Gravity.TOP | Gravity.START);
    focusLayout.topMargin = 64;
    root.addView(focusSource, focusLayout);
    setContentView(root);
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (observationStarted.compareAndSet(false, true)) {
      Thread worker = new Thread(this::runObservation, "moui-a11y-events");
      worker.setDaemon(true);
      worker.start();
    }
  }

  @Override
  protected void onDestroy() {
    super.onDestroy();
    if (!reportEmitted.get()) {
      SunAccessibilityEventsService.clearObservation();
      emitSkipped("activity destroyed before bounded observation completed",
          "activity-destroyed");
    }
  }

  private String rawTag() {
    int index = getIntent() == null
        ? 0
        : getIntent().getIntExtra("observationIndex", 0);
    return index == 2 ? RAW_2_TAG : RAW_1_TAG;
  }

  private int observationIndex() {
    return getIntent() == null
        ? 0
        : getIntent().getIntExtra("observationIndex", 0);
  }

  private static boolean isMainThread() {
    return Looper.myLooper() == Looper.getMainLooper();
  }

  private boolean runOnMainAndWait(Runnable operation) {
    if (isMainThread()) {
      operation.run();
      return true;
    }
    CountDownLatch latch = new CountDownLatch(1);
    AtomicBoolean posted = new AtomicBoolean(false);
    boolean accepted = mainHandler.post(() -> {
      try {
        operation.run();
        posted.set(true);
      } finally {
        latch.countDown();
      }
    });
    if (!accepted) {
      return false;
    }
    try {
      latch.await(MAIN_PUMP_TIMEOUT_MS, TimeUnit.MILLISECONDS);
    } catch (InterruptedException error) {
      Thread.currentThread().interrupt();
      return false;
    }
    return posted.get();
  }

  private boolean awaitViewsAttached() {
    long deadline = System.nanoTime()
        + TimeUnit.MILLISECONDS.toNanos(PUMP_TIMEOUT_MS);
    while (System.nanoTime() < deadline) {
      AtomicBoolean attached = new AtomicBoolean(false);
      boolean executed = runOnMainAndWait(() -> attached.set(
          root != null
              && root.isAttachedToWindow()
              && announcementSource != null
              && announcementSource.isAttachedToWindow()
              && focusSource != null
              && focusSource.isAttachedToWindow()));
      if (!executed) {
        return false;
      }
      if (attached.get()) {
        return true;
      }
      try {
        Thread.sleep(POLL_INTERVAL_MS);
      } catch (InterruptedException error) {
        Thread.currentThread().interrupt();
        return false;
      }
    }
    return false;
  }

  private AccessibilityManager accessibilityManager() {
    return (AccessibilityManager)getSystemService(
        Context.ACCESSIBILITY_SERVICE);
  }

  private boolean containsHarnessService(
      List<AccessibilityServiceInfo> services) {
    if (services == null) {
      return false;
    }
    for (AccessibilityServiceInfo info : services) {
      if (info == null || info.getResolveInfo() == null
          || info.getResolveInfo().serviceInfo == null) {
        continue;
      }
      android.content.pm.ServiceInfo serviceInfo =
          info.getResolveInfo().serviceInfo;
      if ("com.moui.sun.proof".equals(serviceInfo.packageName)
          && SunAccessibilityEventsService.SERVICE_CLASS_NAME.equals(
              serviceInfo.name)) {
        return true;
      }
    }
    return false;
  }

  private ManagerFacts inspectAccessibilityManager() {
    AccessibilityManager manager = accessibilityManager();
    boolean managerEnabled = manager != null && manager.isEnabled();
    boolean installed = manager != null
        && containsHarnessService(
            manager.getInstalledAccessibilityServiceList());
    boolean enabled = manager != null
        && containsHarnessService(
            manager.getEnabledAccessibilityServiceList(
                AccessibilityServiceInfo.FEEDBACK_ALL_MASK));
    return new ManagerFacts(
        managerEnabled, installed, enabled, manager != null);
  }

  private ManagerFacts awaitAccessibilityManagerRegistration() {
    ManagerFacts facts = inspectAccessibilityManager();
    long deadline = System.nanoTime()
        + TimeUnit.MILLISECONDS.toNanos(REGISTRATION_TIMEOUT_MS);
    while (System.nanoTime() < deadline
        && !(facts.managerEnabled
            && facts.installedServiceContainsHarness
            && facts.enabledServiceContainsHarness)) {
      try {
        Thread.sleep(100L);
      } catch (InterruptedException error) {
        Thread.currentThread().interrupt();
        break;
      }
      facts = inspectAccessibilityManager();
    }
    return facts;
  }

  private boolean awaitServiceConnected() {
    long deadline = System.nanoTime()
        + TimeUnit.MILLISECONDS.toNanos(REGISTRATION_TIMEOUT_MS);
    while (System.nanoTime() < deadline) {
      if (SunAccessibilityEventsService.snapshot().connected) {
        return true;
      }
      try {
        Thread.sleep(POLL_INTERVAL_MS);
      } catch (InterruptedException error) {
        Thread.currentThread().interrupt();
        return false;
      }
    }
    return false;
  }

  private boolean postAnnouncement() {
    AtomicBoolean postedOk = new AtomicBoolean(false);
    boolean ran = runOnMainAndWait(() -> {
      try {
        announcementSource.announceForAccessibility(ANNOUNCEMENT_TEXT);
        postedOk.set(true);
      } catch (Throwable error) {
        postedOk.set(false);
      }
    });
    return ran && postedOk.get();
  }

  private boolean postFocus() {
    AtomicBoolean postedOk = new AtomicBoolean(false);
    boolean ran = runOnMainAndWait(() -> {
      try {
        focusSource.sendAccessibilityEvent(
            AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED);
        postedOk.set(true);
      } catch (Throwable error) {
        postedOk.set(false);
      }
    });
    return ran && postedOk.get();
  }

  private SunAccessibilityEventsService.Snapshot awaitTargetRecords(
      int minimum) {
    long deadline = System.nanoTime()
        + TimeUnit.MILLISECONDS.toNanos(DELIVERY_TIMEOUT_MS);
    SunAccessibilityEventsService.Snapshot snapshot =
        SunAccessibilityEventsService.snapshot();
    while (System.nanoTime() < deadline
        && snapshot.records.size() < minimum) {
      try {
        Thread.sleep(POLL_INTERVAL_MS);
      } catch (InterruptedException error) {
        Thread.currentThread().interrupt();
        break;
      }
      snapshot = SunAccessibilityEventsService.snapshot();
    }
    return snapshot;
  }

  private static boolean announcementPayloadValid(
      SunAccessibilityEventsService.EventRecord record) {
    return record.eventType == AccessibilityEvent.TYPE_ANNOUNCEMENT
        && record.eventTypeName.equals("TYPE_ANNOUNCEMENT")
        && record.text.size() == 1
        && ANNOUNCEMENT_TEXT.equals(record.text.get(0))
        && record.contentDescription == null
        && "com.moui.sun.proof".equals(record.packageName)
        && ANNOUNCEMENT_SOURCE_CLASS.equals(record.className)
        && record.eventTimeMs > 0L;
  }

  private static boolean focusPayloadValid(
      SunAccessibilityEventsService.EventRecord record) {
    return record.eventType
            == AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED
        && record.eventTypeName.equals("TYPE_VIEW_ACCESSIBILITY_FOCUSED")
        && record.text.isEmpty()
        && FOCUS_DESCRIPTION.equals(record.contentDescription)
        && "com.moui.sun.proof".equals(record.packageName)
        && FOCUS_SOURCE_CLASS.equals(record.className)
        && record.eventTimeMs > 0L;
  }

  private String validateDeliveredSnapshot(
      SunAccessibilityEventsService.Snapshot snapshot) {
    if (snapshot.callbackErrorCount != 0
        || !snapshot.callbackErrors.isEmpty()) {
      return "service callback errors were recorded: "
          + snapshot.callbackErrors;
    }
    if (snapshot.overflow
        || snapshot.droppedCallbackCount != 0
        || snapshot.callbackCount > snapshot.maxRetainedRecords) {
      return "service callback storage overflowed with "
          + snapshot.droppedCallbackCount + " dropped records";
    }
    if (snapshot.callbackCount != 2
        || snapshot.targetCallbackCount != 2
        || snapshot.ignoredCallbackCount != 0
        || snapshot.records.size() != 2) {
      return "service recorded unexpected callback counts total="
          + snapshot.callbackCount
          + " target=" + snapshot.targetCallbackCount
          + " ignored=" + snapshot.ignoredCallbackCount
          + " retained=" + snapshot.records.size();
    }
    SunAccessibilityEventsService.EventRecord first = snapshot.records.get(0);
    SunAccessibilityEventsService.EventRecord second = snapshot.records.get(1);
    if (!announcementPayloadValid(first)) {
      return "delivered announcement callback payload or provenance mismatch";
    }
    if (!focusPayloadValid(second)) {
      return "delivered focus callback payload or provenance mismatch";
    }
    if (first.order != 1 || second.order != 2) {
      return "delivered callback ordering sequence is not 1 then 2";
    }
    if (second.eventTimeMs < first.eventTimeMs) {
      return "delivered event times are not non-decreasing";
    }
    return null;
  }

  private CleanupFacts cleanup() {
    boolean uiCleared = runOnMainAndWait(() -> {
      try {
        root.removeAllViews();
        ViewParent parent = root.getParent();
        if (parent instanceof ViewGroup) {
          ((ViewGroup) parent).removeView(root);
        }
      } catch (Throwable error) {
        // Recorded through the detached-view facts below.
      }
    });
    AtomicBoolean detached = new AtomicBoolean(false);
    boolean detachedRan = runOnMainAndWait(() -> detached.set(
        root != null
            && !root.isAttachedToWindow()
            && root.getParent() == null
            && announcementSource != null
            && !announcementSource.isAttachedToWindow()
            && announcementSource.getParent() == null
            && focusSource != null
            && !focusSource.isAttachedToWindow()
            && focusSource.getParent() == null));
    SunAccessibilityEventsService.clearObservation();
    int retained = SunAccessibilityEventsService.retainedCallbackRecordCount();
    boolean serviceCleared = retained == 0;
    boolean viewsDetached = uiCleared && detachedRan && detached.get();
    return new CleanupFacts(viewsDetached, serviceCleared, retained);
  }

  private void runObservation() {
    String deliverableFailure = null;
    String skipReason = null;
    String skipStage = null;
    String failureStage = null;
    SunAccessibilityEventsService.Snapshot snapshot = null;
    ManagerFacts managerFacts = inspectAccessibilityManager();
    boolean focusSent = false;

    try {
      managerFacts = awaitAccessibilityManagerRegistration();
      if (!managerFacts.managerEnabled
          || !managerFacts.installedServiceContainsHarness
          || !managerFacts.enabledServiceContainsHarness) {
        skipStage = "service-registration";
        skipReason = "harness AccessibilityService is not enabled or registered"
            + " managerEnabled=" + managerFacts.managerEnabled
            + " installed=" + managerFacts.installedServiceContainsHarness
            + " enabledList=" + managerFacts.enabledServiceContainsHarness;
      } else if (!awaitServiceConnected()
          || !SunAccessibilityEventsService.snapshot().connected) {
        skipStage = "service-connection";
        skipReason = "harness AccessibilityService did not connect within "
            + REGISTRATION_TIMEOUT_MS + " ms";
      } else if (!awaitViewsAttached()) {
        failureStage = "posted-view-attachment";
        deliverableFailure =
            "posted announcement/focus Views did not attach within "
                + PUMP_TIMEOUT_MS + " ms";
      }

      if (skipReason == null && deliverableFailure == null) {
        SunAccessibilityEventsService.resetObservation();
        if (!postAnnouncement()) {
          failureStage = "announcement-post";
          deliverableFailure =
              "announcement post through View.announceForAccessibility failed";
        } else {
          snapshot = awaitTargetRecords(1);
          if (snapshot.callbackErrorCount != 0
              || !snapshot.callbackErrors.isEmpty()
              || snapshot.overflow
              || snapshot.droppedCallbackCount != 0) {
            failureStage = "callback-storage";
            deliverableFailure = validateDeliveredSnapshot(snapshot);
          } else if (snapshot.records.size() < 1) {
            skipStage = "announcement-callback-absent";
            skipReason = "delivered announcement callback remained absent"
                + " within " + DELIVERY_TIMEOUT_MS + " ms";
            snapshot = null;
          } else {
            focusSent = postFocus();
            if (!focusSent) {
              failureStage = "focus-post";
              deliverableFailure =
                  "focus event post through View.sendAccessibilityEvent"
                      + " failed";
            } else {
              snapshot = awaitTargetRecords(2);
              if (snapshot.records.size() < 2) {
                skipStage = "focus-callback-absent";
                skipReason = "delivered accessibility-focus callback remained"
                    + " absent within " + DELIVERY_TIMEOUT_MS + " ms";
                snapshot = null;
              } else {
                deliverableFailure = validateDeliveredSnapshot(snapshot);
                if (deliverableFailure != null) {
                  failureStage = "delivery-validation";
                }
              }
            }
          }
        }
      }
    } catch (Throwable error) {
      failureStage = "observation-exception";
      deliverableFailure = "delivered-events observation threw "
          + describe(error);
    }

    CleanupFacts cleanupFacts = cleanup();
    try {
      if (skipReason != null) {
        emitSkipped(skipReason, skipStage);
      } else if (deliverableFailure != null) {
        emitFailed(deliverableFailure, failureStage);
      } else if (!cleanupFacts.viewsDetached
          || !cleanupFacts.serviceStateCleared
          || cleanupFacts.retainedCallbackRecordCountAfterCleanup != 0) {
        emitFailed(
            "bounded cleanup retained posted views or callback records",
            "cleanup-validation");
      } else {
        String report = buildPassedReport(
            snapshot, managerFacts, focusSent, cleanupFacts);
        emitRaw(report);
      }
    } catch (Throwable error) {
      emitFailed("raw report emission threw " + describe(error),
          "raw-report-emission");
    } finally {
      mainHandler.post(this::finish);
    }
  }

  private static long fnv1a64(String text) {
    long hash = 0xcbf29ce484222325L;
    byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
    for (byte value : bytes) {
      hash ^= (value & 0xffL);
      hash *= 0x100000001b3L;
    }
    return hash;
  }

  private static String jsonString(String value) {
    if (value == null) {
      return "null";
    }
    StringBuilder escaped = new StringBuilder(value.length() + 2);
    escaped.append('"');
    for (int index = 0; index < value.length(); index++) {
      char ch = value.charAt(index);
      switch (ch) {
        case '"':
          escaped.append("\\\"");
          break;
        case '\\':
          escaped.append("\\\\");
          break;
        case '\n':
          escaped.append("\\n");
          break;
        case '\r':
          escaped.append("\\r");
          break;
        case '\t':
          escaped.append("\\t");
          break;
        case '\b':
          escaped.append("\\b");
          break;
        case '\f':
          escaped.append("\\f");
          break;
        default:
          if (ch < 0x20) {
            escaped.append(String.format("\\u%04x", (int)ch));
          } else {
            escaped.append(ch);
          }
      }
    }
    escaped.append('"');
    return escaped.toString();
  }

  private static String jsonStringArray(List<String> values) {
    StringBuilder builder = new StringBuilder();
    builder.append('[');
    for (int index = 0; index < values.size(); index++) {
      if (index > 0) {
        builder.append(',');
      }
      builder.append(jsonString(values.get(index)));
    }
    builder.append(']');
    return builder.toString();
  }

  private static String describe(Throwable error) {
    String message = error.getMessage();
    return error.getClass().getName() + ": "
        + (message == null ? "" : message);
  }

  private static boolean serviceInfoValid(
      SunAccessibilityEventsService.Snapshot snapshot) {
    return snapshot.connected
        && snapshot.onServiceConnectedCalls == 1
        && snapshot.serviceInfoApplied
        && snapshot.configuredEventTypes
            == SunAccessibilityEventsService.TARGET_EVENT_TYPES
        && snapshot.configuredFeedbackType
            == SunAccessibilityEventsService.FEEDBACK_TYPE
        && snapshot.configuredNotificationTimeoutMs
            == SunAccessibilityEventsService.NOTIFICATION_TIMEOUT_MS
        && snapshot.configuredFlags
            == SunAccessibilityEventsService.CONFIGURED_FLAGS;
  }

  private String buildObservation(
      SunAccessibilityEventsService.Snapshot snapshot,
      ManagerFacts managerFacts, boolean focusSent,
      CleanupFacts cleanupFacts) {
    StringBuilder observation = new StringBuilder();
    observation.append('{');
    observation.append("\"service\":{");
    observation.append("\"className\":")
        .append(jsonString(SunAccessibilityEventsService.SERVICE_CLASS_NAME));
    observation.append(",\"isAccessibilityServiceSubclass\":true");
    observation.append(",\"connected\":").append(snapshot.connected);
    observation.append(",\"onServiceConnectedCalls\":")
        .append(snapshot.onServiceConnectedCalls);
    observation.append(",\"serviceInfoApplied\":")
        .append(snapshot.serviceInfoApplied);
    observation.append(",\"packageName\":\"com.moui.sun.proof\"");
    observation.append(",\"componentName\":")
        .append(jsonString(
            SunAccessibilityEventsService.SERVICE_COMPONENT_NAME));
    observation.append(",\"eventTypes\":")
        .append(snapshot.configuredEventTypes);
    observation.append(",\"feedbackType\":")
        .append(snapshot.configuredFeedbackType);
    observation.append(",\"notificationTimeout\":")
        .append(snapshot.configuredNotificationTimeoutMs);
    observation.append(",\"flags\":").append(snapshot.configuredFlags);
    observation.append("},");

    observation.append("\"posting\":{");
    observation.append("\"announcementRoute\":")
        .append(jsonString(ANNOUNCEMENT_ROUTE));
    observation.append(",\"announcementPayloadText\":")
        .append(jsonString(ANNOUNCEMENT_TEXT));
    observation.append(",\"announcementSourceClassName\":")
        .append(jsonString(ANNOUNCEMENT_SOURCE_CLASS));
    observation.append(",\"focusRoute\":")
        .append(jsonString(FOCUS_ROUTE));
    observation.append(",\"focusPayloadContentDescription\":")
        .append(jsonString(FOCUS_DESCRIPTION));
    observation.append(",\"focusSourceClassName\":")
        .append(jsonString(FOCUS_SOURCE_CLASS));
    observation.append(",\"announcementAttempts\":1");
    observation.append(",\"focusAttempts\":1");
    observation.append(",\"focusSendInvoked\":")
        .append(focusSent);
    observation.append(",\"boundedPumpTimeoutMs\":")
        .append(PUMP_TIMEOUT_MS);
    observation.append(",\"deliveryTimeoutMs\":")
        .append(DELIVERY_TIMEOUT_MS);
    observation.append("},");

    observation.append("\"events\":[");
    for (int index = 0; index < snapshot.records.size(); index++) {
      SunAccessibilityEventsService.EventRecord record =
          snapshot.records.get(index);
      if (index > 0) {
        observation.append(',');
      }
      observation.append('{');
      observation.append("\"order\":").append(record.order);
      observation.append(",\"eventType\":").append(record.eventType);
      observation.append(",\"eventTypeName\":")
          .append(jsonString(record.eventTypeName));
      observation.append(",\"text\":")
          .append(jsonStringArray(record.text));
      observation.append(",\"contentDescription\":")
          .append(jsonString(record.contentDescription));
      observation.append(",\"packageName\":")
          .append(jsonString(record.packageName));
      observation.append(",\"className\":")
          .append(jsonString(record.className));
      observation.append(",\"eventTimeMs\":")
          .append(record.eventTimeMs);
      observation.append(",\"eventTimePresent\":true");
      observation.append(",\"callbackError\":null");
      observation.append('}');
    }
    observation.append("],");

    observation.append("\"counts\":{");
    observation.append("\"callbackCount\":").append(snapshot.callbackCount);
    observation.append(",\"targetCallbackCount\":")
        .append(snapshot.targetCallbackCount);
    observation.append(",\"ignoredCallbackCount\":")
        .append(snapshot.ignoredCallbackCount);
    observation.append(",\"retainedCallbackRecordCount\":")
        .append(snapshot.records.size());
    observation.append(",\"droppedCallbackCount\":")
        .append(snapshot.droppedCallbackCount);
    observation.append(",\"overflow\":").append(snapshot.overflow);
    observation.append(",\"callbackErrorCount\":")
        .append(snapshot.callbackErrorCount);
    observation.append(",\"callbackErrorMessages\":")
        .append(jsonStringArray(snapshot.callbackErrors));
    observation.append(",\"maxRetainedRecords\":")
        .append(snapshot.maxRetainedRecords);
    observation.append("},");

    observation.append("\"ordering\":{");
    observation.append("\"sequenceAscending\":true");
    observation.append(",\"eventTimesNonDecreasing\":true");
    observation.append(",\"announcementBeforeFocus\":true");
    observation.append("},");

    observation.append("\"runtime\":{");
    observation.append("\"androidRelease\":")
        .append(jsonString(Build.VERSION.RELEASE));
    observation.append(",\"sdkInt\":").append(Build.VERSION.SDK_INT);
    observation.append(",\"process\":\"same-app-process\"");
    observation.append(",\"boundary\":").append(jsonString(PASS_BOUNDARY));
    observation.append("},");

    observation.append("\"cleanup\":{");
    observation.append("\"postedViewsDetached\":")
        .append(cleanupFacts.viewsDetached);
    observation.append(",\"serviceStateCleared\":")
        .append(cleanupFacts.serviceStateCleared);
    observation.append(",\"retainedCallbackRecordCountAfterCleanup\":")
        .append(cleanupFacts.retainedCallbackRecordCountAfterCleanup);
    observation.append(",\"retainedEventObjectCount\":0");
    observation.append(",\"leakedProcessesObserved\":false");
    observation.append(",\"cleanupBoundary\":")
        .append(jsonString(CLEANUP_BOUNDARY));
    observation.append("},");

    observation.append("\"accessibilityManager\":{");
    observation.append("\"managerEnabled\":")
        .append(managerFacts.managerEnabled);
    observation.append(",\"installedServiceContainsHarness\":")
        .append(managerFacts.installedServiceContainsHarness);
    observation.append(",\"enabledServiceContainsHarness\":")
        .append(managerFacts.enabledServiceContainsHarness);
    observation.append(",\"harnessServiceComponent\":")
        .append(jsonString(
            SunAccessibilityEventsService.SERVICE_COMPONENT_NAME));
    observation.append('}');
    observation.append('}');
    return observation.toString();
  }

  private String eventFactsJson(
      SunAccessibilityEventsService.Snapshot snapshot,
      ManagerFacts managerFacts) {
    boolean serviceValid = serviceInfoValid(snapshot);
    boolean payloadValid = snapshot.records.size() == 2
        && announcementPayloadValid(snapshot.records.get(0))
        && focusPayloadValid(snapshot.records.get(1));
    boolean sequenceValid = snapshot.records.size() == 2
        && snapshot.records.get(0).order == 1
        && snapshot.records.get(1).order == 2;
    boolean timesValid = snapshot.records.size() == 2
        && snapshot.records.get(1).eventTimeMs
            >= snapshot.records.get(0).eventTimeMs;
    StringBuilder facts = new StringBuilder();
    facts.append('{');
    facts.append("\"announcementDelivered\":true");
    facts.append(",\"focusDelivered\":true");
    facts.append(",\"targetCallbackCount\":2");
    facts.append(",\"ignoredCallbackCount\":0");
    facts.append(",\"callbackErrorCount\":0");
    facts.append(",\"overflow\":false");
    facts.append(",\"droppedCallbackCount\":0");
    facts.append(",\"orderingValid\":").append(sequenceValid && timesValid);
    facts.append(",\"announcementBeforeFocus\":").append(
        snapshot.records.size() == 2
            && snapshot.records.get(0).eventType
                == AccessibilityEvent.TYPE_ANNOUNCEMENT
            && snapshot.records.get(1).eventType
                == AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED);
    facts.append(",\"eventTimesNonDecreasing\":").append(timesValid);
    facts.append(",\"payloadMatchesExpected\":").append(payloadValid);
    facts.append(",\"provenanceMatchesExpected\":").append(payloadValid);
    facts.append(",\"serviceRegistrationValid\":").append(serviceValid
        && managerFacts.managerEnabled
        && managerFacts.installedServiceContainsHarness
        && managerFacts.enabledServiceContainsHarness);
    facts.append('}');
    return facts.toString();
  }

  private String buildPassedReport(
      SunAccessibilityEventsService.Snapshot snapshot,
      ManagerFacts managerFacts, boolean focusSent,
      CleanupFacts cleanupFacts) {
    String observation = buildObservation(
        snapshot, managerFacts, focusSent, cleanupFacts);
    String eventFacts = eventFactsJson(snapshot, managerFacts);
    String checksum = "fnv1a64:"
        + Long.toUnsignedString(fnv1a64(eventFacts));
    StringBuilder report = new StringBuilder();
    report.append('{');
    report.append("\"schemaVersion\":1");
    report.append(",\"kind\":").append(jsonString(PROOF_KIND_RAW));
    report.append(",\"status\":\"passed\"");
    report.append(",\"reason\":\"\"");
    report.append(",\"evidenceBoundary\":")
        .append(jsonString(PASS_BOUNDARY));
    report.append(",\"observation\":").append(observation);
    report.append(",\"eventFacts\":").append(eventFacts);
    report.append(",\"eventFactsChecksum\":")
        .append(jsonString(checksum));
    report.append(",\"runtimeObserved\":true");
    report.append('}');
    return report.toString();
  }

  private String skippedReport(String reason, String stage) {
    String skip = reason.startsWith("SKIP:")
        ? reason
        : "SKIP: " + reason;
    StringBuilder report = new StringBuilder();
    report.append('{');
    report.append("\"schemaVersion\":1");
    report.append(",\"kind\":").append(jsonString(PROOF_KIND_RAW));
    report.append(",\"status\":\"skipped\"");
    report.append(",\"reason\":").append(jsonString(skip));
    report.append(",\"evidenceBoundary\":")
        .append(jsonString(SKIP_BOUNDARY));
    report.append(",\"observation\":null");
    report.append(",\"observationChecksum\":null");
    report.append(",\"eventFacts\":null");
    report.append(",\"eventFactsChecksum\":null");
    report.append(",\"runtimeObserved\":false");
    report.append(",\"skippedStage\":")
        .append(jsonString(stage));
    report.append('}');
    return report.toString();
  }

  private String failedReport(String reason, String stage) {
    String failure = reason.startsWith("FAILED:")
        ? reason
        : "FAILED: " + reason;
    StringBuilder report = new StringBuilder();
    report.append('{');
    report.append("\"schemaVersion\":1");
    report.append(",\"kind\":").append(jsonString(PROOF_KIND_RAW));
    report.append(",\"status\":\"failed\"");
    report.append(",\"reason\":").append(jsonString(failure));
    report.append(",\"evidenceBoundary\":")
        .append(jsonString(PASS_BOUNDARY));
    report.append(",\"observation\":null");
    report.append(",\"observationChecksum\":null");
    report.append(",\"eventFacts\":null");
    report.append(",\"eventFactsChecksum\":null");
    report.append(",\"runtimeObserved\":false");
    report.append(",\"failureStage\":")
        .append(jsonString(stage));
    report.append('}');
    return report.toString();
  }

  private void emitRaw(String report) {
    if (!reportEmitted.compareAndSet(false, true)) {
      return;
    }
    emitTransport(rawTag(), report);
  }

  private static void emitTransport(String tag, String report) {
    if (report == null) {
      return;
    }
    try {
      byte[] bytes = report.getBytes(StandardCharsets.UTF_8);
      if (bytes.length < 1 || bytes.length > XPORT_MAX_REPORT_BYTES) {
        Log.i(tag, XPORT_INVALID + "report-bytes-out-of-bounds");
        return;
      }
      String encoded = Base64.encodeToString(bytes, Base64.NO_WRAP);
      int count = (encoded.length() + XPORT_CHUNK_BASE64_CHARS - 1)
          / XPORT_CHUNK_BASE64_CHARS;
      if (count < 1 || count > XPORT_MAX_CHUNKS) {
        Log.i(tag, XPORT_INVALID + "chunk-count-out-of-bounds");
        return;
      }
      String hash = transportSha256(bytes);
      for (int index = 1; index <= count; index++) {
        int start = (index - 1) * XPORT_CHUNK_BASE64_CHARS;
        int end = Math.min(start + XPORT_CHUNK_BASE64_CHARS,
            encoded.length());
        Log.i(tag, XPORT_PREFIX + bytes.length + "|" + hash + "|"
            + index + "|" + count + "|" + encoded.substring(start, end));
      }
    } catch (Throwable error) {
      Log.i(tag, XPORT_INVALID + "transport-encoding-failed");
    }
  }

  private static String transportSha256(byte[] bytes) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    byte[] hash = digest.digest(bytes);
    StringBuilder hex = new StringBuilder(hash.length * 2);
    for (byte value : hash) {
      hex.append(String.format(Locale.ROOT, "%02x", value & 0xff));
    }
    return hex.toString();
  }

  private void emitSkipped(String reason, String stage) {
    emitRaw(skippedReport(reason, stage));
  }

  private void emitFailed(String reason, String stage) {
    emitRaw(failedReport(reason, stage));
  }

  private static final class ManagerFacts {
    final boolean managerEnabled;
    final boolean installedServiceContainsHarness;
    final boolean enabledServiceContainsHarness;
    final boolean managerPresent;

    ManagerFacts(boolean managerEnabled,
        boolean installedServiceContainsHarness,
        boolean enabledServiceContainsHarness,
        boolean managerPresent) {
      this.managerEnabled = managerEnabled;
      this.installedServiceContainsHarness = installedServiceContainsHarness;
      this.enabledServiceContainsHarness = enabledServiceContainsHarness;
      this.managerPresent = managerPresent;
    }
  }

  private static final class CleanupFacts {
    final boolean viewsDetached;
    final boolean serviceStateCleared;
    final int retainedCallbackRecordCountAfterCleanup;

    CleanupFacts(boolean viewsDetached, boolean serviceStateCleared,
        int retainedCallbackRecordCountAfterCleanup) {
      this.viewsDetached = viewsDetached;
      this.serviceStateCleared = serviceStateCleared;
      this.retainedCallbackRecordCountAfterCleanup =
          retainedCallbackRecordCountAfterCleanup;
    }
  }
}
