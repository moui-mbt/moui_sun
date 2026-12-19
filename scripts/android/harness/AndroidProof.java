import java.io.IOException;
import java.io.PrintWriter;
import java.nio.file.Path;

/**
 * Host-side JVM proof for the Android MoonBit adapter.
 *
 * <p>The Java process loads the native proof library, initializes the MoonBit
 * runtime through JNI, renders the shared 96x64 Sun scene, presents it through
 * the portable offscreen ANativeWindow-equivalent presenter, and checks the
 * presented and read-back FNV-1a checksums. It also checks that a JNI Surface
 * request fails with a typed status on this host shim. Android text requires an
 * Android runtime and is reported as skipped here, never as a pass.</p>
 */
public final class AndroidProof {
  private static final long EXPECTED =
      2412021406753178770L;

  static {
    System.loadLibrary("moui_sun_android_hostproof");
  }

  private static native int runOffscreen();
  private static native int runSurface(long sourceHandle);
  private static native long checksum();
  private static native long readbackChecksum();
  private static native long baseline();
  private static native int textCheck();

  private AndroidProof() {}

  public static void main(String[] args) {
    Path reportPath = args.length > 0 ? Path.of(args[0]) : null;
    int offscreenStatus = -1;
    int surfaceStatus = -1;
    int textStatus = -1;
    long baseline = 0L;
    long presented = 0L;
    long readback = 0L;
    String failure = null;

    try {
      offscreenStatus = runOffscreen();
      surfaceStatus = runSurface(0L);
      textStatus = textCheck();
      baseline = baseline();
      presented = checksum();
      readback = readbackChecksum();
      if (offscreenStatus != 0) {
        failure = "offscreen proof status " + offscreenStatus;
      } else if (surfaceStatus != 2) {
        failure = "zero Surface handle returned status " + surfaceStatus
            + ", expected typed unsupported status 2";
      } else if (baseline != EXPECTED) {
        failure = "baseline differs from expected checksum";
      } else if (presented != EXPECTED) {
        failure = "presented checksum differs from expected checksum";
      } else if (readback != EXPECTED) {
        failure = "readback checksum differs from expected checksum";
      } else if (textStatus == 0) {
        failure = "portable text shim unexpectedly reported a pass";
      }
    } catch (Throwable error) {
      failure = error.getClass().getSimpleName() + ": " + error.getMessage();
    }

    String status = failure == null ? "passed" : "failed";
    String json = String.format(
        "{%n"
            + "  \"schemaVersion\": 1,%n"
            + "  \"kind\": \"moui-sun-android-jvm-proof\",%n"
            + "  \"status\": \"%s\",%n"
            + "  \"reason\": %s,%n"
            + "  \"expectedChecksum\": \"2412021406753178770\",%n"
            + "  \"baselineChecksum\": \"%d\",%n"
            + "  \"presentedChecksum\": \"%d\",%n"
            + "  \"readbackChecksum\": \"%d\",%n"
            + "  \"offscreenStatus\": %d,%n"
            + "  \"surfaceShimStatus\": %d,%n"
            + "  \"textStatus\": %d,%n"
            + "  \"textStatusMeaning\": \"skipped: host JVM uses the portable typed-failure shim; Android text requires Android runtime\",%n"
            + "  \"evidenceBoundary\": \"host JVM/JNI offscreen proof; not emulator, device, or per-capability evidence\"%n"
            + "}%n",
        status,
        failure == null ? "null" : "\"" + failure.replace("\"", "\\\"") + "\"",
        baseline,
        presented,
        readback,
        offscreenStatus,
        surfaceStatus,
        textStatus);

    if (reportPath == null) {
      System.out.print(json);
    } else {
      try (PrintWriter writer = new PrintWriter(reportPath.toFile(), "UTF-8")) {
        writer.print(json);
      } catch (IOException error) {
        System.err.println("could not write proof report: " + error.getMessage());
        System.exit(1);
      }
    }
    if (failure != null) {
      System.err.println("Android JVM proof failed: " + failure);
      System.exit(1);
    }
  }
}
