import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  EVIDENCE_BOUNDARY,
  EXPECTED_CANONICAL_FACTS,
  FOCUS_STATE_BITSET,
  SKIP_BOUNDARY,
  factsChecksum,
  observationChecksum,
} from "../../scripts/linux-atspi-native-events/report-schema.mjs";
import {
  buildSummary,
  createFailedReport,
  createSkippedReport,
  orchestrate,
  reportFromSessionResult,
} from "../../scripts/linux-atspi-native-events/linux-native-events-probe.mjs";
import {
  compareCanonicalFactsAcrossReports,
  compareNativeEventsReports,
  validateNativeEventsReport,
  validateNativeEventsSummary,
} from "../../scripts/linux-atspi-native-events/validate-report.mjs";
import {
  fixtureAnnouncement,
  fixtureEventInterface,
  fixtureEventSignature,
  fixtureFocusPath,
  fixtureFocusBitset,
  fixtureLivePolite,
  fixtureStatusPath,
  makeFailedReport,
  makePassedReport,
  makeSkippedReport,
  makeUnrelatedEvent,
} from "./fixture.mjs";

const clone = value => structuredClone(value);
const recomputeChecksum = report => {
  report.checksum = observationChecksum(report.observation);
  return report;
};
const errorsContain = (errors, fragment) =>
  errors.some(error => error.includes(fragment));
const validation = report => validateNativeEventsReport(report);

function writeTempJson(report) {
  const directory = mkdtempSync(join(tmpdir(), "moui-native-events-validator-"));
  const path = join(directory, "report.json");
  writeFileSync(path, `${JSON.stringify(report)}\n`);
  return { directory, path };
}

test("pins the exact evidence boundaries and adapter event contract", () => {
  assert.equal(
    EVIDENCE_BOUNDARY,
    "xvfb-private-dbus-sun-linux-atspi-native-adapter-delivered-focus-state-and-announcement-events-not-screen-reader-not-inspector-not-physical-desktop-L3",
  );
  assert.equal(SKIP_BOUNDARY, "linux-atspi-native-adapter-events-not-run-on-host");

  assert.equal(fixtureEventInterface, "org.a11y.atspi.Event.Object");
  assert.equal(fixtureEventSignature, "(siiva{sv})");
  assert.notEqual(fixtureFocusBitset & (1 << 8), 0);
  assert.equal(fixtureFocusBitset, FOCUS_STATE_BITSET);
  assert.equal(fixtureLivePolite, 1);

  const report = makePassedReport();
  const focus = report.observation.deliveredEvents.focusState;
  const announcement = report.observation.deliveredEvents.announcement;
  assert.equal(focus.path, fixtureFocusPath);
  assert.equal(focus.member, "StateChanged");
  assert.equal(focus.args[0].value, "focused");
  assert.equal(focus.args[3].value.value, FOCUS_STATE_BITSET);
  assert.equal(focus.args[4].entries[0].key, "state");
  assert.equal(announcement.path, fixtureStatusPath);
  assert.equal(announcement.member, "Announcement");
  assert.equal(announcement.args[0].value, fixtureAnnouncement);
  assert.equal(announcement.args[1].value, fixtureLivePolite);
  assert.equal(announcement.args[3].value.value, fixtureAnnouncement);
  assert.equal(announcement.args[4].entries[0].key, "live");
});

test("accepts a passed report with observed delivery and matching repeat proof", () => {
  const first = makePassedReport({ runId: "run-1", sender: ":1.3" });
  const second = makePassedReport({
    runId: "run-2",
    sender: ":1.4",
    generatedAt: "2026-12-31T23:59:58.500Z",
  });
  assert.equal(validation(first).valid, true);
  assert.equal(validation(second).valid, true);
  assert.equal(compareNativeEventsReports(first, second).valid, true);

  const summary = buildSummary({ reports: [first, second], generatedAt: "2027-01-01T00:00:00Z" });
  assert.equal(summary.status, "passed");
  assert.equal(summary.repeatIdentity, true);
  assert.equal(summary.checksum, factsChecksum(EXPECTED_CANONICAL_FACTS));
  assert.equal(validateNativeEventsSummary(summary, [first, second]).valid, true);
});

test("rejects missing, wrong, duplicate, or unexpected delivered events", () => {
  const missing = makePassedReport();
  delete missing.observation.deliveredEvents.focusState;
  recomputeChecksum(missing);
  assert.equal(validation(missing).valid, false);

  const wrongMember = makePassedReport();
  wrongMember.observation.deliveredEvents.focusState.member = "StateChangedExtra";
  recomputeChecksum(wrongMember);
  assert.ok(validation(wrongMember).errors.some(error => error.includes("does not match")));

  const wrongText = makePassedReport();
  wrongText.observation.deliveredEvents.announcement.args[0].value = "Fabricated text";
  wrongText.observation.deliveredEvents.announcement.args[3].value.value = "Fabricated text";
  recomputeChecksum(wrongText);
  assert.equal(validation(wrongText).valid, false);

  const wrongPriority = makePassedReport();
  wrongPriority.observation.deliveredEvents.announcement.args[1].value = 0;
  wrongPriority.observation.deliveredEvents.announcement.args[4].entries[0].value.value = 0;
  recomputeChecksum(wrongPriority);
  assert.equal(validation(wrongPriority).valid, false);

  const wrongPath = makePassedReport();
  wrongPath.observation.deliveredEvents.focusState.path = fixtureStatusPath;
  recomputeChecksum(wrongPath);
  assert.equal(validation(wrongPath).valid, false);

  const wrongSender = makePassedReport();
  wrongSender.observation.deliveredEvents.focusState.sender = ":1.9";
  recomputeChecksum(wrongSender);
  assert.equal(validation(wrongSender).valid, false);

  const duplicate = makePassedReport();
  duplicate.observation.deliveredEvents.announcementAgain =
    clone(duplicate.observation.deliveredEvents.announcement);
  recomputeChecksum(duplicate);
  assert.ok(validation(duplicate).errors.some(error => error.includes("not part of the schema")));

  const unexpected = makePassedReport();
  unexpected.observation.unexpectedSunEvents.push(
    clone(unexpected.observation.deliveredEvents.announcement),
  );
  recomputeChecksum(unexpected);
  assert.ok(validation(unexpected).errors.some(error => error.includes("unexpectedSunEvents")));

  const countMismatch = makePassedReport();
  countMismatch.observation.rawEventCount = 3;
  recomputeChecksum(countMismatch);
  assert.ok(validation(countMismatch).errors.some(error => error.includes("rawEventCount")));

  const fabricatedFacts = makePassedReport();
  fabricatedFacts.observation.canonicalFacts.deliveredEvents.annotation = {
    path: "/org/a11y/atspi/accessible/moui/0000000000000000",
    interface: fixtureEventInterface,
    member: "Announcement",
    signature: fixtureEventSignature,
    args: [],
  };
  recomputeChecksum(fabricatedFacts);
  assert.equal(validation(fabricatedFacts).valid, false);
});

test("rejects malformed probe lines and claimed pass without observed delivery", () => {
  const malformedLine = makePassedReport();
  malformedLine.observation.probe.stdoutLines[7] =
    "NATIVE_POST published_revision=1 live_nodes=3 retained=2";
  recomputeChecksum(malformedLine);
  assert.equal(validation(malformedLine).valid, false);

  const missingLine = makePassedReport();
  missingLine.observation.probe.stdoutLines.pop();
  recomputeChecksum(missingLine);
  assert.ok(validation(missingLine).errors.some(error => error.includes("10 lines")));

  const wrongAvailability = makePassedReport();
  wrongAvailability.observation.probe.availability = "DeterministicSeam";
  recomputeChecksum(wrongAvailability);
  assert.equal(validation(wrongAvailability).valid, false);

  const noDelivery = makePassedReport();
  delete noDelivery.observation.deliveredEvents;
  recomputeChecksum(noDelivery);
  assert.equal(validation(noDelivery).valid, false);

  const nullObservationPass = makePassedReport();
  nullObservationPass.observation = null;
  assert.equal(validation(nullObservationPass).valid, false);

  const skippedClaimingPass = makeSkippedReport({
    reason: "SKIP: private session observed delivery and passed",
  });
  assert.equal(validation(skippedClaimingPass).valid, false);
  assert.ok(
    validation(skippedClaimingPass).errors.some(error => error.includes("must not claim")),
  );
});

test("records unrelated events but rejects callback errors and scope contamination", () => {
  const withUnrelated = makePassedReport();
  withUnrelated.observation.unrelatedEvents = [makeUnrelatedEvent()];
  withUnrelated.observation.unrelatedEventCount = 1;
  withUnrelated.observation.rawEventCount = 3;
  recomputeChecksum(withUnrelated);
  assert.equal(validation(withUnrelated).valid, true);

  const probeScoped = makePassedReport();
  probeScoped.observation.unrelatedEvents = [makeUnrelatedEvent({ sender: probeScoped.observation.probe.sender })];
  probeScoped.observation.unrelatedEventCount = 1;
  probeScoped.observation.rawEventCount = 3;
  recomputeChecksum(probeScoped);
  assert.ok(validation(probeScoped).errors.some(error => error.includes("unrelatedEvents")));

  const callbackErrors = makePassedReport();
  callbackErrors.observation.callbackErrors = ["Gio.DBusConnection callback raised"];
  recomputeChecksum(callbackErrors);
  assert.ok(validation(callbackErrors).errors.some(error => error.includes("callbackErrors")));

  const truncatedContradiction = makePassedReport();
  truncatedContradiction.observation.unrelatedEventCount = 1;
  truncatedContradiction.observation.unrelatedEvents = [makeUnrelatedEvent()];
  truncatedContradiction.observation.rawEventCount = 3;
  truncatedContradiction.observation.unrelatedEventsTruncated = true;
  recomputeChecksum(truncatedContradiction);
  assert.ok(validation(truncatedContradiction).errors.some(error => error.includes("contradicts")));
});

test("keeps skipped and failed semantics strict", () => {
  const skipped = makeSkippedReport();
  assert.equal(validation(skipped).valid, true);
  assert.equal(skipped.observation, null);
  assert.equal(skipped.checksum, null);

  const noSkipPrefix = makeSkippedReport({ reason: "GTK3 helper unavailable" });
  assert.ok(validation(noSkipPrefix).errors.some(error => error.includes("SKIP:")));

  const skippedWithObservation = makeSkippedReport();
  skippedWithObservation.observation = clone(makePassedReport().observation);
  assert.equal(validation(skippedWithObservation).valid, false);

  const skippedClaimEvent = makeSkippedReport();
  skippedClaimEvent.claims.nativeAdapterDeliveredEventsObserved = true;
  assert.equal(validation(skippedClaimEvent).valid, false);

  const failed = makeFailedReport();
  assert.equal(validation(failed).valid, true);
  assert.equal(failed.evidenceBoundary, null);

  const failedWithSkipReason = makeFailedReport({ reason: "SKIP: tooling missing" });
  assert.equal(validation(failedWithSkipReason).valid, false);

  const failedWithBoundary = makeFailedReport();
  failedWithBoundary.evidenceBoundary = EVIDENCE_BOUNDARY;
  assert.equal(validation(failedWithBoundary).valid, false);

  const failedWithEventClaims = makeFailedReport();
  failedWithEventClaims.claims.nativeAdapterDeliveredEventsObserved = true;
  assert.equal(validation(failedWithEventClaims).valid, false);
});

test("requires identical canonical facts across repeats and consistent skip reasons", () => {
  const first = makePassedReport({ runId: "run-1" });
  const second = makePassedReport({ runId: "run-2" });
  second.observation.deliveredEvents.announcement.args[0].value = "Changed text";
  second.observation.deliveredEvents.announcement.args[3].value.value = "Changed text";
  second.observation.canonicalFacts.deliveredEvents.announcement.args[0].value =
    "Changed text";
  second.observation.canonicalFacts.deliveredEvents.announcement.args[3].value.value =
    "Changed text";
  recomputeChecksum(second);
  assert.equal(compareNativeEventsReports(first, second).valid, false);

  const skippedFirst = makeSkippedReport({ stage: "display", reason: "SKIP: private Xvfb display unavailable" });
  const skippedSecond = makeSkippedReport({ stage: "display", reason: "SKIP: private Xvfb display unavailable" });
  assert.equal(compareNativeEventsReports(skippedFirst, skippedSecond).valid, true);
  assert.equal(buildSummary({ reports: [skippedFirst, skippedSecond], generatedAt: "2027-01-01T00:00:00Z" }).status, "skipped");

  const contradictory = makeSkippedReport({ stage: "bus", reason: "SKIP: private AT-SPI bus unavailable" });
  assert.equal(compareNativeEventsReports(skippedFirst, contradictory).valid, false);
  const contradictorySummary = buildSummary({
    reports: [skippedFirst, contradictory],
    generatedAt: "2027-01-01T00:00:00Z",
  });
  assert.equal(contradictorySummary.status, "failed");
  assert.equal(contradictorySummary.repeatIdentity, false);

  assert.equal(
    compareCanonicalFactsAcrossReports([first, makeFailedReport()], "test").valid,
    false,
  );
});

test("converts session outcomes fail-closed for cleanup, wrapper, and missing SKIP", () => {
  const passed = makePassedReport();
  const sessionResult = {
    status: "passed",
    reason: "separate listener observed required Sun adapter events",
    sessionEnvironment: clone(passed.environment),
    observation: clone(passed.observation),
    cleanup: { complete: true },
  };
  const preflight = { xvfbVersion: "2:21.1.12", dbusVersion: "1.14.10" };
  const cleanup = { runtimeRemoved: true, leftoverPidsAfterExit: [], killedPids: [900001, 900102] };
  const converted = reportFromSessionResult({
    sessionResult,
    runId: "run-1",
    generatedAt: "2027-01-01T00:00:00Z",
    preflight,
    cleanup,
    wrapperFailed: false,
    wrapperReason: "",
  });
  assert.equal(converted.status, "passed");
  assert.equal(validation(converted).valid, true);

  const dirtyPassed = reportFromSessionResult({
    sessionResult: { ...clone(sessionResult), cleanup: { complete: false } },
    runId: "run-1",
    generatedAt: "2027-01-01T00:00:00Z",
    preflight,
    cleanup,
    wrapperFailed: false,
    wrapperReason: "",
  });
  assert.equal(dirtyPassed.status, "failed");
  assert.equal(validation(dirtyPassed).valid, true);

  const wrapperFailure = reportFromSessionResult({
    sessionResult,
    runId: "run-1",
    generatedAt: "2027-01-01T00:00:00Z",
    preflight,
    cleanup: { runtimeRemoved: false, leftoverPidsAfterExit: [900102], killedPids: [] },
    wrapperFailed: true,
    wrapperReason: "wrapper exited code 1",
  });
  assert.equal(wrapperFailure.status, "failed");

  const reasonWithoutSkip = reportFromSessionResult({
    sessionResult: { status: "skipped", stage: "display", reason: "display unavailable" },
    runId: "run-1",
    generatedAt: "2027-01-01T00:00:00Z",
    preflight,
    cleanup,
    wrapperFailed: false,
    wrapperReason: "",
  });
  assert.equal(reasonWithoutSkip.status, "failed");

  const skipped = reportFromSessionResult({
    sessionResult: { status: "skipped", stage: "display", reason: "SKIP: private Xvfb display unavailable" },
    runId: "run-1",
    generatedAt: "2027-01-01T00:00:00Z",
    preflight,
    cleanup,
    wrapperFailed: false,
    wrapperReason: "",
  });
  assert.equal(skipped.status, "skipped");
  assert.equal(skipped.evidenceBoundary, SKIP_BOUNDARY);
  assert.equal(validation(skipped).valid, true);
});

test("orchestrator preflight failures are honest skipped evidence, not simulated passes", () => {
  const outDir = mkdtempSync(join(tmpdir(), "moui-native-events-preflight-skip-"));
  try {
    const calls = [];
    const fakeSpawn = (command, args, options) => {
      calls.push({ command, args, options });
      return { stdout: "", stderr: "missing:moon\n", status: 1, signal: null };
    };
    const result = orchestrate({ outDir, timeoutMs: 5000, spawnSync: fakeSpawn });
    assert.equal(result.summary.status, "skipped");
    assert.equal(result.exitCode, 0);
    assert.equal(result.summary.evidenceBoundary, SKIP_BOUNDARY);
    assert.equal(result.summary.repeatIdentity, true);
    assert.ok(result.summary.reason.startsWith("SKIP:"));
    assert.equal(result.reports[0].observation, null);
    assert.equal(result.reports[0].environment, null);
    assert.equal(result.reports[1].observation, null);
    assert.equal(calls[0].command, "sh");
    assert.equal(Array.isArray(calls[0].args), true);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

test("orchestrator build failures produce failed evidence with non-zero exit semantics", () => {
  const outDir = mkdtempSync(join(tmpdir(), "moui-native-events-preflight-fail-"));
  try {
    const fakeSpawn = (command, args) => {
      if (command === "sh") return { stdout: "", stderr: "", status: 0, signal: null };
      if (command === "python3") {
        return { stdout: "GI_GTK3_ATSPI2_GIO_OK\n", stderr: "", status: 0, signal: null };
      }
      if (command === "pkg-config") return { stdout: "", stderr: "", status: 0, signal: null };
      if (command === "moon" && args[0] === "--version") {
        return { stdout: "moon 0.1.20261126\n", stderr: "", status: 0, signal: null };
      }
      if (command === "dpkg-query") {
        return { stdout: "2:21.1.12-1ubuntu1.9", stderr: "", status: 0, signal: null };
      }
      if (command === "dbus-run-session" && args[0] === "--version") {
        return { stdout: "dbus-run-session 1.14.10\n", stderr: "", status: 0, signal: null };
      }
      if (command === "moon" && args[0] === "build") {
        return { stdout: "", stderr: "native compile failed\n", status: 1, signal: null };
      }
      return { stdout: "", stderr: "unexpected command", status: 1, signal: null };
    };
    const result = orchestrate({ outDir, timeoutMs: 5000, spawnSync: fakeSpawn });
    assert.equal(result.summary.status, "failed");
    assert.equal(result.exitCode, 1);
    assert.equal(result.summary.repeatIdentity, false);
    assert.equal(result.summary.evidenceBoundary, null);
    assert.ok(result.reports[0].reason.includes("build failed"));
    assert.ok(result.summary.reason.includes("failed"));
    assert.equal(result.reports[0].claims.nativeAdapterDeliveredEventsObserved, false);
    assert.equal(result.reports[0].observation, null);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

test("validator CLI exits non-zero for malformed/failed and zero for honest skipped", () => {
  const script = "scripts/linux-atspi-native-events/validate-report.mjs";
  const passed = writeTempJson(makePassedReport());
  const skipped = writeTempJson(makeSkippedReport());
  const failed = writeTempJson(makeFailedReport());
  const contradictory = writeTempJson(
    makeSkippedReport({ reason: "SKIP: private session observed delivery and passed" }),
  );
  try {
    const passedRun = spawnSync(process.execPath, [script, "--report", passed.path], {
      encoding: "utf8",
    });
    assert.equal(passedRun.status, 0);
    assert.match(passedRun.stdout, /VALID_PASS status=passed/);

    const skippedRun = spawnSync(process.execPath, [script, "--report", skipped.path], {
      encoding: "utf8",
    });
    assert.equal(skippedRun.status, 0);
    assert.match(skippedRun.stdout, /SKIPPED: SKIP:/);

    const failedRun = spawnSync(process.execPath, [script, "--report", failed.path], {
      encoding: "utf8",
    });
    assert.equal(failedRun.status, 1);
    assert.match(failedRun.stderr, /FAILED:/);

    const contradictoryRun = spawnSync(
      process.execPath,
      [script, "--report", contradictory.path],
      { encoding: "utf8" },
    );
    assert.equal(contradictoryRun.status, 1);
    assert.match(contradictoryRun.stderr, /INVALID:/);
  } finally {
    rmSync(passed.directory, { recursive: true, force: true });
    rmSync(skipped.directory, { recursive: true, force: true });
    rmSync(failed.directory, { recursive: true, force: true });
    rmSync(contradictory.directory, { recursive: true, force: true });
  }
});
