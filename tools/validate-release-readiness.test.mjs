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

test("the checked-in release readiness layer passes", () => {
  const result = validateReadiness();
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.moduleVersions, ["0.11.0", "0.11.0"]);
  assert.equal(result.baselineVersion, "0.11.0");
  assert.equal(result.nextVersion, "0.12.0");
  assert.equal(result.scorecard.release.status, "unreleased");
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

test("the changelog starts with Unreleased and keeps a 0.11.0 baseline", () => {
  const parsed = parseChangelog(readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8"));
  assert.equal(parsed.sections[0].title, "Unreleased");
  assert.equal(parsed.versioned[0].version, "0.11.0");
  assert.ok(parsed.unreleased.body.includes("No Sun release"));
});

test("changelog version consistency rejects a module mismatch", () => {
  const text = readFileSync(join(repoRoot, "CHANGELOG.md"), "utf8");
  const result = validateChangelogText(text, ["0.12.0"]);
  assert.match(result.errors.join("\n"), /does not match module version 0\.12\.0/);
});

test("changelog rejects an unreleased 0.12.0 section", () =>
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
