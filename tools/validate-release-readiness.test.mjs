import assert from "node:assert/strict";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  nextMinor,
  parseChangelog,
  validateChangelogText,
  validateReadiness,
} from "./validate-release-readiness.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const FIXTURE_FILES = [
  "moon.work",
  "moui_sun/moon.mod",
  "moui_sun_renderer/moon.mod",
  "tests/moon.mod",
  "tools/moon.mod",
  "checks/release-modules.json",
  "checks/host-targets.json",
  "checks/capabilities.json",
  "checks/maturity-scorecard.json",
  "CHANGELOG.md",
  "docs/releases/README.md",
  "docs/releases/0.12.2-checklist.md",
  "docs/releases/0.12.1-checklist.md",
  "docs/releases/0.12.0-checklist.md",
  "docs/api-stability.md",
  "docs/competitive-matrix.json",
  "docs/competitive-matrix.md",
  "scripts/check-release.sh",
  ".github/workflows/ci.yml",
  "moui_sun_renderer/vulkan/capabilities.mbt",
  "moui_sun_renderer/metal/capabilities.mbt",
];

function copyFile(root, relativePath) {
  const target = join(root, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(join(repoRoot, relativePath), target, { recursive: true });
}

function createFixture() {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-readiness-"));
  for (const relativePath of FIXTURE_FILES) {
    copyFile(root, relativePath);
  }
  const scorecard = JSON.parse(
    readFileSync(join(repoRoot, "checks/maturity-scorecard.json"), "utf8"),
  );
  for (const dimension of Object.values(scorecard.dimensions)) {
    for (const evidencePath of dimension.evidence) {
      copyFile(root, evidencePath);
    }
  }
  chmodSync(join(root, "scripts/check-release.sh"), 0o755);
  return root;
}

function withFixture(callback) {
  const root = createFixture();
  try {
    callback(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function rewriteFixtureFile(root, relativePath, rewrite) {
  const path = join(root, relativePath);
  writeFileSync(path, rewrite(readFileSync(path, "utf8")));
}

test("the checked-in release readiness layer passes", () => {
  const result = validateReadiness();
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.moduleVersions, ["0.12.2", "0.12.2"]);
  assert.equal(result.baselineVersion, "0.12.1");
  assert.equal(result.releasedVersion, "0.12.2");
  assert.equal(result.releaseState, "released");
  assert.equal(result.scorecard.release.status, "released");
  assert.equal(result.scorecard.release.currentVersion, "0.12.2");
  assert.equal(result.scorecard.release.releasedVersion, "0.12.2");
  assert.equal(result.scorecard.release.releasedBaseline, "0.12.1");
  assert.equal(result.scorecard.release.publicationClaimed, true);
  assert.equal(result.scorecard.release.tag, "0.12.2");
  assert.equal(
    result.scorecard.release.tagCommit,
    "dd47a89af14a6ac5123a4709083880d0277a4650",
  );
  assert.equal(
    result.scorecard.release.releaseUrl,
    "https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2",
  );
  assert.equal(result.scorecard.release.publishedAt, "2026-12-31T10:13:41Z");
  assert.equal(result.scorecard.release.registryVerifiedAt, "2026-12-31");
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(result.scorecard.dimensions).map(([key, value]) => [
        key,
        value.status,
      ]),
    ),
    {
      desktop: "supported",
      mobile: "partial",
      web: "partial",
      gpu: "partial",
      text: "partial",
      accessibility: "partial",
      inputImage: "partial",
      performance: "partial",
      stability: "partial",
      release: "released",
    },
  );
});

test("the changelog accepts the released 0.12.2 over a 0.12.1 baseline", () => {
  const text = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");
  const result = validateChangelogText(text, ["0.12.2", "0.12.2"]);
  assert.deepEqual(result.errors, []);
  assert.equal(result.baselineVersion, "0.12.1");
  assert.equal(result.candidateVersion, null);
  assert.equal(result.releasedVersion, "0.12.2");
  assert.equal(result.state, "released");
});

test("the changelog starts with released 0.12.2, then released 0.12.1 and 0.11.0 baselines", () => {
  const parsed = parseChangelog(readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8"));
  assert.equal(parsed.sections[0].title, "0.12.2");
  assert.equal(parsed.versioned[0].version, "0.12.2");
  assert.equal(parsed.versioned[1].version, "0.12.1");
  assert.equal(parsed.versioned[2].version, "0.12.0");
  assert.equal(parsed.versioned[3].version, "0.11.0");
  assert.equal(parsed.unreleased, null);
  assert.ok(
    parsed.versioned[0].body.includes(
      "dd47a89af14a6ac5123a4709083880d0277a4650",
    ),
  );
  assert.ok(
    parsed.versioned[0].body.includes(
      "https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2",
    ),
  );
  assert.ok(parsed.versioned[0].body.includes("52941214890"));
  assert.doesNotMatch(
    parsed.versioned[0].body,
    /\bunpublished\b|\buntagged\b|\bnot yet resolved\b|\bremain pending\b/i,
  );
});

test("changelog version consistency rejects a module mismatch", () => {
  const text = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");
  const result = validateChangelogText(text, ["0.12.2", "0.13.0"]);
  assert.match(
    result.errors.join("\n"),
    /moui_sun and moui_sun_renderer module versions must match/,
  );
});

test("readiness rejects mismatched public module versions", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "moui_sun_renderer/moon.mod", text =>
      text
        .replace('version = "0.12.2"', 'version = "0.13.0"')
        .replace('"wzzc-dev/moui_sun@0.12.2"', '"wzzc-dev/moui_sun@0.13.0"'),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /wzzc-dev\/moui_sun_renderer version is 0\.13\.0, expected 0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /moui_sun and moui_sun_renderer must remain on the same version/,
    );
    assert.match(
      result.errors.join("\n"),
      /moui_sun and moui_sun_renderer module versions must match/,
    );
  }));

test("readiness rejects a stale renderer core pin", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "moui_sun_renderer/moon.mod", text =>
      text.replace('"wzzc-dev/moui_sun@0.12.2"', '"wzzc-dev/moui_sun@0.11.0"'),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /moui_sun_renderer must pin exactly wzzc-dev\/moui_sun@0\.12\.2/,
    );
  }));

test("readiness rejects a manifest MoUI pin drift", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "moui_sun_renderer/moon.mod", text =>
      text.replace('"wzzc-dev/moui@0.11.3"', '"wzzc-dev/moui@0.11.1"'),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /moui_sun_renderer\/moon\.mod pins wzzc-dev\/moui@0\.11\.1, expected 0\.11\.3/,
    );
    assert.match(
      result.errors.join("\n"),
      /moui_sun_renderer must pin exactly wzzc-dev\/moui@0\.11\.3/,
    );
  }));

test("the changelog accepts only released 0.12.2 over a 0.12.1 baseline", () => {
  const text = [
    "# Changelog",
    "",
    "## 0.12.2",
    "",
    "`0.12.2` was released and published to Mooncakes in the owner-approved order `wzzc-dev/moui_sun` -> `wzzc-dev/moui_sun_renderer`. Owner approval for `0.12.2` was recorded on 2026-12-31, and both public modules and the renderer/core pin pair are `0.12.2` over the released `0.12.1` baseline. The MoUI pin remains unchanged at the already-published registry release `wzzc-dev/moui@0.11.3`.",
    "",
    "The annotated tag `0.12.2` points to commit `dd47a89af14a6ac5123a4709083880d0277a4650`. GitHub release `MoUI-Sun 0.12.2` is live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2` (non-draft, non-prerelease, Latest), published `2026-12-31T10:13:41Z`. Registry verification on 2026-12-31 via `moon search` reports `wzzc-dev/moui_sun@0.12.2` and `wzzc-dev/moui_sun_renderer@0.12.2`. A clean temporary consumer resolved both exact modules with no local path override and passed `moon check --target native`. Main CI run `52941214890` passed all six jobs.",
    "",
    "### Added",
    "- Released feature.",
    "### Changed",
    "- Released change.",
    "### Fixed",
    "- Released fix.",
    "### Evidence",
    "- Released evidence.",
    "",
    "## 0.12.1 baseline",
    "",
    "The repository tag `0.12.1` points to commit `ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc`.",
    "",
    "## 0.11.0 baseline",
    "",
    "The repository tag `0.11.0` points to commit `580cd26`.",
  ].join("\n");
  const result = validateChangelogText(text, ["0.12.2", "0.12.2"]);
  assert.deepEqual(result.errors, []);
  assert.equal(result.baselineVersion, "0.12.1");
  assert.equal(result.releasedVersion, "0.12.2");
  assert.equal(result.state, "released");
});

test("the changelog rejects a different released version than 0.12.2", () => {
  const text = [
    "# Changelog",
    "",
    "## 0.13.0",
    "",
    "`0.13.0` was released and published to Mooncakes.",
    "",
    "### Added",
    "- Released feature.",
    "### Changed",
    "- Released change.",
    "### Fixed",
    "- Released fix.",
    "### Evidence",
    "- Released evidence.",
    "",
    "## 0.12.1 baseline",
    "",
    "The repository tag `0.12.1` points to commit `ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc`.",
    "",
    "## 0.11.0 baseline",
    "",
    "The repository tag `0.11.0` points to commit `580cd26`.",
  ].join("\n");
  const result = validateChangelogText(text, ["0.13.0", "0.13.0"]);
  assert.match(
    result.errors.join("\n"),
    /CHANGELOG\.md must start with the released 0\.12\.2 section/,
  );
});

test("changelog rejects duplicate released 0.12.2 sections and stale unpublished claims", () =>
  withFixture(root => {
    const path = join(root, "CHANGELOG.md");
    const text = readFileSync(path, "utf8");
    writeFileSync(
      path,
      `${text}\n## 0.12.2\n\nInvented release.\n0.12.2 remains unpublished, untagged, and not yet resolved from Mooncakes.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /must not claim version 0\.12\.2 as released after 0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md must not retain stale claims that 0\.12\.2 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("changelog rejects a retained Unreleased section after release", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      `## Unreleased\n\nUnpublished candidate notes.\n\n${text}`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md must not retain an Unreleased section; 0\.12\.2 is released/,
    );
  }));

test("changelog rejects a fabricated tag commit on the released 0.12.2 section", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text.replaceAll(
        "dd47a89af14a6ac5123a4709083880d0277a4650",
        "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
      ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md released 0\.12\.2 section lacks verified tag\/commit\/release\/registry\/CI evidence/,
    );
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md records tag 0\.12\.2 at unverified commit deadbeefdeadbeefdeadbeefdeadbeefdeadbeef; expected dd47a89af14a6ac5123a4709083880d0277a4650/,
    );
  }));

test("changelog rejects the previous 0.11.0 baseline without tag and commit evidence", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text.replace(
        /The repository tag `0\.11\.0` points to commit `580cd26`[\s\S]*?baseline for the external Sun lab\./,
        "This baseline has no tag or commit record.",
      ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md baseline 0\.11\.0 lacks tag\/commit released evidence/,
    );
  }));

test("changelog rejects a fabricated 0.11.0 baseline commit", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text.replace(
        "The repository tag `0.11.0` points to commit `580cd26`",
        "The repository tag `0.11.0` points to commit `deadbeef`",
      ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md baseline 0\.11\.0 lacks tag\/commit released evidence/,
    );
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md records tag 0\.11\.0 at unverified commit deadbeef; expected 580cd261b5ac51b762422796b67086955023ce72/,
    );
  }));

test("changelog rejects a fabricated future released section", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      `${text}\n## 0.13.0 baseline\n\nThe repository tag \`0.13.0\` points to commit \`deadbeef\`.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /must not claim version 0\.13\.0 as released after 0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /claims a future version as released without verified evidence/,
    );
  }));

test("release docs require released state in each policy document and reject stale unpublished claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      text
        .replace(
          "**Current status:** `0.12.2` was released and published to Mooncakes",
          "**Current status:** current lab release.",
        )
        .replace(
          /`0\.12\.2` was released and published/g,
          "0.12.2 moved through Mooncakes",
        )
        .concat(
          "\n\n`0.12.2` remains unpublished, untagged, and not yet resolved from Mooncakes.\n",
        ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must state that 0\.12\.2 was released and published/,
    );
    assert.match(
      result.errors.join("\n"),
      /release docs must not retain stale claims that 0\.12\.2 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("release docs reject stale '0.12.2 remains unreleased' claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n0.12.2 remains unreleased.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs must not retain stale claims that 0\.12\.2 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("release docs reject stale '0.12.2 publication remains pending' claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n0.12.2 publication remains pending.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs must not retain stale claims that 0\.12\.2 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("release docs reject stale '0.12.2 is not published' claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n0.12.2 is not published.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs must not retain stale claims that 0\.12\.2 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("release docs reject reverse-order 0.12.2 tag commit claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\nThe 0.12.2 tag points at commit deadbeef.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs records tag 0\.12\.2 at unverified commit deadbeef; expected dd47a89af14a6ac5123a4709083880d0277a4650/,
    );
  }));

test("release docs reject released-only 0.12.2 state claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      text.replaceAll("released and published", "released"),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must state that 0\.12\.1 was released and published/,
    );
  }));

test("release docs reject published-only 0.12.2 state claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      text
        .replace(
          "**Current status:** `0.12.2` is released.",
          "**Current status:** `0.12.2` is published.",
        )
        .replaceAll("released and published", "published"),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must state that 0\.12\.1 was released and published/,
    );
  }));

test("api stability docs require both released and published 0.12.2 claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/api-stability.md", text =>
      text.replace("was released and published", "was published"),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /api stability docs must state that 0\.12\.2 was released and published/,
    );
  }));

test("the scorecard release reason requires both released and published 0.12.2 claims", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.release.reason = scorecard.release.reason.replace(
      "0.12.2 was released and published",
      "0.12.2 was released",
    );
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard release reason must state that 0\.12\.2 was released and published/,
    );
  }));

test("release docs reject invented 0.12.2 tag commit, timestamp, registry date, and release URL claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n\`0.12.2\` is released and published. The annotated tag \`0.12.2\` points to commit \`deadbeef\`, GitHub release published \`2026-12-23T00:00:00Z\`, registry verification 2026-12-23 via \`moon search\`, and \`https://github.com/moui-mbt/moui_sun/releases/tag/0.13.0\`.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs records unverified Sun release URL .*\/releases\/tag\/0\.13\.0; expected .*\/releases\/tag\/0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /release docs records tag 0\.12\.2 at unverified commit deadbeef; expected dd47a89af14a6ac5123a4709083880d0277a4650/,
    );
    assert.match(
      result.errors.join("\n"),
      /release docs records unverified GitHub release publication timestamp 2026-12-23T00:00:00Z; expected 2026-12-31T10:13:41Z or 2026-12-30T16:08:54Z/,
    );
    assert.match(
      result.errors.join("\n"),
      /release docs records registry verification date 2026-12-23; expected 2026-12-31 or 2026-12-30/,
    );
  }));

test("release docs require recorded owner approval on 2026-12-30 for the previous release", () =>
  withFixture(root => {
    for (const relativePath of [
      "docs/releases/README.md",
      "docs/releases/0.12.2-checklist.md",
      "docs/releases/0.12.2-checklist.md",
    ]) {
      rewriteFixtureFile(root, relativePath, text =>
        text.replace(
          /owner approval for `0\.12\.1` was\s*\n?recorded on 2026-12-30/gi,
          "owner approval was noted",
        ),
      );
    }
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text.replace(
        /owner approval for\s*\n?`0\.12\.1` was\s*\n?recorded on 2026-12-30/gi,
        "owner approval was noted",
      ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must record owner approval for 0\.12\.1 on 2026-12-30/,
    );
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/0\.12\.2-checklist\.md must record owner approval for 0\.12\.1 on 2026-12-30/,
    );
  }));

test("readiness requires the exact root workspace members", () =>
  withFixture(root => {
    writeFileSync(
      join(root, "moon.work"),
      'members = [\n  "./moui_sun",\n  "./moui_sun_renderer",\n  "./tests",\n  "./tools",\n  "./extra",\n]\n',
    );
    const result = validateReadiness(root);
    assert.match(result.errors.join("\n"), /moon\.work must contain exactly/);
  }));

test("readiness rejects a non-exact MoUI base dependency", () =>
  withFixture(root => {
    const path = join(root, "checks/release-modules.json");
    const catalog = JSON.parse(readFileSync(path, "utf8"));
    catalog.baseDependency.version = "0.11.1";
    writeFileSync(path, `${JSON.stringify(catalog, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(result.errors.join("\n"), /baseDependency must be exactly 0\.11\.3/);
  }));

test("readiness requires every release and API policy document", () =>
  withFixture(root => {
    unlinkSync(join(root, "docs/api-stability.md"));
    const result = validateReadiness(root);
    assert.match(result.errors.join("\n"), /docs\/api-stability\.md is missing/);
  }));

test("the scorecard cannot promote partial accessibility to supported", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.dimensions.accessibility.status = "supported";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scorecard accessibility must be partial/,
    );
  }));

test("the scorecard evidence must exist in the repository", () =>
  withFixture(root => {
    unlinkSync(join(root, "docs/wasm-route.md"));
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /evidence path does not exist: docs\/wasm-route\.md/,
    );
  }));

test("readiness rejects Skia in a production manifest", () =>
  withFixture(root => {
    const path = join(root, "moui_sun_renderer/moon.mod");
    writeFileSync(
      path,
      `${readFileSync(path, "utf8")}\nimport {\n  "wzzc-dev/moui_skia@0.11.3",\n}\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /production manifest reaches a forbidden Skia module/,
    );
  }));

test("the next release recommendation is the next minor", () => {
  assert.equal(nextMinor("0.11.0"), "0.12.0");
  assert.equal(nextMinor("1.4.9"), "1.5.0");
  assert.equal(nextMinor("not-a-version"), null);
});

test("the scorecard cannot promote performance without paired competitor measurements", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.dimensions.performance.status = "supported";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scorecard performance must remain partial or unknown/,
    );
  }));

test("the scorecard cannot promote stability from bounded smoke evidence", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.dimensions.stability.status = "partial";
    scorecard.dimensions.stability.evidence =
      scorecard.dimensions.stability.evidence.filter(
        evidencePath => !evidencePath.startsWith("tools/soak/evidence/"),
      );
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scorecard stability must remain "unknown" unless a validated bounded-soak real-process report/,
    );
  }));

test("the scorecard rejects a failed bounded-soak report for partial stability", () =>
  withFixture(root => {
    const reportPath = join(
      root,
      "tools/soak/evidence/2026-12-30-bounded-soak/report.json",
    );
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    report.status = "failed";
    report.summary.outcome = "failed";
    report.summary.claims = [];
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scorecard stability must remain "unknown"/,
    );
  }));

test("the scorecard rejects a short bounded-soak window for partial stability", () =>
  withFixture(root => {
    const reportPath = join(
      root,
      "tools/soak/evidence/2026-12-30-bounded-soak/report.json",
    );
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    report.metadata.observationWindow.requestedDurationSeconds = 899;
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scorecard stability must remain "unknown"/,
    );
  }));

test("partial stability scope must state bounded duration and that 72h remains unknown", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.dimensions.stability.scope =
      scorecard.dimensions.stability.scope.replace(
        /72[-\s]?h(?:our)?/gi,
        "long-run",
      );
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scope must state bounded real-process duration and that 72h remains unknown/,
    );
  }));

test("the scorecard release dimension must match the released status", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.dimensions.release.status = "unreleased";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scorecard release dimension must match release\.status released/,
    );
  }));

test("the scorecard rejects fabricated release metadata and stale unpublished claims", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.release.status = "published";
    scorecard.release.publicationClaimed = false;
    scorecard.release.tagCommit = "deadbeef";
    scorecard.release.releaseUrl =
      "https://github.com/moui-mbt/moui_sun/releases/tag/0.13.0";
    scorecard.release.publishedAt = "2026-12-23T00:00:00Z";
    scorecard.release.registryVerifiedAt = "2026-12-23";
    scorecard.release.reason =
      "0.12.2 remains unpublished, untagged, and not yet resolved from Mooncakes.";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard release status must be released/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard release publicationClaimed must be true/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard tagCommit deadbeef does not match verified commit dd47a89af14a6ac5123a4709083880d0277a4650/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard releaseUrl .*\/releases\/tag\/0\.13\.0 does not match verified URL .*\/releases\/tag\/0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard publishedAt 2026-12-23T00:00:00Z does not match verified publication timestamp 2026-12-31T10:13:41Z/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard registryVerifiedAt 2026-12-23 does not match verified registry date 2026-12-31/,
    );
    assert.match(
      result.errors.join("\n"),
      /scorecard release dimension must match release\.status published/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard release metadata must not retain stale unpublished, unreleased, or pending claims/,
    );
  }));

test("the scorecard keeps released 0.12.2 and released baseline 0.12.1 distinct", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.release.currentVersion = "0.11.0";
    scorecard.release.releasedVersion = "0.11.0";
    scorecard.release.releasedBaseline = "0.11.0";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard currentVersion 0\.11\.0 does not match module version 0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard releasedVersion 0\.11\.0 does not match changelog released version 0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard releasedBaseline 0\.11\.0 does not match changelog released baseline 0\.12\.1/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard currentVersion 0\.11\.0 must be the released 0\.12\.2/,
    );
  }));

test("readiness requires the 0.12.2 release checklist", () =>
  withFixture(root => {
    unlinkSync(join(root, "docs/releases/0.12.2-checklist.md"));
    const result = validateReadiness(root);
    assert.match(result.errors.join("\n"), /docs\/releases\/0\.12\.2-checklist\.md is missing/);
  }));

test("readiness rejects stale claims that released 0.12.2 is unpublished", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n0.12.2 remains unpublished, untagged, and not yet resolved from Mooncakes.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs must not retain stale claims that 0\.12\.2 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("readiness requires owner approval on 2026-12-31 in release docs", () =>
  withFixture(root => {
    for (const relativePath of [
      "docs/releases/README.md",
      "docs/releases/0.12.2-checklist.md",
    ]) {
      rewriteFixtureFile(root, relativePath, text =>
        text.replace(
          /owner approval for `0\.12\.2` was recorded on\s*\n?\s*2026-12-31/gi,
          "owner approval was noted",
        ),
      );
    }
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must record owner approval on 2026-12-31/,
    );
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/0\.12\.2-checklist\.md must record owner approval on 2026-12-31/,
    );
  }));

test("release gates and CI reject forbidden publish commands", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "scripts/check-release.sh", text =>
      `${text}\n# moon publish\n# mooncake\n# git tag\n# gh release\n`,
    );
    rewriteFixtureFile(root, ".github/workflows/ci.yml", text =>
      `${text}\n# moon publish during CI is forbidden\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scripts\/check-release\.sh must not call moon publish, mooncake, git tag, or gh release/,
    );
    assert.match(
      result.errors.join("\n"),
      /CI must not call moon publish, mooncake, git tag, or gh release/,
    );
  }));

test("the scorecard cannot promote partial inputImage to supported", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.dimensions.inputImage.status = "supported";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scorecard inputImage must be partial/,
    );
  }));

test("readiness pairs each bounded-soak run log with its own report", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    const cpuEvidence = "tools/soak/evidence/2026-12-30-bounded-soak";
    const gpuEvidence =
      "tools/soak/evidence/2027-01-01-bounded-gpu-offscreen-soak";
    scorecard.dimensions.stability.evidence = [
      `${cpuEvidence}/report.json`,
      `${cpuEvidence}/config.json`,
      `${cpuEvidence}/run.log`,
      `${gpuEvidence}/report.json`,
      `${gpuEvidence}/config.json`,
      `${gpuEvidence}/run.log`,
    ];
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.deepEqual(result.errors, []);
  }));
