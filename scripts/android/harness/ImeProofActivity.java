package com.moui.sun.proof;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.Selection;
import android.text.TextUtils;
import android.util.Log;
import android.view.inputmethod.BaseInputConnection;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.widget.EditText;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.TreeMap;

/**
 * Bounded in-process Android InputConnection composition proof.
 *
 * <p>The Activity uses a real EditText, its real Editable, a real
 * EditorInfo, and the real InputConnection returned by
 * EditText.onCreateInputConnection. It wraps that framework connection with
 * the Sun InputConnection bridge and drives the bounded composition
 * transaction through the wrapper. It emits one deterministic observation
 * report for each independent managed-emulator run and fails closed if the
 * Android/JNI bridge prerequisites are unavailable.</p>
 */
public final class ImeProofActivity extends Activity {
  private static final String TAG = "MOUI_ANDROID_IME_PROOF";
  private static final String RUN_KIND =
      "moui-sun-android-ime-proof-run";
  private static final String PASS_BOUNDARY =
      "android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3";
  private static final String SKIP_BOUNDARY =
      "android-inputconnection-ime-runtime-not-observed-on-host";
  private static final String CHECKSUM_ALGORITHM = "fnv1a64";
  private static final String CHECKSUM_SCOPE =
      "sorted canonical JSON of normalized in-process Android bridge and composition observation fields; runId, timestamps, paths, and managed-emulator identifiers excluded";
  private static final int REPORT_CHUNK_SIZE = 700;
  private static final long FNV_OFFSET = 0xcbf29ce484222325L;
  private static final long FNV_PRIME = 0x00000100000001B3L;

  static {
    System.loadLibrary("moui_sun_device_proof");
  }

  private boolean emitted = false;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    String runId = boundedValue(getIntent() == null
        ? null : getIntent().getStringExtra("runId"), "run");
    String accelerationMode = boundedValue(getIntent() == null
        ? null : getIntent().getStringExtra("accelerationMode"), "");
    runProof(runId, accelerationMode);
    finish();
  }

  private void runProof(String runId, String accelerationMode) {
    if (!"tcg-software".equals(accelerationMode)) {
      emitSkipped(runId, "acceleration-mode",
          "declared bounded pass boundary requires software-TCG acceleration; managed emulator did not report tcg-software",
          null);
      return;
    }

    int runtimeProbe = SunInputConnectionBridge.probeRuntimeCode();
    String probeReason = boundedValue(
        SunInputConnectionBridge.probeRuntimeReason(), "probe reason unavailable");
    if (runtimeProbe != 1) {
      emitSkipped(runId, "bridge-probe",
          "Android InputConnection bridge probe unavailable (probe code "
              + runtimeProbe + "): " + probeReason,
          null);
      return;
    }

    int moonbitAdapterProbe = SunInputConnectionBridge.probeMoonbitAdapterRuntime();
    if (moonbitAdapterProbe != 1) {
      emitSkipped(runId, "bridge-probe",
          "MoonBit Android IME host adapter probe unavailable (probe code "
              + moonbitAdapterProbe + "); zero-retained adapter probe was required",
          null);
      return;
    }

    EditText editText = null;
    SunInputConnectionBridge bridge = null;
    try {
      editText = new EditText(this);
      editText.setInputType(InputType.TYPE_CLASS_TEXT);
      editText.setImeOptions(EditorInfo.IME_ACTION_NEXT);
      editText.setText("abcd");
      editText.setSelection(1, 2);
      EditorInfo info = new EditorInfo();
      info.initialSelStart = 1;
      info.initialSelEnd = 2;
      info.inputType = InputType.TYPE_CLASS_TEXT;
      info.imeOptions = EditorInfo.IME_ACTION_NEXT;
      InputConnection frameworkConnection =
          editText.onCreateInputConnection(info);
      if (frameworkConnection == null) {
        emitSkipped(runId, "framework-inputconnection",
            "real EditText.onCreateInputConnection(EditorInfo) returned null",
            null);
        return;
      }
      Editable editable = editText.getText();
      if (editable == null) {
        emitSkipped(runId, "framework-editable",
            "real EditText.getText() did not return an Android Editable",
            null);
        return;
      }

      bridge = new SunInputConnectionBridge(editText, frameworkConnection,
          info);
      if (!bridge.isAdapterCreated() || bridge.bridgeHandle() == 0L) {
        bridge.dispose();
        emitSkipped(runId, "bridge-allocation",
            "native Android InputConnection bridge allocation failed: "
                + boundedValue(bridge.lastReason(), "probe succeeded but allocation failed"),
            bridge);
        return;
      }
      if (!bridge.isBridgeAttached()) {
        bridge.dispose();
        emitSkipped(runId, "bridge-attach",
            "native Android InputConnection bridge attach failed with status "
                + bridge.attachStatus() + ": "
                + boundedValue(bridge.lastReason(), "attach rejected"),
            bridge);
        return;
      }

      TreeMap<String, Object> observation = new TreeMap<>();
      String failureStage = null;
      String failureReason = null;

      observation.put("androidApi", Build.VERSION.SDK_INT);
      observation.put("androidCodename", boundedValue(Build.VERSION.CODENAME, "unknown"));
      observation.put("androidRelease", boundedValue(Build.VERSION.RELEASE, "unknown"));
      observation.put("jniRuntime", "android-art-jni");
      observation.put("nativeLibrary", "libmoui_sun_device_proof.so");
      observation.put("bridgeAbi", 1);
      observation.put("bridgeProbeCode", bridge.probeCode());
      observation.put("bridgeProbeReason", boundedValue(bridge.probeReason(), "probe reason unavailable"));
      observation.put("bridgeAvailability", "NativeReady");
      observation.put("moonbitAdapterProbeCode", moonbitAdapterProbe);
      observation.put("bridgeHandleCreated", true);
      observation.put("editTextClassName", editText.getClass().getName());
      observation.put("editableClassName", editable.getClass().getName());
      observation.put("editableInterface", "android.text.Editable");
      observation.put("frameworkInputConnectionClassName",
          frameworkConnection.getClass().getName());
      observation.put("frameworkInputConnectionFromOnCreate", true);
      observation.put("editorInfoInputType", info.inputType);
      observation.put("editorInfoImeOptions", info.imeOptions);
      observation.put("editorInfoInitialSelectionStart", info.initialSelStart);
      observation.put("editorInfoInitialSelectionEnd", info.initialSelEnd);
      captureState(observation, "initial", editText, editable);

      boolean startAccepted = bridge.setComposingText("x", 1);
      observation.put("startAccepted", startAccepted);
      observation.put("startStatus", bridge.lastStatus());
      observation.put("startLabel", bridge.lastLabel());
      observation.put("startRevision", bridge.currentRevision());
      captureState(observation, "afterStart", editText, editable);
      failureStage = requireTrue(failureStage, startAccepted,
          observation, "startAccepted", true);
      failureStage = requireExact(failureStage, observation, "startStatus", 0);
      failureStage = requireText(failureStage, observation, "startLabel", "start");
      failureStage = requireExact(failureStage, observation, "startRevision", 1);
      failureStage = requireState(failureStage, observation, "afterStart",
          "axcd", 1, 2, 2, 2);

      boolean updateAccepted = bridge.updateCompositionText("xy", 1);
      observation.put("updateAccepted", updateAccepted);
      observation.put("updateStatus", bridge.lastStatus());
      observation.put("updateLabel", bridge.lastLabel());
      observation.put("updateRevision", bridge.currentRevision());
      captureState(observation, "afterUpdate", editText, editable);
      failureStage = requireTrue(failureStage, updateAccepted,
          observation, "updateAccepted", true);
      failureStage = requireExact(failureStage, observation, "updateStatus", 0);
      failureStage = requireText(failureStage, observation, "updateLabel", "update");
      failureStage = requireExact(failureStage, observation, "updateRevision", 2);
      failureStage = requireState(failureStage, observation, "afterUpdate",
          "axycd", 1, 3, 3, 3);

      boolean deleteAccepted = bridge.deleteSurroundingText(0, 0);
      observation.put("deleteAccepted", deleteAccepted);
      observation.put("deleteStatus", bridge.lastStatus());
      observation.put("deleteLabel", bridge.lastLabel());
      observation.put("deleteRevision", bridge.currentRevision());
      captureState(observation, "afterDelete", editText, editable);
      failureStage = requireTrue(failureStage, deleteAccepted,
          observation, "deleteAccepted", true);
      failureStage = requireExact(failureStage, observation, "deleteStatus", 0);
      failureStage = requireText(failureStage, observation, "deleteLabel", "update");
      failureStage = requireState(failureStage, observation, "afterDelete",
          "axycd", 1, 3, 3, 3);

      boolean regionAccepted = bridge.setComposingRegion(1, 3);
      observation.put("composingRegionAccepted", regionAccepted);
      observation.put("composingRegionStatus", bridge.lastStatus());
      observation.put("composingRegionLabel", bridge.lastLabel());
      observation.put("composingRegionRevision", bridge.currentRevision());
      captureState(observation, "afterRegion", editText, editable);
      failureStage = requireTrue(failureStage, regionAccepted,
          observation, "composingRegionAccepted", true);
      failureStage = requireExact(failureStage, observation,
          "composingRegionStatus", 0);
      failureStage = requireText(failureStage, observation,
          "composingRegionLabel", "selected-range");
      failureStage = requireExact(failureStage, observation,
          "composingRegionRevision", 4);
      failureStage = requireState(failureStage, observation, "afterRegion",
          "axycd", 1, 3, 3, 3);

      boolean selectionAccepted = bridge.setSelection(1, 1);
      observation.put("selectionAccepted", selectionAccepted);
      observation.put("selectionStatus", bridge.lastStatus());
      observation.put("selectionLabel", bridge.lastLabel());
      observation.put("selectionRevision", bridge.currentRevision());
      captureState(observation, "afterSelection", editText, editable);
      failureStage = requireTrue(failureStage, selectionAccepted,
          observation, "selectionAccepted", true);
      failureStage = requireExact(failureStage, observation, "selectionStatus", 0);
      failureStage = requireText(failureStage, observation, "selectionLabel",
          "selected-range");
      failureStage = requireExact(failureStage, observation, "selectionRevision", 5);
      failureStage = requireState(failureStage, observation, "afterSelection",
          "axycd", 1, 3, 1, 1);

      boolean commitAccepted = bridge.commitText("XY", 1);
      observation.put("commitAccepted", commitAccepted);
      observation.put("commitStatus", bridge.lastStatus());
      observation.put("commitLabel", bridge.lastLabel());
      observation.put("commitRevision", bridge.currentRevision());
      captureState(observation, "afterCommit", editText, editable);
      failureStage = requireTrue(failureStage, commitAccepted,
          observation, "commitAccepted", true);
      failureStage = requireExact(failureStage, observation, "commitStatus", 0);
      failureStage = requireText(failureStage, observation, "commitLabel", "commit");
      failureStage = requireExact(failureStage, observation, "commitRevision", 6);
      failureStage = requireState(failureStage, observation, "afterCommit",
          "aXYcd", -1, -1, 3, 3);

      boolean secondStartAccepted = bridge.setComposingText("z", 1);
      observation.put("secondStartAccepted", secondStartAccepted);
      observation.put("secondStartStatus", bridge.lastStatus());
      observation.put("secondStartLabel", bridge.lastLabel());
      observation.put("secondStartRevision", bridge.currentRevision());
      captureState(observation, "afterSecondStart", editText, editable);
      failureStage = requireTrue(failureStage, secondStartAccepted,
          observation, "secondStartAccepted", true);
      failureStage = requireExact(failureStage, observation,
          "secondStartStatus", 0);
      failureStage = requireText(failureStage, observation, "secondStartLabel", "start");
      failureStage = requireExact(failureStage, observation,
          "secondStartRevision", 7);
      failureStage = requireState(failureStage, observation, "afterSecondStart",
          "aXYzcd", 3, 4, 4, 4);

      boolean finishAccepted = bridge.finishComposingText();
      observation.put("finishAccepted", finishAccepted);
      observation.put("finishComposingStatus", bridge.lastStatus());
      observation.put("finishComposingLabel", bridge.lastLabel());
      observation.put("finishRevision", bridge.currentRevision());
      observation.put("bridgeActiveAfterFinish",
          bridge.isCompositionActive());
      captureState(observation, "afterFinish", editText, editable);
      failureStage = requireTrue(failureStage, finishAccepted,
          observation, "finishAccepted", true);
      failureStage = requireExact(failureStage, observation,
          "finishComposingStatus", 0);
      failureStage = requireText(failureStage, observation,
          "finishComposingLabel", "end-composition");
      failureStage = requireExact(failureStage, observation, "finishRevision", 8);
      failureStage = requireTrue(failureStage, bridge.isCompositionActive(),
          observation, "bridgeActiveAfterFinish", false);
      failureStage = requireState(failureStage, observation, "afterFinish",
          "aXYzcd", -1, -1, 4, 4);

      CharSequence beforeCursor = bridge.getTextBeforeCursor(2, 0);
      observation.put("queryBeforeCursorStatus", bridge.lastStatus());
      observation.put("queryBeforeCursorLabel", bridge.lastLabel());
      observation.put("queryBeforeCursor",
          boundedValue(beforeCursor == null ? null : beforeCursor.toString(), ""));
      failureStage = requireExact(failureStage, observation,
          "queryBeforeCursorStatus", 0);
      failureStage = requireText(failureStage, observation,
          "queryBeforeCursorLabel", "selected-range");
      failureStage = requireText(failureStage, observation,
          "queryBeforeCursor", "Yz");

      CharSequence afterCursor = bridge.getTextAfterCursor(2, 0);
      observation.put("queryAfterCursorStatus", bridge.lastStatus());
      observation.put("queryAfterCursorLabel", bridge.lastLabel());
      observation.put("queryAfterCursor",
          boundedValue(afterCursor == null ? null : afterCursor.toString(), ""));
      failureStage = requireExact(failureStage, observation,
          "queryAfterCursorStatus", 0);
      failureStage = requireText(failureStage, observation,
          "queryAfterCursorLabel", "selected-range");
      failureStage = requireText(failureStage, observation,
          "queryAfterCursor", "cd");

      boolean selectionQueryAccepted = bridge.updateSelectionForProof(0, 2);
      observation.put("selectionQueryAccepted", selectionQueryAccepted);
      observation.put("selectionQueryStatus", bridge.lastStatus());
      observation.put("selectionQueryLabel", bridge.lastLabel());
      observation.put("selectionQueryRevision", bridge.currentRevision());
      captureState(observation, "afterSelectionQuery", editText, editable);
      failureStage = requireTrue(failureStage, selectionQueryAccepted,
          observation, "selectionQueryAccepted", true);
      failureStage = requireExact(failureStage, observation,
          "selectionQueryStatus", 0);
      failureStage = requireText(failureStage, observation,
          "selectionQueryLabel", "selected-range");
      failureStage = requireExact(failureStage, observation,
          "selectionQueryRevision", 9);
      failureStage = requireState(failureStage, observation,
          "afterSelectionQuery", "aXYzcd", -1, -1, 0, 2);

      CharSequence selectedText =
          bridge.getSelectedText(0);
      observation.put("querySelectedTextStatus", bridge.lastStatus());
      observation.put("querySelectedTextLabel", bridge.lastLabel());
      observation.put("querySelectedText",
          boundedValue(selectedText == null ? null : selectedText.toString(), ""));
      failureStage = requireExact(failureStage, observation,
          "querySelectedTextStatus", 0);
      failureStage = requireText(failureStage, observation,
          "querySelectedTextLabel", "selected-range");
      failureStage = requireText(failureStage, observation,
          "querySelectedText", "aX");

      int capsRequested = TextUtils.CAP_MODE_CHARACTERS;
      int capsResult = bridge.getCursorCapsMode(capsRequested);
      observation.put("cursorCapsModeRequested", capsRequested);
      observation.put("cursorCapsModeResult", capsResult);
      observation.put("queryCapsModeStatus", bridge.lastStatus());
      observation.put("queryCapsModeLabel", bridge.lastLabel());
      failureStage = requireExact(failureStage, observation,
          "queryCapsModeStatus", 0);
      failureStage = requireText(failureStage, observation,
          "queryCapsModeLabel", "selected-range");
      failureStage = requireTrue(failureStage, capsResult >= 0,
          observation, "cursorCapsModeNonNegative", true);

      boolean cursorAnchorAccepted = bridge.requestCursorUpdates(0);
      observation.put("cursorAnchorRequestAccepted", cursorAnchorAccepted);
      observation.put("cursorAnchorRequestsStubbed",
          bridge.cursorAnchorRequestsStubbed());
      failureStage = requireTrue(failureStage, !cursorAnchorAccepted,
          observation, "cursorAnchorRequestRejected", true);
      failureStage = requireExact(failureStage, observation,
          "cursorAnchorRequestsStubbed", 1);

      int revisionBeforeInvalid = bridge.currentRevision();
      int invalidStatus = bridge.exerciseInvalidSelectionForProof();
      int revisionAfterInvalid = bridge.currentRevision();
      observation.put("invalidSelectionStatus", invalidStatus);
      observation.put("invalidSelectionLabel", bridge.lastLabel());
      observation.put("invalidSelectionRevisionBefore", revisionBeforeInvalid);
      observation.put("invalidSelectionRevisionAfter", revisionAfterInvalid);
      captureState(observation, "afterInvalidSelection", editText, editable);
      failureStage = requireExact(failureStage, observation,
          "invalidSelectionStatus", 8);
      failureStage = requireText(failureStage, observation,
          "invalidSelectionLabel", "selected-range");
      failureStage = requireExact(failureStage, observation,
          "invalidSelectionRevisionBefore", 9);
      failureStage = requireExact(failureStage, observation,
          "invalidSelectionRevisionAfter", 9);
      failureStage = requireState(failureStage, observation,
          "afterInvalidSelection", "aXYzcd", -1, -1, 0, 2);

      int staleRevision = bridge.currentRevision() - 1;
      int staleStatus =
          bridge.exerciseStaleRevisionForProof(staleRevision);
      observation.put("staleRevisionStatus", staleStatus);
      observation.put("staleRevisionLabel", bridge.lastLabel());
      observation.put("staleRevisionAttempted", staleRevision);
      observation.put("staleRevisionAfter", bridge.currentRevision());
      failureStage = requireExact(failureStage, observation,
          "staleRevisionStatus", 9);
      failureStage = requireText(failureStage, observation,
          "staleRevisionLabel", "update");
      failureStage = requireExact(failureStage, observation,
          "staleRevisionAttempted", 8);
      failureStage = requireExact(failureStage, observation,
          "staleRevisionAfter", 9);

      boolean disposed = bridge.dispose();
      int retained = bridge.retainedHandles();
      observation.put("adapterCreated", bridge.isAdapterCreated());
      observation.put("adapterDisposed", bridge.isAdapterDisposed());
      observation.put("bridgeAttached", bridge.isBridgeAttached()
          || bridge.isBridgeDetached());
      observation.put("bridgeDetached", bridge.isBridgeDetached());
      observation.put("retainedHandles", retained);
      observation.put("callbackErrors", bridge.callbackErrors());
      observation.put("cleanupErrors", bridge.cleanupErrors());
      failureStage = requireTrue(failureStage, disposed,
          observation, "bridgeDisposeAccepted", true);
      failureStage = requireTrue(failureStage, bridge.isAdapterDisposed(),
          observation, "adapterDisposed", true);
      failureStage = requireTrue(failureStage, bridge.isBridgeDetached(),
          observation, "bridgeDetached", true);
      failureStage = requireExact(failureStage, observation,
          "retainedHandles", 0);
      failureStage = requireExact(failureStage, observation,
          "callbackErrors", 0);
      failureStage = requireExact(failureStage, observation,
          "cleanupErrors", 0);

      cleanupFields(observation, bridge, retained);
      if ((failureStage == null && bridge.callbackErrors() != 0)
          || bridge.cleanupErrors() != 0) {
        failureStage = failureStage == null ? "cleanup" : failureStage;
      }
      if (failureStage != null) {
        emitFailed(runId, failureStage,
            "bounded Android InputConnection proof rejected observation state: "
                + failureStage,
            observation, cleanupObject(bridge, retained));
      } else {
        emitPassed(runId, observation,
            cleanupObject(bridge, retained));
      }
    } catch (Throwable error) {
      if (bridge != null) {
        bridge.dispose();
      }
      emitFailed(runId, "runtime",
          "Android InputConnection in-process proof threw "
              + error.getClass().getName() + ": "
              + boundedValue(error.getMessage(), "unbounded runtime exception"),
          null, bridge == null ? null : cleanupObject(bridge, bridge.retainedHandles()));
    }
  }

  private static void cleanupFields(TreeMap<String, Object> observation,
      SunInputConnectionBridge bridge, int retained) {
    observation.put("adapterDisposed", bridge.isAdapterDisposed());
    observation.put("retainedHandles", retained);
  }

  private static String requireTrue(String stage, boolean actual,
      TreeMap<String, Object> observation, String label, boolean expected) {
    if (actual == expected) {
      return stage;
    }
    observation.put(label, actual);
    return stage == null ? "composition" : stage;
  }

  private static String requireExact(String stage,
      TreeMap<String, Object> observation, String key, int expected) {
    Object actual = observation.get(key);
    if (actual instanceof Integer && ((Integer) actual).intValue() == expected) {
      return stage;
    }
    return stage == null ? "composition" : stage;
  }

  private static String requireText(String stage,
      TreeMap<String, Object> observation, String key, String expected) {
    Object actual = observation.get(key);
    if (expected.equals(actual)) {
      return stage;
    }
    return stage == null ? "composition" : stage;
  }

  private static String requireState(String stage,
      TreeMap<String, Object> observation, String prefix, String text,
      int composingStart, int composingEnd, int selectionStart,
      int selectionEnd) {
    boolean valid = text.equals(observation.get(prefix + "Text"))
        && Integer.valueOf(composingStart).equals(
            observation.get(prefix + "ComposingStart"))
        && Integer.valueOf(composingEnd).equals(
            observation.get(prefix + "ComposingEnd"))
        && Integer.valueOf(selectionStart).equals(
            observation.get(prefix + "SelectionStart"))
        && Integer.valueOf(selectionEnd).equals(
            observation.get(prefix + "SelectionEnd"));
    return valid ? stage : (stage == null ? "composition" : stage);
  }

  private static void captureState(TreeMap<String, Object> observation,
      String prefix, EditText editText, Editable editable) {
    observation.put(prefix + "Text", editText.getText().toString());
    observation.put(prefix + "ComposingStart",
        BaseInputConnection.getComposingSpanStart(editable));
    observation.put(prefix + "ComposingEnd",
        BaseInputConnection.getComposingSpanEnd(editable));
    observation.put(prefix + "SelectionStart",
        Selection.getSelectionStart(editable));
    observation.put(prefix + "SelectionEnd",
        Selection.getSelectionEnd(editable));
  }

  private void emitPassed(String runId, TreeMap<String, Object> observation,
      String cleanupJson) {
    String checksum = fnv1a64(toCanonicalJson(observation));
    String repeatIdentity =
        "android-inputconnection-ime-observation-fnv1a64-" + checksum;
    emitRunReport(runId, "passed", PASS_BOUNDARY,
        "in-process-composition-proof", null, toCanonicalJson(observation),
        checksum, repeatIdentity, claimsJson(true), cleanupJson);
  }

  private void emitSkipped(String runId, String stage, String reason,
      SunInputConnectionBridge bridge) {
    String cleanup = bridge == null
        ? "{\"adapterCreated\":false,\"adapterDisposed\":false,\"bridgeAttached\":false,\"bridgeDetached\":false,\"retainedHandles\":0,\"callbackErrors\":0,\"cleanupErrors\":0}"
        : cleanupObject(bridge, bridge.retainedHandles());
    emitRunReport(runId, "skipped", SKIP_BOUNDARY, stage,
        boundedValue(reason, "Android InputConnection runtime prerequisite unavailable"),
        "null", "null", "null", claimsJson(false), cleanup);
  }

  private void emitFailed(String runId, String stage, String reason,
      TreeMap<String, Object> observation, String cleanupJson) {
    String observationJson = observation == null
        ? "null" : toCanonicalJson(observation);
    String checksum = observation == null
        ? "null" : fnv1a64(toCanonicalJson(observation));
    String repeat = observation == null
        ? "null"
        : "android-inputconnection-ime-observation-fnv1a64-" + checksum;
    emitRunReport(runId, "failed", PASS_BOUNDARY, stage,
        boundedValue(reason, "Android InputConnection composition proof failed"),
        observationJson, checksum, repeat, claimsJson(false), cleanupJson);
  }

  private void emitRunReport(String runId, String status, String boundary,
      String stage, String reason, String observationJson, String checksum,
      String repeatIdentity, String claimsJson, String cleanupJson) {
    if (emitted) {
      return;
    }
    emitted = true;
    StringBuilder json = new StringBuilder(8192);
    json.append('{');
    json.append("\"schemaVersion\":1,");
    json.append("\"kind\":").append(jsonString(RUN_KIND)).append(',');
    json.append("\"platform\":\"android\",");
    json.append("\"status\":").append(jsonString(status)).append(',');
    json.append("\"evidenceBoundary\":").append(jsonString(boundary)).append(',');
    json.append("\"runId\":").append(jsonString(runId)).append(',');
    json.append("\"stage\":").append(jsonString(stage)).append(',');
    json.append("\"reason\":").append(reason == null ? "null" : jsonString(reason));
    json.append(',');
    json.append("\"observation\":").append(observationJson).append(',');
    json.append("\"checksumAlgorithm\":").append(jsonString(CHECKSUM_ALGORITHM));
    json.append(',');
    json.append("\"checksumScope\":").append(jsonString(CHECKSUM_SCOPE)).append(',');
    json.append("\"checksum\":").append(
        checksum.equals("null") ? "null" : jsonString(checksum)).append(',');
    json.append("\"repeatIdentity\":").append(
        repeatIdentity.equals("null") ? "null" : jsonString(repeatIdentity));
    json.append(',');
    json.append("\"claims\":").append(claimsJson).append(',');
    json.append("\"cleanup\":").append(cleanupJson);
    json.append('}');
    String payload = json.toString();
    int chunkCount = (payload.length() + REPORT_CHUNK_SIZE - 1)
        / REPORT_CHUNK_SIZE;
    for (int index = 0; index < chunkCount; index++) {
      int start = index * REPORT_CHUNK_SIZE;
      int end = Math.min(payload.length(), start + REPORT_CHUNK_SIZE);
      Log.i(TAG, "CHUNKS|" + chunkCount + "|" + (index + 1) + "|"
          + payload.substring(start, end));
    }
  }

  private static String cleanupObject(SunInputConnectionBridge bridge,
      int retained) {
    TreeMap<String, Object> fields = new TreeMap<>();
    fields.put("adapterCreated", bridge.isAdapterCreated());
    fields.put("adapterDisposed", bridge.isAdapterDisposed());
    fields.put("bridgeAttached",
        bridge.isBridgeAttached() || bridge.isBridgeDetached());
    fields.put("bridgeDetached", bridge.isBridgeDetached());
    fields.put("callbackErrors", bridge.callbackErrors());
    fields.put("cleanupErrors", bridge.cleanupErrors());
    fields.put("retainedHandles", retained);
    return toCanonicalJson(fields);
  }

  private static String claimsJson(boolean passed) {
    TreeMap<String, Object> claims = new TreeMap<>();
    claims.put("candidateWindowGeometryObserved", false);
    claims.put("candidateWindowUiObserved", false);
    claims.put("commitObserved", passed);
    claims.put("competitorParityObserved", false);
    claims.put("compositionStartUpdateObserved", passed);
    claims.put("cleanupObserved", passed);
    claims.put("emulatorHardwareGpuObserved", false);
    claims.put("emulatorSoftwareTcgAccelerationObserved", passed);
    claims.put("externalInputMethodSessionObserved", false);
    claims.put("finishComposingObserved", passed);
    claims.put("fullMobileInputParityObserved", false);
    claims.put("gatePassClaimed", false);
    claims.put("hardwareGpuObserved", false);
    claims.put("harmonyosMobileImeObserved", false);
    claims.put("inProcessAndroidCompositionObserved", passed);
    claims.put("invalidRangeRejected", passed);
    claims.put("iosMobileImeObserved", false);
    claims.put("osKeyboardFocusObserved", false);
    claims.put("pairedTimingObserved", false);
    claims.put("physicalDeviceL3Observed", false);
    claims.put("queriesObserved", passed);
    claims.put("quietHostObserved", false);
    claims.put("realAndroidEditTextFrameworkObserved", passed);
    claims.put("realAndroidInputConnectionObserved", passed);
    claims.put("releaseApprovalClaimed", false);
    claims.put("screenReaderDeliveryObserved", false);
    claims.put("staleRevisionRejected", passed);
    claims.put("sunInputConnectionBridgeObserved", passed);
    claims.put("superiorityClaimObserved", false);
    claims.put("systemCursorAnchorDeliveryObserved", false);
    claims.put("systemKeyboardDeliveryObserved", false);
    return toCanonicalJson(claims);
  }

  private static String toCanonicalJson(Map<String, Object> object) {
    StringBuilder json = new StringBuilder(1024);
    json.append('{');
    boolean first = true;
    for (Map.Entry<String, Object> entry : object.entrySet()) {
      if (!first) {
        json.append(',');
      }
      first = false;
      json.append(jsonString(entry.getKey())).append(':');
      Object value = entry.getValue();
      if (value instanceof String) {
        json.append(jsonString((String) value));
      } else if (value instanceof Boolean || value instanceof Integer
          || value instanceof Long) {
        json.append(value.toString());
      } else if (value == null) {
        json.append("null");
      } else {
        json.append(jsonString(value.toString()));
      }
    }
    json.append('}');
    return json.toString();
  }

  private static String fnv1a64(String value) {
    long hash = FNV_OFFSET;
    byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
    for (byte valueByte : bytes) {
      hash ^= ((long) valueByte) & 0xffL;
      hash *= FNV_PRIME;
    }
    return Long.toUnsignedString(hash);
  }

  private static String jsonString(String value) {
    StringBuilder escaped = new StringBuilder(value.length() + 2);
    escaped.append('"');
    for (int index = 0; index < value.length(); index++) {
      char character = value.charAt(index);
      switch (character) {
        case '"':
          escaped.append("\\\"");
          break;
        case '\\':
          escaped.append("\\\\");
          break;
        case '\b':
          escaped.append("\\b");
          break;
        case '\f':
          escaped.append("\\f");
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
        default:
          if (character < 0x20) {
            escaped.append(String.format("\\u%04x", (int) character));
          } else {
            escaped.append(character);
          }
      }
    }
    escaped.append('"');
    return escaped.toString();
  }

  private static String boundedValue(String value, String fallback) {
    if (value == null || value.trim().isEmpty()) {
      return fallback;
    }
    String compact = value.replace('\n', ' ').replace('\r', ' ').trim();
    if (compact.length() > 400) {
      return compact.substring(0, 400);
    }
    return compact;
  }
}
