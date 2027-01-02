package com.moui.sun.proof;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;
import android.view.Gravity;
import android.view.PixelCopy;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Managed-emulator proof for the Android CPU host route.
 *
 * <p>The Activity creates a fixed 96x64 programmatic SurfaceView, waits for
 * surface creation and sizing, runs the shared Sun proof through the real
 * Surface jobject on a background thread, and reads the presented frame back
 * with PixelCopy. It also asks the existing android.text bridge for concrete
 * face metrics and a UTF-32 measurement. The result is emitted as one
 * deterministic MOUI_ANDROID_PROOF logcat line.</p>
 */
public final class DeviceProofActivity extends Activity
    implements SurfaceHolder.Callback {
  private static final String TAG = "MOUI_ANDROID_PROOF";
  private static final String A11Y_TAG = "MOUI_ANDROID_A11Y_PROOF";
  private static final String A11Y_RAW_1_TAG = "MOUI_ANDROID_A11Y_RAW_1";
  private static final String A11Y_RAW_2_TAG = "MOUI_ANDROID_A11Y_RAW_2";
  private static final String A11Y_XPORT_PREFIX = "MOUI_A11Y_XPORT_V1|";
  private static final String A11Y_XPORT_INVALID = "MOUI_A11Y_XPORT_INVALID|";
  private static final int A11Y_XPORT_MAX_REPORT_BYTES = 65536;
  private static final int A11Y_XPORT_CHUNK_BASE64_CHARS = 1024;
  private static final int A11Y_XPORT_MAX_CHUNKS = 128;
  private static final String EXPECTED = "2412021406753178770";
  private static final long EXPECTED_CHECKSUM = 2412021406753178770L;
  private static final int PIXEL_WIDTH = 96;
  private static final int PIXEL_HEIGHT = 64;
  private static final int READBACK_ATTEMPTS = 3;
  private static final long READBACK_TIMEOUT_MS = 15000L;
  private static final long A11Y_TIMEOUT_MS = 30000L;
  private static final String A11Y_BOUNDARY =
      "android-emulator-accessibility-node-provider-in-process-query-action-"
          + "not-talkback-not-accessibility-service-not-inspector-not-physical-"
          + "device-L3";

  static {
    System.loadLibrary("moui_sun_device_proof");
  }

  private static native int runSurface(Surface surface);
  private static native long checksum();
  private static native long baseline();
  private static native int textCheck();
  private static native double[] textMetrics();
  private static native int accessibilityRun(View view);
  private static native int accessibilityReportLength();
  private static native byte[] accessibilityReportBytes();

  private SurfaceView surfaceView;
  private Handler mainHandler;
  private Surface activeSurface;
  private boolean surfaceCreated;
  private volatile boolean surfaceDestroyedDuringProof;
  private String accelerationMode;
  private static final AtomicBoolean PROOF_STARTED =
      new AtomicBoolean(false);
  private static final AtomicBoolean REPORT_EMITTED =
      new AtomicBoolean(false);
  private static final AtomicBoolean A11Y_STARTED =
      new AtomicBoolean(false);
  private static final AtomicBoolean A11Y_RAW_1_EMITTED =
      new AtomicBoolean(false);
  private static final AtomicBoolean A11Y_RAW_2_EMITTED =
      new AtomicBoolean(false);
  private static final AtomicBoolean A11Y_FINAL_EMITTED =
      new AtomicBoolean(false);

  private FrameLayout accessibilityViewOne;
  private FrameLayout accessibilityViewTwo;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    accelerationMode = getIntent() == null
        ? null
        : getIntent().getStringExtra("accelerationMode");
    mainHandler = new Handler(Looper.getMainLooper());
    activeSurface = null;
    surfaceCreated = false;
    surfaceDestroyedDuringProof = false;
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(Color.BLACK);
    surfaceView = new SurfaceView(this);
    SurfaceHolder holder = surfaceView.getHolder();
    holder.setFormat(PixelFormat.RGBA_8888);
    holder.setFixedSize(PIXEL_WIDTH, PIXEL_HEIGHT);
    holder.addCallback(this);
    FrameLayout.LayoutParams layout = new FrameLayout.LayoutParams(
        PIXEL_WIDTH, PIXEL_HEIGHT, Gravity.CENTER);
    root.addView(surfaceView, layout);
    accessibilityViewOne = new FrameLayout(this);
    accessibilityViewTwo = new FrameLayout(this);
    accessibilityViewOne.setVisibility(View.INVISIBLE);
    accessibilityViewTwo.setVisibility(View.INVISIBLE);
    FrameLayout.LayoutParams a11yLayout = new FrameLayout.LayoutParams(
        1, 1, Gravity.TOP | Gravity.START);
    root.addView(accessibilityViewOne, a11yLayout);
    root.addView(accessibilityViewTwo, new FrameLayout.LayoutParams(
        1, 1, Gravity.TOP | Gravity.START));
    setContentView(root);
  }

  @Override
  public void surfaceCreated(SurfaceHolder holder) {
    surfaceCreated = true;
    surfaceDestroyedDuringProof = false;
  }

  @Override
  public void surfaceChanged(SurfaceHolder holder, int format, int width,
      int height) {
    if (!surfaceCreated || !PROOF_STARTED.compareAndSet(false, true)) {
      return;
    }
    Surface surface = holder == null ? null : holder.getSurface();
    if (surface == null || !surface.isValid()) {
      emitAccessibilityFailClosed(
          "host proof did not reach the provider pass because SurfaceHolder supplied an invalid Surface");
      emitReport("SurfaceHolder.surfaceChanged supplied an invalid Surface",
          -1, 0L, 0L, 0L, 0, 0, -1, null);
      finish();
      return;
    }
    activeSurface = surface;
    surfaceDestroyedDuringProof = false;
    Thread worker = new Thread(() -> runProof(surface), "moui-android-proof");
    worker.setDaemon(true);
    worker.start();
  }

  @Override
  public void surfaceDestroyed(SurfaceHolder holder) {
    surfaceDestroyedDuringProof = true;
    surfaceCreated = false;
    activeSurface = null;
  }

  private boolean isLiveProofSurface(Surface surface) {
    return !isDestroyed()
        && !surfaceDestroyedDuringProof
        && surface != null
        && surface.isValid()
        && activeSurface == surface
        && surfaceView != null
        && surfaceView.isAttachedToWindow();
  }

  private void runProof(Surface surface) {
    String failure = null;
    int surfacePresentationStatus = -1;
    int textStatus = -1;
    long baselineChecksum = 0L;
    long presentedChecksum = 0L;
    long readbackChecksum = 0L;
    int readbackWidth = 0;
    int readbackHeight = 0;
    double[] metrics = null;

    try {
      boolean surfaceLiveBeforePresentation = isLiveProofSurface(surface);
      if (!surfaceLiveBeforePresentation) {
        failure = "proof Activity Surface was destroyed, recreated, or detached before presentation";
        surfacePresentationStatus = -1;
      } else {
        surfacePresentationStatus = runSurface(surface);
      }
      baselineChecksum = baseline();
      presentedChecksum = checksum();
      textStatus = textCheck();
      metrics = textMetrics();

      if (failure == null && surfacePresentationStatus != 0) {
        failure = "native ANativeWindow presentation returned status "
            + surfacePresentationStatus
            + (!isLiveProofSurface(surface)
                ? "; proof Activity Surface was destroyed, recreated, or detached during presentation"
                : "");
      } else if (failure == null && !isLiveProofSurface(surface)) {
        failure = "proof Activity Surface was destroyed, recreated, or detached during presentation";
      } else if (failure == null && baselineChecksum != EXPECTED_CHECKSUM) {
        failure = "native baseline checksum "
            + Long.toUnsignedString(baselineChecksum)
            + " differs from expected " + EXPECTED;
      } else if (failure == null && presentedChecksum != EXPECTED_CHECKSUM) {
        failure = "presented checksum "
            + Long.toUnsignedString(presentedChecksum)
            + " differs from expected " + EXPECTED;
      } else if (failure == null && textStatus != 0) {
        failure = "android.text bridge check returned status " + textStatus;
      } else if (failure == null && !validMetrics(metrics)) {
        failure = "android.text bridge returned empty or non-finite metrics";
      }

      if (failure == null) {
        ReadbackOutcome readback = pixelCopyReadback();
        boolean staleAfterReadback = !isLiveProofSurface(surface);
        String staleContext = staleAfterReadback
            ? "; proof Activity Surface was destroyed, recreated, or detached during PixelCopy readback"
            : "";
        if (readback.error != null) {
          failure = readback.error + staleContext;
        } else if (readback.status != PixelCopy.SUCCESS) {
          failure = "PixelCopy readback returned "
              + pixelCopyStatusName(readback.status) + staleContext;
        } else {
          Bitmap bitmap = readback.bitmap;
          readbackWidth = bitmap.getWidth();
          readbackHeight = bitmap.getHeight();
          if (readbackWidth != PIXEL_WIDTH
              || readbackHeight != PIXEL_HEIGHT) {
            failure = "PixelCopy readback dimensions " + readbackWidth + "x"
                + readbackHeight + " differ from " + PIXEL_WIDTH + "x"
                + PIXEL_HEIGHT + staleContext;
          } else {
            readbackChecksum = checksumFromBitmap(bitmap);
            if (readbackChecksum != EXPECTED_CHECKSUM) {
              failure = "PixelCopy readback checksum "
                  + Long.toUnsignedString(readbackChecksum)
                  + " differs from native Sun baseline " + EXPECTED
                  + staleContext;
            } else if (staleAfterReadback) {
              failure = "proof Activity Surface was destroyed, recreated, or detached during PixelCopy readback";
            }
          }
        }
      }
    } catch (Throwable error) {
      failure = describeThrowable(error);
    }

    emitAccessibilityProofsOnMainThread();
    emitReport(failure, surfacePresentationStatus, baselineChecksum,
        presentedChecksum, readbackChecksum, readbackWidth, readbackHeight,
        textStatus, metrics);
    mainHandler.post(this::finish);
  }

  private void emitAccessibilityProofsOnMainThread() {
    if (!A11Y_STARTED.compareAndSet(false, true)) {
      return;
    }
    CountDownLatch latch = new CountDownLatch(1);
    boolean posted = mainHandler.post(() -> {
      try {
        emitAccessibilityProofs();
      } catch (Throwable error) {
        emitAccessibilityFailClosed(
            "Android provider passes threw on the main thread: "
                + describeThrowable(error));
      } finally {
        latch.countDown();
      }
    });
    if (!posted) {
      emitAccessibilityFailClosed(
          "could not post Android provider passes to the main looper");
      return;
    }
    try {
      if (!latch.await(A11Y_TIMEOUT_MS, TimeUnit.MILLISECONDS)) {
        emitAccessibilityFailClosed(
            "Android provider passes timed out after " + A11Y_TIMEOUT_MS
                + " ms on the main looper");
      }
    } catch (InterruptedException error) {
      Thread.currentThread().interrupt();
      emitAccessibilityFailClosed(
          "Android provider pass wait was interrupted before completion");
    }
  }

  private void emitAccessibilityProofs() {
    AccessibilityPassOutcome first =
        runAccessibilityPass(accessibilityViewOne, 1);
    AccessibilityPassOutcome second =
        runAccessibilityPass(accessibilityViewTwo, 2);
    if (first.json != null) {
      emitAccessibilityRaw(
          A11Y_RAW_1_TAG, A11Y_RAW_1_EMITTED, first.json);
    }
    if (second.json != null) {
      emitAccessibilityRaw(
          A11Y_RAW_2_TAG, A11Y_RAW_2_EMITTED, second.json);
    }
    if (first.error == null && second.error == null
        && first.status == 0 && second.status == 0) {
      if (Arrays.equals(first.bytes, second.bytes)) {
        emitAccessibilityFinal(first.json);
      } else {
        emitAccessibilityFailClosed(
            "two in-process provider passes produced different reports");
      }
    } else if (first.error == null && second.error == null
        && first.status == 2 && second.status == 2) {
      if (Arrays.equals(first.bytes, second.bytes)) {
        emitAccessibilityFinal(first.json);
      } else {
        emitAccessibilityFailClosed(
            "two unavailable provider passes produced different reports");
      }
    } else {
      String firstDetail = accessibilityOutcomeDetail("pass1", first);
      String secondDetail = accessibilityOutcomeDetail("pass2", second);
      String detail;
      if (firstDetail.isEmpty() && secondDetail.isEmpty()) {
        detail = "provider passes returned mismatched statuses "
            + first.status + " and " + second.status;
      } else if (firstDetail.isEmpty()) {
        detail = secondDetail;
      } else if (secondDetail.isEmpty()) {
        detail = firstDetail;
      } else {
        detail = firstDetail + "; " + secondDetail;
      }
      emitAccessibilityFailClosed(detail);
    }
  }

  private static String accessibilityOutcomeDetail(String passName,
      AccessibilityPassOutcome outcome) {
    if (outcome.error != null) {
      return passName + ": " + outcome.error;
    }
    if (outcome.status != 0 && outcome.status != 2) {
      String detail = passName + " returned provider status " + outcome.status;
      if (outcome.json != null && !outcome.json.isEmpty()) {
        detail += " rawReport " + outcome.json;
      }
      return detail;
    }
    return "";
  }

  private AccessibilityPassOutcome runAccessibilityPass(View view,
      int passNumber) {
    if (view == null) {
      return new AccessibilityPassOutcome(
          -1, null, null, "pass" + passNumber + " host View is null");
    }
    if (!view.isAttachedToWindow()) {
      return new AccessibilityPassOutcome(-1, null, null,
          "pass" + passNumber
              + " host View is detached (Activity relaunch or Surface/view recreation)");
    }
    try {
      int status = accessibilityRun(view);
      int length = accessibilityReportLength();
      byte[] bytes = accessibilityReportBytes();
      if (bytes == null || bytes.length == 0 || bytes.length != length) {
        return new AccessibilityPassOutcome(status, null, null,
            "pass" + passNumber
                + " provider report bytes are missing or length-mismatched");
      }
      String json = new String(bytes, StandardCharsets.UTF_8);
      if (!json.startsWith("{") || !json.endsWith("}")) {
        return new AccessibilityPassOutcome(status, null, null,
            "pass" + passNumber
                + " provider report is not one bounded JSON object");
      }
      return new AccessibilityPassOutcome(status, bytes, json, null);
    } catch (Throwable error) {
      return new AccessibilityPassOutcome(-1, null, null,
          "pass" + passNumber + ": " + describeThrowable(error));
    }
  }

  private static void emitAccessibilityRaw(String tag,
      AtomicBoolean guard, String json) {
    if (json == null || !guard.compareAndSet(false, true)) {
      return;
    }
    emitAccessibilityTransport(tag, json);
  }

  private static void emitAccessibilityFinal(String json) {
    if (json == null || !A11Y_FINAL_EMITTED.compareAndSet(false, true)) {
      return;
    }
    emitAccessibilityTransport(A11Y_TAG, json);
  }

  private static void emitAccessibilityFailClosed(String detail) {
    if (!A11Y_FINAL_EMITTED.compareAndSet(false, true)) {
      return;
    }
    String normalized = normalizeReason(
        detail == null || detail.isEmpty()
            ? "Android provider observation failed without a concrete reason"
            : detail);
    String reason = normalized.startsWith("FAILED:")
        ? normalized
        : "FAILED: " + normalized;
    StringBuilder json = new StringBuilder(512);
    json.append('{');
    json.append("\"schemaVersion\":1,");
    json.append("\"kind\":\"moui-sun-android-a11y-proof\",");
    json.append("\"status\":\"failed\",");
    json.append("\"reason\":").append(escapeJson(reason)).append(',');
    json.append("\"evidenceBoundary\":").append(escapeJson(A11Y_BOUNDARY))
        .append(',');
    json.append("\"repeatIdentity\":false,");
    json.append("\"passes\":2,");
    json.append("\"runtime\":{\"process\":\"same-app-process\",\"boundary\":")
        .append(escapeJson(A11Y_BOUNDARY)).append('}');
    json.append('}');
    emitAccessibilityTransport(A11Y_TAG, json.toString());
  }

  private static void emitAccessibilityTransport(String tag, String json) {
    if (json == null) {
      return;
    }
    try {
      byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
      if (bytes.length < 1 || bytes.length > A11Y_XPORT_MAX_REPORT_BYTES) {
        Log.i(tag, A11Y_XPORT_INVALID + "report-bytes-out-of-bounds");
        return;
      }
      String encoded = Base64.encodeToString(bytes, Base64.NO_WRAP);
      int count = (encoded.length() + A11Y_XPORT_CHUNK_BASE64_CHARS - 1)
          / A11Y_XPORT_CHUNK_BASE64_CHARS;
      if (count < 1 || count > A11Y_XPORT_MAX_CHUNKS) {
        Log.i(tag, A11Y_XPORT_INVALID + "chunk-count-out-of-bounds");
        return;
      }
      String hash = transportSha256(bytes);
      for (int index = 1; index <= count; index++) {
        int start = (index - 1) * A11Y_XPORT_CHUNK_BASE64_CHARS;
        int end = Math.min(start + A11Y_XPORT_CHUNK_BASE64_CHARS,
            encoded.length());
        Log.i(tag, A11Y_XPORT_PREFIX + bytes.length + "|" + hash + "|"
            + index + "|" + count + "|" + encoded.substring(start, end));
      }
    } catch (Throwable error) {
      Log.i(tag, A11Y_XPORT_INVALID + "transport-encoding-failed");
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

  private static final class AccessibilityPassOutcome {
    final int status;
    final byte[] bytes;
    final String json;
    final String error;

    AccessibilityPassOutcome(int status, byte[] bytes, String json,
        String error) {
      this.status = status;
      this.bytes = bytes;
      this.json = json;
      this.error = error;
    }
  }

  private ReadbackOutcome pixelCopyReadback() throws InterruptedException {
    Bitmap bitmap =
        Bitmap.createBitmap(PIXEL_WIDTH, PIXEL_HEIGHT, Bitmap.Config.ARGB_8888);
    if (surfaceView == null || !surfaceView.isAttachedToWindow()
        || isDestroyed()) {
      return new ReadbackOutcome(bitmap, PixelCopy.ERROR_SOURCE_INVALID,
          "proof Activity SurfaceView is detached or Activity destroyed before PixelCopy readback");
    }
    int lastStatus = PixelCopy.ERROR_UNKNOWN;
    String lastError = null;
    for (int attempt = 1; attempt <= READBACK_ATTEMPTS; attempt++) {
      CountDownLatch latch = new CountDownLatch(1);
      int[] resultStatus = { PixelCopy.ERROR_UNKNOWN };
      String[] resultError = { null };
      boolean posted = mainHandler.post(() -> {
        try {
          PixelCopy.request(surfaceView, bitmap, status -> {
            resultStatus[0] = status;
            latch.countDown();
          }, mainHandler);
        } catch (Throwable error) {
          resultError[0] = describeThrowable(error);
          latch.countDown();
        }
      });
      if (!posted) {
        return new ReadbackOutcome(bitmap, PixelCopy.ERROR_UNKNOWN,
            "could not post PixelCopy.request to the main looper");
      }
      if (!latch.await(READBACK_TIMEOUT_MS, TimeUnit.MILLISECONDS)) {
        return new ReadbackOutcome(bitmap, -1,
            "PixelCopy.request timed out after " + READBACK_TIMEOUT_MS + " ms");
      }
      lastStatus = resultStatus[0];
      lastError = resultError[0];
      if (lastError == null && lastStatus == PixelCopy.SUCCESS) {
        return new ReadbackOutcome(bitmap, PixelCopy.SUCCESS, null);
      }
      if (lastError != null
          || (lastStatus != PixelCopy.ERROR_SOURCE_NO_DATA
              && lastStatus != PixelCopy.ERROR_TIMEOUT
              && lastStatus != PixelCopy.ERROR_UNKNOWN)) {
        break;
      }
      Thread.sleep(250L);
    }
    if (lastError != null) {
      return new ReadbackOutcome(bitmap, lastStatus, lastError);
    }
    return new ReadbackOutcome(bitmap, lastStatus,
        "PixelCopy readback failed with " + pixelCopyStatusName(lastStatus));
  }

  private static long checksumFromBitmap(Bitmap bitmap) {
    int width = bitmap.getWidth();
    int height = bitmap.getHeight();
    int[] colors = new int[width * height];
    bitmap.getPixels(colors, 0, width, 0, 0, width, height);
    long hash = 0xcbf29ce484222325L;
    for (int color : colors) {
      hash = fnv1aStep(hash, (color >>> 16) & 0xff);
      hash = fnv1aStep(hash, (color >>> 8) & 0xff);
      hash = fnv1aStep(hash, color & 0xff);
      hash = fnv1aStep(hash, (color >>> 24) & 0xff);
    }
    return hash;
  }

  private static long fnv1aStep(long hash, int value) {
    return (hash ^ (value & 0xffL)) * 0x00000100000001B3L;
  }

  private static boolean validMetrics(double[] metrics) {
    if (metrics == null || metrics.length < 8) {
      return false;
    }
    for (double value : metrics) {
      if (Double.isNaN(value) || Double.isInfinite(value)) {
        return false;
      }
    }
    return metrics[0] > 0.0
        && metrics[1] > 0.0
        && metrics[2] > 0.0
        && metrics[3] > 0.0
        && metrics[4] >= 0.0
        && metrics[5] >= 0.0
        && metrics[6] >= 0.0
        && metrics[7] >= 0.0;
  }

  private void emitReport(String failure, int surfacePresentationStatus,
      long baselineChecksum, long presentedChecksum, long readbackChecksum,
      int readbackWidth, int readbackHeight, int textStatus,
      double[] metrics) {
    if (!REPORT_EMITTED.compareAndSet(false, true)) {
      return;
    }
    String reason = failure == null ? null : normalizeReason(failure);
    String status = reason == null ? "passed" : "failed";
    String metricsJson = metricsJson(validMetrics(metrics) ? metrics : null);
    StringBuilder json = new StringBuilder(640);
    json.append('{');
    json.append("\"schemaVersion\":1,");
    json.append("\"kind\":\"moui-sun-android-device-proof\",");
    json.append("\"status\":");
    json.append(escapeJson(status));
    json.append(',');
    json.append("\"pixelWidth\":").append(PIXEL_WIDTH).append(',');
    json.append("\"pixelHeight\":").append(PIXEL_HEIGHT).append(',');
    json.append("\"expectedChecksum\":").append(escapeJson(EXPECTED)).append(',');
    json.append("\"baselineChecksum\":")
        .append(escapeJson(Long.toUnsignedString(baselineChecksum))).append(',');
    json.append("\"presentedChecksum\":")
        .append(escapeJson(Long.toUnsignedString(presentedChecksum))).append(',');
    json.append("\"pixelCopyReadbackChecksum\":")
        .append(escapeJson(Long.toUnsignedString(readbackChecksum))).append(',');
    json.append("\"readbackWidth\":").append(readbackWidth).append(',');
    json.append("\"readbackHeight\":").append(readbackHeight).append(',');
    json.append("\"surfacePresentationStatus\":")
        .append(surfacePresentationStatus).append(',');
    json.append("\"textStatus\":").append(textStatus).append(',');
    json.append("\"textStatusMeaning\":").append(escapeJson(
        textStatus == 0
            ? "android.text bridge resolved metrics and measured text on Android runtime"
            : "android.text bridge check did not pass")).append(',');
    json.append("\"textMetrics\":").append(metricsJson).append(',');
    String boundary = "tcg-software".equals(accelerationMode)
        ? "android-emulator-software-tcg-not-physical-device-L3"
        : "emulator-route-level-not-physical-device-L3";
    json.append("\"evidenceBoundary\":").append(escapeJson(boundary)).append(',');
    json.append("\"reason\":").append(escapeJson(reason));
    json.append('}');
    Log.i(TAG, json.toString());
  }

  private static String metricsJson(double[] metrics) {
    if (metrics == null) {
      return "null";
    }
    StringBuilder json = new StringBuilder(200);
    json.append('{');
    json.append("\"text\":\"AB\",");
    json.append("\"family\":\"sans-serif\",");
    json.append("\"size\":14.0,");
    json.append("\"width\":").append(formatMetric(metrics[0])).append(',');
    json.append("\"ascent\":").append(formatMetric(metrics[1])).append(',');
    json.append("\"descent\":").append(formatMetric(metrics[2])).append(',');
    json.append("\"height\":").append(formatMetric(metrics[3])).append(',');
    json.append("\"leading\":").append(formatMetric(metrics[4])).append(',');
    json.append("\"capHeight\":").append(formatMetric(metrics[5])).append(',');
    json.append("\"xHeight\":").append(formatMetric(metrics[6])).append(',');
    json.append("\"baseline\":").append(formatMetric(metrics[7]));
    json.append('}');
    return json.toString();
  }

  private static String formatMetric(double value) {
    return String.format(Locale.US, "%.4f", value);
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

  private static String pixelCopyStatusName(int status) {
    switch (status) {
      case PixelCopy.SUCCESS:
        return "SUCCESS";
      case PixelCopy.ERROR_UNKNOWN:
        return "ERROR_UNKNOWN";
      case PixelCopy.ERROR_TIMEOUT:
        return "ERROR_TIMEOUT";
      case PixelCopy.ERROR_SOURCE_NO_DATA:
        return "ERROR_SOURCE_NO_DATA";
      case PixelCopy.ERROR_SOURCE_INVALID:
        return "ERROR_SOURCE_INVALID";
      case PixelCopy.ERROR_DESTINATION_INVALID:
        return "ERROR_DESTINATION_INVALID";
      default:
        return "status " + status;
    }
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

  private static final class ReadbackOutcome {
    final Bitmap bitmap;
    final int status;
    final String error;

    ReadbackOutcome(Bitmap bitmap, int status, String error) {
      this.bitmap = bitmap;
      this.status = status;
      this.error = error;
    }
  }
}
