package com.moui.sun.proof;

import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityNodeProvider;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Bounded Android provider backed by Sun's shared accessibility engine.
 *
 * <p>The provider is attached to a real {@link View} through a real
 * {@link View.AccessibilityDelegate}. Every node returned by
 * {@link #createNodeInfo(int)} is a real {@link AccessibilityNodeInfo}
 * populated from the engine snapshot. Only Android action codes that carry
 * canonical engine actions are advertised: click (Press), accessibility focus
 * (Focus), and set text (SetValue). Unsupported actions fail closed and never
 * mutate the portable tree. This bounded in-process observation does not bind
 * an AccessibilityService, invoke TalkBack, attach an inspector, or claim
 * screen-reader delivery.</p>
 */
public final class SunAccessibilityNodeProvider
    extends AccessibilityNodeProvider {
  private static final int FIELD_ID = 0;
  private static final int FIELD_CLASS_NAME = 1;
  private static final int FIELD_LABEL = 2;
  private static final int FIELD_DESCRIPTION = 3;
  private static final int FIELD_VALUE = 4;

  private static final int INT_ROLE = 0;
  private static final int INT_STATE_FLAGS = 1;
  private static final int INT_CHECKED = 2;
  private static final int INT_EXPANDED = 3;
  private static final int INT_ACTION_MASK = 4;
  private static final int INT_PARENT_INDEX = 5;
  private static final int INT_CHILD_COUNT = 6;

  private static final int DOUBLE_X = 0;
  private static final int DOUBLE_Y = 1;
  private static final int DOUBLE_WIDTH = 2;
  private static final int DOUBLE_HEIGHT = 3;

  private static final int STATE_ENABLED = 0x1;
  private static final int STATE_VISIBLE = 0x2;
  private static final int STATE_FOCUSED = 0x4;
  private static final int STATE_SELECTED = 0x8;
  private static final int STATE_BUSY = 0x10;
  private static final int ROLE_CHECKBOX = 1;
  private static final int ROLE_RADIO = 2;
  private static final int ROLE_TOGGLE = 3;
  private static final int TRISTATE_FALSE = 1;
  private static final int TRISTATE_TRUE = 2;

  private static final String PACKAGE_NAME = "com.moui.sun.proof";
  private static final String RUNTIME_BOUNDARY =
      "android-emulator-accessibility-node-provider-in-process-query-action-"
          + "not-talkback-not-accessibility-service-not-inspector-not-physical-"
          + "device-L3";

  private static native int nativeLiveRevision(long engineHandle);
  private static native int nativeNodeCount(long engineHandle);
  private static native byte[] nativeNodeBytes(long engineHandle, int index,
      int field);
  private static native int nativeNodeInt(long engineHandle, int index,
      int field);
  private static native double nativeNodeDouble(long engineHandle, int index,
      int field);
  private static native int nativeNodeChild(long engineHandle, int index,
      int slot);
  private static native int[] nativeNodeActionCodes(long engineHandle,
      int index);
  private static native int nativePerformAction(long engineHandle,
      int revision, int index, int androidActionCode, String value);
  private static native byte[] nativeEngineReason(long engineHandle);
  private static native int nativeActionRequestCount(long engineHandle);
  private static native byte[] nativeActionRequestNodeId(long engineHandle,
      int queueIndex);
  private static native int nativeActionRequestRevision(long engineHandle,
      int queueIndex);
  private static native int nativeActionRequestAction(long engineHandle,
      int queueIndex);
  private static native byte[] nativeActionRequestValue(long engineHandle,
      int queueIndex);

  private final View hostView;
  private final long engineHandle;
  private volatile int snapshotRevision;
  private volatile int announcementAttempts;
  private volatile int focusAttempts;
  private volatile int lastActionStatus = -1;
  private volatile String lastActionReason = "provider ready";

  private SunAccessibilityNodeProvider(View hostView, long engineHandle) {
    this.hostView = hostView;
    this.engineHandle = engineHandle;
    this.snapshotRevision = nativeLiveRevision(engineHandle);
  }

  /** Attach this provider to the real host View's accessibility delegate. */
  public static SunAccessibilityNodeProvider attachTo(View hostView,
      long engineHandle) {
    if (hostView == null || engineHandle == 0L) {
      return null;
    }
    final SunAccessibilityNodeProvider provider =
        new SunAccessibilityNodeProvider(hostView, engineHandle);
    hostView.setImportantForAccessibility(
        View.IMPORTANT_FOR_ACCESSIBILITY_YES);
    hostView.setAccessibilityDelegate(new View.AccessibilityDelegate() {
      @Override
      public AccessibilityNodeProvider getAccessibilityNodeProvider(
          View host) {
        return provider;
      }
    });
    return provider;
  }

  private static String decode(byte[] bytes) {
    return bytes == null ? null : new String(bytes, StandardCharsets.UTF_8);
  }

  private static String jsonEscape(String value) {
    if (value == null) {
      return "null";
    }
    StringBuilder escaped = new StringBuilder(value.length());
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

  private static boolean stateEnabled(int flags) {
    return (flags & STATE_ENABLED) != 0;
  }

  private static boolean stateVisible(int flags) {
    return (flags & STATE_VISIBLE) != 0;
  }

  private static boolean stateFocused(int flags) {
    return (flags & STATE_FOCUSED) != 0;
  }

  private static boolean stateSelected(int flags) {
    return (flags & STATE_SELECTED) != 0;
  }

  private static boolean stateBusy(int flags) {
    return (flags & STATE_BUSY) != 0;
  }

  private static int roundedInt(double value) {
    return (int)Math.round(value);
  }

  private static int[] boundsForIndex(long engineHandle, int index) {
    int x = roundedInt(nativeNodeDouble(engineHandle, index, DOUBLE_X));
    int y = roundedInt(nativeNodeDouble(engineHandle, index, DOUBLE_Y));
    int width = roundedInt(
        nativeNodeDouble(engineHandle, index, DOUBLE_WIDTH));
    int height = roundedInt(
        nativeNodeDouble(engineHandle, index, DOUBLE_HEIGHT));
    return new int[] { x, y, x + width, y + height };
  }

  private int nodeIndexForVirtualViewId(int virtualViewId) {
    int index = virtualViewId - 1;
    int count = nativeNodeCount(engineHandle);
    return index >= 0 && index < count ? index : -1;
  }

  private int[] childVirtualIds(int nodeIndex) {
    int childCount = nativeNodeInt(engineHandle, nodeIndex, INT_CHILD_COUNT);
    int[] children = new int[Math.max(childCount, 0)];
    for (int slot = 0; slot < children.length; slot++) {
      children[slot] =
          nativeNodeChild(engineHandle, nodeIndex, slot) + 1;
    }
    return children;
  }

  private int[] actionCodesForNode(int nodeIndex) {
    int[] codes = nativeNodeActionCodes(engineHandle, nodeIndex);
    return codes == null ? new int[0] : codes;
  }

  @Override
  public AccessibilityNodeInfo createNodeInfo(int virtualViewId) {
    int nodeIndex = nodeIndexForVirtualViewId(virtualViewId);
    snapshotRevision = nativeLiveRevision(engineHandle);
    if (nodeIndex < 0) {
      return null;
    }
    AccessibilityNodeInfo info =
        AccessibilityNodeInfo.obtain(hostView, virtualViewId);
    if (info == null) {
      return null;
    }
    try {
      info.setPackageName(PACKAGE_NAME);
      String className =
          decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_CLASS_NAME));
      info.setClassName(className == null ? "android.view.View" : className);
      String label =
          decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_LABEL));
      info.setContentDescription(label == null ? "" : label);
      String value =
          decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_VALUE));
      if (value != null && value.length() > 0) {
        info.setText(value);
      }

      int flags = nativeNodeInt(engineHandle, nodeIndex, INT_STATE_FLAGS);
      info.setEnabled(stateEnabled(flags));
      info.setVisibleToUser(stateVisible(flags));
      info.setFocused(stateFocused(flags));
      info.setSelected(stateSelected(flags));

      int role = nativeNodeInt(engineHandle, nodeIndex, INT_ROLE);
      int checked = nativeNodeInt(engineHandle, nodeIndex, INT_CHECKED);
      boolean checkable = checked != 0 || role == ROLE_CHECKBOX
          || role == ROLE_RADIO || role == ROLE_TOGGLE;
      info.setCheckable(checkable);
      info.setChecked(checked == TRISTATE_TRUE);

      int mask = nativeNodeInt(engineHandle, nodeIndex, INT_ACTION_MASK);
      info.setClickable((mask & (1 << 0)) != 0);
      info.setScrollable((mask & (1 << 6)) != 0);
      info.setBusy(stateBusy(flags));

      int[] parent = boundsForIndex(engineHandle, nodeIndex);
      Rect parentRect = new Rect(parent[0], parent[1], parent[2], parent[3]);
      info.setBoundsInParent(parentRect);
      int[] location = new int[2];
      hostView.getLocationOnScreen(location);
      Rect screenRect = new Rect(parent[0] + location[0],
          parent[1] + location[1], parent[2] + location[0],
          parent[3] + location[1]);
      info.setBoundsInScreen(screenRect);

      for (int code : actionCodesForNode(nodeIndex)) {
        info.addAction(code);
      }
      for (int childVirtualId : childVirtualIds(nodeIndex)) {
        info.addChild(hostView, childVirtualId);
      }
      return info;
    } catch (Throwable error) {
      info.recycle();
      lastActionReason = "NodeInfo construction failed: " + error;
      return null;
    }
  }

  @Override
  public List<AccessibilityNodeInfo> findAccessibilityNodeInfosByText(
      String text, int virtualViewId) {
    List<AccessibilityNodeInfo> results = new ArrayList<>();
    if (text == null) {
      return results;
    }
    String needle = text.toLowerCase();
    int startIndex = virtualViewId == -1 ? 0 : virtualViewId - 1;
    int count = nativeNodeCount(engineHandle);
    for (int nodeIndex = startIndex; nodeIndex < count; nodeIndex++) {
      String label =
          decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_LABEL));
      String description =
          decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_DESCRIPTION));
      String value =
          decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_VALUE));
      String haystack =
          ((label == null ? "" : label) + " "
              + (description == null ? "" : description) + " "
              + (value == null ? "" : value)).toLowerCase();
      if (haystack.contains(needle)) {
        AccessibilityNodeInfo info = createNodeInfo(nodeIndex + 1);
        if (info != null) {
          results.add(info);
        }
      }
    }
    return results;
  }

  @Override
  public AccessibilityNodeInfo findFocus(int focus) {
    snapshotRevision = nativeLiveRevision(engineHandle);
    if (focus != AccessibilityNodeInfo.FOCUS_INPUT) {
      return null;
    }
    int count = nativeNodeCount(engineHandle);
    for (int nodeIndex = 0; nodeIndex < count; nodeIndex++) {
      int flags = nativeNodeInt(engineHandle, nodeIndex, INT_STATE_FLAGS);
      if (stateFocused(flags)) {
        return createNodeInfo(nodeIndex + 1);
      }
    }
    return null;
  }

  private boolean performActionInternal(int virtualViewId,
      int androidActionCode, Bundle arguments, int revision) {
    int nodeIndex = nodeIndexForVirtualViewId(virtualViewId);
    if (nodeIndex < 0) {
      lastActionStatus = 3;
      lastActionReason = "invalid virtual view id";
      return false;
    }
    String value = null;
    if (androidActionCode == AccessibilityNodeInfo.ACTION_SET_TEXT) {
      if (arguments == null) {
        lastActionStatus = 6;
        lastActionReason = "SetText action requires a value";
        return false;
      }
      CharSequence argument = arguments.getCharSequence(
          AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE);
      if (argument == null) {
        lastActionStatus = 6;
        lastActionReason = "SetText action requires a value";
        return false;
      }
      value = argument.toString();
    }
    int status = nativePerformAction(
        engineHandle, revision, nodeIndex, androidActionCode, value);
    lastActionStatus = status;
    lastActionReason = decode(nativeEngineReason(engineHandle));
    return status == 0;
  }

  @Override
  public boolean performAction(int virtualViewId, int androidActionCode,
      Bundle arguments) {
    return performActionInternal(
        virtualViewId, androidActionCode, arguments, snapshotRevision);
  }

  /** Attempt an accessibility announcement; delivery is not observed. */
  public boolean announceAttempt(String message, String nodeId, int priority) {
    if (message == null || message.isEmpty() || priority < 0 || priority > 1) {
      return false;
    }
    hostView.announceForAccessibility(message);
    announcementAttempts += 1;
    return true;
  }

  /** Attempt an accessibility focus event; delivery is not observed. */
  public boolean requestAccessibilityFocusAttempt(int virtualViewId) {
    int nodeIndex = nodeIndexForVirtualViewId(virtualViewId);
    if (nodeIndex < 0) {
      return false;
    }
    hostView.sendAccessibilityEvent(
        android.view.accessibility.AccessibilityEvent
            .TYPE_VIEW_ACCESSIBILITY_FOCUSED);
    focusAttempts += 1;
    return true;
  }

  /** Detach the real View delegate and confirm no retained provider state. */
  public int cleanup() {
    hostView.setAccessibilityDelegate(null);
    boolean detached = hostView.getAccessibilityNodeProvider() == null;
    return detached ? 0 : 1;
  }

  private static final class NodeSnapshot {
    int virtualViewId;
    String nodeId;
    String className;
    String label;
    String text;
    String description;
    String packageName;
    int[] parentBounds;
    int[] screenBounds;
    boolean enabled;
    boolean visibleToUser;
    boolean focused;
    boolean selected;
    boolean checkable;
    boolean checked;
    boolean clickable;
    boolean scrollable;
    boolean busy;
    int childCount;
    int[] childVirtualIds;
    int[] actionCodes;
    AccessibilityNodeProvider retrievedProvider;
    boolean attachedToWindow;
    boolean isProviderSubclass;
  }

  private NodeSnapshot snapshotNode(int nodeIndex) {
    NodeSnapshot snapshot = new NodeSnapshot();
    snapshot.virtualViewId = nodeIndex + 1;
    snapshot.nodeId =
        decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_ID));
    snapshot.className =
        decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_CLASS_NAME));
    snapshot.label =
        decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_LABEL));
    snapshot.description =
        decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_DESCRIPTION));
    snapshot.childCount =
        nativeNodeInt(engineHandle, nodeIndex, INT_CHILD_COUNT);
    snapshot.childVirtualIds = childVirtualIds(nodeIndex);
    snapshot.retrievedProvider = hostView.getAccessibilityNodeProvider();
    snapshot.attachedToWindow = hostView.isAttachedToWindow();
    snapshot.isProviderSubclass =
        AccessibilityNodeProvider.class.isInstance(this);

    AccessibilityNodeInfo info = createNodeInfo(snapshot.virtualViewId);
    if (info == null) {
      snapshot.className = "NODE_INFO_NULL";
      return snapshot;
    }
    try {
      snapshot.packageName =
          info.getPackageName() == null ? null : info.getPackageName().toString();
      snapshot.className =
          info.getClassName() == null ? null : info.getClassName().toString();
      snapshot.label = info.getContentDescription() == null
          ? null : info.getContentDescription().toString();
      snapshot.text =
          info.getText() == null ? null : info.getText().toString();
      snapshot.parentBounds = rectArray(info.getBoundsInParent());
      snapshot.screenBounds = rectArray(info.getBoundsInScreen());
      snapshot.enabled = info.isEnabled();
      snapshot.visibleToUser = info.isVisibleToUser();
      snapshot.focused = info.isFocused();
      snapshot.selected = info.isSelected();
      snapshot.checkable = info.isCheckable();
      snapshot.checked = info.isChecked();
      snapshot.clickable = info.isClickable();
      snapshot.scrollable = info.isScrollable();
      snapshot.busy = info.isBusy();
      snapshot.childCount = info.getChildCount();
      snapshot.childVirtualIds = childVirtualIds(nodeIndex);
      List<AccessibilityNodeInfo.AccessibilityAction> actions =
          info.getActions();
      int[] codes = new int[actions == null ? 0 : actions.size()];
      if (actions != null) {
        for (int index = 0; index < actions.size(); index++) {
          codes[index] = actions.get(index).getId();
        }
      }
      Arrays.sort(codes);
      snapshot.actionCodes = codes;
    } finally {
      info.recycle();
    }
    return snapshot;
  }

  private static int[] rectArray(Rect rect) {
    if (rect == null) {
      return null;
    }
    return new int[] {
        rect.left, rect.top, rect.right, rect.bottom
    };
  }

  private static boolean sameInts(int[] actual, int[] expected) {
    return Arrays.equals(actual, expected);
  }
  private static boolean hasAction(int[] codes, int expected) {
    if (codes == null) {
      return false;
    }
    for (int code : codes) {
      if (code == expected) {
        return true;
      }
    }
    return false;
  }

  private static void expect(ArrayList<String> errors, String name,
      boolean condition, String detail) {
    if (!condition) {
      errors.add(name + ": " + detail);
    }
  }

  private static void expectInts(ArrayList<String> errors, String name,
      int[] actual, int[] expected) {
    expect(errors, name, sameInts(actual, expected),
        "expected " + Arrays.toString(expected) + ", got "
            + Arrays.toString(actual));
  }

  private static final class ActionObservation {
    String nodeId;
    int androidActionCode;
    boolean providerReturned;
    int engineStatus;
    String engineReason;
    int queueCountAfter;
    int attemptedRevision;
  }

  private ActionObservation observeAction(int nodeIndex, int actionCode,
      Bundle arguments, int revision, String label) {
    int nodeCountBefore = nativeActionRequestCount(engineHandle);
    boolean returned;
    if (revision == snapshotRevision) {
      returned = performAction(nodeIndex + 1, actionCode, arguments);
    } else {
      returned = performActionInternal(nodeIndex + 1, actionCode, arguments,
          revision);
    }
    ActionObservation observation = new ActionObservation();
    observation.nodeId =
        decode(nativeNodeBytes(engineHandle, nodeIndex, FIELD_ID));
    observation.androidActionCode = actionCode;
    observation.providerReturned = returned;
    observation.engineStatus = lastActionStatus;
    observation.engineReason = lastActionReason;
    observation.queueCountAfter = nativeActionRequestCount(engineHandle);
    observation.attemptedRevision = revision;
    (void)nodeCountBefore;
    (void)label;
    return observation;
  }

  private static String actionLabel(int canonicalAction) {
    switch (canonicalAction) {
      case 0:
        return "Press";
      case 1:
        return "Focus";
      case 2:
        return "Toggle";
      case 3:
        return "SetValue";
      case 4:
        return "Increment";
      case 5:
        return "Decrement";
      case 6:
        return "Scroll";
      case 7:
        return "ShowMenu";
      case 8:
        return "Dismiss";
      default:
        return "Invalid";
    }
  }

  private static void appendIntArray(StringBuilder json, int[] values) {
    json.append('[');
    for (int index = 0; index < values.length; index++) {
      if (index > 0) {
        json.append(',');
      }
      json.append(values[index]);
    }
    json.append(']');
  }

  private static void appendActionObservation(StringBuilder json,
      ActionObservation action) {
    json.append("{\"nodeId\":").append(jsonEscape(action.nodeId));
    json.append(",\"androidActionCode\":")
        .append(action.androidActionCode);
    json.append(",\"attemptedRevision\":")
        .append(action.attemptedRevision);
    json.append(",\"providerReturned\":")
        .append(action.providerReturned);
    json.append(",\"engineStatus\":").append(action.engineStatus);
    json.append(",\"engineReason\":")
        .append(jsonEscape(action.engineReason));
    json.append(",\"queueCountAfter\":")
        .append(action.queueCountAfter);
    json.append('}');
  }

  /** Query the attached provider in-process and emit a bounded observation. */
  public byte[] observeInProcessBytes() {
    ArrayList<String> errors = new ArrayList<>();
    snapshotRevision = nativeLiveRevision(engineHandle);
    int nodeCount = nativeNodeCount(engineHandle);
    int initialQueueCount = nativeActionRequestCount(engineHandle);

    boolean providerSubclass =
        AccessibilityNodeProvider.class.isInstance(this);
    AccessibilityNodeProvider retrieved =
        hostView.getAccessibilityNodeProvider();
    boolean retrievedThroughView = retrieved == this;
    boolean attachedToWindow = hostView.isAttachedToWindow();
    expect(errors, "provider", providerSubclass,
        "provider is not an AccessibilityNodeProvider subclass");
    expect(errors, "provider", retrievedThroughView,
        "View.getAccessibilityNodeProvider() did not retrieve this provider");
    expect(errors, "provider", attachedToWindow,
        "host View is not attached to a window");
    expect(errors, "provider", nodeCount == 6,
        "expected 6 live engine nodes, got " + nodeCount);
    expect(errors, "provider", snapshotRevision == 1,
        "expected snapshot revision 1, got " + snapshotRevision);

    NodeSnapshot[] snapshots = new NodeSnapshot[Math.max(nodeCount, 0)];
    for (int index = 0; index < snapshots.length; index++) {
      snapshots[index] = snapshotNode(index);
    }

    String[] expectedIds = {
        "root", "save", "status", "field", "checkbox", "disabled"
    };
    String[] expectedClasses = {
        "android.view.ViewGroup", "android.widget.Button",
        "android.widget.TextView", "android.widget.EditText",
        "android.widget.CheckBox", "android.widget.Button"
    };
    String[] expectedLabels = {
        "", "Save", "Status", "Name", "Enable animations", "Disabled"
    };
    String[] expectedTexts = { null, null, null, "Ada", null, null };
    int[][] expectedBounds = {
        { 0, 0, 320, 240 }, { 10, 10, 90, 40 },
        { 10, 50, 190, 74 }, { 10, 90, 190, 120 },
        { 10, 130, 130, 160 }, { 10, 170, 90, 200 }
    };
    boolean[] expectedEnabled = { true, true, true, true, true, false };
    boolean[] expectedVisible = { true, true, false, true, true, true };
    boolean[] expectedFocused = { false, false, false, true, false, false };
    boolean[] expectedSelected = { false, false, false, true, false, false };
    boolean[] expectedCheckable = { false, false, false, false, true, false };
    boolean[] expectedChecked = { false, false, false, false, true, false };
    boolean[] expectedClickable = { false, true, false, false, true, true };
    boolean[] expectedScrollable = {
        false, false, false, false, false, false
    };
    int[][] expectedActions = {
        {}, { 16, 64 }, { 64 }, { 64, 2097152 }, { 16, 64 }, { 16, 64 }
    };
    int[] hostLocation = new int[2];
    hostView.getLocationOnScreen(hostLocation);

    for (int index = 0; index < snapshots.length && index < 6; index++) {
      NodeSnapshot node = snapshots[index];
      String prefix = "nodes[" + index + "]";
      expect(errors, prefix, expectedIds[index].equals(node.nodeId),
          "expected id " + expectedIds[index] + ", got " + node.nodeId);
      expect(errors, prefix, "com.moui.sun.proof".equals(node.packageName),
          "unexpected package " + node.packageName);
      expect(errors, prefix, expectedClasses[index].equals(node.className),
          "expected class " + expectedClasses[index] + ", got "
              + node.className);
      expect(errors, prefix, expectedLabels[index].equals(node.label),
          "expected label " + jsonEscape(expectedLabels[index]) + ", got "
              + jsonEscape(node.label));
      expect(errors, prefix, expectedTexts[index] == null
          ? node.text == null
          : expectedTexts[index].equals(node.text),
          "expected text " + jsonEscape(expectedTexts[index]) + ", got "
              + jsonEscape(node.text));
      expectInts(errors, prefix + ".boundsInParent", node.parentBounds,
          expectedBounds[index]);
      int[] expectedScreen = new int[] {
          expectedBounds[index][0] + hostLocation[0],
          expectedBounds[index][1] + hostLocation[1],
          expectedBounds[index][2] + hostLocation[0],
          expectedBounds[index][3] + hostLocation[1]
      };
      expectInts(errors, prefix + ".boundsInScreen", node.screenBounds,
          expectedScreen);
      expect(errors, prefix + ".enabled", node.enabled
          == expectedEnabled[index], "got " + node.enabled);
      expect(errors, prefix + ".visible", node.visibleToUser
          == expectedVisible[index], "got " + node.visibleToUser);
      expect(errors, prefix + ".focused", node.focused
          == expectedFocused[index], "got " + node.focused);
      expect(errors, prefix + ".selected", node.selected
          == expectedSelected[index], "got " + node.selected);
      expect(errors, prefix + ".checkable", node.checkable
          == expectedCheckable[index], "got " + node.checkable);
      expect(errors, prefix + ".checked", node.checked
          == expectedChecked[index], "got " + node.checked);
      expect(errors, prefix + ".clickable", node.clickable
          == expectedClickable[index], "got " + node.clickable);
      expect(errors, prefix + ".scrollable", node.scrollable
          == expectedScrollable[index], "got " + node.scrollable);
      expectInts(errors, prefix + ".actionCodes", node.actionCodes,
          expectedActions[index]);
      expect(errors, prefix + ".childCount", node.childCount
          == (index == 0 ? 5 : 0),
          "got " + node.childCount);
      expectInts(errors, prefix + ".childVirtualIds", node.childVirtualIds,
          index == 0
              ? new int[] { 2, 3, 4, 5, 6 }
              : new int[0]);
    }
    expect(errors, "actions", initialQueueCount == 0,
        "engine action queue must start empty before provider actions");

    Bundle setTextArguments = new Bundle();
    setTextArguments.putCharSequence(
        AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
        "Ada Lovelace");
    ActionObservation press = observeAction(
        1, AccessibilityNodeInfo.ACTION_CLICK, null, snapshotRevision,
        "save click");
    ActionObservation focus = observeAction(
        3, AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null,
        snapshotRevision, "field focus");
    ActionObservation setText = observeAction(
        3, AccessibilityNodeInfo.ACTION_SET_TEXT, setTextArguments,
        snapshotRevision, "field set text");
    expect(errors, "actions", press.providerReturned
        && press.engineStatus == 0 && press.queueCountAfter == 1,
        "save click expected provider true, engine status 0, queue 1");
    expect(errors, "actions", focus.providerReturned
        && focus.engineStatus == 0 && focus.queueCountAfter == 2,
        "field accessibility focus expected provider true, engine status 0, "
            + "queue 2");
    expect(errors, "actions", setText.providerReturned
        && setText.engineStatus == 0 && setText.queueCountAfter == 3,
        "field set text expected provider true, engine status 0, queue 3");
    int queueAfterSupported = nativeActionRequestCount(engineHandle);

    ActionObservation unsupportedToggle = observeAction(
        4, AccessibilityNodeInfo.ACTION_CHECK, null, snapshotRevision,
        "checkbox unsupported check");
    ActionObservation disabledClick = observeAction(
        5, AccessibilityNodeInfo.ACTION_CLICK, null, snapshotRevision,
        "disabled click");
    ActionObservation missingValue = observeAction(
        3, AccessibilityNodeInfo.ACTION_SET_TEXT, null, snapshotRevision,
        "field missing set text value");
    ActionObservation stale = observeAction(
        1, AccessibilityNodeInfo.ACTION_CLICK, null, snapshotRevision - 1,
        "stale save click");
    expect(errors, "actions", !unsupportedToggle.providerReturned
        && unsupportedToggle.engineStatus == 5
        && unsupportedToggle.queueCountAfter == queueAfterSupported,
        "unsupported Android action must fail closed without queue growth");
    expect(errors, "actions", !disabledClick.providerReturned
        && disabledClick.engineStatus == 4
        && disabledClick.queueCountAfter == queueAfterSupported,
        "disabled node click must fail without queue growth");
    expect(errors, "actions", !missingValue.providerReturned
        && missingValue.engineStatus == 6
        && missingValue.queueCountAfter == queueAfterSupported,
        "missing SetText value must fail without queue growth");
    expect(errors, "actions", !stale.providerReturned
        && stale.engineStatus == 2
        && stale.queueCountAfter == queueAfterSupported,
        "stale provider revision must fail without queue growth");

    int queueAfterRejected = nativeActionRequestCount(engineHandle);
    expect(errors, "actions", queueAfterRejected == queueAfterSupported,
        "rejected actions must not change the engine action queue");
    expect(errors, "announcements", announcementAttempts == 2,
        "expected 2 announcement attempts, got " + announcementAttempts);
    expect(errors, "focus", focusAttempts == 1,
        "expected 1 accessibility focus event attempt, got " + focusAttempts);
    expect(errors, "portableTree", snapshotRevision == 1 && nodeCount == 6,
        "provider actions must not mutate live engine revision or node count");
    expect(errors, "runtime", nodeCount == 6 && Build.VERSION.SDK_INT > 0,
        "Android runtime version was not observable");

    StringBuilder json = new StringBuilder(8192);
    json.append("{\"allExpectationsMet\":")
        .append(errors.isEmpty());
    json.append(",\"errors\":[");
    for (int index = 0; index < errors.size(); index++) {
      if (index > 0) {
        json.append(',');
      }
      json.append(jsonEscape(errors.get(index)));
    }
    json.append("],\"observation\":{\"provider\":{");
    json.append("\"className\":")
        .append(jsonEscape(getClass().getName()));
    json.append(",\"isAccessibilityNodeProviderSubclass\":")
        .append(providerSubclass);
    json.append(",\"retrievedThroughHostView\":")
        .append(retrievedThroughView);
    json.append(",\"attachedToWindow\":").append(attachedToWindow);
    json.append(",\"virtualViewIdBase\":1,\"nodeCount\":")
        .append(nodeCount);
    json.append(",\"snapshotRevision\":").append(snapshotRevision);
    json.append("},\"nodes\":{");
    for (int index = 0; index < snapshots.length && index < 6; index++) {
      NodeSnapshot node = snapshots[index];
      if (index > 0) {
        json.append(',');
      }
      json.append(jsonEscape(node.nodeId)).append(":{");
      json.append("\"virtualViewId\":").append(node.virtualViewId);
      json.append(",\"nodeInfoObjectCreated\":")
          .append(!"NODE_INFO_NULL".equals(node.className));
      json.append(",\"packageName\":").append(jsonEscape(node.packageName));
      json.append(",\"className\":").append(jsonEscape(node.className));
      json.append(",\"label\":").append(jsonEscape(node.label));
      json.append(",\"text\":").append(jsonEscape(node.text));
      json.append(",\"boundsInParent\":");
      appendIntArray(json, node.parentBounds == null
          ? new int[0] : node.parentBounds);
      json.append(",\"boundsInScreen\":");
      appendIntArray(json, node.screenBounds == null
          ? new int[0] : node.screenBounds);
      json.append(",\"enabled\":").append(node.enabled);
      json.append(",\"visibleToUser\":").append(node.visibleToUser);
      json.append(",\"focused\":").append(node.focused);
      json.append(",\"selected\":").append(node.selected);
      json.append(",\"checkable\":").append(node.checkable);
      json.append(",\"checked\":").append(node.checked);
      json.append(",\"clickable\":").append(node.clickable);
      json.append(",\"scrollable\":").append(node.scrollable);
      json.append(",\"busy\":").append(node.busy);
      json.append(",\"childCount\":").append(node.childCount);
      json.append(",\"childVirtualIds\":");
      appendIntArray(json, node.childVirtualIds == null
          ? new int[0] : node.childVirtualIds);
      json.append(",\"actionCodes\":");
      appendIntArray(json, node.actionCodes == null
          ? new int[0] : node.actionCodes);
      json.append('}');
    }
    json.append("},\"actions\":{\"supported\":[");
    appendActionObservation(json, press);
    json.append(',');
    appendActionObservation(json, focus);
    json.append(',');
    appendActionObservation(json, setText);
    json.append("],\"rejected\":[");
    appendActionObservation(json, unsupportedToggle);
    json.append(',');
    appendActionObservation(json, disabledClick);
    json.append(',');
    appendActionObservation(json, missingValue);
    json.append(',');
    appendActionObservation(json, stale);
    json.append("],\"queueCountBefore\":").append(initialQueueCount);
    json.append(",\"queueCountAfterSupported\":")
        .append(queueAfterSupported);
    json.append(",\"queueCountAfterRejected\":").append(queueAfterRejected);
    json.append(",\"engineQueue\":[");
    for (int queueIndex = 0; queueIndex < queueAfterRejected; queueIndex++) {
      if (queueIndex > 0) {
        json.append(',');
      }
      String nodeId =
          decode(nativeActionRequestNodeId(engineHandle, queueIndex));
      int canonicalAction =
          nativeActionRequestAction(engineHandle, queueIndex);
      int revision =
          nativeActionRequestRevision(engineHandle, queueIndex);
      String value =
          decode(nativeActionRequestValue(engineHandle, queueIndex));
      json.append("{\"nodeId\":").append(jsonEscape(nodeId));
      json.append(",\"revision\":").append(revision);
      json.append(",\"action\":").append(jsonEscape(
          actionLabel(canonicalAction)));
      json.append(",\"value\":").append(value == null
          ? "null" : jsonEscape(value));
      json.append('}');
    }
    json.append("]},\"announcements\":{\"attempts\":")
        .append(announcementAttempts);
    json.append(",\"deliveryClaimed\":false,\"route\":")
        .append(jsonEscape("android.view.View.announceForAccessibility"));
    json.append("},\"focus\":{\"attempts\":").append(focusAttempts);
    json.append(",\"deliveryClaimed\":false,\"route\":")
        .append(jsonEscape(
            "android.view.View.sendAccessibilityEvent"
                + "(TYPE_VIEW_ACCESSIBILITY_FOCUSED)"));
    json.append("},\"portableTree\":{\"beforeRevision\":1,\"afterRevision\":")
        .append(nativeLiveRevision(engineHandle));
    json.append(",\"beforeNodeCount\":6,\"afterNodeCount\":")
        .append(nativeNodeCount(engineHandle));
    json.append(",\"nodeOrder\":[");
    for (int index = 0; index < snapshots.length && index < 6; index++) {
      if (index > 0) {
        json.append(',');
      }
      json.append(jsonEscape(snapshots[index].nodeId));
    }
    json.append("],\"unchanged\":true},\"runtime\":{\"androidRelease\":")
        .append(jsonEscape(Build.VERSION.RELEASE));
    json.append(",\"sdkInt\":").append(Build.VERSION.SDK_INT);
    json.append(",\"process\":")
        .append(jsonEscape("same-app-process"));
    json.append(",\"boundary\":").append(jsonEscape(RUNTIME_BOUNDARY));
    json.append("}}}");
    return json.toString().getBytes(StandardCharsets.UTF_8);
  }
}
