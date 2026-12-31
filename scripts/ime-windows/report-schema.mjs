#!/usr/bin/env node

// Shared constants, pinned claims, and deterministic serialization for the
// bounded Windows hidden-window IMM32 composition-string round-trip probe.
import { createHash } from "node:crypto";

export const REPORT_SCHEMA_VERSION = 1;
export const NATIVE_REPORT_SCHEMA_VERSION = 1;
export const BUILD_REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-ime-windows-imm32-composition-probe";
export const NATIVE_REPORT_KIND =
  "moui-sun-ime-windows-imm32-composition-probe-native";
export const BUILD_REPORT_KIND =
  "moui-sun-ime-windows-imm32-composition-probe-build";

export const CHECKSUM_ALGORITHM = "sha256";
export const CHECKSUM_SCOPE =
  "normalized deterministic observation fields; ephemeral build, run, executable, log, path, timestamp, command, and CI environment fields excluded";

export const EVIDENCE_BOUNDARY =
  "windows-hidden-window-imm32-himc-composition-string-roundtrip-not-external-ime-not-tsf-session-not-candidate-ui-not-physical-desktop-L3";
export const ROUTE = "scripts/ime-windows/windows-imm32-composition-probe.mjs";
export const PROBE_SOURCE =
  "scripts/ime-windows/windows-imm32-composition-probe.cpp";
export const BUILD_ROUTE = "scripts/ime-windows/build-windows-probe.ps1";
export const SHIM_SOURCE =
  "moui_sun_renderer/input/ime/windows/native/windows_ime.cpp";
export const ENGINE_SOURCE =
  "moui_sun_renderer/input/ime/host_engine/native/ime_engine.c";
// Historical checked-in evidence recorded the sources before the IME adapters
// moved from moui_sun to moui_sun_renderer.
export const LEGACY_SHIM_SOURCE =
  "moui_sun/input/ime/windows/native/windows_ime.cpp";
export const LEGACY_ENGINE_SOURCE =
  "moui_sun/input/ime/host_engine/native/ime_engine.c";
export const PROBE_EXECUTABLE =
  "artifacts/ime-windows/native/imm32-composition-probe.exe";
export const BUILD_REPORT_PATH =
  "artifacts/ime-windows/native/build-report.json";
export const ENVIRONMENT_PATH =
  "artifacts/ime-windows/native/environment.json";
export const BUILD_LOG_PATH =
  "artifacts/ime-windows/native/build.log";
export const DELIVERY_ROUTE =
  "hidden-hwnd-real-himc-imm32-set-composition-string-sun-shim-direct-dispatch";
export const EVIDENCE_CLASS =
  "api-only-imm32-himc-composition-string-roundtrip";
export const WINDOW_CLASS_NAME =
  "MoUISunImm32CompositionProbeWindow";

export const EXPECTED_SYSTEM_LIBRARIES = Object.freeze([
  "Imm32.lib",
  "User32.lib",
  "Gdi32.lib",
  "Ole32.lib",
  "OleAut32.lib",
  "Uuid.lib",
  "Kernel32.lib",
]);

export const COMPOSITION_STRING = "é";
export const COMPOSITION_UTF16_UNITS = 1;
export const COMPOSITION_UTF16_BYTES = 2;
export const COMPOSITION_INPUT_LAYOUT_KLID = "00000411";
export const EXPECTED_EVENT_LABELS = Object.freeze([
  "start",
  "update",
  "end-composition",
]);
export const EXPECTED_DISPATCH_MESSAGES = Object.freeze([
  Object.freeze({
    message: "WM_IME_STARTCOMPOSITION",
    messageCode: 0x010d,
    baseFlags: [],
    baseFlagBits: 0,
    normalizedLabel: "start",
  }),
  Object.freeze({
    message: "WM_IME_COMPOSITION",
    messageCode: 0x010f,
    baseFlags: ["GCS_COMPSTR"],
    baseFlagBits: 0x0008,
    normalizedLabel: "update",
  }),
  Object.freeze({
    message: "WM_IME_ENDCOMPOSITION",
    messageCode: 0x010e,
    baseFlags: [],
    baseFlagBits: 0,
    normalizedLabel: "end-composition",
  }),
]);
export const EXPECTED_DISPATCH_EVENT_COUNT = EXPECTED_DISPATCH_MESSAGES.length;
export const EXPECTED_REPEAT_RUN_COUNT = 2;
export const GCS_COMPSTR_FLAG = "GCS_COMPSTR";
export const GCS_COMPSTR_BIT = 0x0008;
export const GCS_CURSORPOS_FLAG = "GCS_CURSORPOS";
export const GCS_CURSORPOS_BIT = 0x0080;

export const MOUI_IME_OK = 0;
export const MOUI_IME_UNAVAILABLE = 2;
export const MOUI_IME_INVALID_PLATFORM_EVENT = 3;
export const MOUI_IME_ANCHOR_ABSENT = 0;
export const INVALID_DISPATCH_MESSAGE_NAME = "WM_KEYDOWN";
export const INVALID_DISPATCH_MESSAGE_CODE = 0x0100;

export const SHIM_ATTACH_REASON =
  "Win32 IMM32 context attached to HWND; no composition observed";
export const SHIM_MAPPED_REASON =
  "Win32 WndProc message mapped to a normalized IME event; no external composition or candidate UI rendering observed";
export const SHIM_RAW_MAPPED_REASON =
  "Win32 IMM32 raw callback mapped to a normalized event; no external composition or candidate UI rendering observed";
export const SHIM_INVALID_DISPATCH_REASON =
  "Win32 WndProc message is not a bounded IME message";
export const SHIM_INVALID_RAW_REASON =
  "Win32 IMM32 raw callback was rejected";
export const SHIM_ANCHOR_ABSENT_REASON =
  "Win32 candidate-window anchor has no renderer geometry; typed absent";

export const EXTERNAL_UNAVAILABLE_SKIP_REASON =
  "SKIP: external Windows IME/TSF input-method session is unavailable on this runner";
export const EXTERNAL_PRESENT_SKIP_REASON =
  "SKIP: external Windows IME/TSF input-method session is present but deterministic focus and key injection are unavailable on this runner";
export const EXTERNAL_PRESENCE_CHECK_METHOD =
  "ITfInputProcessorProfiles.GetLanguageList+EnumLanguageProfiles+GetLanguageProfileDescription;GetKeyboardLayoutList+ImmIsIME+ImmGetIMEFileNameW+GetKeyboardLayoutNameW";
export const EXTERNAL_SKIPPED_STATUS = "skipped";
export const EXTERNAL_PROFILE_TYPE_INPUT_PROCESSOR = "input-processor";
export const EXTERNAL_PROFILE_TYPE_KEYBOARD_LAYOUT = "keyboard-layout";
export const ZERO_GUID = "00000000-0000-0000-0000-000000000000";
export const EXTERNAL_PROFILE_TYPES = Object.freeze([
  EXTERNAL_PROFILE_TYPE_INPUT_PROCESSOR,
  EXTERNAL_PROFILE_TYPE_KEYBOARD_LAYOUT,
]);
export const MIN_MESSAGE_PUMP_MESSAGE_COUNT = 1;

export const PASSED_REASON =
  "Hidden Win32 window obtained a real HIMC, set and read back composition string é through ImmSetCompositionStringW/ImmGetCompositionStringW, dispatched normalized start/update/end-composition events through the Sun IMM32 shim, cleared the composition, and cleaned up without external IME/TSF session, candidate UI, or physical-desktop L3 claims.";

export const BUILD_PASSED_REASON =
  "Compiled and linked the Windows hidden-window IMM32 composition probe against the Sun IMM32 shim and shared host engine; the build step does not claim a composition observation.";

export const BUILD_SKIP_STAGES = Object.freeze({
  "windows-host":
    "SKIP: Windows IMM32 hidden-window composition probe requires Windows",
  "msvc-build-tools":
    "SKIP: MSVC build tools (cl.exe, link.exe, lib.exe) are unavailable",
  "windows-sdk-imm32":
    "SKIP: Windows SDK IMM32/Win32/TSF headers or import libraries are unavailable",
});
export const BUILD_SKIP_STAGE_IDS = Object.freeze(Object.keys(BUILD_SKIP_STAGES));
export const PROBE_SKIP_STAGES = Object.freeze({
  "windows-composition-ime":
    "SKIP: Windows IMM32 composition prerequisite is unavailable: Microsoft Japanese IME keyboard layout 00000411 or a real composition-capable IME input processor is unavailable",
});
export const PROBE_SKIP_STAGE_IDS = Object.freeze(Object.keys(PROBE_SKIP_STAGES));
export const TSF_ONLY_COMPOSITION_SKIP_REASON =
  "SKIP: Windows IMM32 composition prerequisite unavailable: active TSF Microsoft IME has no legacy IMM32 IME module (ImmGetIMEFileNameW empty, loadedImeLayoutCount 0); ImmSetCompositionStringW(SCS_SETSTR) returned true and ImmGetCompositionStringW(GCS_COMPSTR) read back empty (0 UTF-16 units) with current KLID 00000411 and ImmIsIME true; external focus and key injection unavailable on this runner";
export const ALL_SKIP_STAGES = Object.freeze({
  ...BUILD_SKIP_STAGES,
  ...PROBE_SKIP_STAGES,
});
export const ALL_SKIP_STAGE_IDS = Object.freeze(Object.keys(ALL_SKIP_STAGES));

export const PASSED_CLAIMS = Object.freeze({
  apiCompositionStringObserved: true,
  externalImeSessionObserved: false,
  externalTsfSessionObserved: false,
  tsfSessionObserved: false,
  candidateWindowUiObserved: false,
  physicalDesktopL3Observed: false,
  fullImeParityObserved: false,
  timingClaimObserved: false,
  gatePassClaimed: false,
  superiorityClaimObserved: false,
});

export const ALL_FALSE_CLAIMS = Object.freeze(
  Object.fromEntries(Object.keys(PASSED_CLAIMS).map(key => [key, false])),
);

export const EPHEMERAL_FIELDS_EXCLUDED = Object.freeze([
  "generatedAt",
  "artifactDir",
  "command",
  "environment",
  "runs[].artifactDir",
  "runs[].nativeJsonPath",
  "runs[].stdoutLog",
  "runs[].stderrLog",
  "runs[].executable",
  "runs[].exitCode",
  "runs[].signal",
  "runs[].timedOut",
]);

export const REQUIRED_ENVIRONMENT_FIELDS = Object.freeze([
  "runnerOs",
  "runnerArch",
  "runnerName",
  "imageOs",
  "imageVersion",
  "osCaption",
  "osVersion",
  "osBuildNumber",
]);

const canonicalize = value => {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map(key => `${JSON.stringify(key)}:${canonicalize(value[key])}`)
      .join(",")}}`;
  }
  if (value === undefined) {
    throw new Error("cannot canonicalize undefined value");
  }
  return JSON.stringify(value);
};

export const canonicalJson = value => canonicalize(value);

export const sha256Hex = text =>
  createHash("sha256").update(text, "utf8").digest("hex");

export const observationChecksum = observation =>
  sha256Hex(canonicalJson(observation));
