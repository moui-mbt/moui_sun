import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  ALL_FALSE_CLAIMS,
  CANCEL_SEQUENCE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  COMMIT_SEQUENCE,
  CONTEXT_HOOK,
  DETACHED_REASON,
  ENGINE_BINARY,
  ENGINE_COMPONENT_NAME,
  ENGINE_COMPONENT_PATH,
  ENGINE_NAME,
  ENGINE_OBJECT_PREFIX,
  ENGINE_SIGNAL_INTERFACE,
  EVIDENCE_BOUNDARY,
  EXPECTED_IM_CONTEXT_EVIDENCE,
  EXPECTED_KEY_DELIVERY_EVENT_SOURCE,
  EXPECTED_SHIM_MAPPING_EVIDENCE,
  EXPECTED_WINDOW_GEOMETRY,
  GENERIC_CALLBACK_REASON,
  INITIAL_REASON,
  NATIVE_HELPER_KIND,
  NATIVE_HELPER_PATH,
  PASSED_CLAIMS,
  PASSED_REASON,
  PREFLIGHT_STAGE_IDS,
  RESET_METHOD,
  RESET_REASON,
  ROUTE,
  RUNTIME_STAGE_IDS,
  SHIM_SOURCE,
  STATE_HOOK,
  WINDOW_TITLE,
  observationChecksum,
} from "../../scripts/ime-linux-c-shim/report-schema.mjs";
import {
  exitCodeForReport,
  validateCShimReport,
  validateCShimReportObject,
  validateNativeHelperReport,
  validateObservation,
  validateReportFile,
  validateReportObject,
} from "../../scripts/ime-linux-c-shim/validate-c-shim-report.mjs";
import {
  fixturePinnedChecksum,
  historicalEvidenceChecksum,
  makeFailedRun,
  makeInputCommands,
  makeNativeHelperMetadata,
  makeNativeHelperReport,
  makeObservation,
  makePassedReport,
  makePassedRun,
  makePreflightSkipReport,
  makeRuntimeSkipReport,
  makeSkippedRun,
} from "./composition-fixture.mjs";

const clone = value => structuredClone(value);

function recomputeReportChecksums(report) {
  const checksum = observationChecksum(report.observation);
  report.observationChecksum = checksum;
  for (const run of report.runs) {
    run.observation = clone(report.observation);
    run.observationChecksum = checksum;
  }
  return report;
}

function mutateObservation(report, mutate) {
  const observation = clone(report.observation);
  mutate(observation);
  report.observation = observation;
  return recomputeReportChecksums(report);
}

function assertInvalid(report, pattern) {
  assert.throws(
    () => validateReportObject(report),
    error => {
      assert.match(error.message, pattern);
      return true;
    },
  );
}

test("pins the exact C-shim boundary, checksum constants, and passed report checksum", () => {
  assert.equal(
    EVIDENCE_BOUNDARY,
    "xvfb-private-dbus-gtk-ibus-c-shim-runtime-composition-not-physical-desktop-not-candidate-ui-not-full-ime-parity",
  );
  assert.equal(CHECKSUM_ALGORITHM, "sha256");
  assert.equal(
    CHECKSUM_SCOPE,
    "normalized deterministic observation fields; ephemeral session fields excluded",
  );
  const report = makePassedReport();
  assert.equal(report.observationChecksum, fixturePinnedChecksum);
  assert.equal(report.observationChecksum, observationChecksum(report.observation));

  const wrongBoundary = makePassedReport();
  wrongBoundary.evidenceBoundary = "physical-desktop-L3";
  assertInvalid(wrongBoundary, /evidenceBoundary must be exactly/);

  const shortened = makePassedReport();
  shortened.evidenceBoundary =
    "xvfb-private-dbus-gtk-ibus-c-shim-runtime-composition";
  assertInvalid(shortened, /evidenceBoundary must be exactly/);

  const wrongAlgorithm = makePassedReport();
  wrongAlgorithm.checksumAlgorithm = "md5";
  assertInvalid(wrongAlgorithm, /checksum algorithm\/scope mismatch/);
});

test("accepts passed reports with real engine, shim context, preedit, commit, cancel, and identical repeats", () => {
  const report = makePassedReport();
  assert.deepEqual(validateCShimReportObject(report), report);
  assert.deepEqual(validateReportObject(clone(report)), report);
  assert.deepEqual(validateObservation(clone(report.observation)), report.observation);
  assert.equal(report.status, "passed");
  assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.equal(report.claims.sunNativeCShimRuntimeObserved, true);
  assert.equal(report.claims.candidateWindowUiObserved, false);
  assert.equal(report.claims.physicalDesktopL3Observed, false);
  assert.equal(report.claims.fullImeParityObserved, false);
  assert.equal(exitCodeForReport(report), 0);
  assert.equal(validateCShimReport(report).status, "passed");

  const differingEphemeral = makePassedReport({
    runs: [
      makePassedRun({
        runIndex: 1,
        display: ":181",
        xvfbPid: 930101,
        daemonPid: 930102,
        enginePid: 930103,
        tempRoot: "/tmp/cshim-gtk-ibus-first",
      }),
      makePassedRun({
        runIndex: 2,
        display: ":182",
        xvfbPid: 940101,
        daemonPid: 940102,
        enginePid: 940103,
        tempRoot: "/tmp/cshim-gtk-ibus-second",
      }),
    ],
    generatedAt: "2026-12-30T00:00:05.000Z",
  });
  assert.equal(differingEphemeral.status, "passed");
  assert.equal(differingEphemeral.observationChecksum, fixturePinnedChecksum);
  assert.equal(validateReportObject(differingEphemeral).status, "passed");
  assert.notEqual(
    differingEphemeral.runs[0].runtime.tempRoot,
    differingEphemeral.runs[1].runtime.tempRoot,
  );
});

test("rejects missing or fabricated real engine identity, D-Bus object, and process evidence", () => {
  const missingEngine = makePassedReport();
  delete missingEngine.observation.engine.activeName;
  recomputeReportChecksums(missingEngine);
  assertInvalid(missingEngine, /observation\.engine is missing fields: activeName/);

  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.requestedName = "libpinyin";
      observation.engine.activeName = "libpinyin";
    }),
    /active engine xkb:us::eng/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineListObserved = false;
    }),
    /engineListObserved must be true/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.componentName = "org.freedesktop.IBus.Fake";
    }),
    /componentName must be org\.freedesktop\.IBus\.Simple/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.componentFile = "/tmp/simple.xml";
    }),
    /componentFile must be \/usr\/share\/ibus\/component\/simple\.xml/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.componentDescription = "";
    }),
    /component description\/version is empty/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.componentExec = "/bin/true";
    }),
    /must record \/usr\/libexec\/ibus-engine-simple/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineBinary = "/bin/true";
    }),
    /must record \/usr\/libexec\/ibus-engine-simple/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineProcessExe = "/bin/true";
    }),
    /must record \/usr\/libexec\/ibus-engine-simple/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineProcessLaunched = false;
    }),
    /must record a launched D-Bus engine process/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineDbusObjectObserved = false;
    }),
    /must record a launched D-Bus engine process/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineLongName = "";
    }),
    /engineLongName is empty/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineSignalInterface = "org.freedesktop.IBus.Fake";
    }),
    /D-Bus interface\/object prefix mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineObjectPrefix = "/fake/engine/";
    }),
    /D-Bus interface\/object prefix mismatch/,
  );

  const noEngineProcess = makePassedReport();
  noEngineProcess.runs[0].runtime.enginePids = [];
  assertInvalid(
    noEngineProcess,
    /runtime\.enginePids must record a real engine process/,
  );

  const fakeEngineProcess = makePassedReport();
  fakeEngineProcess.runs[0].runtime.engineProcessExe = "/bin/true";
  assertInvalid(
    fakeEngineProcess,
    /runtime\.engineProcessExe must be \/usr\/libexec\/ibus-engine-simple/,
  );

  const fakeSignalSender = makePassedReport();
  fakeSignalSender.runs[0].runtime.engineSignalSender = "not-a-sender";
  assertInvalid(
    fakeSignalSender,
    /runtime\.engineSignalSender must record the D-Bus engine sender/,
  );
});

test("rejects missing GTK init, X11 window/geometry, focused capture widget, and shim IM-context evidence", () => {
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.windowTitle = "FakeWindow";
    }),
    /windowTitle must be MoUISunCShimProbeWindow/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.widget = "Gtk.Label";
    }),
    /widget must be Gtk\.Entry/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.imModuleProperty = "";
      observation.gtk.gdkBackend = "wayland";
    }),
    /record the ibus X11 IM module/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.imModuleFile = "/usr/lib/gtk-3.0/im-context-fake.so";
    }),
    /im-ibus\.so/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.windowX11IdObserved = false;
      observation.gtk.windowGeometryObserved = false;
    }),
    /observe the X11 window id and geometry/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.windowGeometry = { x: 1, y: 0, width: 420, height: 100 };
    }),
    /windowGeometry must match the pinned observed value/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.windowMapped = false;
    }),
    /mapped focused shim context/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.windowFocusExitCode = 1;
    }),
    /mapped focused shim context/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.shimContextFocusIn = false;
    }),
    /mapped focused shim context/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.entryCanFocus = true;
    }),
    /focused capture-widget evidence mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.entryFocus = true;
    }),
    /focused capture-widget evidence mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.captureWidget = "Gtk.Entry";
      observation.gtk.captureCanFocus = false;
      observation.gtk.captureFocus = false;
    }),
    /focused capture-widget evidence mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.imContextEvidence = "gtk-entry-focused-without-shim-context";
    }),
    /imContextEvidence must pin the shim IM-context evidence/,
  );
});

test("rejects missing shim bridge hooks, attached context, mapped callbacks, detached/invalid handles, and reasons", () => {
  const missingHook = makePassedReport();
  delete missingHook.observation.shim.contextHook;
  recomputeReportChecksums(missingHook);
  assertInvalid(missingHook, /observation\.shim is missing fields: contextHook/);

  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.source = "fake/linux_ime.c";
    }),
    /must identify the Sun C shim source and probe hooks/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.contextHook = "fake_context";
    }),
    /must identify the Sun C shim source and probe hooks/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.stateHook = "fake_state";
    }),
    /must identify the Sun C shim source and probe hooks/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.resetMethod = "fake_reset";
    }),
    /must identify the Sun C shim source and probe hooks/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.handleReturned = 0;
    }),
    /handleReturned must be a positive integer/,
  );
  for (const flag of [
    "attachedContextObserved",
    "attachedContextDistinctFromFreshContext",
    "clientWindowSet",
    "contextFocusedIn",
    "detachedContextNull",
    "invalidHandleContextNull",
    "disposed",
  ]) {
    assertInvalid(
      mutateObservation(makePassedReport(), observation => {
        observation.shim[flag] = false;
      }),
      new RegExp(`observation\\.shim\\.${flag} must be true`),
    );
  }
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.initialState.reason = "fabricated";
    }),
    /observation\.shim\.initialState must match the pinned observed value/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.commitState.eventKind = 2;
      observation.shim.commitState.eventKindName = "update";
    }),
    /observation\.shim\.commitState must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.cancelAfterEscapeState.status = 1;
    }),
    /observation\.shim\.cancelAfterEscapeState must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.resetReturnStatus = 1;
      observation.shim.resetReturnOutput = "failed";
    }),
    /reset must return OK and cancel/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.resetImmediateState.reason = "fabricated";
    }),
    /observation\.shim\.resetImmediateState must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.resetPostPumpState.eventKind = 3;
    }),
    /observation\.shim\.resetPostPumpState must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.commitMappedCallbacks.pop();
    }),
    /observation\.shim\.commitMappedCallbacks must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.cancelMappedCallbacks[0].preedit = "u0";
    }),
    /observation\.shim\.cancelMappedCallbacks must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.resetMappedCallbacks[0].callback = "commit";
    }),
    /observation\.shim\.resetMappedCallbacks must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.preeditEndEvents = 0;
    }),
    /detached\/invalid handle evidence mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.detachedStateReturn = 0;
      observation.shim.detachedReasonReturn = 0;
      observation.shim.detachedReason = "fabricated";
      observation.shim.invalidHandleStateReturn = 0;
      observation.shim.unphasedCallbacks = 1;
    }),
    /detached\/invalid handle evidence mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.mappingEvidence = "fake-mapping";
    }),
    /reason\/mapping evidence mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.initialReason = "fabricated";
    }),
    /reason\/mapping evidence mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.genericCallbackReason = "fabricated";
    }),
    /reason\/mapping evidence mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.shim.resetReason = "fabricated";
    }),
    /reason\/mapping evidence mismatch/,
  );

  assert.equal(SHIM_SOURCE, "moui_sun_renderer/input/ime/linux/native/linux_ime.c");
  assert.equal(CONTEXT_HOOK, "moui_linux_ime_native_context");
  assert.equal(STATE_HOOK, "moui_linux_ime_native_probe_state");
  assert.equal(RESET_METHOD, "moui_linux_ime_native_reset");
});

test("rejects missing real X11 key delivery, fake event counts, and altered xdotool sequences", () => {
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.driver = "scripted";
    }),
    /must record xdotool-driven shim key events/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.eventSource = EXPECTED_KEY_DELIVERY_EVENT_SOURCE;
      observation.keyDelivery.windowFocusExitCode = 1;
    }),
    /real event counts mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.widgetKeyPressEvents = 0;
    }),
    /real event counts mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.widgetKeyReleaseEvents = 0;
    }),
    /real event counts mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.directFilterCalls = 0;
    }),
    /real event counts mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.directFilterHandled = 1;
    }),
    /real event counts mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.allXdotoolCommandsExitedZero = false;
    }),
    /real event counts mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.observedPressKeyvals = ["Control_L"];
    }),
    /observedPressKeyvals must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.observedReleaseKeyvals[11] = "Enter";
    }),
    /observedReleaseKeyvals must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.keyDelivery.eventSource = "scripted-key-events";
    }),
    /must record xdotool-driven shim key events/,
  );

  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.inputSequence.commit.hexDigits = ["0", "0", "4", "1"];
    }),
    /observation\.inputSequence must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.inputSequence.cancel.hexDigits = ["0", "0", "e", "9"];
    }),
    /observation\.inputSequence must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.inputSequence.commit.chordArguments = [
        "key",
        "--delay",
        "120",
        "ctrl+shift+u",
      ];
    }),
    /observation\.inputSequence must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.inputSequence.cancel.resetMethod = "fake_reset";
    }),
    /observation\.inputSequence must match/,
  );

  const wrongCommand = makePassedReport();
  wrongCommand.runs[0].inputCommands[11].args[3] = "Enter";
  assertInvalid(
    wrongCommand,
    /inputCommands must match the pinned observed value/,
  );

  const missingClearmodifiers = makePassedReport();
  missingClearmodifiers.runs[0].inputCommands[1].args =
    ["key", "--delay", "120", "ctrl+shift+u"];
  assertInvalid(
    missingClearmodifiers,
    /inputCommands must match the pinned observed value/,
  );

  const nonzeroExit = makePassedReport();
  nonzeroExit.runs[0].inputCommands[3].exitCode = 1;
  assertInvalid(nonzeroExit, /inputCommands must match the pinned observed value/);

  const truncatedCommands = makePassedReport();
  truncatedCommands.runs[0].inputCommands.pop();
  assertInvalid(
    truncatedCommands,
    /inputCommands must match the pinned observed value/,
  );
});

test("rejects missing preedit updates, fabricated commit, unchanged entry text, and mismatched snapshots", () => {
  const missingPreedit = makePassedReport();
  delete missingPreedit.observation.commit.preeditUpdates;
  recomputeReportChecksums(missingPreedit);
  assertInvalid(
    missingPreedit,
    /observation\.commit is missing fields: preeditUpdates/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.preeditUpdates.pop();
    }),
    /observation\.commit\.preeditUpdates must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.preeditUpdates[0].cursor = 0;
    }),
    /observation\.commit\.preeditUpdates must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.preeditUpdates[1].visible = false;
    }),
    /observation\.commit\.preeditUpdates must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.preeditVisibleBeforeCommit = false;
    }),
    /must record a real commit changing entry text/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.hidePreeditEvents = 0;
      observation.commit.preeditHiddenAfterCommit = false;
    }),
    /must record a real commit changing entry text/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.commitEvents = [];
    }),
    /observation\.commit\.commitEvents must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.commitEvents[0].text = "u00e9";
    }),
    /observation\.commit\.commitEvents must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.entryBeforeCommit = {
        text: "",
        cursor: 1,
        selection: null,
      };
    }),
    /observation\.commit\.entryBeforeCommit must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.entryAfterCommit = {
        text: "",
        cursor: 0,
        selection: null,
      };
      observation.commit.entryTextChanged = false;
    }),
    /must record a real commit changing entry text/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.entryAfterCommit = {
        text: "é",
        cursor: 2,
        selection: [0, 1],
      };
    }),
    /observation\.commit\.entryAfterCommit must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.entryTextChanged = false;
    }),
    /must record a real commit changing entry text/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.committedText = "u00e9";
    }),
    /must record a real commit changing entry text/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.preeditAfterCommit = "u00e";
    }),
    /preeditAfterCommit must be u00e9/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.mappedCallbacks[6].text = "u00e9";
    }),
    /observation\.commit\.mappedCallbacks must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.entrySnapshots.afterCommit = {
        text: "",
        cursor: 0,
        selection: null,
      };
    }),
    /observation\.entrySnapshots must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.entrySnapshots.midCancelPreedit = {
        text: "",
        cursor: 0,
        selection: null,
      };
    }),
    /observation\.entrySnapshots must match/,
  );
});

test("rejects missing reset-cancel, committed text on cancel, unchanged-entry violations, and fabricated reset state", () => {
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.preeditUpdates.pop();
    }),
    /observation\.cancel\.preeditUpdates must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.preeditVisibleBeforeCancel = false;
    }),
    /must record a real non-committing reset cancel/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.escapeHidePreeditEvents = 0;
    }),
    /must record a real non-committing reset cancel/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.resetHidePreeditEvents = 0;
      observation.cancel.hidePreeditEvents = 2;
    }),
    /must record a real non-committing reset cancel/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.commitEvents = [{ text: "A", segments: [] }];
    }),
    /observation\.cancel\.commitEvents must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.noCommitOnCancel = false;
    }),
    /must record a real non-committing reset cancel/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.entryBeforeCancel = {
        text: "",
        cursor: 0,
        selection: null,
      };
    }),
    /observation\.cancel\.entryBeforeCancel must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.entryAfterEscape = {
        text: "éA",
        cursor: 2,
        selection: null,
      };
    }),
    /observation\.cancel\.entryAfterEscape must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.entryAfterCancel = {
        text: "éA",
        cursor: 2,
        selection: null,
      };
      observation.cancel.entryTextUnchanged = false;
    }),
    /must record a real non-committing reset cancel/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.entryAfterCancel = {
        text: "é",
        cursor: 2,
        selection: null,
      };
    }),
    /observation\.cancel\.entryAfterCancel must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.entryTextUnchanged = false;
    }),
    /must record a real non-committing reset cancel/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.preeditAfterEscape = "u004";
    }),
    /reset preedit state mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.preeditAfterResetImmediate = "u0041";
    }),
    /reset preedit state mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.preeditAfterResetPump = " ";
    }),
    /reset preedit state mismatch/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.preeditClearedAfterReset = false;
    }),
    /must record a real non-committing reset cancel/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.mappedCallbacks[1].preedit = "u00";
    }),
    /observation\.cancel\.mappedCallbacks must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.resetMappedCallbacks.pop();
    }),
    /observation\.cancel\.resetMappedCallbacks must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.entrySnapshots.afterCancel = {
        text: "éA",
        cursor: 2,
        selection: null,
      };
    }),
    /observation\.entrySnapshots must match/,
  );
});

test("rejects non-private Xvfb/DBus environment, bad version evidence, and missing runtime evidence", () => {
  for (const flag of [
    "xvfbDisplayConfigured",
    "privateDbusSessionConfigured",
    "ibusAddressFromIsolatedConfig",
    "isolatedHome",
    "isolatedXdgConfig",
    "isolatedXdgData",
    "isolatedXdgCache",
    "isolatedXdgRuntime",
  ]) {
    assertInvalid(
      mutateObservation(makePassedReport(), observation => {
        observation.session[flag] = false;
      }),
      new RegExp(`observation\\.session\\.${flag} must be true`),
    );
  }
  for (const [key, wrong, expected] of [
    ["gtkImModuleEnv", "xim", "ibus"],
    ["gdkBackend", "wayland", "x11"],
    ["xmodifiers", "@im=fcitx", "@im=ibus"],
    ["qtImModule", "xim", "ibus"],
    ["ibusEnableCtrlShiftU", "0", "1"],
    ["ibusEnableSyncMode", "0", "1"],
    ["noAtBridge", "0", "1"],
    ["locale", "C", "C.UTF-8"],
  ]) {
    assertInvalid(
      mutateObservation(makePassedReport(), observation => {
        observation.session[key] = wrong;
      }),
      new RegExp(`observation\\.session\\.${key} must be ${JSON.stringify(expected)}`),
    );
  }

  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.platform = "macos";
    }),
    /versions\.platform must be linux/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.cCompiler = "";
    }),
    /versions\.cCompiler is empty/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.cCompiler = "cc unknown";
    }),
    /cCompiler must record a compiler version/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.gtkRuntime = "4.0.0";
    }),
    /gtkRuntime must record a GTK 3 version/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.pkgConfigGtk = "unknown";
    }),
    /pkgConfigGtk must record a GTK 3 version/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.glibRuntime = "unknown";
    }),
    /glibRuntime must record a library version/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.pkgConfigGio = "unknown";
    }),
    /pkgConfigGio must record a library version/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.ibusCli = "1.5.29";
    }),
    /ibusCli must record the IBus CLI version/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.ibusDaemon = "1.5.29-rc2";
    }),
    /ibusDaemon must record the ibus-daemon version/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.versions.python = "2.7.18";
    }),
    /python must record a Python 3 version/,
  );

  const noDbusCommand = makePassedReport();
  noDbusCommand.runs[0].session.dbusRunSessionCommand = [
    "python3",
    "fake.py",
  ];
  assertInvalid(
    noDbusCommand,
    /must record the dbus-run-session C-shim helper invocation/,
  );

  const publicDbus = makePassedReport();
  publicDbus.runs[0].session.dbusSessionAddress = "tcp:host=example.com";
  assertInvalid(
    publicDbus,
    /session\.dbusSessionAddress must be a private unix bus address/,
  );

  for (const [flag, message] of [
    ["dbusSessionExited", /session\.dbusSessionExited must be true/],
    ["privateBusSocketRemoved", /session\.privateBusSocketRemoved must be true/],
    ["isolatedEnvironment", /session\.isolatedEnvironment must be true/],
  ]) {
    const mutated = makePassedReport();
    mutated.runs[0].session[flag] = false;
    assertInvalid(mutated, message);
  }

  const helperFailed = makePassedReport();
  helperFailed.runs[0].session.helperExitCode = 1;
  assertInvalid(helperFailed, /session helper must exit 0 without timeout or signal/);

  const helperSignaled = makePassedReport();
  helperSignaled.runs[0].session.helperSignal = "SIGTERM";
  assertInvalid(helperSignaled, /session helper must exit 0 without timeout or signal/);

  const helperTimedOut = makePassedReport();
  helperTimedOut.runs[0].session.helperTimedOut = true;
  assertInvalid(helperTimedOut, /session helper must exit 0 without timeout or signal/);

  const missingIbusAddress = makePassedReport();
  missingIbusAddress.runs[0].runtime.ibusAddress = "";
  assertInvalid(
    missingIbusAddress,
    /runtime\.ibusAddress must be the private IBus unix address/,
  );

  const publicIbusAddress = makePassedReport();
  publicIbusAddress.runs[0].runtime.ibusAddress = "tcp:host=example.com";
  assertInvalid(
    publicIbusAddress,
    /runtime\.ibusAddress must be the private IBus unix address/,
  );

  const noDaemonPid = makePassedReport();
  noDaemonPid.runs[0].runtime.daemonPid = 0;
  assertInvalid(
    noDaemonPid,
    /runtime\.daemonPid must be a positive integer/,
  );

  const noWindowId = makePassedReport();
  noWindowId.runs[0].runtime.x11WindowId = null;
  assertInvalid(
    noWindowId,
    /runtime\.x11WindowId must be a positive integer/,
  );

  const missingHelperBinary = makePassedReport();
  missingHelperBinary.runs[0].runtime.cHelperBinaryPath = "";
  assertInvalid(
    missingHelperBinary,
    /runtime\.cHelperBinaryPath is empty/,
  );

  const missingRawHelper = makePassedReport();
  missingRawHelper.runs[0].runtime.rawHelperReportPath = "";
  assertInvalid(
    missingRawHelper,
    /runtime\.rawHelperReportPath is empty/,
  );

  const missingNativeReport = makePassedReport();
  missingNativeReport.runs[0].runtime.nativeRawReportPath = "";
  assertInvalid(
    missingNativeReport,
    /runtime\.nativeRawReportPath is empty/,
  );

  const shortLogs = makePassedReport();
  shortLogs.runs[0].runtime.logs = ["artifacts/ime-linux-c-shim/helper.log"];
  assertInvalid(shortLogs, /runtime\.logs must record session logs/);

  const notRemoved = makePassedReport();
  notRemoved.runs[0].runtime.tempRootRemoved = false;
  assertInvalid(notRemoved, /must record a removed private temp root/);

  const badTimestamp = makePassedReport();
  badTimestamp.runs[0].runtime.helperStartedAt = "not-a-timestamp";
  assertInvalid(badTimestamp, /runtime\.helperStartedAt must be an ISO timestamp/);

  const badDuration = makePassedReport();
  badDuration.runs[0].runtime.helperDurationMs = -1;
  assertInvalid(
    badDuration,
    /runtime\.helperDurationMs must be a non-negative integer/,
  );
});

test("rejects incomplete cleanup, leaked processes, stage mismatches, diagnostics failures, and short logs", () => {
  const cleanupFlags = [
    "xvfbStopped",
    "displaySocketRemoved",
    "dbusSessionExited",
    "privateBusSocketRemoved",
    "daemonStopped",
    "engineStopped",
    "windowDestroyed",
    "shimDisposed",
    "clientWindowCleared",
    "contextFocusedOut",
    "ibusObserverUnsubscribed",
    "ibusObserverConnectionClosed",
    "tempRootRemoved",
  ];
  for (const flag of cleanupFlags) {
    const mutated = makePassedReport();
    mutated.runs[0].cleanup[flag] = false;
    assertInvalid(mutated, new RegExp(`cleanup\\.${flag} must be true`));
  }

  const helperExit = makePassedReport();
  helperExit.runs[0].cleanup.helperExitCode = 1;
  assertInvalid(helperExit, /cleanup helper must exit cleanly/);

  const helperSignal = makePassedReport();
  helperSignal.runs[0].cleanup.helperSignal = "SIGTERM";
  assertInvalid(helperSignal, /cleanup helper must exit cleanly/);

  const helperTimeout = makePassedReport();
  helperTimeout.runs[0].cleanup.helperTimedOut = true;
  assertInvalid(helperTimeout, /cleanup helper must exit cleanly/);

  const leakedRun = makePassedReport();
  leakedRun.runs[0].cleanup.leakedProcesses = [
    "pid=910103 cmd=ibus-engine-simple",
  ];
  assertInvalid(leakedRun, /cleanup must not record leaked processes/);

  const leakedReport = makePassedReport();
  leakedReport.cleanup.leakedProcesses = ["pid=910103 cmd=ibus-engine-simple"];
  assertInvalid(leakedReport, /cleanup\.leakedProcesses must be empty/);

  const notCleaned = makePassedReport();
  notCleaned.cleanup.allSessionsCleaned = false;
  assertInvalid(notCleaned, /cleanup\.allSessionsCleaned must be true/);

  const wrongSessionCount = makePassedReport();
  wrongSessionCount.cleanup.sessionsAttempted = 1;
  assertInvalid(wrongSessionCount, /cleanup\.sessionsAttempted must be 2/);

  const missingStage = makePassedReport();
  missingStage.cleanup.stages = [
    "xvfb",
    "dbus-run-session",
    "ibus-daemon",
    "ibus-engine-simple",
    "gtk-window",
    "temp-root",
  ];
  assertInvalid(
    missingStage,
    /cleanup\.stages must match every resource recorded by the runs/,
  );

  const extraStage = makePassedReport();
  extraStage.cleanup.stages = [
    ...extraStage.cleanup.stages,
    "ibus-engine-simple",
  ];
  assertInvalid(
    extraStage,
    /cleanup\.stages must be unique known cleanup stage names/,
  );

  const unknownStage = makePassedReport();
  unknownStage.cleanup.stages = [
    "xvfb",
    "dbus-run-session",
    "ibus-daemon",
    "ibus-engine-simple",
    "gtk-window",
    "shim-bridge",
    "temp-root",
    "made-up-stage",
  ];
  assertInvalid(
    unknownStage,
    /cleanup\.stages must be unique known cleanup stage names/,
  );

  const fatalLine = makePassedReport();
  fatalLine.runs[0].diagnostics.fatalLines = ["Traceback (most recent call last)"];
  assertInvalid(fatalLine, /fatalLines must be empty for a passed run/);

  const wrongWarning = makePassedReport();
  wrongWarning.runs[0].diagnostics.gtkWarnings[0].level = "INFO";
  assertInvalid(wrongWarning, /gtkWarnings is malformed/);

  const shortReportLogs = makePassedReport();
  shortReportLogs.logs = ["artifacts/ime-linux-c-shim/run-1-fixture/helper.log"];
  assertInvalid(
    shortReportLogs,
    /passed report must record logs and honest IBus warnings/,
  );
});

test("rejects tampered checksums, non-repeat-identical runs, repeat metadata lies, and malformed commands", () => {
  const badChecksum = makePassedReport();
  badChecksum.observationChecksum = "0".repeat(64);
  assertInvalid(
    badChecksum,
    /observationChecksum must match every normalized observation/,
  );

  const badRunChecksum = makePassedReport();
  badRunChecksum.runs[1].observationChecksum = "1".repeat(64);
  assertInvalid(
    badRunChecksum,
    /runs\[1\]\.observationChecksum does not match normalized observation fields/,
  );

  const alteredSecond = makePassedRun({ runIndex: 2 });
  alteredSecond.observation.commit.entryAfterCommit = {
    text: "e",
    cursor: 1,
    selection: null,
  };
  alteredSecond.observationChecksum = observationChecksum(
    alteredSecond.observation,
  );
  const tamperedRunReport = makePassedReport();
  tamperedRunReport.runs[1].observation = alteredSecond.observation;
  tamperedRunReport.runs[1].observationChecksum =
    alteredSecond.observationChecksum;
  assertInvalid(
    tamperedRunReport,
    /observation\.commit\.entryAfterCommit must match/,
  );

  const duplicateFirst = makePassedReport();
  duplicateFirst.runs[1].observation = clone(duplicateFirst.runs[0].observation);
  duplicateFirst.runs[1].observationChecksum = "2".repeat(64);
  assertInvalid(
    duplicateFirst,
    /runs\[1\]\.observationChecksum does not match normalized observation fields/,
  );

  const falseRepeat = makePassedReport();
  falseRepeat.repeat.identical = false;
  falseRepeat.repeat.observationFieldsIdentical = false;
  falseRepeat.repeat.checksumIdentical = false;
  assertInvalid(
    falseRepeat,
    /passed report requires two repeat-identical runs/,
  );

  for (const field of [
    "identical",
    "observationFieldsIdentical",
    "checksumIdentical",
  ]) {
    const mutated = makePassedReport();
    mutated.repeat[field] = false;
    assertInvalid(
      mutated,
      /passed report requires two repeat-identical runs/,
    );
  }

  const wrongAttempted = makePassedReport();
  wrongAttempted.repeat.attemptedRuns = 1;
  assertInvalid(wrongAttempted, /repeat\.attemptedRuns must equal runs\.length/);

  const wrongPassed = makePassedReport();
  wrongPassed.repeat.passedRuns = 1;
  assertInvalid(
    wrongPassed,
    /repeat\.passedRuns must equal the passed run count/,
  );

  const wrongCompared = makePassedReport();
  wrongCompared.repeat.comparedFields = ["observation"];
  assertInvalid(
    wrongCompared,
    /repeat\.comparedFields must match the pinned observed value/,
  );

  const wrongEphemeral = makePassedReport();
  wrongEphemeral.repeat.ephemeralFieldsExcluded.pop();
  assertInvalid(
    wrongEphemeral,
    /repeat\.ephemeralFieldsExcluded must match the pinned observed value/,
  );

  const requestedMismatch = makePassedReport();
  requestedMismatch.repeat.requestedCount = 3;
  assertInvalid(
    requestedMismatch,
    /repeat\.requestedCount must match report\.repeatCount/,
  );

  const oneRun = makePassedReport({
    runs: [makePassedRun({ runIndex: 1 })],
    repeatCount: 1,
  });
  oneRun.repeat = {
    ...oneRun.repeat,
    requestedCount: 1,
    attemptedRuns: 1,
    passedRuns: 1,
    identical: false,
    observationFieldsIdentical: false,
    checksumIdentical: false,
  };
  assertInvalid(oneRun, /repeatCount must be 2 for this bounded repeat probe/);

  const wrongCommand = makePassedReport({ command: "node fake.mjs --repeat 2" });
  assertInvalid(wrongCommand, /report\.command must name the probe route and repeat 2/);

  const onlyOneCommandRun = makePassedReport();
  onlyOneCommandRun.runs[0].inputCommands = [
    onlyOneCommandRun.runs[0].inputCommands[0],
  ];
  assertInvalid(
    onlyOneCommandRun,
    /inputCommands must match the pinned observed value/,
  );
});

test("rejects mixed, failed, or one-run passed-report sets", () => {
  const mixed = makePassedReport();
  mixed.runs = [
    makePassedRun({ runIndex: 1 }),
    {
      ...makePassedRun({ runIndex: 2 }),
      status: "skipped",
      stage: "engine-activation",
      reason: "SKIP: engine activation unavailable",
      observation: null,
      observationChecksum: null,
    },
  ];
  assertInvalid(
    mixed,
    /runs\[1\] must record a bounded passed composition reason/,
  );

  const failedRun = makePassedReport();
  failedRun.runs[0] = makeFailedRun({
    runIndex: 1,
    stage: "commit",
    reason: "commit failed",
  });
  assertInvalid(
    failedRun,
    /runs\[0\] must record a bounded passed composition reason/,
  );

  const oneRun = makePassedReport();
  oneRun.runs.pop();
  oneRun.repeat.attemptedRuns = 1;
  oneRun.repeat.passedRuns = 1;
  assertInvalid(oneRun, /passed report must contain two repeat runs/);
});

test("rejects any candidate-window UI, physical-desktop, full-parity, timing, gate, or superiority promotion", () => {
  assert.deepEqual(Object.keys(PASSED_CLAIMS), Object.keys(ALL_FALSE_CLAIMS));
  for (const claim of [
    "candidateWindowUiObserved",
    "physicalDesktopL3Observed",
    "fullImeParityObserved",
    "fullCrossPlatformParity",
    "externalMacosSessionObserved",
    "windowsImeSessionObserved",
    "mobileInputParityObserved",
    "timingClaimObserved",
    "gatePassClaimed",
    "superiorityClaimObserved",
  ]) {
    const promoted = makePassedReport();
    assert.equal(promoted.claims[claim], false);
    promoted.claims[claim] = true;
    assertInvalid(promoted, /claims must match the pinned observed value/);
  }

  for (const observedClaim of [
    "imeCompositionObserved",
    "realIbusEngineObserved",
    "sunNativeCShimRuntimeObserved",
    "shimGtkContextHookObserved",
    "shimCallbacksObserved",
    "preeditObserved",
    "commitObserved",
    "resetCancelObserved",
  ]) {
    const demoted = makePassedReport();
    demoted.claims[observedClaim] = false;
    assertInvalid(demoted, /claims must match the pinned observed value/);
  }

  const fabricatedClaim = makePassedReport();
  delete fabricatedClaim.claims.imeCompositionObserved;
  assertInvalid(fabricatedClaim, /claims is missing fields: imeCompositionObserved/);

  const extraClaim = makePassedReport();
  extraClaim.claims.candidateWindowRendered = true;
  assertInvalid(
    extraClaim,
    /claims has unexpected fields: candidateWindowRendered/,
  );

  const promotedReason = makePassedReport();
  promotedReason.reason = `${PASSED_REASON} Physical-desktop L3 and candidate UI observed.`;
  assertInvalid(promotedReason, /passed report reason must describe bounded observed composition/);
});

test("accepts exact preflight SKIP reports for every prerequisite stage and rejects promoted SKIPs", () => {
  for (const stage of PREFLIGHT_STAGE_IDS) {
    const report = makePreflightSkipReport({ skippedStage: stage });
    assert.deepEqual(validateReportObject(report), report);
    assert.equal(report.status, "skipped", stage);
    assert.equal(report.skippedStage, stage);
    assert.match(report.reason, new RegExp(`^SKIP: ${stage} unavailable: `));
    assert.deepEqual(report.claims, ALL_FALSE_CLAIMS);
    assert.equal(report.observation, null);
    assert.equal(report.observationChecksum, null);
    assert.equal(report.runs.length, 0);
    assert.equal(report.cleanup.sessionsAttempted, 0);
    assert.equal(exitCodeForReport(report), 0);
  }

  const report = makePreflightSkipReport();
  const promoted = clone(report);
  promoted.claims.imeCompositionObserved = true;
  assertInvalid(promoted, /claims must match the pinned observed value/);

  const allObserved = clone(report);
  allObserved.claims = { ...PASSED_CLAIMS };
  assertInvalid(allObserved, /claims must match the pinned observed value/);

  const partialObservation = clone(report);
  partialObservation.observation = makeObservation();
  partialObservation.observationChecksum = observationChecksum(
    partialObservation.observation,
  );
  assertInvalid(
    partialObservation,
    /skipped report must not carry an observation checksum/,
  );

  const missingPrefix = clone(report);
  missingPrefix.reason = "c-gtk-dev unavailable in fixture";
  missingPrefix.preflight.reason = missingPrefix.reason;
  assertInvalid(
    missingPrefix,
    /skipped preflight must identify an unavailable stage and SKIP: reason/,
  );

  const timeout = clone(report);
  timeout.reason = `SKIP: ${report.skippedStage} unavailable: timed out`;
  timeout.preflight.reason = timeout.reason;
  assertInvalid(timeout, /skipped report must carry an explicit non-timeout SKIP: reason/);

  const unknownStage = clone(report);
  unknownStage.skippedStage = "made-up-stage";
  unknownStage.reason = "SKIP: made-up-stage unavailable";
  unknownStage.preflight.reason = unknownStage.reason;
  assertInvalid(unknownStage, /skipped report must identify a known fail-closed stage/);

  const wrongStage = clone(report);
  wrongStage.preflight.skippedStage = "c-compiler";
  wrongStage.preflight.stages[0].status = "unavailable";
  assertInvalid(
    wrongStage,
    /preflight SKIP stage\/reason must match the report/,
  );

  const failureStage = clone(report);
  failureStage.failureStage = "cleanup";
  assertInvalid(failureStage, /skipped report must not record a failureStage/);

  const claimedRepeat = clone(report);
  claimedRepeat.repeat.identical = true;
  assertInvalid(
    claimedRepeat,
    /skipped report must not claim repeat-identical passed evidence/,
  );

  const attemptedSession = clone(report);
  attemptedSession.runs = [
    makeSkippedRun({ runIndex: 1, stage: report.skippedStage }),
  ];
  assertInvalid(
    attemptedSession,
    /preflight SKIP report must not claim attempted sessions/,
  );

  const claimedCleanup = clone(report);
  claimedCleanup.cleanup.stages = ["temp-root"];
  assertInvalid(
    claimedCleanup,
    /preflight SKIP report must not claim attempted sessions/,
  );

  const claimedLogs = clone(report);
  claimedLogs.logs = ["artifacts/ime-linux-c-shim/helper.log"];
  assertInvalid(
    claimedLogs,
    /preflight SKIP report must not claim attempted sessions/,
  );

  const requestedMismatch = clone(report);
  requestedMismatch.repeat.requestedCount = 1;
  assertInvalid(
    requestedMismatch,
    /repeat\.requestedCount must match report\.repeatCount/,
  );

  const attemptedRepeat = clone(report);
  attemptedRepeat.repeat.attemptedRuns = 1;
  assertInvalid(attemptedRepeat, /repeat\.attemptedRuns must equal runs\.length/);

  const promotedNativeHelper = clone(report);
  promotedNativeHelper.nativeHelper.status = "passed";
  assertInvalid(
    promotedNativeHelper,
    /nativeHelper\.status must be not-run for this report outcome/,
  );

  const malformedPreflight = clone(report);
  malformedPreflight.preflight.stages.pop();
  assertInvalid(
    malformedPreflight,
    /preflight\.stages must contain exactly 14 checks/,
  );

  const duplicatePreflightStage = clone(report);
  duplicatePreflightStage.preflight.stages[1].stage = "c-compiler";
  assertInvalid(duplicatePreflightStage, /duplicate preflight stage c-compiler/);
});

test("accepts exact runtime SKIP reports for every runtime stage, with native metadata, and rejects promoted or partial SKIPs", () => {
  for (const stage of RUNTIME_STAGE_IDS) {
    const reason = `SKIP: ${stage} unavailable in fixture`;
    const report = makeRuntimeSkipReport({ stage, reason });
    assert.deepEqual(validateReportObject(report), report);
    assert.equal(report.status, "skipped", stage);
    assert.equal(report.skippedStage, stage);
    assert.equal(report.reason, reason);
    assert.equal(report.runs.length, 1);
    assert.equal(report.runs[0].stage, stage);
    assert.equal(report.runs[0].observation, null);
    assert.equal(report.cleanup.sessionsAttempted, 1);
    assert.ok(report.cleanup.stages.includes("temp-root"));
    assert.equal(report.claims.imeCompositionObserved, false);
    assert.equal(report.observationChecksum, null);
    assert.equal(exitCodeForReport(report), 0);
  }

  const report = makeRuntimeSkipReport({
    stage: "ibus-dbus-observer",
    reason: "SKIP: could not observe IBus engine D-Bus signals in fixture",
  });
  assert.equal(report.skippedStage, "ibus-dbus-observer");

  const withNative = makeRuntimeSkipReport({
    stage: "gtk-init",
    reason: "SKIP: GTK init failed before composition in fixture",
    withNativeReport: true,
  });
  assert.deepEqual(validateReportObject(withNative), withNative);
  assert.equal(withNative.nativeHelper.status, "skipped");
  assert.match(withNative.nativeHelper.reportPath, /native\.json$/);
  assert.match(withNative.nativeHelper.logPath, /native\.log$/);

  const wrongStage = clone(report);
  wrongStage.skippedStage = "engine-activation";
  assertInvalid(wrongStage, /runtime SKIP report must match a skipped session stage/);

  const mismatchReason = clone(report);
  mismatchReason.reason = "SKIP: different reason";
  assertInvalid(mismatchReason, /runtime SKIP reason must match the first skipped run/);

  const noCleanupStages = clone(report);
  noCleanupStages.cleanup.stages = [];
  assertInvalid(
    noCleanupStages,
    /cleanup\.stages must match every resource recorded by the runs/,
  );

  const leaked = clone(report);
  leaked.runs[0].cleanup.leakedProcesses = ["pid=910102 cmd=ibus-daemon"];
  assertInvalid(leaked, /runs\[0\]\.cleanup must not record leaked processes/);

  const stoppedFalse = clone(report);
  stoppedFalse.runs[0].cleanup.daemonStopped = false;
  assertInvalid(stoppedFalse, /cleanup\.daemonStopped must be true/);

  const fatalLine = clone(report);
  fatalLine.runs[0].diagnostics.fatalLines = ["synthetic fatal"];
  assertInvalid(fatalLine, /fatalLines must be empty for an explicit SKIP run/);

  const mixed = clone(report);
  mixed.runs = [
    makePassedRun({ runIndex: 1 }),
    makeSkippedRun({
      runIndex: 2,
      stage: report.skippedStage,
      reason: report.reason,
    }),
  ];
  assertInvalid(mixed, /skipped report must not contain passed or failed runs/);

  const noNativeMetadata = clone(withNative);
  noNativeMetadata.nativeHelper.reportPath =
    "artifacts/other/native.json";
  assertInvalid(
    noNativeMetadata,
    /nativeHelper\.reportPath must match the first run native report/,
  );

  const wrongNativeStage = clone(withNative);
  wrongNativeStage.nativeHelper.status = "not-run";
  wrongNativeStage.nativeHelper.reportPath = "";
  wrongNativeStage.nativeHelper.logPath = "";
  assertInvalid(
    wrongNativeStage,
    /nativeHelper\.status must be skipped for this report outcome/,
  );

  const promotedClaims = clone(report);
  promotedClaims.claims.resetCancelObserved = true;
  assertInvalid(promotedClaims, /claims must match the pinned observed value/);
});

test("rejects failed reports outright with their failure reason and exit 1", () => {
  const report = makePreflightSkipReport();
  report.status = "failed";
  report.reason = "engine activation exited 1";
  report.skippedStage = null;
  report.failureStage = "engine-activation";
  report.claims = { ...report.claims };
  report.repeat = {
    ...report.repeat,
    attemptedRuns: 1,
    passedRuns: 0,
  };
  report.runs = [makeFailedRun({ runIndex: 1 })];
  report.cleanup = {
    sessionsAttempted: 1,
    allSessionsCleaned: true,
    leakedProcesses: [],
    stages: ["temp-root"],
  };
  assert.throws(
    () => validateCShimReport(report),
    /Linux C-shim IM-context composition probe failed: engine activation exited 1/,
  );
  assert.equal(exitCodeForReport(report), 1);

  const passed = makePassedReport();
  assert.equal(exitCodeForReport(passed), 0);
  const skipped = makeRuntimeSkipReport();
  assert.equal(exitCodeForReport(skipped), 0);
});

test("validates native helper reports and rejects fabricated GTK, GLib, shim, key, preedit, entry, command, cleanup, and window fields", () => {
  const observation = makeObservation();
  const runtime = { x11WindowId: 2097155 };
  const inputCommands = makeInputCommands(runtime.x11WindowId);
  const native = makeNativeHelperReport({
    observation,
    inputCommands,
    x11WindowId: runtime.x11WindowId,
  });
  assert.deepEqual(
    validateNativeHelperReport(native, observation, inputCommands, runtime),
    native,
  );
  const { observationChecksum: _ignoredChecksum, ...nativeWithoutChecksum } = native;
  assert.deepEqual(
    validateNativeHelperReport(
      nativeWithoutChecksum,
      observation,
      inputCommands,
      runtime,
    ),
    nativeWithoutChecksum,
  );

  const assertNativeInvalid = (
    mutate,
    pattern,
    { args = inputCommands, observationOverride = observation, runRuntime = runtime } = {},
  ) => {
    const mutated = clone(native);
    mutate(mutated);
    assert.throws(
      () =>
        validateNativeHelperReport(
          mutated,
          observationOverride,
          args,
          runRuntime,
        ),
      error => {
        assert.match(error.message, pattern);
        return true;
      },
    );
  };

  assertNativeInvalid(
    mutated => {
      mutated.kind = "fake";
    },
    /native helper report must record a passed complete run/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.status = "skipped";
    },
    /native helper report must record a passed complete run/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.stage = "partial";
    },
    /native helper report must record a passed complete run/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.reason = "";
    },
    /native helper report must record a passed complete run/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.generatedAt = "not-a-timestamp";
    },
    /generatedAt must be an ISO timestamp/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.versions.glibRuntime = "2.70.0";
    },
    /runtime GTK\/GLib versions must match observation/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.versions.extra = "fake";
    },
    /native helper versions has unexpected fields: extra/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.gtk.imModuleFile = "/tmp/fake.so";
    },
    /native helper gtk must match the pinned observed value/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.shim.detachedContextNull = false;
    },
    /native helper shim must match the pinned observed value/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.shim.resetImmediateState.reason = "fabricated";
    },
    /native helper shim must match the pinned observed value/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.keyDelivery.directFilterHandled = 1;
    },
    /native helper keyDelivery must match the pinned observed value/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.preeditStrings.commit.pop();
    },
    /native helper preeditStrings must match the pinned observed value/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.preeditStrings.afterResetImmediate = "u0041";
    },
    /native helper preeditStrings must match the pinned observed value/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.entrySnapshots.afterCommit = {
        text: "",
        cursor: 0,
        selection: null,
      };
    },
    /native helper entrySnapshots must match the pinned observed value/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.inputCommands[11].args[3] = "Enter";
    },
    /native helper inputCommands must match the pinned observed value/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.inputCommands.pop();
    },
    /native helper inputCommands must match the pinned observed value/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.cleanup.windowDestroyed = false;
    },
    /native helper cleanup\.windowDestroyed must be true/,
  );
  assertNativeInvalid(
    mutated => {
      delete mutated.cleanup.contextFocusedOut;
    },
    /native helper cleanup is missing fields: contextFocusedOut/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.runtime.x11WindowId = 2097156;
    },
    /runtime x11WindowId must match the run/,
  );
  assertNativeInvalid(
    mutated => {
      mutated.extra = "fabricated";
    },
    /native helper report has unexpected fields: extra/,
  );

  const mismatchedCommands = clone(native);
  assert.throws(
    () =>
      validateNativeHelperReport(
        mismatchedCommands,
        observation,
        [],
        runtime,
      ),
    /native helper inputCommands must match the pinned observed value/,
  );

  const mismatchedWindowRuntime = clone(native);
  mismatchedWindowRuntime.runtime.x11WindowId = 2097155;
  assert.throws(
    () =>
      validateNativeHelperReport(
        mismatchedWindowRuntime,
        observation,
        inputCommands,
        { x11WindowId: 2097156 },
      ),
    /runtime x11WindowId must match the run/,
  );

  assert.equal(NATIVE_HELPER_PATH, "scripts/ime-linux-c-shim/c-shim-composition-probe.c");
  assert.equal(NATIVE_HELPER_KIND, "moui-sun-ime-linux-c-shim-native-helper");
});

test("validateReportFile reads JSON, rejects malformed or missing files, and validates evidence files", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "moui-ime-linux-c-shim-test-"));
  try {
    const report = makePassedReport();
    const validPath = path.join(temp, "report.json");
    fs.writeFileSync(validPath, JSON.stringify(report));
    assert.equal(validateReportFile(validPath).status, "passed");
    assert.deepEqual(validateReportFile(validPath), report);

    const bomPath = path.join(temp, "report-bom.json");
    fs.writeFileSync(bomPath, `\ufeff${JSON.stringify(report)}`);
    assert.equal(validateReportFile(bomPath).status, "passed");

    const malformedPath = path.join(temp, "malformed.json");
    fs.writeFileSync(malformedPath, "{");
    assert.throws(() => validateReportFile(malformedPath), /malformed JSON/);

    assert.throws(
      () => validateReportFile(path.join(temp, "missing.json")),
      /report file is missing/,
    );

    const directoryPath = path.join(temp, "directory.json");
    fs.mkdirSync(directoryPath);
    assert.throws(() => validateReportFile(directoryPath), /report file is missing/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  for (const name of ["2026-12-30-run1.json", "2026-12-30-run2.json"]) {
    const evidencePath = new URL(`./evidence/${name}`, import.meta.url);
    if (!fs.existsSync(evidencePath)) continue;
    const evidence = JSON.parse(fs.readFileSync(evidencePath, "utf8"));
    const validated = validateCShimReport(evidence, name);
    assert.equal(validated.status, "passed");
    assert.equal(validated.observationChecksum, historicalEvidenceChecksum);
    assert.equal(validated.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(validated.claims.sunNativeCShimRuntimeObserved, true);
    assert.equal(validated.claims.candidateWindowUiObserved, false);
    assert.equal(validated.claims.physicalDesktopL3Observed, false);
    assert.equal(validated.claims.fullImeParityObserved, false);
  }
});

test("shared schema constants pin the observed helper surface", () => {
  assert.equal(ROUTE, "scripts/ime-linux-c-shim/c-shim-probe.mjs");
  assert.equal(ENGINE_NAME, "xkb:us::eng");
  assert.equal(ENGINE_COMPONENT_NAME, "org.freedesktop.IBus.Simple");
  assert.equal(ENGINE_COMPONENT_PATH, "/usr/share/ibus/component/simple.xml");
  assert.equal(ENGINE_BINARY, "/usr/libexec/ibus-engine-simple");
  assert.equal(ENGINE_SIGNAL_INTERFACE, "org.freedesktop.IBus.Engine");
  assert.equal(ENGINE_OBJECT_PREFIX, "/org/freedesktop/IBus/engine/simple/");
  assert.equal(WINDOW_TITLE, "MoUISunCShimProbeWindow");
  assert.deepEqual(EXPECTED_WINDOW_GEOMETRY, {
    x: 0,
    y: 0,
    width: 420,
    height: 100,
  });
  assert.equal(
    EXPECTED_IM_CONTEXT_EVIDENCE,
    "sun-c-shim-gtk-im-context-client-window-focused-capture-widget-keypress-ibus-engine-preedit-commit-entry-text-and-reset-cancel",
  );
  assert.equal(
    EXPECTED_KEY_DELIVERY_EVENT_SOURCE,
    "focused-gtk-capture-widget-key-events-forwarded-to-shim-gtk-im-context",
  );
  assert.equal(
    EXPECTED_SHIM_MAPPING_EVIDENCE,
    "linux_ime.c-preedit-start-preedit-changed-preedit-end-commit-callbacks-and-gtk_im_context_reset-map-to-shim-status-zero-kinds-one-two-three-four-five",
  );
  assert.equal(COMMIT_SEQUENCE.expectedPreedit.join(","), "u,u0,u00,u00e,u00e9");
  assert.equal(CANCEL_SEQUENCE.expectedPreedit.join(","), "u,u0,u00,u004,u0041");
  assert.equal(GENERIC_CALLBACK_REASON.length > 0, true);
  assert.equal(INITIAL_REASON.length > 0, true);
  assert.equal(RESET_REASON.length > 0, true);
  assert.equal(DETACHED_REASON, "Linux GTK IM context bridge is not attached");
  assert.equal(PASSED_REASON.includes("Sun C shim's own GtkIMContext"), true);
  assert.equal(PASSED_CLAIMS.sunNativeCShimRuntimeObserved, true);
});
