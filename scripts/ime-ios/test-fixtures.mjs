import {
  IOS_IME_PASS_BOUNDARY,
  IOS_IME_REPORT_KIND,
  IOS_IME_REPORT_SCHEMA_VERSION,
  IOS_IME_SKIP_BOUNDARY,
} from "./report-schema.mjs";
import {
  IOS_IME_EXPECTED_OBSERVATION,
  fnv1a64,
} from "./validate-report.mjs";

export function encodePassedPayload(payload) {
  const payloadText = JSON.stringify(payload);
  const digest = fnv1a64(Buffer.from(payloadText, "utf8"));
  const text =
    `${payloadText.slice(0, -1)},"repeatDigest":"fnv1a64:${digest}"}`;
  return { digest: `fnv1a64:${digest}`, payload, report: JSON.parse(text), text };
}

export function passedReportPayload({
  observation = structuredClone(IOS_IME_EXPECTED_OBSERVATION),
  observationChecksum = null,
  evidenceBoundary = IOS_IME_PASS_BOUNDARY,
  reason = "",
} = {}) {
  const rawObservation = JSON.stringify(observation);
  const computedChecksum =
    `fnv1a64:${fnv1a64(Buffer.from(rawObservation, "utf8")).toString()}`;
  return {
    schemaVersion: IOS_IME_REPORT_SCHEMA_VERSION,
    kind: IOS_IME_REPORT_KIND,
    status: "passed",
    reason,
    evidenceBoundary,
    observation,
    observationChecksum:
      observationChecksum === null
        ? computedChecksum
        : observationChecksum,
  };
}

export function passedReportText(options = {}) {
  return encodePassedPayload(passedReportPayload(options)).text;
}

export function passedReportWithRuntime(runtime) {
  const observation = structuredClone(IOS_IME_EXPECTED_OBSERVATION);
  observation.runtime = structuredClone(runtime);
  return passedReportText({ observation });
}

export function skippedReportText(
  reason =
    "SKIP: iOS UIKit UITextInput runtime is unavailable on this host: portable fallback: iOS UIKit UITextInput shim is not linked on this host",
) {
  return JSON.stringify({
    schemaVersion: IOS_IME_REPORT_SCHEMA_VERSION,
    kind: IOS_IME_REPORT_KIND,
    status: "skipped",
    reason,
    evidenceBoundary: IOS_IME_SKIP_BOUNDARY,
    observation: null,
    observationChecksum: null,
    repeatDigest: null,
  });
}

