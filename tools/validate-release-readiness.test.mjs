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
  assert.equal(result.candidateVersion, "0.12.2");
  assert.equal(result.baselineVersion, "0.12.1");
  assert.equal(result.releasedVersion, null);
  assert.equal(result.releaseState, "candidate");
  assert.equal(result.scorecard.release.status, "unreleased");
  assert.equal(result.scorecard.release.currentVersion, "0.12.2");
  assert.equal(result.scorecard.release.candidateVersion, "0.12.2");
  assert.equal(result.scorecard.release.releasedVersion, "0.12.1");
  assert.equal(result.scorecard.release.releasedBaseline, "0.12.0");
  assert.equal(result.scorecard.release.publicationClaimed, false);
  assert.equal(result.scorecard.release.candidateStatus, "unreleased");
  assert.equal(result.scorecard.release.candidateTag, null);
  assert.equal(result.scorecard.release.candidateTagCommit, null);
  assert.equal(result.scorecard.release.candidateReleaseUrl, null);
  assert.equal(result.scorecard.release.candidatePublishedAt, null);
  assert.equal(result.scorecard.release.candidateRegistryVerifiedAt, null);
  assert.equal(result.scorecard.release.candidateOwnerApproval, "2026-12-31");
  assert.equal(result.scorecard.release.tag, "0.12.1");
  assert.equal(
    result.scorecard.release.tagCommit,
    "ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc",
  );
  assert.equal(
    result.scorecard.release.releaseUrl,
    "https://github.com/moui-mbt/moui_sun/releases/tag/0.12.1",
  );
  assert.equal(result.scorecard.release.publishedAt, "2026-12-30T16:08:54Z");
  assert.equal(result.scorecard.release.registryVerifiedAt, "2026-12-30");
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
      release: "unreleased",
    },
  );
});

test("the changelog accepts the unreleased 0.12.2 candidate over a 0.12.1 baseline", () => {
  const text = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");
  const result = validateChangelogText(text, ["0.12.2", "0.12.2"]);
  assert.deepEqual(result.errors, []);
  assert.equal(result.baselineVersion, "0.12.1");
  assert.equal(result.candidateVersion, "0.12.2");
  assert.equal(result.releasedVersion, null);
  assert.equal(result.state, "candidate");
});

test("the changelog keeps Unreleased first, then released 0.12.1 and 0.12.0 baselines", () => {
  const parsed = parseChangelog(readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8"));
  assert.equal(parsed.sections[0].title, "Unreleased");
  assert.equal(parsed.versioned[0].version, "0.12.1");
  assert.equal(parsed.versioned[1].version, "0.12.0");
  assert.ok(parsed.unreleased);
  assert.ok(parsed.unreleased.body.includes("0.12.2"));
  assert.ok(
    parsed.unreleased.body
      .replace(/\s+/g, " ")
      .includes(
        "remains unpublished, untagged, and not yet resolved from Mooncakes",
      ),
  );
  assert.ok(
    parsed.versioned[0].body.includes(
      "ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc",
    ),
  );
  assert.ok(
    parsed.versioned[0].body.includes(
      "https://github.com/moui-mbt/moui_sun/releases/tag/0.12.1",
    ),
  );
  assert.ok(parsed.versioned[0].body.includes("52784317960"));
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

test("the changelog accepts only the 0.12.2 candidate over a 0.12.1 baseline", () => {
  const text = [
    "# Changelog",
    "",
    "## Unreleased",
    "",
    "Unpublished candidate `0.12.2` with no release, tag, or registry claim.",
    "",
    "### Added",
    "- Candidate feature.",
    "### Changed",
    "- Candidate change.",
    "### Fixed",
    "- Candidate fix.",
    "### Evidence",
    "- Candidate evidence.",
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
  assert.equal(result.candidateVersion, "0.12.2");
});

test("the changelog rejects a different candidate version than 0.12.2", () => {
  const text = [
    "# Changelog",
    "",
    "## Unreleased",
    "",
    "Unpublished candidate `0.13.0` with no release, tag, or registry claim.",
    "",
    "### Added",
    "- Candidate feature.",
    "### Changed",
    "- Candidate change.",
    "### Fixed",
    "- Candidate fix.",
    "### Evidence",
    "- Candidate evidence.",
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
    /module version 0\.13\.0 must be the unreleased candidate 0\.12\.2/,
  );
});

test("changelog rejects duplicate released 0.12.1 sections and stale unpublished claims", () =>
  withFixture(root => {
    const path = join(root, "CHANGELOG.md");
    const text = readFileSync(path, "utf8");
    writeFileSync(
      path,
      `${text}\n## 0.12.1\n\nInvented release.\n0.12.1 remains unpublished, untagged, and not yet resolved from Mooncakes.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /released sections must be strictly decreasing/,
    );
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md must not retain stale claims that 0\.12\.1 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("changelog rejects an Unreleased section that claims candidate 0.12.2 was published", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text.replace(
        "### Evidence",
        "`0.12.2` has been published to Mooncakes.\n\n### Evidence",
      ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /Unreleased section must not claim 0\.12\.2 is released, published, tagged, or resolved/,
    );
  }));

test("changelog rejects a fabricated tag commit on the released 0.12.1 section", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text.replaceAll(
        "ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc",
        "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
      ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md latest released baseline 0\.12\.1 lacks tag\/commit released evidence/,
    );
    assert.match(
      result.errors.join("\n"),
      /CHANGELOG\.md records tag 0\.12\.1 at unverified commit deadbeefdeadbeefdeadbeefdeadbeefdeadbeef; expected ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc/,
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
      /must not claim future version 0\.13\.0 as released before publication/,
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
          "**Current status:** `0.12.1` is released.",
          "**Current status:** current lab release.",
        )
        .replace(
          /`0\.12\.1` was released and published/g,
          "0.12.1 moved through Mooncakes",
        )
        .concat(
          "\n\n`0.12.1` remains unpublished, untagged, and not yet resolved from Mooncakes.\n",
        ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must state that 0\.12\.1 was released and published/,
    );
    assert.match(
      result.errors.join("\n"),
      /release docs must not retain stale claims that 0\.12\.1 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("release docs reject stale '0.12.1 remains unreleased' claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n0.12.1 remains unreleased.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs must not retain stale claims that 0\.12\.1 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("release docs reject stale '0.12.1 publication remains pending' claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n0.12.1 publication remains pending.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs must not retain stale claims that 0\.12\.1 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("release docs reject stale '0.12.1 is not published' claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n0.12.1 is not published.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs must not retain stale claims that 0\.12\.1 is unpublished, unreleased, untagged, or pending/,
    );
  }));

test("release docs reject reverse-order 0.12.1 tag commit claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\nThe 0.12.1 tag points at commit deadbeef.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs records tag 0\.12\.1 at unverified commit deadbeef; expected ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc/,
    );
  }));

test("release docs reject released-only 0.12.1 state claims", () =>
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

test("release docs reject published-only 0.12.1 state claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      text
        .replace(
          "**Current status:** `0.12.1` is released.",
          "**Current status:** `0.12.1` is published.",
        )
        .replaceAll("released and published", "published"),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must state that 0\.12\.1 was released and published/,
    );
  }));

test("api stability docs require both released and published 0.12.1 claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/api-stability.md", text =>
      text.replace("was released and published", "was published"),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /api stability docs must state that 0\.12\.1 was released and published/,
    );
  }));

test("the scorecard release reason requires both released and published 0.12.1 claims", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.release.reason = scorecard.release.reason.replace(
      "0.12.1 was released and published",
      "0.12.1 was released",
    );
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard release reason must state that 0\.12\.1 was released and published/,
    );
  }));

test("release docs reject invented 0.12.1 tag commit, timestamp, registry date, and release URL claims", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n\`0.12.1\` is released and published. The annotated tag \`0.12.1\` points to commit \`deadbeef\`, GitHub release published \`2026-12-23T00:00:00Z\`, registry verification 2026-12-23 via \`moon search\`, and \`https://github.com/moui-mbt/moui_sun/releases/tag/0.13.0\`.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs records unverified Sun release URL .*\/releases\/tag\/0\.13\.0; expected .*\/releases\/tag\/0\.12\.1 or .*\/releases\/tag\/0\.12\.0/,
    );
    assert.match(
      result.errors.join("\n"),
      /release docs records tag 0\.12\.1 at unverified commit deadbeef; expected ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc/,
    );
    assert.match(
      result.errors.join("\n"),
      /release docs records unverified GitHub release publication timestamp 2026-12-23T00:00:00Z; expected 2026-12-30T16:08:54Z or 2026-12-22T02:53:08Z/,
    );
    assert.match(
      result.errors.join("\n"),
      /release docs records registry verification date 2026-12-23; expected 2026-12-30 or 2026-12-22/,
    );
  }));

test("release docs require recorded owner approval on 2026-12-20", () =>
  withFixture(root => {
    for (const relativePath of [
      "docs/releases/README.md",
      "docs/releases/0.12.2-checklist.md",
      "docs/releases/0.12.1-checklist.md",
      "docs/releases/0.12.0-checklist.md",
    ]) {
      rewriteFixtureFile(root, relativePath, text =>
        text.replace(
          /owner approval for `0\.12\.0` was\s*\n?recorded on 2026-12-20/gi,
          "owner approval was noted",
        ),
      );
    }
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text.replace(
        /owner approval for\s*\n?`0\.12\.0` was\s*\n?recorded on 2026-12-20/gi,
        "owner approval was noted",
      ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must record owner approval for 0\.12\.0 on 2026-12-20/,
    );
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/0\.12\.0-checklist\.md must record owner approval for 0\.12\.0 on 2026-12-20/,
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

test("the scorecard release dimension must match the unreleased status", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.dimensions.release.status = "released";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scorecard release dimension must match release\.status unreleased/,
    );
  }));

test("the scorecard rejects fabricated release metadata and stale unpublished claims", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.release.status = "published";
    scorecard.release.publicationClaimed = true;
    scorecard.release.tagCommit = "deadbeef";
    scorecard.release.releaseUrl =
      "https://github.com/moui-mbt/moui_sun/releases/tag/0.13.0";
    scorecard.release.publishedAt = "2026-12-23T00:00:00Z";
    scorecard.release.registryVerifiedAt = "2026-12-23";
    scorecard.release.candidateStatus = "released";
    scorecard.release.candidateTag = "0.12.2";
    scorecard.release.candidateTagCommit = "deadbeef";
    scorecard.release.candidateReleaseUrl =
      "https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2";
    scorecard.release.candidatePublishedAt = "2026-12-31T00:00:00Z";
    scorecard.release.candidateRegistryVerifiedAt = "2026-12-31";
    scorecard.release.candidateOwnerApproval = "2026-12-30";
    scorecard.release.reason =
      "0.12.1 remains unpublished, untagged, and not yet resolved from Mooncakes.";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard release status must remain unreleased/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard must not claim publication/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard tagCommit deadbeef does not match verified commit ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard releaseUrl .*\/releases\/tag\/0\.13\.0 does not match verified URL .*\/releases\/tag\/0\.12\.1/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard publishedAt 2026-12-23T00:00:00Z does not match verified publication timestamp 2026-12-30T16:08:54Z/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard registryVerifiedAt 2026-12-23 does not match verified registry date 2026-12-30/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard candidateStatus released must remain unreleased/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard candidateTag 0\.12\.2 must be null until publication is observed/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard candidatePublishedAt 2026-12-31T00:00:00Z must be null until publication is observed/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard candidateOwnerApproval 2026-12-30 must be 2026-12-31/,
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

test("the scorecard keeps candidate 0.12.2, released 0.12.1, and released baseline 0.12.0 distinct", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.release.currentVersion = "0.11.0";
    scorecard.release.candidateVersion = "0.11.0";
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
      /maturity scorecard candidateVersion 0\.11\.0 does not match module version 0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard releasedVersion 0\.11\.0 does not match changelog released version 0\.12\.1/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard releasedBaseline 0\.11\.0 does not match changelog released baseline 0\.12\.0/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard currentVersion 0\.11\.0 must be the unreleased candidate 0\.12\.2/,
    );
  }));

test("readiness requires the 0.12.2 candidate checklist", () =>
  withFixture(root => {
    unlinkSync(join(root, "docs/releases/0.12.2-checklist.md"));
    const result = validateReadiness(root);
    assert.match(result.errors.join("\n"), /docs\/releases\/0\.12\.2-checklist\.md is missing/);
  }));

test("readiness rejects release docs claiming candidate 0.12.2 is published", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n0.12.2 has been published to Mooncakes.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs must not claim that 0\.12\.2 is released, published, tagged, or resolved from Mooncakes/,
    );
  }));

test("readiness requires candidate owner approval on 2026-12-31 in candidate docs", () =>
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
      /docs\/releases\/README\.md must record owner approval for 0\.12\.2 on 2026-12-31/,
    );
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/0\.12\.2-checklist\.md must record owner approval for 0\.12\.2 on 2026-12-31/,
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
