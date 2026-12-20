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
  assert.deepEqual(result.moduleVersions, ["0.12.0", "0.12.0"]);
  assert.equal(result.baselineVersion, "0.11.0");
  assert.equal(result.candidateVersion, "0.12.0");
  assert.equal(result.scorecard.release.status, "unreleased");
  assert.equal(result.scorecard.release.currentVersion, "0.12.0");
  assert.equal(result.scorecard.release.candidateVersion, "0.12.0");
  assert.equal(result.scorecard.release.releasedBaseline, "0.11.0");
  assert.equal(result.scorecard.release.publicationClaimed, false);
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
      release: "unreleased",
    },
  );
});

test("the changelog accepts the explicit 0.11.0 -> 0.12.0 candidate state", () => {
  const text = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");
  const result = validateChangelogText(text, ["0.12.0", "0.12.0"]);
  assert.deepEqual(result.errors, []);
  assert.equal(result.baselineVersion, "0.11.0");
  assert.equal(result.candidateVersion, "0.12.0");
});

test("the changelog starts with Unreleased for 0.12.0 and keeps a 0.11.0 baseline", () => {
  const parsed = parseChangelog(readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8"));
  assert.equal(parsed.sections[0].title, "Unreleased");
  assert.equal(parsed.versioned[0].version, "0.11.0");
  assert.match(parsed.unreleased.body, /\b0\.12\.0\b/);
  assert.doesNotMatch(
    parsed.unreleased.body,
    /\b0\.12\.0 (?:is|has been|was) (?:released|published|tagged)\b/i,
  );
});

test("changelog version consistency rejects a module mismatch", () => {
  const text = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");
  const result = validateChangelogText(text, ["0.12.0", "0.13.0"]);
  assert.match(
    result.errors.join("\n"),
    /moui_sun and moui_sun_renderer module versions must match/,
  );
});

test("readiness rejects mismatched public module versions", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "moui_sun_renderer/moon.mod", text =>
      text
        .replace('version = "0.12.0"', 'version = "0.13.0"')
        .replace('"wzzc-dev/moui_sun@0.12.0"', '"wzzc-dev/moui_sun@0.13.0"'),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /wzzc-dev\/moui_sun_renderer version is 0\.13\.0, expected 0\.12\.0/,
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
      text.replace('"wzzc-dev/moui_sun@0.12.0"', '"wzzc-dev/moui_sun@0.11.0"'),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /moui_sun_renderer must pin exactly wzzc-dev\/moui_sun@0\.12\.0/,
    );
  }));

test("readiness rejects a manifest MoUI pin drift", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "moui_sun_renderer/moon.mod", text =>
      text.replace('"wzzc-dev/moui@0.11.2"', '"wzzc-dev/moui@0.11.1"'),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /moui_sun_renderer\/moon\.mod pins wzzc-dev\/moui@0\.11\.1, expected 0\.11\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /moui_sun_renderer must pin exactly wzzc-dev\/moui@0\.11\.2/,
    );
  }));

test("the changelog is consistent for a 0.13.0 candidate over a 0.12.0 baseline", () => {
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
    "## 0.12.0 baseline",
    "",
    "The repository tag `0.12.0` points to commit `deadbeef`.",
  ].join("\n");
  const result = validateChangelogText(text, ["0.13.0", "0.13.0"]);
  assert.deepEqual(result.errors, []);
  assert.equal(result.baselineVersion, "0.12.0");
  assert.equal(result.candidateVersion, "0.13.0");
});

test("changelog rejects a released 0.12.0 section", () =>
  withFixture(root => {
    const path = join(root, "CHANGELOG.md");
    const text = readFileSync(path, "utf8");
    writeFileSync(path, `${text}\n## 0.12.0\n\nInvented release.\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /must not claim 0\.12\.0 as a released section/,
    );
  }));

test("changelog rejects an Unreleased claim that 0.12.0 was published", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text.replace(
        "## Unreleased\n",
        "## Unreleased\n\n`0.12.0` has been published to Mooncakes.\n",
      ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /Unreleased section must not claim 0\.12\.0 is released, published, tagged, or resolved/,
    );
  }));

test("changelog rejects a fabricated released 0.12.0 baseline with tag and commit", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text
        .replace("## 0.11.0 baseline", "## 0.12.0 baseline")
        .replace(
          /The repository tag `0\.11\.0` points to commit `580cd26`/,
          "The repository tag `0.12.0` points to commit `deadbeef`",
        ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /module version 0\.12\.0 matches the released baseline/,
    );
    assert.match(
      result.errors.join("\n"),
      /must not claim 0\.12\.0 as a released section/,
    );
  }));

test("changelog rejects a released baseline without tag and commit evidence", () =>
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
      /latest released baseline 0\.11\.0 lacks tag\/commit released evidence/,
    );
  }));

test("changelog rejects a future released section", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      `${text}\n## 0.13.0 baseline\n\nThe repository tag \`0.13.0\` points to commit \`deadbeef\`.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /must not claim future version 0\.13\.0 as released before publication/,
    );
  }));

test("release docs require explicit pre-publish candidate state in each pre-publish doc", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      text
        .replace(
          /unpublished, untagged, and not yet resolved\s+from Mooncakes/g,
          "pending release state",
        )
        .replace(
          /unpublished, untagged,\s+not yet resolved from Mooncakes/g,
          "pending release state",
        ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must state that 0\.12\.0 remains unpublished, untagged, and not yet resolved from Mooncakes/,
    );
  }));

test("release docs reject an invented 0.12.0 publication claim", () =>
  withFixture(root => {
    rewriteFixtureFile(root, "docs/releases/README.md", text =>
      `${text}\n\n0.12.0 is published on Mooncakes.\n`,
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /release docs must not claim that 0\.12\.0 is released, published, tagged, or resolved from Mooncakes/,
    );
  }));

test("release docs require recorded owner approval on 2026-12-20", () =>
  withFixture(root => {
    for (const relativePath of [
      "docs/releases/README.md",
      "docs/releases/0.12.0-checklist.md",
    ]) {
      rewriteFixtureFile(root, relativePath, text =>
        text.replace(
          "Owner approval for `0.12.0` was\nrecorded on 2026-12-20",
          "Owner approval was noted",
        ).replace(
          "Owner approval for `0.12.0` was recorded on 2026-12-20",
          "Owner approval was noted",
        ),
      );
    }
    rewriteFixtureFile(root, "CHANGELOG.md", text =>
      text.replace(
        "Owner\napproval for the `0.12.0` candidate was recorded on 2026-12-20",
        "Owner approval was noted",
      ),
    );
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/README\.md must record owner approval on 2026-12-20/,
    );
    assert.match(
      result.errors.join("\n"),
      /docs\/releases\/0\.12\.0-checklist\.md must record owner approval on 2026-12-20/,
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
    assert.match(result.errors.join("\n"), /baseDependency must be exactly 0\.11\.2/);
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
      `${readFileSync(path, "utf8")}\nimport {\n  "wzzc-dev/moui_skia@0.11.2",\n}\n`,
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

test("the scorecard release dimension must remain unreleased", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.dimensions.release.status = "supported";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /scorecard release dimension must match release\.status unreleased/,
    );
  }));

test("the scorecard cannot claim publication or over-promote the release", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.release.status = "published";
    scorecard.release.publicationClaimed = true;
    scorecard.release.reason =
      "0.12.0 remains unpublished, untagged, and not yet resolved from Mooncakes; 0.12.0 has been published to Mooncakes.";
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
      /maturity scorecard must not equate the candidate module version with registry publication/,
    );
  }));

test("the scorecard keeps candidate 0.12.0 and released baseline 0.11.0 distinct", () =>
  withFixture(root => {
    const path = join(root, "checks/maturity-scorecard.json");
    const scorecard = JSON.parse(readFileSync(path, "utf8"));
    scorecard.release.currentVersion = "0.11.0";
    scorecard.release.candidateVersion = "0.11.0";
    scorecard.release.releasedBaseline = "0.12.0";
    writeFileSync(path, `${JSON.stringify(scorecard, null, 2)}\n`);
    const result = validateReadiness(root);
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard currentVersion 0\.11\.0 does not match module version 0\.12\.0/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard candidateVersion 0\.11\.0 does not match module version 0\.12\.0/,
    );
    assert.match(
      result.errors.join("\n"),
      /maturity scorecard releasedBaseline 0\.12\.0 does not match changelog released baseline 0\.11\.0/,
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
