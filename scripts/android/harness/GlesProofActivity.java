package com.moui.sun.proof;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Managed-emulator offscreen GLES proof for the Android software GPU stack.
 *
 * <p>The Activity invokes the existing typed GLES probe and proof entry points
 * through JNI, captures driver strings from the real GLES context when ready,
 * and emits one deterministic MOUI_ANDROID_GLES_PROOF logcat line. The proof
 * uses an EGL PBuffer, not a window or Surface, and the evidence boundary stays
 * explicitly at emulator software GLES offscreen proof.</p>
 */
public final class GlesProofActivity extends Activity {
  private static final String TAG = "MOUI_ANDROID_GLES_PROOF";
  private static final String KIND = "moui-sun-android-gles-proof";
  private static final String BOUNDARY =
      "android-emulator-software-gles-offscreen-not-physical-device-not-hardware-gpu-L3";

  static {
    System.loadLibrary("moui_sun_device_proof");
  }

  private static native int probeStatus();
  private static native byte[] driverInfo();
  private static native int runProof();
  private static native long checksum();
  private static native int nonClearPixels();

  private static final AtomicBoolean PROOF_STARTED =
      new AtomicBoolean(false);
  private static final AtomicBoolean REPORT_EMITTED =
      new AtomicBoolean(false);

  private Handler mainHandler;
  private String accelerationMode;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    accelerationMode = getIntent() == null
        ? null
        : getIntent().getStringExtra("accelerationMode");
    mainHandler = new Handler(Looper.getMainLooper());
    if (!PROOF_STARTED.compareAndSet(false, true)) {
      finish();
      return;
    }
    Thread worker = new Thread(this::executeProof, "moui-android-gles-proof");
    worker.setDaemon(true);
    worker.start();
  }

  private void executeProof() {
    int observedProbeStatus = -1;
    Integer runStatus = null;
    String glesChecksum = null;
    Integer nonClear = null;
    Integer repeatCount = null;
    Boolean repeatEqual = null;
    DriverInfo driver = null;
    String failure = null;
    String unavailableReason = null;

    try {
      observedProbeStatus = probeStatus();
      if (observedProbeStatus >= 2 && observedProbeStatus <= 6) {
        unavailableReason = unavailableReason(observedProbeStatus);
      } else if (observedProbeStatus != 1) {
        failure = "GLES proof failed: unknown probeStatus="
            + observedProbeStatus;
      } else {
        driver = parseDriverInfo(driverInfo());
        int observedRunStatus = runProof();
        runStatus = observedRunStatus;
        if (observedRunStatus >= 7 && observedRunStatus <= 13) {
          repeatCount = 2;
          repeatEqual = repeatOutcome(observedRunStatus);
        }
        if (observedRunStatus == 0) {
          long observedChecksum = checksum();
          int observedNonClear = nonClearPixels();
          glesChecksum = Long.toUnsignedString(observedChecksum);
          nonClear = observedNonClear;
          repeatCount = 2;
          repeatEqual = true;
          if (observedChecksum == 0L) {
            failure = "GLES proof failed: checksum is zero (runStatus=0)";
          } else if (observedNonClear <= 0) {
            failure = "GLES proof failed: non-clear pixel count is "
                + observedNonClear + " (runStatus=0)";
          } else if (driver == null) {
            failure = "GLES proof failed: driver information missing "
                + "(runStatus=0)";
          }
        } else {
          failure = proofFailureReason(observedRunStatus);
        }
      }
    } catch (Throwable error) {
      failure = "GLES proof failed: " + describeThrowable(error);
    }

    emitReport(observedProbeStatus, unavailableReason, failure,
        runStatus, glesChecksum, nonClear, repeatCount, repeatEqual, driver);
    mainHandler.post(this::finish);
  }

  private static Boolean repeatOutcome(int runStatus) {
    switch (runStatus) {
      case 0:
        return Boolean.TRUE;
      case 10:
      case 11:
      case 12:
        return Boolean.FALSE;
      case 13:
        return Boolean.TRUE;
      default:
        return null;
    }
  }

  private static String unavailableReason(int probeStatus) {
    switch (probeStatus) {
      case 2:
        return "GLES unavailable: loader missing (probeStatus=2)";
      case 3:
        return "GLES unavailable: no EGL display (probeStatus=3)";
      case 4:
        return "GLES unavailable: no EGL device/config (probeStatus=4)";
      case 5:
        return "GLES unavailable: unsupported RGBA8 PBuffer GLES2 EGL config (probeStatus=5)";
      case 6:
        return "GLES unavailable: GLES initialization failed (probeStatus=6)";
      default:
        return "GLES unavailable: unknown probeStatus=" + probeStatus;
    }
  }

  private static String proofFailureReason(int runStatus) {
    switch (runStatus) {
      case 7:
        return "GLES proof failed: first render error (runStatus=7)";
      case 8:
        return "GLES proof failed: second render error (runStatus=8)";
      case 9:
        return "GLES proof failed: pixel scene validation (runStatus=9)";
      case 10:
        return "GLES proof failed: repeated frame checksum mismatch (runStatus=10)";
      case 11:
        return "GLES proof failed: repeated frame length mismatch (runStatus=11)";
      case 12:
        return "GLES proof failed: repeated frame byte mismatch (runStatus=12)";
      case 13:
        return "GLES proof failed: zero non-clear pixels (runStatus=13)";
      default:
        return "GLES proof failed: unknown runStatus=" + runStatus;
    }
  }

  private static DriverInfo parseDriverInfo(byte[] raw) {
    if (raw == null || raw.length == 0) {
      return null;
    }
    String text = new String(raw, StandardCharsets.UTF_8).trim();
    if (text.length() == 0 || text.indexOf('\0') >= 0) {
      return null;
    }
    String[] lines = text.split("\\r?\\n", -1);
    if (lines.length < 3
        || lines[0].trim().length() == 0
        || lines[1].trim().length() == 0
        || lines[2].trim().length() == 0) {
      return null;
    }
    return new DriverInfo(lines[0].trim(), lines[1].trim(),
        lines[2].trim());
  }

  private void emitReport(int observedProbeStatus, String unavailableReason,
      String failure, Integer runStatus, String glesChecksum,
      Integer nonClear, Integer repeatCount, Boolean repeatEqual,
      DriverInfo driver) {
    if (!REPORT_EMITTED.compareAndSet(false, true)) {
      return;
    }
    String status;
    String reason;
    if (unavailableReason != null && failure == null) {
      status = "skipped";
      reason = unavailableReason;
    } else if (failure == null) {
      status = "passed";
      reason = null;
    } else {
      status = "failed";
      reason = normalizeReason(failure);
    }
    StringBuilder json = new StringBuilder(640);
    json.append('{');
    json.append("\"schemaVersion\":1,");
    json.append("\"kind\":").append(escapeJson(KIND)).append(',');
    json.append("\"status\":").append(escapeJson(status)).append(',');
    json.append("\"reason\":").append(escapeJson(reason)).append(',');
    json.append("\"probeStatus\":").append(observedProbeStatus).append(',');
    json.append("\"runStatus\":")
        .append(runStatus == null ? "null" : runStatus.toString()).append(',');
    json.append("\"glesChecksum\":").append(escapeJson(glesChecksum)).append(',');
    json.append("\"nonClearPixels\":")
        .append(nonClear == null ? "null" : nonClear.toString()).append(',');
    json.append("\"repeatCount\":")
        .append(repeatCount == null ? "null" : repeatCount.toString()).append(',');
    json.append("\"repeatEqual\":")
        .append(repeatEqual == null ? "null" : repeatEqual.toString()).append(',');
    json.append("\"driverInfo\":").append(driverJson(driver)).append(',');
    json.append("\"accelerationMode\":")
        .append(escapeJson(normalizeMode(accelerationMode))).append(',');
    json.append("\"evidenceBoundary\":").append(escapeJson(BOUNDARY));
    json.append('}');
    Log.i(TAG, json.toString());
  }

  private static String normalizeMode(String mode) {
    if (mode == null || mode.trim().isEmpty()) {
      return null;
    }
    String singleLine = mode.replace('\n', ' ').replace('\r', ' ').trim();
    return singleLine.isEmpty() ? null : singleLine;
  }

  private static String driverJson(DriverInfo driver) {
    if (driver == null) {
      return "null";
    }
    StringBuilder json = new StringBuilder(180);
    json.append('{');
    json.append("\"vendor\":").append(escapeJson(driver.vendor)).append(',');
    json.append("\"renderer\":").append(escapeJson(driver.renderer)).append(',');
    json.append("\"version\":").append(escapeJson(driver.version));
    json.append('}');
    return json.toString();
  }

  private static String normalizeReason(String reason) {
    String singleLine = reason.replace('\n', ' ').replace('\r', ' ');
    return singleLine.trim();
  }

  private static String describeThrowable(Throwable error) {
    String message = error.getMessage();
    if (message == null || message.isEmpty()) {
      return error.getClass().getSimpleName();
    }
    return error.getClass().getSimpleName() + ": " + message;
  }

  private static String escapeJson(String value) {
    if (value == null) {
      return "null";
    }
    StringBuilder out = new StringBuilder("\"");
    for (int index = 0; index < value.length(); index++) {
      char c = value.charAt(index);
      switch (c) {
        case '"':
          out.append("\\\"");
          break;
        case '\\':
          out.append("\\\\");
          break;
        case '\b':
          out.append("\\b");
          break;
        case '\f':
          out.append("\\f");
          break;
        case '\t':
          out.append("\\t");
          break;
        default:
          if (c < 0x20) {
            out.append(String.format(Locale.US, "\\u%04x", (int)c));
          } else {
            out.append(c);
          }
      }
    }
    out.append('"');
    return out.toString();
  }

  private static final class DriverInfo {
    final String vendor;
    final String renderer;
    final String version;

    DriverInfo(String vendor, String renderer, String version) {
      this.vendor = vendor;
      this.renderer = renderer;
      this.version = version;
    }
  }
}
