#!/usr/bin/env node

// Shared constants, pinned claims, and deterministic serialization for the
// bounded Windows visible-window TSF Microsoft IME key-driven composition
// probe. This schema is deliberately separate from the hidden-window IMM32
// composition round-trip schema so the PR #115 artifact contract stays intact.
import { createHash } from "node:crypto";

export const REPORT_SCHEMA_VERSION = 1;
export const NATIVE_REPORT_SCHEMA_VERSION = 1;
export const BUILD_REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-ime-windows-tsf-composition-probe";
export const NATIVE_REPORT_KIND =
  "moui-sun-ime-windows-tsf-composition-probe-native";
export const BUILD_REPORT_KIND =
  "moui-sun-ime-windows-tsf-composition-probe-build";

export const CHECKSUM_ALGORITHM = "sha256";
export const CHECKSUM_SCOPE =
  "normalized deterministic observation fields; ephemeral diagnostics, build, run, executable, log, path, timestamp, command, and CI environment fields excluded";

export const EVIDENCE_BOUNDARY =
  "windows-visible-window-tsf-ime-key-driven-composition-not-candidate-ui-not-physical-desktop-L3";
export const ROUTE = "scripts/ime-windows/windows-tsf-composition-probe.mjs";
export const PROBE_SOURCE =
  "scripts/ime-windows/windows-tsf-composition-probe.cpp";
export const BUILD_ROUTE = "scripts/ime-windows/build-windows-tsf-probe.ps1";
export const SHIM_SOURCE =
  "moui_sun_renderer/input/ime/windows/native/windows_ime.cpp";
export const ENGINE_SOURCE =
  "moui_sun_renderer/input/ime/host_engine/native/ime_engine.c";
export const PROBE_EXECUTABLE =
  "artifacts/ime-windows-tsf/native/windows-tsf-composition-probe.exe";
export const BUILD_REPORT_PATH =
  "artifacts/ime-windows-tsf/native/build-report.json";
export const ENVIRONMENT_PATH =
  "artifacts/ime-windows-tsf/native/environment.json";
export const BUILD_LOG_PATH =
  "artifacts/ime-windows-tsf/native/build.log";
export const DELIVERY_ROUTE =
  "visible-win32-edit-hwnd-real-tsf-microsoft-ime-sendinput-keys-sun-windows-shim-wndproc-dispatch";
export const EVIDENCE_CLASS =
  "visible-window-tsf-microsoft-ime-key-driven-composition";
export const WINDOW_CLASS_NAME =
  "MoUISunWindowsTsfCompositionProbeWindow";
export const WINDOW_TITLE =
  "MoUISunWindowsTsfCompositionProbeWindow";
export const EDIT_CLASS_NAME = "Edit";

export const EXPECTED_SYSTEM_LIBRARIES = Object.freeze([
  "Imm32.lib",
  "User32.lib",
  "Gdi32.lib",
  "Ole32.lib",
  "OleAut32.lib",
  "Uuid.lib",
  "Kernel32.lib",
  "Advapi32.lib",
]);

export const TARGET_LANGUAGE_ID_HEX = "0411";
export const INPUT_LAYOUT_KLID = "00000411";
export const TARGET_PROFILE_CLSID =
  "03B5835F-F03C-411B-9CE2-AA23E1171E36";
export const TARGET_PROFILE_GUID =
  "A76C93D9-5523-4E90-AAFA-4DB112F9AC76";
export const KEYBOARD_CATEGORY_GUID =
  "34745C63-B2F0-4784-8B67-5E12C8701A31";
export const TARGET_PROFILE_TYPE = "input-processor";
export const TSF_PROFILE_KEY_PATH =
  "HKLM:\\SOFTWARE\\Microsoft\\CTF\\TIP\\{03B5835F-F03C-411B-9CE2-AA23E1171E36}\\LanguageProfile\\0x00000411\\{A76C93D9-5523-4E90-AAFA-4DB112F9AC76}";
export const TSF_PROFILE_REGISTRY_PATH =
  "SOFTWARE\\Microsoft\\CTF\\TIP\\{03B5835F-F03C-411B-9CE2-AA23E1171E36}\\LanguageProfile\\0x00000411\\{A76C93D9-5523-4E90-AAFA-4DB112F9AC76}";
export const USER_PROFILE_REGISTRY_PATH =
  "Control Panel\\International\\User Profile";
export const USER_PROFILE_KEY_PATH = `HKCU:\\${USER_PROFILE_REGISTRY_PATH}`;
export const EXPECTED_USER_TIP =
  "0411:{03B5835F-F03C-411B-9CE2-AA23E1171E36}{A76C93D9-5523-4E90-AAFA-4DB112F9AC76}";
// Keep the tip constant aligned with the prepare script spelling.
export const TARGET_USER_TIP = EXPECTED_USER_TIP;
export const JA_JP_LANGUAGE_TAG = "ja-JP";
export const MICROSOFT_IME_DESCRIPTION_SUBSTRINGS = Object.freeze([
  "microsoft",
  "ime",
]);

export const INITIAL_EDIT_TEXT = "prior";
export const INITIAL_EDIT_TEXT_UTF16_UNITS = INITIAL_EDIT_TEXT.length;
export const WINDOW_POSITION = Object.freeze({
  x: 120,
  y: 120,
  width: 720,
  height: 480,
});
export const EDIT_POSITION = Object.freeze({
  x: 20,
  y: 20,
  width: 600,
  height: 40,
});
export const ACTIVATION_RETRY_INTERVAL_MS = 250;
export const ACTIVATION_BUDGET_MS = 8000;
export const MAX_ACTIVATION_ATTEMPTS = 40;
export const MESSAGE_PUMP_CAP = 128;
export const KEY_SETTLE_MS = 60;
export const MAX_CAPTURED_MESSAGES = 256;
export const MAX_CAPTURED_MESSAGE_UTF16_UNITS = 4096;
export const MAX_EDIT_TEXT_UTF16_UNITS = 4096;
export const KEY_SEND_INPUT_RETURN_EXPECTED = 2;

export const CANCEL_KEY_SEQUENCE = Object.freeze([
  Object.freeze({ keyName: "N", virtualKey: 0x4e }),
  Object.freeze({ keyName: "I", virtualKey: 0x49 }),
  Object.freeze({ keyName: "Escape", virtualKey: 0x1b }),
]);
export const COMMIT_KEY_SEQUENCE = Object.freeze([
  Object.freeze({ keyName: "N", virtualKey: 0x4e }),
  Object.freeze({ keyName: "I", virtualKey: 0x49 }),
  Object.freeze({ keyName: "Return", virtualKey: 0x0d }),
]);
export const EXPECTED_KEY_NAMES = Object.freeze({
  cancel: CANCEL_KEY_SEQUENCE.map(key => key.keyName),
  commit: COMMIT_KEY_SEQUENCE.map(key => key.keyName),
});

export const EXPECTED_EVENT_LABELS = Object.freeze([
  "start",
  "update",
  "commit",
  "end-composition",
]);
export const OPTIONAL_EVENT_LABEL = "cancel";
export const ALLOWED_EVENT_LABELS = Object.freeze([
  "start",
  "update",
  "commit",
  "cancel",
  "end-composition",
]);
export const EXPECTED_MESSAGE_MARKERS = Object.freeze(["start", "update", "commit", "end-composition"]);
export const EXPECTED_REPEAT_RUN_COUNT = 2;

export const GCS_FLAG_BITS = Object.freeze([
  Object.freeze({ flag: "GCS_COMPREADSTR", bit: 0x0001 }),
  Object.freeze({ flag: "GCS_COMPREADATTR", bit: 0x0002 }),
  Object.freeze({ flag: "GCS_COMPREADCLAUSE", bit: 0x0004 }),
  Object.freeze({ flag: "GCS_COMPSTR", bit: 0x0008 }),
  Object.freeze({ flag: "GCS_COMPATTR", bit: 0x0010 }),
  Object.freeze({ flag: "GCS_COMPCLAUSE", bit: 0x0020 }),
  Object.freeze({ flag: "GCS_CURSORPOS", bit: 0x0080 }),
  Object.freeze({ flag: "GCS_DELTASTART", bit: 0x0100 }),
  Object.freeze({ flag: "GCS_RESULTREADSTR", bit: 0x0200 }),
  Object.freeze({ flag: "GCS_RESULTREADCLAUSE", bit: 0x0400 }),
  Object.freeze({ flag: "GCS_RESULTSTR", bit: 0x0800 }),
  Object.freeze({ flag: "GCS_RESULTCLAUSE", bit: 0x1000 }),
]);
export const GCS_COMPSTR_BIT = 0x0008;
export const GCS_CURSORPOS_BIT = 0x0080;
export const GCS_RESULTSTR_BIT = 0x0800;
export const WINDOWS_FLAG_CANCEL_BIT = 0x40000000;
export const WM_IME_STARTCOMPOSITION_CODE = 0x010d;
export const WM_IME_ENDCOMPOSITION_CODE = 0x010e;
export const WM_IME_COMPOSITION_CODE = 0x010f;
export const WM_IME_STARTCOMPOSITION_NAME = "WM_IME_STARTCOMPOSITION";
export const WM_IME_ENDCOMPOSITION_NAME = "WM_IME_ENDCOMPOSITION";
export const WM_IME_COMPOSITION_NAME = "WM_IME_COMPOSITION";

export const MOUI_IME_OK = 0;
export const MOUI_IME_UNAVAILABLE = 2;
export const MOUI_IME_INVALID_PLATFORM_EVENT = 3;
export const MOUI_IME_NATIVE_REJECTED = 12;

export const SHIM_ATTACH_REASON =
  "Win32 IMM32 context attached to HWND; no composition observed";
export const SHIM_MAPPED_REASON =
  "Win32 WndProc message mapped to a normalized IME event; no external composition or candidate UI rendering observed";
export const TSF_ENUMERATION_METHOD =
  "CoInitializeEx(APARTMENTTHREADED)+CoCreateInstance(CLSID_TF_InputProcessorProfiles,IID_ITfInputProcessorProfiles)+GetLanguageList+EnumLanguageProfiles+GetLanguageProfileDescription+ITfInputProcessorProfileMgr.GetActiveProfile";
export const ACTIVATION_METHOD =
  "ShowWindow(SW_SHOWNORMAL)+SetWindowPos(HWND_TOP,SWP_SHOWWINDOW)+BringWindowToTop+SetForegroundWindow+AllowSetForegroundWindow+AttachThreadInput+SetFocus(EDIT); bounded 250 ms retry monitor";
export const MESSAGE_CAPTURE_METHOD =
  "EDIT subclass WNDPROC observing WM_IME_STARTCOMPOSITION/WM_IME_COMPOSITION/WM_IME_ENDCOMPOSITION on the focused edit control before default processing";
export const KEY_INJECTION_METHOD =
  "SendInput(INPUT_KEYBOARD with VK and scan code, press then release, no PostMessage input)";

export const PASSED_REASON =
  "Visible Win32 EDIT window acquired foreground, focus, and HIMC; real TSF Microsoft IME profile 0411 was active; SendInput N/I/Return keys produced real WM_IME_STARTCOMPOSITION/WM_IME_COMPOSITION markers with non-empty OS composition and cursor readback; commit delivered real GCS_RESULTSTR text into the focused edit control; Escape canceled and restored prior text; Sun Windows WndProc shim normalized and the shared engine accepted the observed events; repeat-identical cleanup completed without candidate UI, physical-desktop L3, timing, parity, gate, or superiority claims.";
export const BUILD_PASSED_REASON =
  "Compiled and linked the Windows visible-window TSF Microsoft IME composition probe against the Sun Windows WndProc shim and shared host engine; the build step does not claim a composition observation.";

export const BUILD_SKIP_STAGES = Object.freeze({
  "windows-host":
    "SKIP: Windows visible-window TSF Microsoft IME composition probe requires Windows",
  "msvc-build-tools":
    "SKIP: MSVC build tools (cl.exe, link.exe, lib.exe) are unavailable",
  "windows-sdk-tsf":
    "SKIP: Windows SDK IMM32/Win32/TSF/WinReg headers or import libraries are unavailable",
});
export const BUILD_SKIP_STAGE_IDS = Object.freeze(Object.keys(BUILD_SKIP_STAGES));

export const PROBE_SKIP_STAGES = Object.freeze({
  "tsf-enumeration-unavailable":
    "SKIP: Windows TSF input-processor profile enumeration was unavailable on this runner",
  "keyboard-layout-unavailable":
    "SKIP: Microsoft Japanese IME keyboard layout 00000411 was unavailable on this runner",
  "profile-unavailable":
    "SKIP: Microsoft IME TSF profile 0411 was unavailable on this runner",
  "profile-activation-unavailable":
    "SKIP: Microsoft IME TSF profile 0411 could not be activated on this runner",
  "activation-focus-unavailable":
    "SKIP: visible Win32 EDIT window foreground, focus, and HIMC activation was unavailable on this runner after bounded retries",
  "key-injection-unavailable":
    "SKIP: deterministic SendInput keyboard injection was unavailable on this runner",
});
export const PROBE_SKIP_STAGE_IDS = Object.freeze(Object.keys(PROBE_SKIP_STAGES));

export const PROBE_FAILURE_STAGES = Object.freeze({
  "window-create-failed":
    "FAILED: visible Win32 top-level window and EDIT control could not be created",
  "tsf-activation-failed":
    "FAILED: Windows TSF thread manager or Microsoft IME profile activation failed after the bounded attempt",
  "ime-state-failed":
    "FAILED: Windows IMM32 composition state could not be opened in Hiragana romaji mode",
  "shim-attach-failed":
    "FAILED: Sun Windows WndProc shim could not attach to the focused visible edit control",
  "shim-dispatch-rejected":
    "FAILED: Sun Windows WndProc shim rejected or mis-normalized a real WM_IME message observed on the focused edit control",
  "message-markers-missing":
    "FAILED: real WM_IME_STARTCOMPOSITION, WM_IME_COMPOSITION update, commit, or WM_IME_ENDCOMPOSITION markers were not observed on the focused edit control",
  "composition-empty":
    "FAILED: real OS composition readback was empty; empty readback is never a pass",
  "composition-mismatch":
    "FAILED: OS composition readback disagreed with the shim/engine observation or changed across dispatch",
  "composition-cursor-absent":
    "FAILED: OS composition cursor position was not reported for a non-empty real composition",
  "commit-empty":
    "FAILED: real OS commit readback was empty; empty commit is never a pass",
  "edit-commit-mismatch":
    "FAILED: focused edit control text did not equal the initial text plus the real committed string",
  "cancel-not-cleared":
    "FAILED: Escape cancel did not clear the real OS composition",
  "cancel-text-changed":
    "FAILED: Escape cancel changed the focused edit control text instead of restoring the prior text",
  "cleanup-incomplete":
    "FAILED: probe cleanup did not prove every window, edit control, context, interface, bridge handle, and thread-input attachment released",
});
export const PROBE_FAILURE_STAGE_IDS = Object.freeze(Object.keys(PROBE_FAILURE_STAGES));
export const PROBE_EVIDENCE_STAGE_IDS = Object.freeze([
  ...PROBE_SKIP_STAGE_IDS,
  ...PROBE_FAILURE_STAGE_IDS,
]);
export const ALL_SKIP_STAGES = Object.freeze({
  ...BUILD_SKIP_STAGES,
  ...PROBE_SKIP_STAGES,
});
export const ALL_SKIP_STAGE_IDS = Object.freeze(Object.keys(ALL_SKIP_STAGES));

export const PASSED_CLAIMS = Object.freeze({
  visibleWindowTsfImeCompositionObserved: true,
  realTsfMicrosoftImeProfileActivated: true,
  realSendInputKeyInjectionObserved: true,
  realWmImeMessagesObserved: true,
  realOsCompositionReadbackObserved: true,
  realOsCommitReadbackObserved: true,
  editControlCommitTextObserved: true,
  sunShimEngineAcceptedEventsObserved: true,
  cleanupObserved: true,
  candidateWindowUiObserved: false,
  physicalDesktopL3Observed: false,
  hardwareGpuTimingObserved: false,
  timingClaimObserved: false,
  gatePassClaimed: false,
  superiorityClaimObserved: false,
  fullImeParityObserved: false,
  fullCrossPlatformParityObserved: false,
  screenReaderInspectorObserved: false,
  mobileInputObserved: false,
});
export const ALL_FALSE_CLAIMS = Object.freeze(
  Object.fromEntries(Object.keys(PASSED_CLAIMS).map(key => [key, false])),
);
export const PROHIBITED_CLAIM_KEYS = Object.freeze([
  "candidateWindowUiObserved",
  "physicalDesktopL3Observed",
  "hardwareGpuTimingObserved",
  "timingClaimObserved",
  "gatePassClaimed",
  "superiorityClaimObserved",
  "fullImeParityObserved",
  "fullCrossPlatformParityObserved",
  "screenReaderInspectorObserved",
  "mobileInputObserved",
]);
export const REQUIRED_PASSED_EVIDENCE_CLAIM_KEYS = Object.freeze([
  "visibleWindowTsfImeCompositionObserved",
  "realTsfMicrosoftImeProfileActivated",
  "realSendInputKeyInjectionObserved",
  "realWmImeMessagesObserved",
  "realOsCompositionReadbackObserved",
  "realOsCommitReadbackObserved",
  "editControlCommitTextObserved",
  "sunShimEngineAcceptedEventsObserved",
  "cleanupObserved",
]);

export const EPHEMERAL_FIELDS_EXCLUDED = Object.freeze([
  "generatedAt",
  "artifactDir",
  "command",
  "environment",
  "diagnostics",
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
