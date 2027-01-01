package com.moui.sun.proof;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.view.accessibility.AccessibilityEvent;
import java.util.ArrayList;
import java.util.List;

/**
 * Bounded harness AccessibilityService used only to observe real delivered
 * announcement and accessibility-focus callbacks on the managed emulator.
 *
 * <p>The service is declared exported with BIND_ACCESSIBILITY_SERVICE and is
 * enabled by the proof runner through Android's secure accessibility settings.
 * It retains a bounded, synchronized record of callbacks received in the app
 * process. It does not implement TalkBack, perform screen-reader navigation,
 * or claim screen-reader delivery.</p>
 */
public final class SunAccessibilityEventsService extends AccessibilityService {
  public static final String SERVICE_CLASS_NAME =
      "com.moui.sun.proof.SunAccessibilityEventsService";
  public static final String SERVICE_COMPONENT_NAME =
      "com.moui.sun.proof/com.moui.sun.proof.SunAccessibilityEventsService";
  public static final int TARGET_EVENT_TYPES =
      AccessibilityEvent.TYPE_ANNOUNCEMENT
          | AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED;
  public static final int FEEDBACK_TYPE =
      AccessibilityServiceInfo.FEEDBACK_GENERIC;
  public static final int CONFIGURED_FLAGS =
      AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS
          | AccessibilityServiceInfo.FLAG_REQUEST_ACCESSIBILITY_FOCUS;
  public static final int NOTIFICATION_TIMEOUT_MS = 100;
  public static final int MAX_RETAINED_RECORDS = 64;

  private static final Object STATE_LOCK = new Object();
  private static boolean connected = false;
  private static int onServiceConnectedCalls = 0;
  private static boolean serviceInfoApplied = false;
  private static int configuredEventTypes = TARGET_EVENT_TYPES;
  private static int configuredFeedbackType = FEEDBACK_TYPE;
  private static int configuredNotificationTimeoutMs =
      NOTIFICATION_TIMEOUT_MS;
  private static int configuredFlags = CONFIGURED_FLAGS;
  private static int callbackCount = 0;
  private static int targetCallbackCount = 0;
  private static int ignoredCallbackCount = 0;
  private static int droppedCallbackCount = 0;
  private static boolean overflow = false;
  private static int callbackErrorCount = 0;
  private static final List<String> callbackErrors = new ArrayList<>();
  private static final List<EventRecord> records = new ArrayList<>();

  /** Immutable per-callback snapshot used while building the raw report. */
  public static final class EventRecord {
    public final int order;
    public final int eventType;
    public final String eventTypeName;
    public final List<String> text;
    public final String contentDescription;
    public final String packageName;
    public final String className;
    public final long eventTimeMs;

    EventRecord(int order, int eventType, String eventTypeName,
        List<String> text, String contentDescription, String packageName,
        String className, long eventTimeMs) {
      this.order = order;
      this.eventType = eventType;
      this.eventTypeName = eventTypeName;
      this.text = text;
      this.contentDescription = contentDescription;
      this.packageName = packageName;
      this.className = className;
      this.eventTimeMs = eventTimeMs;
    }
  }

  /** Immutable synchronized state snapshot. */
  public static final class Snapshot {
    public final boolean connected;
    public final int onServiceConnectedCalls;
    public final boolean serviceInfoApplied;
    public final int configuredEventTypes;
    public final int configuredFeedbackType;
    public final int configuredNotificationTimeoutMs;
    public final int configuredFlags;
    public final int callbackCount;
    public final int targetCallbackCount;
    public final int ignoredCallbackCount;
    public final int droppedCallbackCount;
    public final boolean overflow;
    public final int callbackErrorCount;
    public final List<String> callbackErrors;
    public final List<EventRecord> records;
    public final int retainedCallbackRecordCount;
    public final int maxRetainedRecords;

    Snapshot(boolean connected, int onServiceConnectedCalls,
        boolean serviceInfoApplied, int configuredEventTypes,
        int configuredFeedbackType, int configuredNotificationTimeoutMs,
        int configuredFlags, int callbackCount, int targetCallbackCount,
        int ignoredCallbackCount, int droppedCallbackCount, boolean overflow,
        int callbackErrorCount, List<String> callbackErrors,
        List<EventRecord> records, int retainedCallbackRecordCount,
        int maxRetainedRecords) {
      this.connected = connected;
      this.onServiceConnectedCalls = onServiceConnectedCalls;
      this.serviceInfoApplied = serviceInfoApplied;
      this.configuredEventTypes = configuredEventTypes;
      this.configuredFeedbackType = configuredFeedbackType;
      this.configuredNotificationTimeoutMs =
          configuredNotificationTimeoutMs;
      this.configuredFlags = configuredFlags;
      this.callbackCount = callbackCount;
      this.targetCallbackCount = targetCallbackCount;
      this.ignoredCallbackCount = ignoredCallbackCount;
      this.droppedCallbackCount = droppedCallbackCount;
      this.overflow = overflow;
      this.callbackErrorCount = callbackErrorCount;
      this.callbackErrors = new ArrayList<>(callbackErrors);
      this.records = new ArrayList<>(records);
      this.retainedCallbackRecordCount = retainedCallbackRecordCount;
      this.maxRetainedRecords = maxRetainedRecords;
    }
  }

  private static String describe(Throwable error) {
    String message = error.getMessage();
    return error.getClass().getName() + ": "
        + (message == null ? "" : message);
  }

  @Override
  public void onServiceConnected() {
    super.onServiceConnected();
    boolean applied = false;
    try {
      AccessibilityServiceInfo info = getServiceInfo();
      if (info != null) {
        info.setEventTypes(TARGET_EVENT_TYPES);
        info.setFeedbackType(FEEDBACK_TYPE);
        info.setNotificationTimeout(NOTIFICATION_TIMEOUT_MS);
        info.setFlags(CONFIGURED_FLAGS);
        setServiceInfo(info);
        applied = true;
      }
    } catch (Throwable error) {
      synchronized (STATE_LOCK) {
        callbackErrorCount += 1;
        callbackErrors.add("onServiceConnected: " + describe(error));
      }
    }
    synchronized (STATE_LOCK) {
      connected = true;
      onServiceConnectedCalls += 1;
      serviceInfoApplied = applied;
      configuredEventTypes = TARGET_EVENT_TYPES;
      configuredFeedbackType = FEEDBACK_TYPE;
      configuredNotificationTimeoutMs = NOTIFICATION_TIMEOUT_MS;
      configuredFlags = CONFIGURED_FLAGS;
    }
  }

  @Override
  public void onAccessibilityEvent(AccessibilityEvent event) {
    try {
      synchronized (STATE_LOCK) {
        callbackCount += 1;
        if (event == null) {
          callbackErrorCount += 1;
          callbackErrors.add("onAccessibilityEvent received null event");
          return;
        }
        int eventType = event.getEventType();
        if (eventType != AccessibilityEvent.TYPE_ANNOUNCEMENT
            && eventType != AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED) {
          ignoredCallbackCount += 1;
          return;
        }
        targetCallbackCount += 1;
        if (records.size() >= MAX_RETAINED_RECORDS) {
          droppedCallbackCount += 1;
          overflow = true;
          return;
        }
        List<String> text = new ArrayList<>();
        List<CharSequence> eventText = event.getText();
        if (eventText != null) {
          for (CharSequence item : eventText) {
            text.add(item == null ? null : item.toString());
          }
        }
        CharSequence description = event.getContentDescription();
        CharSequence packageName = event.getPackageName();
        CharSequence className = event.getClassName();
        String typeName = eventType == AccessibilityEvent.TYPE_ANNOUNCEMENT
            ? "TYPE_ANNOUNCEMENT"
            : "TYPE_VIEW_ACCESSIBILITY_FOCUSED";
        records.add(new EventRecord(
            records.size() + 1,
            eventType,
            typeName,
            text,
            description == null ? null : description.toString(),
            packageName == null ? null : packageName.toString(),
            className == null ? null : className.toString(),
            event.getEventTime()));
      }
    } catch (Throwable error) {
      synchronized (STATE_LOCK) {
        callbackErrorCount += 1;
        callbackErrors.add("onAccessibilityEvent: " + describe(error));
      }
    }
  }

  @Override
  public void onInterrupt() {
  }

  @Override
  public void onDestroy() {
    synchronized (STATE_LOCK) {
      connected = false;
    }
    super.onDestroy();
  }

  /** Reset only per-observation callback records, preserving connection facts. */
  public static void resetObservation() {
    synchronized (STATE_LOCK) {
      callbackCount = 0;
      targetCallbackCount = 0;
      ignoredCallbackCount = 0;
      droppedCallbackCount = 0;
      overflow = false;
      callbackErrorCount = 0;
      callbackErrors.clear();
      records.clear();
    }
  }

  /** Clear all retained callback state; connection facts remain static facts. */
  public static void clearObservation() {
    resetObservation();
  }

  public static Snapshot snapshot() {
    synchronized (STATE_LOCK) {
      return new Snapshot(
          connected,
          onServiceConnectedCalls,
          serviceInfoApplied,
          configuredEventTypes,
          configuredFeedbackType,
          configuredNotificationTimeoutMs,
          configuredFlags,
          callbackCount,
          targetCallbackCount,
          ignoredCallbackCount,
          droppedCallbackCount,
          overflow,
          callbackErrorCount,
          callbackErrors,
          records,
          records.size(),
          MAX_RETAINED_RECORDS);
    }
  }

  public static int retainedCallbackRecordCount() {
    synchronized (STATE_LOCK) {
      return records.size();
    }
  }
}
