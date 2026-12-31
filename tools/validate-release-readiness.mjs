#!/usr/bin/env node

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CANDIDATE_MODULES,
  CANDIDATE_OWNER_APPROVAL,
  CANDIDATE_VERSION,
  CORE_MODULES,
  FORBIDDEN_RELEASE_COMMAND_PATTERN,
  FORBIDDEN_SKIA_MODULES,
  MOUI_REGISTRY_VERSION,
  PREVIOUS_RELEASE_MOUI_PIN_VERSION,
  PREVIOUS_RELEASE_OWNER_APPROVAL,
  PREVIOUS_RELEASE_PUBLISHED_AT,
  PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT,
  PREVIOUS_RELEASE_TAG_COMMIT,
  PREVIOUS_RELEASE_URL,
  PREVIOUS_RELEASE_VERSION,
  REQUIRED_WORK_MEMBERS,
  findForbiddenProductionDependencies,
  findForbiddenRuntimeClosure,
  findMouiRegistryPins,
  findSunCorePins,
  moduleManifest,
  parseMoonWorkMembers,
  RELEASE_PUBLISHED_AT,
  RELEASE_REGISTRY_VERIFIED_AT,
  RELEASE_TAG,
  RELEASE_TAG_COMMIT,
  RELEASE_URL,
  RELEASE_VERSION,
  validateReleaseMetadata,
} from "./validate-release-closure.mjs";
import {
  validateSoakConfig,
  validateSoakReport,
} from "./soak/validate.mjs";

export const CHANGELOG_PATH = "CHANGELOG.md";
export const SCORECARD_PATH = "checks/maturity-scorecard.json";
export const RELEASE_DOCS = [
  "docs/releases/README.md",
  "docs/releases/0.12.2-checklist.md",
  "docs/releases/0.12.1-checklist.md",
  "docs/releases/0.12.0-checklist.md",
  "docs/api-stability.md",
];
export const SCORECARD_DIMENSIONS = [
  "desktop",
  "mobile",
  "web",
  "gpu",
  "text",
  "accessibility",
  "inputImage",
  "performance",
  "stability",
  "release",
];
export const MATURITY_STATUSES = [
  "supported",
  "partial",
  "unknown",
  "not-applicable",
  "unreleased",
  "released",
];

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MAJOR_VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const MAIN_CI_RUN_ID = "52784317960";
const MAIN_CI_JOB_IDS = [
  "163380981353",
  "163380981453",
  "163380981536",
  "163380981586",
  "163380981643",
  "163380981654",
];
const MERGED_PR_RUN_IDS = ["52784317960"];
const MERGED_PR_COMMITS = ["34be58a", "ba116e7"];
const RELEASE_ARTIFACTS = [
  "moui-sun-linux-text-shaping-evidence",
  "moui-sun-macos-text-shaping-evidence",
  "moui-sun-windows-text-shaping-evidence",
  "moui-sun-linux-ime-evidence",
  "moui-sun-macos-ime-evidence",
  "moui-sun-windows-ime-evidence",
  "moui-sun-ios-proof",
  "moui-sun-android-device-proof",
  "moui-sun-harmonyos-host-evidence",
  "moui-sun-wasm-browser-evidence",
];
const LOCAL_GATE_COUNTS = [
  "1115/1115",
  "216/216",
  "4/4",
  "4/4",
  "20/20",
  "127/127",
  "9/9",
  "48/48",
  "33/33",
  "19/19",
  "27/27",
  "16/16",
  "46/46",
];
const RELEASED_STATE_PHRASE =
  /\b0\.12\.1 (?:was|has been|is|is now) (?:released and published|published and released)\b/i;
const PREVIOUS_RELEASED_STATE_PHRASE =
  /\b0\.12\.0 (?:was|has been|is|is now) (?:released and published|published and released)\b/i;
const CANDIDATE_STATE_PHRASE =
  /\b0\.12\.2 remains unpublished, untagged, and not yet resolved from Mooncakes\b/i;
const CANDIDATE_OWNER_APPROVAL_PHRASE =
  new RegExp(
    `\\bowner approval\\b.{0,80}\\brecorded\\b.{0,40}\\b${escapeRegex(CANDIDATE_OWNER_APPROVAL)}\\b`,
    "i",
  );
const CANDIDATE_MOUI_PIN_PHRASE =
  new RegExp(
    `\\b(?:the current MoUI pin is|exact registry dependency|exact published)\\b.{0,60}\\bwzzc-dev\\/moui@${escapeRegex(MOUI_REGISTRY_VERSION)}\\b`,
    "i",
  );
const CANDIDATE_PENDING_PHRASE =
  /\btag commit, release URL, publishedAt, and registry verification are pending\b/i;
const RELEASED_TAG_COMMITS = new Map([
  ["0.11.0", "580cd261b5ac51b762422796b67086955023ce72"],
  [PREVIOUS_RELEASE_VERSION, PREVIOUS_RELEASE_TAG_COMMIT],
  [RELEASE_VERSION, RELEASE_TAG_COMMIT],
]);
const OWNER_APPROVAL_PHRASE =
  /\bowner approval\b.{0,80}\brecorded\b.{0,40}\b2026-12-30\b/i;
const PREVIOUS_OWNER_APPROVAL_PHRASE =
  new RegExp(
    `\\bowner approval\\b.{0,80}\\brecorded\\b.{0,40}\\b${escapeRegex(PREVIOUS_RELEASE_OWNER_APPROVAL)}\\b`,
    "i",
  );
const MOUI_PIN_PHRASE =
  new RegExp(
    `\\bMoUI pin remains unchanged at the already-published registry release wzzc-dev\\/moui@${escapeRegex(MOUI_REGISTRY_VERSION)}\\b`,
    "i",
  );
const PREVIOUS_MOUI_PIN_PHRASE =
  new RegExp(
    `\\bexact dependency\\s+\\bwzzc-dev\\/moui@${escapeRegex(PREVIOUS_RELEASE_MOUI_PIN_VERSION)}\\b`,
    "i",
  );
const PUBLICATION_ORDER_PHRASE =
  /\bowner-approved (?:publication )?order (?:remains )?wzzc-dev\/moui_sun\b.*\bwzzc-dev\/moui_sun_renderer\b/i;
const PENDING_ACTIONS_PHRASE =
  /\bactual publication, tag, and release notes remain pending\b/i;
const RELEASE_POLICY_DOCS = [
  "docs/releases/README.md",
  "docs/releases/0.12.1-checklist.md",
];
const RELEASE_POLICY_DOC_REQUIREMENTS = [
  [
    RELEASED_STATE_PHRASE,
    "must state that 0.12.1 was released and published",
  ],
  [OWNER_APPROVAL_PHRASE, "must record owner approval on 2026-12-30"],
  [
    MOUI_PIN_PHRASE,
    `must keep the MoUI pin unchanged at the already-published wzzc-dev/moui@${MOUI_REGISTRY_VERSION} release`,
  ],
  [
    PUBLICATION_ORDER_PHRASE,
    "must preserve the owner-approved Sun publication order",
  ],
  [
    new RegExp(
      `\\btag\\s+${escapeRegex(RELEASE_TAG)} points to commit ${escapeRegex(RELEASE_TAG_COMMIT)}\\b`,
      "i",
    ),
    "must record the annotated tag and exact tag commit",
  ],
  [
    new RegExp(escapeRegex(RELEASE_URL)),
    `must record the GitHub release URL ${RELEASE_URL}`,
  ],
  [
    new RegExp(escapeRegex(RELEASE_PUBLISHED_AT)),
    "must record the GitHub release publication timestamp",
  ],
  [
    new RegExp(
      `registry verification on ${escapeRegex(RELEASE_REGISTRY_VERIFIED_AT)}`,
      "i",
    ),
    `must record registry verification on ${RELEASE_REGISTRY_VERIFIED_AT}`,
  ],
  [/moon search/i, "must record registry verification with moon search"],
  [
    /no local path override/i,
    "must record the clean consumer resolution without a local path override",
  ],
  [
    /moon check --target native/i,
    "must record the clean consumer native check",
  ],
];
const CANDIDATE_POLICY_DOCS = [
  "docs/releases/README.md",
  "docs/releases/0.12.2-checklist.md",
];
const CANDIDATE_POLICY_DOC_REQUIREMENTS = [
  [
    CANDIDATE_STATE_PHRASE,
    "must state that 0.12.2 remains unpublished, untagged, and not yet resolved from Mooncakes",
  ],
  [
    CANDIDATE_OWNER_APPROVAL_PHRASE,
    `must record owner approval for ${CANDIDATE_VERSION} on ${CANDIDATE_OWNER_APPROVAL}`,
  ],
  [
    CANDIDATE_MOUI_PIN_PHRASE,
    `must keep the current MoUI pin at the already-published wzzc-dev/moui@${MOUI_REGISTRY_VERSION} release`,
  ],
  [
    PUBLICATION_ORDER_PHRASE,
    "must preserve the owner-approved Sun publication order",
  ],
  [
    CANDIDATE_PENDING_PHRASE,
    "must state that the candidate tag commit, release URL, publishedAt, and registry verification are pending",
  ],
];
const PREVIOUS_POLICY_DOCS = [
  "docs/releases/README.md",
  "docs/releases/0.12.1-checklist.md",
  "docs/releases/0.12.0-checklist.md",
];
const PREVIOUS_POLICY_DOC_REQUIREMENTS = [
  [
    PREVIOUS_RELEASED_STATE_PHRASE,
    "must state that 0.12.0 was released and published",
  ],
  [
    PREVIOUS_OWNER_APPROVAL_PHRASE,
    `must record owner approval for ${PREVIOUS_RELEASE_VERSION} on ${PREVIOUS_RELEASE_OWNER_APPROVAL}`,
  ],
  [
    new RegExp(
      `\\btag\\s+${escapeRegex(PREVIOUS_RELEASE_VERSION)} points to commit ${escapeRegex(PREVIOUS_RELEASE_TAG_COMMIT)}\\b`,
      "i",
    ),
    `must record the annotated tag ${PREVIOUS_RELEASE_VERSION} at commit ${PREVIOUS_RELEASE_TAG_COMMIT}`,
  ],
  [
    new RegExp(escapeRegex(PREVIOUS_RELEASE_URL)),
    `must record the previous GitHub release URL ${PREVIOUS_RELEASE_URL}`,
  ],
  [
    new RegExp(escapeRegex(PREVIOUS_RELEASE_PUBLISHED_AT)),
    "must record the previous GitHub release publication timestamp",
  ],
  [
    new RegExp(
      `registry verification on ${escapeRegex(PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT)}`,
      "i",
    ),
    `must record previous registry verification on ${PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT}`,
  ],
  [
    PREVIOUS_MOUI_PIN_PHRASE,
    `must keep the released ${PREVIOUS_RELEASE_VERSION} evidence with the exact dependency wzzc-dev/moui@${PREVIOUS_RELEASE_MOUI_PIN_VERSION}`,
  ],
];
function positiveReleaseClaimPatterns(version) {
  return [
    new RegExp(
      `\\b${escapeRegex(version)} (?:is|has been|was) (?:released|published|tagged)\\b`,
      "i",
    ),
    new RegExp(
      `\\b${escapeRegex(version)} (?:is|has been|was|is now) (?:available|resolved) (?:on|from) (?:Mooncakes|the MoonBit registry|registry)\\b`,
      "i",
    ),
  ];
}

function claimsFutureVersionReleased(normalized, baselineVersion) {
  if (!baselineVersion) return false;
  const versions = new Set();
  for (const match of normalized.matchAll(/\b\d+\.\d+\.\d+\b/g)) {
    const comparison = compareVersions(match[0], baselineVersion);
    if (comparison !== null && comparison > 0) versions.add(match[0]);
  }
  return [...versions].some(version =>
    positiveReleaseClaimPatterns(version).some(pattern =>
      pattern.test(normalized),
    ),
  );
}

const POSITIVE_RELEASE_CLAIMS = positiveReleaseClaimPatterns(RELEASE_VERSION);
const PREVIOUS_RELEASE_CLAIMS =
  positiveReleaseClaimPatterns(PREVIOUS_RELEASE_VERSION);
const CANDIDATE_POSITIVE_RELEASE_CLAIMS =
  positiveReleaseClaimPatterns(CANDIDATE_VERSION);

function staleReleasePatterns(version) {
  return [
    new RegExp(
      `\\b${escapeRegex(version)} remains unpublished, untagged, and not yet resolved from Mooncakes\\b`,
      "i",
    ),
    PENDING_ACTIONS_PHRASE,
    new RegExp(
      `\\b${escapeRegex(version)}\\b[^.;\\n]{0,60}\\b(?:remains|is|was|is now)\\s+(?:unreleased|unpublished|untagged|pending|not\\s+(?:yet\\s+)?(?:been\\s+)?(?:published|released|tagged|resolved))\\b`,
      "i",
    ),
    new RegExp(
      `\\b(?:remains|is|was)\\s+(?:unreleased|unpublished|untagged|pending)\\b[^.;\\n]{0,30}\\b${escapeRegex(version)}\\b`,
      "i",
    ),
    new RegExp(
      `\\b${escapeRegex(version)}\\b[^.;\\n]{0,60}\\b(?:publication|tag|release)\\b[^.;\\n]{0,30}\\bremains?\\s+pending\\b`,
      "i",
    ),
    /\brelease status (?:remains|is) unreleased\b/i,
    /\bpublicationClaimed\s*(?:=|:|\s)\s*false\b/i,
    new RegExp(`\\b${escapeRegex(version)} candidate\\b`, "i"),
    /\bpre-publish candidate\b/i,
    /\bactual publication(?:, tag)?\b[^.\n]{0,80}\bremain\w* pending\b/i,
  ];
}

const STALE_RELEASE_PATTERNS = staleReleasePatterns(RELEASE_VERSION);
const BASELINE_VERSION_FIRST_STALE_PATTERNS = STALE_RELEASE_PATTERNS.slice(0, 3);

function claimsFutureTag(normalized, baselineVersion) {
  if (!baselineVersion) return false;
  for (const match of normalized.matchAll(
    /\btag\s+(\d+\.\d+\.\d+)\b[^.\n]{0,40}\b(?:points to|at)\s+(?:commit\s+)?[0-9a-f]{7,40}\b/gi,
  )) {
    const comparison = compareVersions(match[1], baselineVersion);
    if (comparison !== null && comparison > 0) return true;
  }
  return false;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function readJson(path) {
  try {
    return { value: JSON.parse(readFileSync(path, "utf8")) };
  } catch (error) {
    return { error: error.message };
  }
}

function normalizeWhitespace(text) {
  return text.replace(/`/g, "").replace(/\s+/g, " ").trim();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function repositoryRelativePath(root, value) {
  if (!nonEmptyString(value) || isAbsolute(value)) return false;
  const normalized = value.replaceAll("\\", "/");
  if (normalized === ".." || normalized.startsWith("../")) return false;
  const absolute = resolve(root, normalized);
  const relativePath = relative(resolve(root), absolute);
  return !relativePath.startsWith("..") && !isAbsolute(relativePath);
}

function containsStaleReleaseClaims(text, patterns = STALE_RELEASE_PATTERNS) {
  const normalized = normalizeWhitespace(text);
  return patterns.some(pattern => pattern.test(normalized));
}

const BOUNDED_SOAK_EVIDENCE_PREFIX = "tools/soak/evidence/";
const BOUNDED_SOAK_PARTIAL_REQUIREMENT =
  'scorecard stability must remain "unknown" unless a validated bounded-soak real-process report covers at least 900 seconds; bounded smoke evidence does not promote it';

function boundedSoakEvidencePaths(stability, suffix) {
  const evidence = Array.isArray(stability?.evidence)
    ? stability.evidence
    : [];
  return evidence.filter(
    path =>
      typeof path === "string" &&
      path.startsWith(BOUNDED_SOAK_EVIDENCE_PREFIX) &&
      path.endsWith(suffix),
  );
}

function validateBoundedSoakStabilityEvidence(root, stability, errors) {
  if (!isObject(stability) || stability.status !== "partial") return;
  const reportPaths = boundedSoakEvidencePaths(stability, "/report.json");
  const configPaths = boundedSoakEvidencePaths(stability, "/config.json");
  const logPaths = boundedSoakEvidencePaths(stability, "/run.log");
  if (
    reportPaths.length === 0 ||
    configPaths.length === 0 ||
    logPaths.length === 0
  ) {
    errors.push(BOUNDED_SOAK_PARTIAL_REQUIREMENT);
    return;
  }

  let evidenceValid = true;
  const validReports = [];
  for (const reportPath of reportPaths) {
    const absolute = resolve(root, reportPath);
    if (!existsSync(absolute)) {
      evidenceValid = false;
      errors.push(
        `scorecard stability partial bounded-soak report is missing: ${reportPath}`,
      );
      continue;
    }
    const parsed = readJson(absolute);
    if (parsed.error) {
      evidenceValid = false;
      errors.push(
        `scorecard stability partial bounded-soak report ${reportPath} is not valid JSON: ${parsed.error}`,
      );
      continue;
    }
    const result = validateSoakReport(parsed.value, {
      expectMode: "bounded-soak",
    });
    if (result.errors.length > 0) {
      evidenceValid = false;
      errors.push(
        `scorecard stability partial bounded-soak report ${reportPath} failed validation: ${result.errors.join("; ")}`,
      );
      continue;
    }
    const report = result.normalized;
    const window = report.metadata.observationWindow;
    if (
      report.status !== "passed" ||
      report.resultKind !== "bounded-soak" ||
      window.requestedDurationSeconds < 900 ||
      window.durationSeconds < 900
    ) {
      evidenceValid = false;
      errors.push(
        `scorecard stability partial bounded-soak report ${reportPath} must be passed with a real requested and observed window of at least 900 seconds`,
      );
      continue;
    }
    validReports.push(report);
  }

  for (const configPath of configPaths) {
    const absolute = resolve(root, configPath);
    if (!existsSync(absolute)) {
      evidenceValid = false;
      errors.push(
        `scorecard stability partial bounded-soak config is missing: ${configPath}`,
      );
      continue;
    }
    const parsed = readJson(absolute);
    if (parsed.error) {
      evidenceValid = false;
      errors.push(
        `scorecard stability partial bounded-soak config ${configPath} is not valid JSON: ${parsed.error}`,
      );
      continue;
    }
    const result = validateSoakConfig(parsed.value, {
      expectMode: "bounded-soak",
    });
    if (
      result.errors.length > 0 ||
      !result.normalized ||
      result.normalized.durationSeconds < 900
    ) {
      evidenceValid = false;
      errors.push(
        `scorecard stability partial bounded-soak config ${configPath} failed validation: ${result.errors.join("; ") || "requested duration is below 900 seconds"}`,
      );
    }
  }

  for (const logPath of logPaths) {
    const absolute = resolve(root, logPath);
    if (!existsSync(absolute)) {
      evidenceValid = false;
      errors.push(
        `scorecard stability partial bounded-soak run log is missing: ${logPath}`,
      );
      continue;
    }
    const logText = readFileSync(absolute, "utf8");
    if (logText.trim().length === 0 || validReports.length === 0) {
      evidenceValid = false;
      errors.push(
        `scorecard stability partial bounded-soak run log ${logPath} is empty or has no validated report metadata`,
      );
      continue;
    }
    const report = validReports[0];
    const expected = {
      host: report.metadata.host,
      build: report.metadata.build,
      revision: report.metadata.revision,
      "window.start": report.metadata.observationWindow.start,
      "window.end": report.metadata.observationWindow.end,
    };
    for (const [field, value] of Object.entries(expected)) {
      const line = logText.match(
        new RegExp(`^${escapeRegex(field)}=(.*)$`, "m"),
      );
      if (!line || line[1] !== value) {
        evidenceValid = false;
        errors.push(
          `scorecard stability partial bounded-soak run log ${logPath} ${field} must match the validated report`,
        );
      }
    }
  }

  if (!evidenceValid) {
    errors.push(BOUNDED_SOAK_PARTIAL_REQUIREMENT);
    if (validReports.length === 0) return;
  }

  const scope = stability.scope;
  if (typeof scope !== "string") return;
  const normalizedScope = scope.toLowerCase().replace(/[-_ ]+/g, " ");
  if (
    !/\bbounded\b/i.test(scope) ||
    !normalizedScope.includes("real process") ||
    !/\b\d{3,}(?:\.\d+)?\s*(?:s|seconds?)\b/i.test(scope) ||
    !/\b72\s?h(?:our)?\b/i.test(scope) ||
    !/\bunknown\b/i.test(scope)
  ) {
    errors.push(
      "scorecard stability partial scope must state bounded real-process duration and that 72h remains unknown",
    );
  }
  const capabilityKeys = new Set(
    validReports.flatMap(report => Object.keys(report.capabilities ?? {})),
  );
  for (const capability of capabilityKeys) {
    const normalizedCapability = capability
      .toLowerCase()
      .replace(/[-_ ]+/g, " ");
    if (!normalizedScope.includes(normalizedCapability)) {
      errors.push(
        `scorecard stability partial scope must state capability "${capability}"`,
      );
    }
  }
}

function tagCommitClaims(text, version) {
  const escapedVersion = escapeRegex(version);
  const patterns = [
    new RegExp(
      `\\btag\\s+${escapedVersion}\\b[^.\n]{0,80}\\bcommit\\s+([0-9a-f]{7,40})\\b`,
      "gi",
    ),
    new RegExp(
      `\\b${escapedVersion}\\s+(?:annotated\\s+)?tag\\b[^.\n]{0,80}\\bcommit\\s+([0-9a-f]{7,40})\\b`,
      "gi",
    ),
  ];
  return patterns.flatMap(pattern =>
    [...text.matchAll(pattern)].map(match => match[1]),
  );
}

function commitMatchesExpected(commit, expectedCommit) {
  return expectedCommit.startsWith(commit.toLowerCase());
}

function unverifiedReleaseClaimErrors(text, label, baselineVersion = RELEASE_VERSION) {
  const normalized = normalizeWhitespace(text);
  const errors = [];
  const urlPattern =
    /https:\/\/github\.com\/moui-mbt\/moui_sun\/releases\/tag\/[^\s)\]"'<>]+/g;
  for (const match of normalized.matchAll(urlPattern)) {
    const url = match[0].replace(/[.,;:]+$/, "");
    if (url !== RELEASE_URL && url !== PREVIOUS_RELEASE_URL) {
      errors.push(
        `${label} records unverified Sun release URL ${url}; expected ${RELEASE_URL} or ${PREVIOUS_RELEASE_URL}`,
      );
    }
  }
  for (const [version, expectedCommit] of RELEASED_TAG_COMMITS) {
    for (const commit of new Set(tagCommitClaims(normalized, version))) {
      if (!commitMatchesExpected(commit, expectedCommit)) {
        errors.push(
          `${label} records tag ${version} at unverified commit ${commit}; expected ${expectedCommit}`,
        );
      }
    }
  }
  const timestampPattern = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z\b/g;
  for (const match of normalized.matchAll(timestampPattern)) {
    if (
      match[0] !== RELEASE_PUBLISHED_AT &&
      match[0] !== PREVIOUS_RELEASE_PUBLISHED_AT
    ) {
      errors.push(
        `${label} records unverified GitHub release publication timestamp ${match[0]}; expected ${RELEASE_PUBLISHED_AT} or ${PREVIOUS_RELEASE_PUBLISHED_AT}`,
      );
    }
  }
  const registryDatePattern =
    /\bregistry verification(?: on)?\s+(\d{4}-\d{2}-\d{2})\b/gi;
  for (const match of normalized.matchAll(registryDatePattern)) {
    if (
      match[1] !== RELEASE_REGISTRY_VERIFIED_AT &&
      match[1] !== PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT
    ) {
      errors.push(
        `${label} records registry verification date ${match[1]}; expected ${RELEASE_REGISTRY_VERIFIED_AT} or ${PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT}`,
      );
    }
  }
  if (
    claimsFutureVersionReleased(normalized, baselineVersion) ||
    claimsFutureTag(normalized, baselineVersion)
  ) {
    errors.push(
      `${label} claims a future version as released without verified evidence`,
    );
  }
  return errors;
}

export function nextMinor(version) {
  const match = version.match(MAJOR_VERSION);
  if (!match) return null;
  return `${match[1]}.${Number(match[2]) + 1}.0`;
}

export function parseChangelog(text) {
  const lines = text.split(/\r?\n/);
  const headings = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^##\s+(.+?)\s*$/);
    if (match) headings.push({ index, title: match[1] });
  }

  const sections = headings.map((heading, index) => {
    const next = headings[index + 1];
    const body = lines
      .slice(heading.index + 1, next ? next.index : lines.length)
      .join("\n")
      .trim();
    const versionMatch = heading.title.match(
      /^(\d+\.\d+\.\d+)(?:\s+(?:baseline|unreleased|released))?$/i,
    );
    return {
      title: heading.title,
      version: versionMatch?.[1] ?? null,
      body,
    };
  });

  return {
    sections,
    unreleased: sections.find(section => section.title === "Unreleased") ?? null,
    versioned: sections.filter(section => section.version !== null),
  };
}

function compareVersions(left, right) {
  const leftMatch = left.match(MAJOR_VERSION);
  const rightMatch = right.match(MAJOR_VERSION);
  if (!leftMatch || !rightMatch) return null;
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(leftMatch[index]) - Number(rightMatch[index]);
    if (difference !== 0) return difference;
  }
  return 0;
}

function hasReleasedBaselineEvidence(section, version) {
  const normalized = normalizeWhitespace(section.body);
  const claims = tagCommitClaims(normalized, version);
  if (claims.length === 0) return false;
  const expectedCommit = RELEASED_TAG_COMMITS.get(version);
  if (!expectedCommit) return true;
  return claims.every(commit => commitMatchesExpected(commit, expectedCommit));
}

function hasReleasedReleaseEvidence(section, version) {
  if (version !== RELEASE_VERSION) return false;
  const normalized = normalizeWhitespace(section.body);
  const tagCommitPattern = new RegExp(
    `\\btag\\s+${escapeRegex(RELEASE_TAG)} points to commit ${escapeRegex(RELEASE_TAG_COMMIT)}\\b`,
    "i",
  );
  return (
    tagCommitPattern.test(normalized) &&
    normalized.includes(RELEASE_URL) &&
    normalized.includes(RELEASE_PUBLISHED_AT) &&
    /\bmoon search\b/i.test(normalized) &&
    normalized.includes(`wzzc-dev/moui_sun@${RELEASE_VERSION}`) &&
    normalized.includes(`wzzc-dev/moui_sun_renderer@${RELEASE_VERSION}`) &&
    /\bno local path override\b/i.test(normalized) &&
    /\bmoon check --target native\b/i.test(normalized) &&
    new RegExp(`\\b${escapeRegex(MAIN_CI_RUN_ID)}\\b`).test(normalized)
  );
}

function claimsCandidateReleased(text, patterns = POSITIVE_RELEASE_CLAIMS) {
  const normalized = normalizeWhitespace(text);
  return patterns.some(pattern => pattern.test(normalized));
}

export function validateChangelogText(text, moduleVersions) {
  const errors = [];
  const parsed = parseChangelog(text);
  const uniqueModuleVersions = [...new Set(moduleVersions)];
  const moduleVersion =
    uniqueModuleVersions.length === 1 ? uniqueModuleVersions[0] : null;
  if (uniqueModuleVersions.length > 1) {
    errors.push("moui_sun and moui_sun_renderer module versions must match");
  }

  if (parsed.unreleased) {
    if (!nonEmptyString(parsed.unreleased.body)) {
      errors.push("CHANGELOG.md Unreleased section is empty");
    }
    for (const heading of ["Added", "Changed", "Fixed", "Evidence"]) {
      if (!new RegExp(`^###\\s+${heading}`, "m").test(parsed.unreleased.body)) {
        errors.push(`CHANGELOG.md Unreleased section is missing ${heading}`);
      }
    }
    if (parsed.sections[0]?.title !== "Unreleased") {
      errors.push("CHANGELOG.md must place Unreleased before released sections");
    }
    if (parsed.versioned.length === 0) {
      errors.push("CHANGELOG.md has no released baseline section");
      return {
        errors,
        parsed,
        baselineVersion: null,
        candidateVersion: null,
        releasedVersion: null,
        state: "candidate",
      };
    }

    const latest = parsed.versioned[0];
    const baselineVersion = latest.version;
    if (!nonEmptyString(latest.body)) {
      errors.push(`CHANGELOG.md released baseline ${baselineVersion} is empty`);
    }
    if (!hasReleasedBaselineEvidence(latest, baselineVersion)) {
      errors.push(
        `CHANGELOG.md latest released baseline ${baselineVersion} lacks tag/commit released evidence`,
      );
    }
    if (baselineVersion !== RELEASE_VERSION) {
      errors.push(
        `CHANGELOG.md latest released baseline ${baselineVersion} must be the released ${RELEASE_VERSION} baseline`,
      );
    }
    for (let index = 1; index < parsed.versioned.length; index += 1) {
      const previous = parsed.versioned[index - 1];
      const section = parsed.versioned[index];
      const comparison = compareVersions(section.version, previous.version);
      if (comparison === null) {
        errors.push(
          `CHANGELOG.md released section ${section.version} is not valid semver`,
        );
      } else if (comparison >= 0) {
        errors.push(
          `CHANGELOG.md released sections must be strictly decreasing; found ${section.version} at or after ${previous.version}`,
        );
      }
      if (!nonEmptyString(section.body)) {
        errors.push(`CHANGELOG.md baseline ${section.version} is empty`);
      }
      if (!hasReleasedBaselineEvidence(section, section.version)) {
        errors.push(
          `CHANGELOG.md baseline ${section.version} lacks tag/commit released evidence`,
        );
      }
    }
    if (compareVersions(baselineVersion, baselineVersion) === null) {
      errors.push(`CHANGELOG.md baseline ${baselineVersion} is not valid semver`);
    }
    if (moduleVersion !== CANDIDATE_VERSION) {
      errors.push(
        `module version ${moduleVersion} must be the unreleased candidate ${CANDIDATE_VERSION}`,
      );
    } else if (compareVersions(moduleVersion, baselineVersion) !== null) {
      const comparison = compareVersions(moduleVersion, baselineVersion);
      if (comparison === 0) {
        errors.push(
          `module version ${moduleVersion} matches the released baseline; manifests must hold an unreleased candidate newer than ${baselineVersion}`,
        );
      } else if (comparison < 0) {
        errors.push(
          `module version ${moduleVersion} predates the released baseline ${baselineVersion}`,
        );
      }
    } else {
      errors.push(
        `module version ${moduleVersion} is not valid semver for an unreleased candidate`,
      );
    }
    if (moduleVersion) {
      for (const section of parsed.versioned) {
        if (section.version === moduleVersion) {
          errors.push(
            `CHANGELOG.md must not claim ${moduleVersion} as a released section before publication`,
          );
          continue;
        }
        const comparison = compareVersions(section.version, baselineVersion);
        if (comparison !== null && comparison > 0) {
          errors.push(
            `CHANGELOG.md must not claim future version ${section.version} as released before publication`,
          );
        }
      }
      if (parsed.unreleased?.body) {
        if (
          !new RegExp(`\\b${escapeRegex(moduleVersion)}\\b`).test(
            normalizeWhitespace(parsed.unreleased.body),
          )
        ) {
          errors.push(
            `CHANGELOG.md Unreleased section must name the unreleased candidate ${moduleVersion}`,
          );
        }
        if (
          claimsCandidateReleased(
            parsed.unreleased.body,
            CANDIDATE_POSITIVE_RELEASE_CLAIMS,
          )
        ) {
          errors.push(
            `CHANGELOG.md Unreleased section must not claim ${moduleVersion} is released, published, tagged, or resolved`,
          );
        }
      }
    }
    const previousBaselines = parsed.versioned.slice(1);
    if (previousBaselines.length === 0) {
      errors.push(
        `CHANGELOG.md must retain a previous released baseline section below ${baselineVersion}`,
      );
    } else {
      const lastBaseline = parsed.versioned.at(-1);
      if (!lastBaseline || lastBaseline.version !== "0.11.0") {
        errors.push(
          `CHANGELOG.md previous released baseline ${lastBaseline?.version} must be 0.11.0`,
        );
      }
    }
    if (containsStaleReleaseClaims(text, BASELINE_VERSION_FIRST_STALE_PATTERNS)) {
      errors.push(
        `CHANGELOG.md must not retain stale claims that ${RELEASE_VERSION} is unpublished, unreleased, untagged, or pending`,
      );
    }
    errors.push(...unverifiedReleaseClaimErrors(text, "CHANGELOG.md", baselineVersion));
    return {
      errors,
      parsed,
      baselineVersion,
      previousBaselineVersion: parsed.versioned[1]?.version ?? null,
      candidateVersion: moduleVersion,
      releasedVersion: null,
      state: "candidate",
    };
  }

  const latest = parsed.versioned[0];
  if (parsed.sections[0]?.version !== RELEASE_VERSION) {
    errors.push(
      `CHANGELOG.md must start with the released ${RELEASE_VERSION} section`,
    );
  }
  if (!latest || latest.version !== RELEASE_VERSION) {
    errors.push(
      `CHANGELOG.md latest released version must be ${RELEASE_VERSION}`,
    );
    return {
      errors,
      parsed,
      baselineVersion: null,
      candidateVersion: null,
      releasedVersion: null,
      state: "released",
    };
  }
  if (!nonEmptyString(latest.body)) {
    errors.push(`CHANGELOG.md released ${RELEASE_VERSION} section is empty`);
  }
  for (const heading of ["Added", "Changed", "Fixed", "Evidence"]) {
    if (!new RegExp(`^###\\s+${heading}`, "m").test(latest.body)) {
      errors.push(
        `CHANGELOG.md released ${RELEASE_VERSION} section is missing ${heading}`,
      );
    }
  }
  if (!hasReleasedReleaseEvidence(latest, latest.version)) {
    errors.push(
      `CHANGELOG.md released ${RELEASE_VERSION} section lacks verified tag/commit/release/registry/CI evidence`,
    );
  }
  if (moduleVersion !== RELEASE_VERSION) {
    errors.push(
      `module version ${moduleVersion} does not match the released ${RELEASE_VERSION} section`,
    );
  }

  const priorBaselines = parsed.versioned.slice(1);
  const baseline = priorBaselines[0];
  const baselineVersion = baseline?.version ?? null;
  if (!baseline) {
    errors.push(
      `CHANGELOG.md must retain a previous released baseline section below ${RELEASE_VERSION}`,
    );
  } else {
    if (!nonEmptyString(baseline.body)) {
      errors.push(`CHANGELOG.md baseline ${baselineVersion} is empty`);
    }
    if (!hasReleasedBaselineEvidence(baseline, baselineVersion)) {
      errors.push(
        `CHANGELOG.md baseline ${baselineVersion} lacks tag/commit released evidence`,
      );
    }
  }
  for (const section of priorBaselines) {
    const comparison = compareVersions(section.version, RELEASE_VERSION);
    if (comparison === null) {
      errors.push(
        `CHANGELOG.md baseline ${section.version} is not valid semver`,
      );
    } else if (comparison >= 0) {
      errors.push(
        `CHANGELOG.md must not claim version ${section.version} as released after ${RELEASE_VERSION}`,
      );
    } else if (!hasReleasedBaselineEvidence(section, section.version)) {
      errors.push(
        `CHANGELOG.md baseline ${section.version} lacks tag/commit released evidence`,
      );
    }
  }
  if (
    containsStaleReleaseClaims(text, BASELINE_VERSION_FIRST_STALE_PATTERNS)
  ) {
    errors.push(
      `CHANGELOG.md must not retain stale claims that ${RELEASE_VERSION} is unpublished, unreleased, untagged, or pending`,
    );
  }
  errors.push(...unverifiedReleaseClaimErrors(text, "CHANGELOG.md"));

  return {
    errors,
    parsed,
    baselineVersion,
    candidateVersion: null,
    releasedVersion: RELEASE_VERSION,
    state: "released",
  };
}

function validateReleaseDocs(root) {
  const errors = [];
  const texts = [];
  const docTexts = new Map();
  for (const relativePath of RELEASE_DOCS) {
    const absolute = join(root, relativePath);
    if (!existsSync(absolute)) {
      errors.push(`${relativePath} is missing`);
      continue;
    }
    const text = readFileSync(absolute, "utf8");
    if (!nonEmptyString(text)) {
      errors.push(`${relativePath} is empty`);
      continue;
    }
    texts.push(text);
    docTexts.set(relativePath, text);
  }
  if (!existsSync(join(root, CHANGELOG_PATH))) {
    errors.push(`${CHANGELOG_PATH} is missing`);
  } else {
    texts.push(readFileSync(join(root, CHANGELOG_PATH), "utf8"));
  }

  const docs = normalizeWhitespace(texts.join("\n"));
  const required = [
    [
      /wzzc-dev\/moui must be published before/i,
      "release docs must state that wzzc-dev/moui is published before Sun pins it",
    ],
    [/pre-tag/i, "release docs must include a pre-tag checklist"],
    [/post-publish/i, "release docs must include a post-publish checklist"],
    [/rollback/i, "release docs must include a rollback procedure"],
    [/SKIP:/i, "release docs must include explicit SKIP rules"],
    [/unavailable[- ]device/i, "release docs must include unavailable-device rules"],
    [
      RELEASED_STATE_PHRASE,
      "release docs must state that 0.12.1 was released and published",
    ],
    [
      OWNER_APPROVAL_PHRASE,
      "release docs must record owner approval on 2026-12-30",
    ],
    [
      MOUI_PIN_PHRASE,
      `release docs must keep the MoUI pin unchanged at the already-published wzzc-dev/moui@${MOUI_REGISTRY_VERSION} release`,
    ],
    [
      PREVIOUS_RELEASED_STATE_PHRASE,
      "release docs must state that 0.12.0 was released and published",
    ],
    [
      PREVIOUS_OWNER_APPROVAL_PHRASE,
      `release docs must record owner approval for ${PREVIOUS_RELEASE_VERSION} on ${PREVIOUS_RELEASE_OWNER_APPROVAL}`,
    ],
    [
      PREVIOUS_MOUI_PIN_PHRASE,
      `release docs must keep the released ${PREVIOUS_RELEASE_VERSION} evidence with the exact dependency wzzc-dev/moui@${PREVIOUS_RELEASE_MOUI_PIN_VERSION}`,
    ],
    [
      CANDIDATE_STATE_PHRASE,
      "release docs must state that 0.12.2 remains unpublished, untagged, and not yet resolved from Mooncakes",
    ],
    [
      CANDIDATE_OWNER_APPROVAL_PHRASE,
      `release docs must record owner approval for ${CANDIDATE_VERSION} on ${CANDIDATE_OWNER_APPROVAL}`,
    ],
    [
      CANDIDATE_PENDING_PHRASE,
      "release docs must state that the candidate tag commit, release URL, publishedAt, and registry verification are pending",
    ],
    [
      PUBLICATION_ORDER_PHRASE,
      "release docs must preserve the owner-approved Sun publication order",
    ],
    [
      new RegExp(
        `\\btag\\s+${escapeRegex(RELEASE_TAG)} points to commit ${escapeRegex(RELEASE_TAG_COMMIT)}\\b`,
        "i",
      ),
      `release docs must record annotated tag ${RELEASE_TAG} at commit ${RELEASE_TAG_COMMIT}`,
    ],
    [
      new RegExp(escapeRegex(RELEASE_URL)),
      `release docs must record the verified GitHub release URL ${RELEASE_URL}`,
    ],
    [
      new RegExp(escapeRegex(RELEASE_PUBLISHED_AT)),
      `release docs must record the GitHub release publication timestamp ${RELEASE_PUBLISHED_AT}`,
    ],
    [
      new RegExp(
        `registry verification on ${escapeRegex(RELEASE_REGISTRY_VERIFIED_AT)}`,
        "i",
      ),
      `release docs must record registry verification on ${RELEASE_REGISTRY_VERIFIED_AT}`,
    ],
    [/moon search/i, "release docs must record moon search registry verification"],
    [
      new RegExp(escapeRegex(`wzzc-dev/moui_sun@${RELEASE_VERSION}`)),
      `release docs must record registry resolution of wzzc-dev/moui_sun@${RELEASE_VERSION}`,
    ],
    [
      new RegExp(
        escapeRegex(`wzzc-dev/moui_sun_renderer@${RELEASE_VERSION}`),
      ),
      `release docs must record registry resolution of wzzc-dev/moui_sun_renderer@${RELEASE_VERSION}`,
    ],
    [
      /no local path override/i,
      "release docs must record clean consumer resolution without a local path override",
    ],
    [
      /moon check --target native/i,
      "release docs must record the clean consumer native check",
    ],
    [
      /version policy/i,
      "release docs must include the version policy",
    ],
  ];
  for (const [pattern, message] of required) {
    if (!pattern.test(docs)) errors.push(message);
  }
  for (const relativePath of RELEASE_POLICY_DOCS) {
    const text = docTexts.get(relativePath);
    if (!text) continue;
    const normalized = normalizeWhitespace(text);
    for (const [pattern, message] of RELEASE_POLICY_DOC_REQUIREMENTS) {
      if (!pattern.test(normalized)) {
        errors.push(`${relativePath} ${message}`);
      }
    }
  }
  for (const relativePath of CANDIDATE_POLICY_DOCS) {
    const text = docTexts.get(relativePath);
    if (!text) continue;
    const normalized = normalizeWhitespace(text);
    for (const [pattern, message] of CANDIDATE_POLICY_DOC_REQUIREMENTS) {
      if (!pattern.test(normalized)) {
        errors.push(`${relativePath} ${message}`);
      }
    }
  }
  for (const relativePath of PREVIOUS_POLICY_DOCS) {
    const text = docTexts.get(relativePath);
    if (!text) continue;
    const normalized = normalizeWhitespace(text);
    for (const [pattern, message] of PREVIOUS_POLICY_DOC_REQUIREMENTS) {
      if (!pattern.test(normalized)) {
        errors.push(`${relativePath} ${message}`);
      }
    }
  }
  if (
    claimsCandidateReleased(texts.join("\n"), CANDIDATE_POSITIVE_RELEASE_CLAIMS)
  ) {
    errors.push(
      "release docs must not claim that 0.12.2 is released, published, tagged, or resolved from Mooncakes",
    );
  }
  const releaseEvidenceRequirements = [
    [/\bPR #124\b/i, "release docs must record PR #124 CoreText evidence"],
    [/\bPR #132\b/i, "release docs must record PR #132 release-prep evidence"],
    [/\bPR #142\b/i, "release docs must record PR #142 Metal hybrid measure/draw evidence"],
    ...MERGED_PR_COMMITS.map(commit => [
      new RegExp(`\\b${escapeRegex(commit)}\\b`),
      `release docs must record merged release commit ${commit}`,
    ]),
    ...MERGED_PR_RUN_IDS.map(runId => [
      new RegExp(`\\b${escapeRegex(runId)}\\b`),
      `release docs must record merged release CI run ${runId}`,
    ]),
    [
      new RegExp(`\\b${escapeRegex(MAIN_CI_RUN_ID)}\\b`),
      `release docs must record main CI run ${MAIN_CI_RUN_ID}`,
    ],
    [/\ball six jobs\b/i, "release docs must record that all six jobs passed"],
    ...MAIN_CI_JOB_IDS.map(jobId => [
      new RegExp(`\\b${escapeRegex(jobId)}\\b`),
      `release docs must record main CI job ${jobId}`,
    ]),
    ...RELEASE_ARTIFACTS.map(artifact => [
      new RegExp(escapeRegex(artifact)),
      `release docs must record artifact ${artifact}`,
    ]),
    [
      /accessibility\/behavior evidence bundles/i,
      "release docs must record accessibility and behavior evidence bundles",
    ],
    [/\b32 checks\b/, "release docs must record the full gate's 32 checks"],
    [
      /\b2 explicit SKIP\b/,
      "release docs must record the full gate's 2 explicit SKIP",
    ],
    ...LOCAL_GATE_COUNTS.map(count => [
      new RegExp(`\\b${escapeRegex(count)}\\b`),
      `release docs must record local gate count ${count}`,
    ]),
    [
      /\bIME core ([0-9]+)\/([0-9]+) twice byte-identical\b/i,
      "release docs must record byte-identical repeated IME core evidence",
    ],
    [
      /\bIME hosts ([0-9]+)\/([0-9]+) twice byte-identical\b/i,
      "release docs must record byte-identical repeated IME hosts evidence",
    ],
    [
      /\b6107042109939097997\b/,
      "release docs must record the repeated Vulkan checksum",
    ],
    [
      /\b16 features\b/i,
      "release docs must record the 16-feature Vulkan evidence",
    ],
    [/repeat-identical/i, "release docs must record repeat-identical Vulkan evidence"],
    [
      /SKIP: MoUI GLES hybrid test skipped: no EGL display/i,
      "release docs must record the GLES hybrid SKIP reason",
    ],
    [
      /SKIP: system GTK3\/GLib development headers are unavailable/i,
      "release docs must record the GTK3/GLib headers SKIP reason",
    ],
    [
      /SKIP: macOS native IME smoke requires macOS on this host/i,
      "release docs must record the macOS native IME SKIP reason",
    ],
    [
      /\bpackage dry-run\b/i,
      "release docs must record the package dry-run result",
    ],
    [/\b0 checks\b/, "release docs must record package dry-run 0 checks"],
    [
      /\b1 explicit toolchain SKIP\b/,
      "release docs must record package dry-run 1 explicit toolchain SKIP",
    ],
    [
      /SKIP: moon package --dry-run is unsupported by this MoonBit toolchain \(moon\)/i,
      "release docs must record the package dry-run toolchain SKIP reason",
    ],
  ];
  for (const [pattern, message] of releaseEvidenceRequirements) {
    if (!pattern.test(docs)) errors.push(message);
  }

  if (
    containsStaleReleaseClaims(texts.join("\n"), BASELINE_VERSION_FIRST_STALE_PATTERNS)
  ) {
    errors.push(
      `release docs must not retain stale claims that ${RELEASE_VERSION} is unpublished, unreleased, untagged, or pending`,
    );
  }
  errors.push(...unverifiedReleaseClaimErrors(texts.join("\n"), "release docs"));

  const apiPath = join(root, "docs/api-stability.md");
  if (existsSync(apiPath)) {
    const api = normalizeWhitespace(readFileSync(apiPath, "utf8"));
    for (const [pattern, message] of [
      [
        RELEASED_STATE_PHRASE,
        "api stability docs must state that 0.12.1 was released and published",
      ],
      [
        PREVIOUS_RELEASED_STATE_PHRASE,
        "api stability docs must state that 0.12.0 was released and published",
      ],
      [
        CANDIDATE_STATE_PHRASE,
        "api stability docs must state that 0.12.2 remains unpublished, untagged, and not yet resolved from Mooncakes",
      ],
      [/public api/i, "api stability docs must describe the public API"],
      [/deprecat/i, "api stability docs must define deprecation"],
      [/breaking/i, "api stability docs must define breaking changes"],
      [/migration/i, "api stability docs must define migration"],
      [
        new RegExp(
          `\\btag\\s+${escapeRegex(RELEASE_TAG)} points to commit ${escapeRegex(RELEASE_TAG_COMMIT)}\\b`,
          "i",
        ),
        `api stability docs must record annotated tag ${RELEASE_TAG} at commit ${RELEASE_TAG_COMMIT}`,
      ],
      [
        new RegExp(escapeRegex(RELEASE_URL)),
        `api stability docs must record the verified GitHub release URL ${RELEASE_URL}`,
      ],
      [
        /two-release-line compatibility/i,
        "api stability docs must define two-release-line compatibility",
      ],
    ]) {
      if (!pattern.test(api)) errors.push(message);
    }
    if (
      claimsCandidateReleased(api, CANDIDATE_POSITIVE_RELEASE_CLAIMS)
    ) {
      errors.push(
        "api stability docs must not claim that 0.12.2 is released, published, tagged, or resolved",
      );
    }
  }

  return { errors, docs };
}

function summarizeTargetStatus(targets) {
  if (!Array.isArray(targets) || targets.length === 0) return "unknown";
  if (targets.every(target => target.status === "supported")) return "supported";
  if (
    targets.some(
      target => target.status === "supported" || target.status === "partial",
    )
  ) {
    return "partial";
  }
  return "unknown";
}

function validateWorkspace(root) {
  const errors = [];
  const path = join(root, "moon.work");
  if (!existsSync(path)) {
    errors.push("moon.work is missing");
    return { errors, members: [] };
  }
  const parsed = parseMoonWorkMembers(readFileSync(path, "utf8"));
  if (parsed.error) {
    errors.push(parsed.error);
    return { errors, members: [] };
  }
  if (
    parsed.members.length !== REQUIRED_WORK_MEMBERS.length ||
    parsed.members.some(
      (member, index) => member !== REQUIRED_WORK_MEMBERS[index],
    )
  ) {
    errors.push(
      `moon.work must contain exactly ${REQUIRED_WORK_MEMBERS.join(", ")}`,
    );
  }
  return { errors, members: parsed.members };
}

function validateBaseDependency(root, members) {
  const errors = [];
  const releasePath = join(root, "checks/release-modules.json");
  if (!existsSync(releasePath)) {
    errors.push("checks/release-modules.json is missing");
    return { errors, release: null };
  }
  const parsed = readJson(releasePath);
  if (parsed.error) {
    errors.push(`checks/release-modules.json is not valid JSON: ${parsed.error}`);
    return { errors, release: null };
  }
  const release = parsed.value;
  if (release.schemaVersion !== 1) {
    errors.push("release catalog schemaVersion must be 1");
  }
  errors.push(...validateReleaseMetadata(release));
  if (release.baseDependency?.name !== "wzzc-dev/moui") {
    errors.push("baseDependency must be wzzc-dev/moui");
  }
  if (release.baseDependency?.version !== MOUI_REGISTRY_VERSION) {
    errors.push(
      `baseDependency must be exactly ${MOUI_REGISTRY_VERSION}`,
    );
  }
  if ("pinnedCommit" in (release.baseDependency ?? {})) {
    errors.push("baseDependency must not use a commit pin");
  }
  for (const [moduleName, expectedVersion] of CANDIDATE_MODULES) {
    const entry = release.modules?.find(module => module.name === moduleName);
    if (!entry) {
      errors.push(`release catalog is missing core module ${moduleName}`);
    } else if (entry.version !== expectedVersion) {
      errors.push(
        `release catalog core module ${moduleName} version is ${entry.version}, expected ${expectedVersion}`,
      );
    }
  }

  const runtimeClosure = release.dependencyBoundary?.runtimeClosure;
  if (!Array.isArray(runtimeClosure)) {
    errors.push("release catalog runtimeClosure must be an array");
  } else {
    for (const [moduleName] of CANDIDATE_MODULES) {
      if (!runtimeClosure.includes(moduleName)) {
        errors.push(`runtimeClosure is missing ${moduleName}`);
      }
    }
  }

  const forbidden = release.dependencyBoundary?.forbiddenRuntimeDependencies;
  if (!Array.isArray(forbidden)) {
    errors.push("release catalog forbiddenRuntimeDependencies must be an array");
  } else {
    for (const moduleName of FORBIDDEN_SKIA_MODULES) {
      if (!forbidden.includes(moduleName)) {
        errors.push(`forbiddenRuntimeDependencies is missing ${moduleName}`);
      }
      if (runtimeClosure?.includes(moduleName)) {
        errors.push(`runtimeClosure must not include ${moduleName}`);
      }
    }
  }

  for (const member of members) {
    const manifest = moduleManifest(root, member.replace(/^\.\//, ""));
    if (manifest.error) {
      errors.push(manifest.error);
      continue;
    }
    for (const [name, version] of findMouiRegistryPins(manifest.text)) {
      if (name === "wzzc-dev/moui" && version !== MOUI_REGISTRY_VERSION) {
        errors.push(
          `${manifest.path} pins wzzc-dev/moui@${version}, expected ${MOUI_REGISTRY_VERSION}`,
        );
      }
    }
  }

  const renderer = moduleManifest(root, "moui_sun_renderer");
  if (!renderer.error) {
    const pins = findMouiRegistryPins(renderer.text).filter(
      ([name]) => name === "wzzc-dev/moui",
    );
    if (pins.length !== 1 || pins[0][1] !== MOUI_REGISTRY_VERSION) {
      errors.push(
        `moui_sun_renderer must pin exactly wzzc-dev/moui@${MOUI_REGISTRY_VERSION}`,
      );
    }
    const expectedCoreVersion = CANDIDATE_MODULES.find(
      ([name]) => name === "wzzc-dev/moui_sun",
    )?.[1];
    const corePins = findSunCorePins(renderer.text);
    if (
      corePins.length !== 1 ||
      corePins[0][1] !== expectedCoreVersion
    ) {
      errors.push(
        `moui_sun_renderer must pin exactly wzzc-dev/moui_sun@${expectedCoreVersion}`,
      );
    }
  }

  for (const violation of findForbiddenProductionDependencies(root)) {
    errors.push(`production manifest reaches a forbidden Skia module: ${violation}`);
  }
  for (const violation of findForbiddenRuntimeClosure(
    root,
    Array.isArray(runtimeClosure) ? runtimeClosure : [],
  )) {
    errors.push(`production runtime closure reaches a forbidden Skia module: ${violation}`);
  }
  for (const vendorPath of ["vendor/MoUI", "vendor/moui"]) {
    if (existsSync(join(root, vendorPath))) {
      errors.push(`${vendorPath} must not exist; MoUI is registry-only`);
    }
  }

  return { errors, release };
}

function validateGateScript(root) {
  const errors = [];
  const relativePath = "scripts/check-release.sh";
  const absolute = join(root, relativePath);
  if (!existsSync(absolute)) {
    errors.push(`${relativePath} is missing`);
    return errors;
  }
  const text = readFileSync(absolute, "utf8");
  for (const mode of ["--quick", "--full", "--package-dry-run"]) {
    if (!text.includes(mode)) errors.push(`${relativePath} does not support ${mode}`);
  }
  if (!text.includes("SKIP:")) {
    errors.push(`${relativePath} does not print explicit SKIP results`);
  }
  if (FORBIDDEN_RELEASE_COMMAND_PATTERN.test(text)) {
    errors.push(
      `${relativePath} must not call moon publish, mooncake, git tag, or gh release`,
    );
  }
  if ((statSync(absolute).mode & 0o111) === 0) {
    errors.push(`${relativePath} must be executable`);
  }

  const workflow = join(root, ".github/workflows/ci.yml");
  if (!existsSync(workflow)) {
    errors.push(".github/workflows/ci.yml is missing");
  } else {
    const ci = readFileSync(workflow, "utf8");
    for (const command of [
      "node --test tools/validate-release-readiness.test.mjs",
      "node tools/validate-release-readiness.mjs",
    ]) {
      if (!ci.includes(command)) {
        errors.push(`CI is missing readiness command: ${command}`);
      }
    }
    if (FORBIDDEN_RELEASE_COMMAND_PATTERN.test(ci)) {
      errors.push("CI must not call moon publish, mooncake, git tag, or gh release");
    }
  }
  return errors;
}

function expectedGpuStatus(root) {
  const paths = [
    join(root, "moui_sun_renderer/vulkan/capabilities.mbt"),
    join(root, "moui_sun_renderer/metal/capabilities.mbt"),
  ];
  let hasIncomplete = false;
  for (const path of paths) {
    if (!existsSync(path)) continue;
    const text = readFileSync(path, "utf8");
    if (/\b(?:Partial|Gap|HostForwarded)\b/.test(text)) hasIncomplete = true;
  }
  return hasIncomplete ? "partial" : "supported";
}

function validateScorecard(
  root,
  moduleVersions,
  releasedVersion,
  baselineVersion,
  candidateVersion,
  previousBaselineVersion = null,
) {
  const errors = [];
  const path = join(root, SCORECARD_PATH);
  if (!existsSync(path)) {
    errors.push(`${SCORECARD_PATH} is missing`);
    return { errors, scorecard: null };
  }
  const parsed = readJson(path);
  if (parsed.error) {
    errors.push(`${SCORECARD_PATH} is not valid JSON: ${parsed.error}`);
    return { errors, scorecard: null };
  }
  const scorecard = parsed.value;
  if (scorecard.schemaVersion !== 1) {
    errors.push("maturity scorecard schemaVersion must be 1");
  }
  if (scorecard.kind !== "moui-sun-maturity-scorecard") {
    errors.push("maturity scorecard kind is invalid");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(scorecard.assessedAt ?? "")) {
    errors.push("maturity scorecard assessedAt must be YYYY-MM-DD");
  }

  const release = scorecard.release;
  if (!isObject(release)) {
    errors.push("maturity scorecard release entry is missing");
  } else {
    if (release.status !== "unreleased") {
      errors.push("maturity scorecard release status must remain unreleased");
    }
    if (release.publicationClaimed !== false) {
      errors.push("maturity scorecard must not claim publication");
    }
    if (release.tag !== RELEASE_TAG) {
      errors.push(
        `maturity scorecard release tag ${release.tag} does not match verified tag ${RELEASE_TAG}`,
      );
    }
    if (release.tagCommit !== RELEASE_TAG_COMMIT) {
      errors.push(
        `maturity scorecard tagCommit ${release.tagCommit} does not match verified commit ${RELEASE_TAG_COMMIT}`,
      );
    }
    if (release.releaseUrl !== RELEASE_URL) {
      errors.push(
        `maturity scorecard releaseUrl ${release.releaseUrl} does not match verified URL ${RELEASE_URL}`,
      );
    }
    if (release.publishedAt !== RELEASE_PUBLISHED_AT) {
      errors.push(
        `maturity scorecard publishedAt ${release.publishedAt} does not match verified publication timestamp ${RELEASE_PUBLISHED_AT}`,
      );
    }
    if (release.registryVerifiedAt !== RELEASE_REGISTRY_VERIFIED_AT) {
      errors.push(
        `maturity scorecard registryVerifiedAt ${release.registryVerifiedAt} does not match verified registry date ${RELEASE_REGISTRY_VERIFIED_AT}`,
      );
    }
    if (!nonEmptyString(release.releasedBaseline)) {
      errors.push("maturity scorecard release releasedBaseline is missing");
    } else if (
      !(previousBaselineVersion ?? baselineVersion) ||
      release.releasedBaseline !== (previousBaselineVersion ?? baselineVersion)
    ) {
      errors.push(
        `maturity scorecard releasedBaseline ${release.releasedBaseline} does not match changelog released baseline ${previousBaselineVersion ?? baselineVersion}`,
      );
    }
    const expectedReleasedVersion = releasedVersion ?? baselineVersion;
    if (!nonEmptyString(release.releasedVersion)) {
      errors.push("maturity scorecard release releasedVersion is missing");
    } else if (
      !expectedReleasedVersion ||
      release.releasedVersion !== expectedReleasedVersion
    ) {
      errors.push(
        `maturity scorecard releasedVersion ${release.releasedVersion} does not match changelog released version ${expectedReleasedVersion}`,
      );
    }
    if (!nonEmptyString(release.candidateVersion)) {
      errors.push("maturity scorecard release candidateVersion is missing");
    } else if (
      !candidateVersion ||
      release.candidateVersion !== candidateVersion
    ) {
      errors.push(
        `maturity scorecard candidateVersion ${release.candidateVersion} does not match unreleased candidate ${candidateVersion}`,
      );
    }
    if (release.candidateStatus !== "unreleased") {
      errors.push(
        `maturity scorecard candidateStatus ${release.candidateStatus} must remain unreleased`,
      );
    }
    if (release.candidateTag !== null) {
      errors.push(
        `maturity scorecard candidateTag ${release.candidateTag} must be null until publication is observed`,
      );
    }
    if (release.candidateTagCommit !== null) {
      errors.push(
        `maturity scorecard candidateTagCommit ${release.candidateTagCommit} must be null until publication is observed`,
      );
    }
    if (release.candidateReleaseUrl !== null) {
      errors.push(
        `maturity scorecard candidateReleaseUrl ${release.candidateReleaseUrl} must be null until publication is observed`,
      );
    }
    if (release.candidatePublishedAt !== null) {
      errors.push(
        `maturity scorecard candidatePublishedAt ${release.candidatePublishedAt} must be null until publication is observed`,
      );
    }
    if (release.candidateRegistryVerifiedAt !== null) {
      errors.push(
        `maturity scorecard candidateRegistryVerifiedAt ${release.candidateRegistryVerifiedAt} must be null until publication is observed`,
      );
    }
    if (release.candidateOwnerApproval !== CANDIDATE_OWNER_APPROVAL) {
      errors.push(
        `maturity scorecard candidateOwnerApproval ${release.candidateOwnerApproval} must be ${CANDIDATE_OWNER_APPROVAL}`,
      );
    }
    for (const version of new Set(moduleVersions)) {
      if (release.currentVersion !== version) {
        errors.push(
          `maturity scorecard currentVersion ${release.currentVersion} does not match module version ${version}`,
        );
      }
      if (release.candidateVersion !== version) {
        errors.push(
          `maturity scorecard candidateVersion ${release.candidateVersion} does not match module version ${version}`,
        );
      }
    }
    if (
      candidateVersion &&
      nonEmptyString(release.currentVersion) &&
      release.currentVersion !== candidateVersion
    ) {
      errors.push(
        `maturity scorecard currentVersion ${release.currentVersion} must be the unreleased candidate ${candidateVersion}`,
      );
    }
    if (!nonEmptyString(release.reason)) {
      errors.push("maturity scorecard release reason is missing");
    } else {
      const reason = normalizeWhitespace(release.reason);
      if (!CANDIDATE_STATE_PHRASE.test(reason)) {
        errors.push(
          "maturity scorecard release reason must state that 0.12.2 remains unpublished, untagged, and not yet resolved from Mooncakes",
        );
      }
      if (!CANDIDATE_OWNER_APPROVAL_PHRASE.test(reason)) {
        errors.push(
          `maturity scorecard release reason must record owner approval for ${CANDIDATE_VERSION} on ${CANDIDATE_OWNER_APPROVAL}`,
        );
      }
      if (!CANDIDATE_MOUI_PIN_PHRASE.test(reason)) {
        errors.push(
          `maturity scorecard release reason must keep the current MoUI pin at the already-published wzzc-dev/moui@${MOUI_REGISTRY_VERSION} release`,
        );
      }
      if (!PREVIOUS_RELEASED_STATE_PHRASE.test(reason)) {
        errors.push(
          `maturity scorecard release reason must state that ${PREVIOUS_RELEASE_VERSION} was released and published`,
        );
      }
      if (!PREVIOUS_OWNER_APPROVAL_PHRASE.test(reason)) {
        errors.push(
          `maturity scorecard release reason must record owner approval for ${PREVIOUS_RELEASE_VERSION} on ${PREVIOUS_RELEASE_OWNER_APPROVAL}`,
        );
      }
      if (!PREVIOUS_MOUI_PIN_PHRASE.test(reason)) {
        errors.push(
          `maturity scorecard release reason must keep the released ${PREVIOUS_RELEASE_VERSION} evidence with the exact dependency wzzc-dev/moui@${PREVIOUS_RELEASE_MOUI_PIN_VERSION}`,
        );
      }
      if (!RELEASED_STATE_PHRASE.test(reason)) {
        errors.push(
          `maturity scorecard release reason must state that ${RELEASE_VERSION} was released and published`,
        );
      }
      if (!OWNER_APPROVAL_PHRASE.test(reason)) {
        errors.push(
          `maturity scorecard release reason must record owner approval for ${RELEASE_VERSION} on 2026-12-30`,
        );
      }
      if (!MOUI_PIN_PHRASE.test(reason)) {
        errors.push(
          `maturity scorecard release reason must keep the MoUI pin unchanged at the already-published wzzc-dev/moui@${MOUI_REGISTRY_VERSION} release`,
        );
      }
      if (!reason.includes(RELEASE_TAG_COMMIT)) {
        errors.push(
          `maturity scorecard release reason must record tag commit ${RELEASE_TAG_COMMIT}`,
        );
      }
      if (!reason.includes(RELEASE_URL)) {
        errors.push(
          `maturity scorecard release reason must record release URL ${RELEASE_URL}`,
        );
      }
      if (!/\bmoon search\b/i.test(reason)) {
        errors.push(
          "maturity scorecard release reason must record moon search registry verification",
        );
      }
      if (
        !reason.includes(`wzzc-dev/moui_sun@${RELEASE_VERSION}`) ||
        !reason.includes(`wzzc-dev/moui_sun_renderer@${RELEASE_VERSION}`)
      ) {
        errors.push(
          `maturity scorecard release reason must record both resolved ${RELEASE_VERSION} modules`,
        );
      }
      if (!/\bno local path override\b/i.test(reason)) {
        errors.push(
          "maturity scorecard release reason must record clean consumer resolution without a local path override",
        );
      }
      if (!/\bmoon check --target native\b/i.test(reason)) {
        errors.push(
          "maturity scorecard release reason must record the clean consumer native check",
        );
      }
      if (!reason.includes(MAIN_CI_RUN_ID)) {
        errors.push(
          `maturity scorecard release reason must record main CI run ${MAIN_CI_RUN_ID}`,
        );
      }
      errors.push(
        ...unverifiedReleaseClaimErrors(
          release.reason,
          "maturity scorecard release reason",
          RELEASE_VERSION,
        ),
      );
    }
  }

  const dimensions = scorecard.dimensions;
  if (!isObject(dimensions)) {
    errors.push("maturity scorecard dimensions are missing");
    return { errors, scorecard };
  }
  for (const dimension of Object.keys(dimensions)) {
    if (!SCORECARD_DIMENSIONS.includes(dimension)) {
      errors.push(`maturity scorecard has unknown dimension ${dimension}`);
    }
  }
  for (const dimension of SCORECARD_DIMENSIONS) {
    const entry = dimensions[dimension];
    if (!isObject(entry)) {
      errors.push(`maturity scorecard dimension ${dimension} is missing`);
      continue;
    }
    if (!MATURITY_STATUSES.includes(entry.status)) {
      errors.push(
        `maturity scorecard dimension ${dimension} has invalid status ${entry.status}`,
      );
    } else if (dimension === "release") {
      if (!["released", "unreleased"].includes(entry.status)) {
        errors.push(
          `maturity scorecard release dimension has invalid release-state status ${entry.status}`,
        );
      }
    } else if (["released", "unreleased"].includes(entry.status)) {
      errors.push(
        `maturity scorecard capability dimension ${dimension} must not use release-state status ${entry.status}`,
      );
    }
    if (!nonEmptyString(entry.scope)) {
      errors.push(`maturity scorecard dimension ${dimension} has no scope`);
    }
    if (!Array.isArray(entry.evidence) || entry.evidence.length === 0) {
      errors.push(`maturity scorecard dimension ${dimension} has no evidence`);
    } else {
      for (const evidencePath of entry.evidence) {
        if (!repositoryRelativePath(root, evidencePath)) {
          errors.push(
            `maturity scorecard dimension ${dimension} evidence path is invalid: ${evidencePath}`,
          );
        } else if (!existsSync(resolve(root, evidencePath))) {
          errors.push(
            `maturity scorecard dimension ${dimension} evidence path does not exist: ${evidencePath}`,
          );
        }
      }
    }
    if (!Array.isArray(entry.remaining) || entry.remaining.length === 0) {
      errors.push(`maturity scorecard dimension ${dimension} has no remaining work`);
    }
  }

  const hostPath = join(root, "checks/host-targets.json");
  if (!existsSync(hostPath)) {
    errors.push("checks/host-targets.json is missing");
  } else {
    const host = readJson(hostPath);
    if (host.error) {
      errors.push(`checks/host-targets.json is not valid JSON: ${host.error}`);
    } else {
      const targets = host.value.targets ?? [];
      const expectedDesktop = summarizeTargetStatus(
        targets.filter(target => target.kind === "desktop"),
      );
      const expectedMobile = summarizeTargetStatus(
        targets.filter(target => target.kind === "mobile"),
      );
      if (dimensions.desktop?.status !== expectedDesktop) {
        errors.push(
          `scorecard desktop must be ${expectedDesktop}, matching checks/host-targets.json`,
        );
      }
      if (dimensions.mobile?.status !== expectedMobile) {
        errors.push(
          `scorecard mobile must be ${expectedMobile}, matching checks/host-targets.json`,
        );
      }
      if (dimensions.web?.status !== host.value.wasmWeb?.status) {
        errors.push(
          `scorecard web must be ${host.value.wasmWeb?.status}, matching checks/host-targets.json`,
        );
      }
    }
  }

  let capabilityValue = null;
  const capabilityPath = join(root, "checks/capabilities.json");
  if (existsSync(capabilityPath)) {
    const capabilities = readJson(capabilityPath);
    if (capabilities.error) {
      errors.push(`checks/capabilities.json is not valid JSON: ${capabilities.error}`);
    } else {
      capabilityValue = capabilities.value;
      const textFeatures = (capabilities.value.features ?? []).filter(feature =>
        ["Text", "TextShaping", "EmojiText"].includes(feature.feature),
      );
      const expectedText = textFeatures.some(
        feature => feature.status === "partial",
      )
        ? "partial"
        : textFeatures.length > 0
          ? "supported"
          : "unknown";
      if (dimensions.text?.status !== expectedText) {
        errors.push(
          `scorecard text must be ${expectedText}, matching checks/capabilities.json`,
        );
      }
    }
  } else {
    errors.push("checks/capabilities.json is missing");
  }

  const competitivenessPath = join(root, "docs/competitive-matrix.json");
  if (existsSync(competitivenessPath)) {
    const matrix = readJson(competitivenessPath);
    if (matrix.error) {
      errors.push(`docs/competitive-matrix.json is not valid JSON: ${matrix.error}`);
    } else {
      const sun = (matrix.value.frameworks ?? []).find(
        framework => framework.name === "MoUI/Sun",
      );
      const expectedAccessibility = sun?.cells?.accessibility?.status ?? "unknown";
      if (dimensions.accessibility?.status !== expectedAccessibility) {
        errors.push(
          `scorecard accessibility must be ${expectedAccessibility}, matching docs/competitive-matrix.json`,
        );
      }

      const imageFeatures = (capabilityValue?.features ?? []).filter(feature =>
        ["Image", "AsyncImage"].includes(feature.feature),
      );
      const inputImageClaims = [
        sun?.cells?.inputIme?.status,
        sun?.cells?.imageLoading?.status,
        ...imageFeatures.map(feature => feature.status),
      ].filter(status => status !== undefined);
      const normalizedInputImageClaims = inputImageClaims.map(status =>
        status === "verified" ? "supported" : status,
      );
      const expectedInputImage = normalizedInputImageClaims.includes("partial")
        ? "partial"
        : normalizedInputImageClaims.includes("unknown") ||
            normalizedInputImageClaims.length === 0
          ? "unknown"
          : normalizedInputImageClaims.every(status => status === "supported")
            ? "supported"
            : "partial";
      if (dimensions.inputImage?.status !== expectedInputImage) {
        errors.push(
          `scorecard inputImage must be ${expectedInputImage}, matching input/image capability evidence`,
        );
      }
    }
  } else {
    errors.push("docs/competitive-matrix.json is missing");
  }

  const expectedGpu = expectedGpuStatus(root);
  if (dimensions.gpu?.status !== expectedGpu) {
    errors.push(
      `scorecard gpu must be ${expectedGpu}, matching the backend capability sources`,
    );
  }

  if (!["partial", "unknown"].includes(dimensions.performance?.status)) {
    errors.push(
      "scorecard performance must remain partial or unknown without paired, reproduced competitor measurements",
    );
  }

  const stabilityStatus = dimensions.stability?.status;
  if (!["unknown", "partial"].includes(stabilityStatus)) {
    errors.push(
      'scorecard stability must remain "unknown" or at most "partial" without a validated bounded-soak real-process report; a 72h gate pass is never implied',
    );
  }
  validateBoundedSoakStabilityEvidence(root, dimensions.stability, errors);
  const stabilityText = [
    dimensions.stability?.scope ?? "",
    ...(Array.isArray(dimensions.stability?.remaining)
      ? dimensions.stability.remaining
      : []),
  ].join("\n");
  if (/\b72\s?h(?:our)?\b[^\n]*\b(pass|passed|stable|proven)\b/i.test(stabilityText) &&
      !/not (?:passed|claimed|observed|promoted)/i.test(stabilityText)) {
    errors.push(
      "scorecard stability must not claim that a 72h gate passed without a recorded 72h observation",
    );
  }

  if (dimensions.release?.status !== release?.status) {
    errors.push(
      `scorecard release dimension must match release.status ${release?.status ?? "missing"}`,
    );
  }
  const releaseMetadata = [
    release?.reason ?? "",
    dimensions.release?.scope ?? "",
    Array.isArray(dimensions.release?.remaining)
      ? dimensions.release.remaining.join("\n")
      : "",
  ].join("\n");
  if (
    containsStaleReleaseClaims(releaseMetadata, BASELINE_VERSION_FIRST_STALE_PATTERNS)
  ) {
    errors.push(
      "maturity scorecard release metadata must not retain stale unpublished, unreleased, or pending claims",
    );
  }
  if (
    claimsCandidateReleased(
      releaseMetadata,
      CANDIDATE_POSITIVE_RELEASE_CLAIMS,
    )
  ) {
    errors.push(
      "maturity scorecard release metadata must not claim that 0.12.2 is released, published, tagged, or resolved",
    );
  }
  errors.push(
    ...unverifiedReleaseClaimErrors(
      releaseMetadata,
      "maturity scorecard release",
      RELEASE_VERSION,
    ),
  );

  return { errors, scorecard };
}

export function validateReadiness(root = repoRoot) {
  const errors = [];
  const warnings = [];

  const moduleVersions = [];
  for (const [name, expectedVersion] of CANDIDATE_MODULES) {
    const entry = name.split("/")[1];
    const manifest = moduleManifest(root, entry);
    if (manifest.error) {
      errors.push(manifest.error);
      continue;
    }
    if (manifest.version !== expectedVersion) {
      errors.push(
        `${name} version is ${manifest.version}, expected ${expectedVersion}`,
      );
    }
    moduleVersions.push(manifest.version);
  }
  if (new Set(moduleVersions).size > 1) {
    errors.push("moui_sun and moui_sun_renderer must remain on the same version");
  }

  const workspace = validateWorkspace(root);
  errors.push(...workspace.errors);

  const dependency = validateBaseDependency(root, workspace.members);
  errors.push(...dependency.errors);
  if (!dependency.release?.baseDependency) {
    errors.push("release catalog has no exact base dependency");
  }

  const changelogPath = join(root, CHANGELOG_PATH);
  let changelog = null;
  if (!existsSync(changelogPath)) {
    errors.push(`${CHANGELOG_PATH} is missing`);
  } else {
    changelog = validateChangelogText(
      readFileSync(changelogPath, "utf8"),
      moduleVersions,
    );
    errors.push(...changelog.errors);
  }

  const docs = validateReleaseDocs(root);
  errors.push(...docs.errors);

  const baselineVersion = changelog?.baselineVersion ?? null;
  const releasedVersion = changelog?.releasedVersion ?? null;
  const candidateVersion = changelog?.candidateVersion ?? null;
  const previousBaselineVersion = changelog?.previousBaselineVersion ?? null;
  const scorecard = validateScorecard(
    root,
    moduleVersions,
    releasedVersion,
    baselineVersion,
    candidateVersion,
    previousBaselineVersion,
  );
  errors.push(...scorecard.errors);

  errors.push(...validateGateScript(root));

  return {
    errors,
    warnings,
    moduleVersions,
    baselineVersion,
    candidateVersion,
    releasedVersion,
    releaseState: changelog?.state ?? null,
    scorecard: scorecard.scorecard,
  };
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const result = validateReadiness();
  for (const warning of result.warnings) console.warn(`warning: ${warning}`);
  if (result.errors.length > 0) {
    console.error("release readiness: FAIL");
    for (const error of result.errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  const statuses = SCORECARD_DIMENSIONS.map(
    dimension => `${dimension}=${result.scorecard.dimensions[dimension].status}`,
  ).join(", ");
  console.log("release readiness: PASS");
  console.log(
    `  modules=${result.moduleVersions.join(",")} candidate=${result.candidateVersion} released=${result.releasedVersion} baseline=${result.baselineVersion}`,
  );
  console.log(`  release=${result.scorecard.release.status}`);
  console.log(`  maturity: ${statuses}`);
}
