import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  CANDIDATE_MODULES,
  CANDIDATE_OWNER_APPROVAL,
  CANDIDATE_VERSION,
  CORE_MODULES,
  findForbiddenRuntimeClosure,
  findForbiddenProductionDependencies,
  findMouiRegistryPins,
  findSunCorePins,
  findSkiaWorkspaceMembers,
  HOST_TARGET_IDS,
  MOUI_REGISTRY_VERSION,
  PREVIOUS_RELEASE_MOUI_PIN_VERSION,
  PREVIOUS_RELEASE_OWNER_APPROVAL,
  PREVIOUS_RELEASE_PUBLISHED_AT,
  PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT,
  PREVIOUS_RELEASE_TAG_COMMIT,
  PREVIOUS_RELEASE_URL,
  PREVIOUS_RELEASE_VERSION,
  RELEASE_MOUI_PIN_VERSION,
  parseMoonWorkMembers,
  RELEASE_PUBLISHED_AT,
  RELEASE_REGISTRY_VERIFIED_AT,
  RELEASE_TAG,
  RELEASE_TAG_COMMIT,
  RELEASE_URL,
  RELEASE_VERSION,
  validateCandidateMetadata,
  validatePreviousReleaseMetadata,
  validateHostTargets,
  validateRepo,
} from "./validate-release-closure.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function copyCheckedInRepo() {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-closure-repo-"));
  const skippedDirectories = new Set([
    ".git",
    ".moon",
    ".mooncakes",
    "artifacts",
    "node_modules",
    "target",
  ]);
  cpSync(repoRoot, root, {
    recursive: true,
    filter: source => {
      const relative = source.slice(repoRoot.length);
      return !relative
        .split("/")
        .filter(Boolean)
        .some(part => skippedDirectories.has(part));
    },
  });
  return root;
}

test("the checked-in lab satisfies the release closure", () => {
  const result = validateRepo();
  assert.deepEqual(result.errors, []);
  assert.equal(result.release.baseDependency.version, MOUI_REGISTRY_VERSION);
  assert.equal(result.release.baseDependency.pinnedCommit, undefined);
  assert.equal(result.release.release.version, RELEASE_VERSION);
  assert.equal(result.release.release.status, "released");
  assert.equal(result.release.release.publicationClaimed, true);
  assert.equal(result.release.release.tag, RELEASE_TAG);
  assert.equal(result.release.release.tagCommit, RELEASE_TAG_COMMIT);
  assert.equal(result.release.release.releaseUrl, RELEASE_URL);
  assert.equal(result.release.release.publishedAt, RELEASE_PUBLISHED_AT);
  assert.equal(
    result.release.release.registryVerifiedAt,
    RELEASE_REGISTRY_VERIFIED_AT,
  );
  assert.equal(result.release.release.registryResolution.verified, true);
  assert.equal(result.release.release.registryResolution.command, "moon search");
  assert.equal(
    result.release.release.registryResolution.baseDependency,
    `wzzc-dev/moui@${RELEASE_MOUI_PIN_VERSION}`,
  );
  assert.equal(
    result.release.release.registryResolution.localPathOverride,
    false,
  );
  assert.equal(
    result.release.release.registryResolution.consumerCheck,
    "moon check --target native",
  );
  assert.deepEqual(result.release.release.registryResolution.modules, [
    `wzzc-dev/moui_sun@${RELEASE_VERSION}`,
    `wzzc-dev/moui_sun_renderer@${RELEASE_VERSION}`,
  ]);
  assert.deepEqual(CORE_MODULES, [
    ["wzzc-dev/moui_sun", "0.12.1"],
    ["wzzc-dev/moui_sun_renderer", "0.12.1"],
  ]);
  assert.equal(PREVIOUS_RELEASE_VERSION, "0.12.0");
  assert.equal(PREVIOUS_RELEASE_TAG_COMMIT, "dc3d8e3a5200e1ab96607599363667cf4af9c671");
  assert.equal(PREVIOUS_RELEASE_OWNER_APPROVAL, "2026-12-20");
  assert.equal(PREVIOUS_RELEASE_MOUI_PIN_VERSION, "0.11.2");
  const renderer = readFileSync(
    join(repoRoot, "moui_sun_renderer/moon.mod"),
    "utf8",
  );
  assert.deepEqual(findSunCorePins(renderer), [
    ["wzzc-dev/moui_sun", "0.12.2"],
  ]);
  assert.deepEqual(CANDIDATE_MODULES, [
    ["wzzc-dev/moui_sun", CANDIDATE_VERSION],
    ["wzzc-dev/moui_sun_renderer", CANDIDATE_VERSION],
  ]);
  assert.equal(CANDIDATE_VERSION, "0.12.2");
  assert.equal(CANDIDATE_OWNER_APPROVAL, "2026-12-31");
  assert.deepEqual(
    result.release.modules
      .filter(module => module.publication === "public")
      .map(module => [module.name, module.version]),
    CANDIDATE_MODULES,
  );
  assert.equal(result.release.candidate.version, CANDIDATE_VERSION);
  assert.equal(result.release.candidate.status, "unreleased");
  assert.equal(result.release.candidate.publicationClaimed, false);
  assert.equal(result.release.candidate.ownerApproval, CANDIDATE_OWNER_APPROVAL);
  assert.equal(result.release.candidate.tag, null);
  assert.equal(result.release.candidate.tagCommit, null);
  assert.equal(result.release.candidate.releaseUrl, null);
  assert.equal(result.release.candidate.publishedAt, null);
  assert.equal(result.release.candidate.registryVerifiedAt, null);
  assert.equal(
    result.release.candidate.baseDependency,
    `wzzc-dev/moui@${MOUI_REGISTRY_VERSION}`,
  );
  assert.equal(result.release.previousRelease.version, PREVIOUS_RELEASE_VERSION);
  assert.equal(result.release.previousRelease.status, "released");
  assert.equal(result.release.previousRelease.publicationClaimed, true);
  assert.equal(result.release.previousRelease.tag, PREVIOUS_RELEASE_VERSION);
  assert.equal(result.release.previousRelease.tagCommit, PREVIOUS_RELEASE_TAG_COMMIT);
  assert.equal(result.release.previousRelease.releaseUrl, PREVIOUS_RELEASE_URL);
  assert.equal(result.release.previousRelease.publishedAt, PREVIOUS_RELEASE_PUBLISHED_AT);
  assert.equal(
    result.release.previousRelease.registryVerifiedAt,
    PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT,
  );
  assert.equal(
    result.release.previousRelease.ownerApproval,
    PREVIOUS_RELEASE_OWNER_APPROVAL,
  );
  assert.equal(
    result.release.previousRelease.registryResolution.baseDependency,
    `wzzc-dev/moui@${PREVIOUS_RELEASE_MOUI_PIN_VERSION}`,
  );
  assert.deepEqual(
    result.release.previousRelease.registryResolution.modules,
    [
      `wzzc-dev/moui_sun@${PREVIOUS_RELEASE_VERSION}`,
      `wzzc-dev/moui_sun_renderer@${PREVIOUS_RELEASE_VERSION}`,
    ],
  );
});

test("closure rejects stale core versions and fabricated or stale release claims", () => {
  const root = copyCheckedInRepo();
  try {
    for (const relativePath of [
      "moui_sun/moon.mod",
      "moui_sun_renderer/moon.mod",
    ]) {
      const path = join(root, relativePath);
      writeFileSync(
        path,
        readFileSync(path, "utf8")
          .replace('version = "0.12.2"', 'version = "0.11.0"')
          .replace('"wzzc-dev/moui_sun@0.12.2"', '"wzzc-dev/moui_sun@0.11.0"'),
      );
    }
    const result = validateRepo(root);
    assert.match(
      result.errors.join("\n"),
      /wzzc-dev\/moui_sun version is 0\.11\.0, expected 0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /wzzc-dev\/moui_sun_renderer version is 0\.11\.0, expected 0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /moui_sun_renderer must pin exactly wzzc-dev\/moui_sun@0\.12\.2/,
    );
    assert.match(
      result.errors.join("\n"),
      /release catalog entry wzzc-dev\/moui_sun version 0\.12\.2 does not match moui_sun\/moon\.mod \(0\.11\.0\)/,
    );

    const releasePath = join(root, "checks/release-modules.json");
    const release = JSON.parse(readFileSync(releasePath, "utf8"));
    release.release.status = "unreleased";
    release.release.publicationClaimed = false;
    release.release.tag = "0.11.0";
    release.release.tagCommit = "deadbeef";
    release.release.releaseUrl =
      "https://github.com/moui-mbt/moui_sun/releases/tag/0.13.0";
    release.release.publishedAt = "2026-12-23T00:00:00Z";
    release.release.registryVerifiedAt = "2026-12-23";
    release.release.registryResolution.verified = false;
    release.release.registryResolution.localPathOverride = true;
    writeFileSync(releasePath, `${JSON.stringify(release, null, 2)}\n`);

    const fabricated = validateRepo(root);
    const fabricatedErrors = fabricated.errors.join("\n");
    assert.match(fabricatedErrors, /release\.status is unreleased, expected released/);
    assert.match(fabricatedErrors, /release\.publicationClaimed must be true/);
    assert.match(fabricatedErrors, /release\.tag is 0\.11\.0, expected 0\.12\.1/);
    assert.match(fabricatedErrors, /release\.tagCommit is deadbeef, expected ba116e70/);
    assert.match(
      fabricatedErrors,
      /release\.releaseUrl is .*\/releases\/tag\/0\.13\.0, expected .*\/releases\/tag\/0\.12\.1/,
    );
    assert.match(
      fabricatedErrors,
      /release\.publishedAt is 2026-12-23T00:00:00Z, expected 2026-12-30T16:08:54Z/,
    );
    assert.match(
      fabricatedErrors,
      /release\.registryVerifiedAt is 2026-12-23, expected 2026-12-30/,
    );
    assert.match(fabricatedErrors, /registryResolution\.verified must be true/);
    assert.match(
      fabricatedErrors,
      /registryResolution\.localPathOverride must be false/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("closure rejects a renderer core import without an exact core pin", () => {
  const root = copyCheckedInRepo();
  try {
    const path = join(root, "moui_sun_renderer/moon.mod");
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace(
        '"wzzc-dev/moui_sun@0.12.2"',
        '"wzzc-dev/moui_sun"',
      ),
    );
    const result = validateRepo(root);
    assert.match(
      result.errors.join("\n"),
      /moui_sun_renderer must pin exactly wzzc-dev\/moui_sun@0\.12\.2/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the checked-in host target matrix is honest and route-backed", () => {
  const result = validateHostTargets();
  assert.deepEqual(result.errors, []);
  assert.deepEqual(
    result.targets.map(target => target.id).sort(),
    [...HOST_TARGET_IDS].sort(),
  );
  for (const target of result.targets) {
    if (target.kind === "mobile") {
      if (target.id === "ios") {
        assert.equal(target.status, "supported");
        assert.equal(typeof target.routeArtifact, "string");
        assert.ok(target.routeArtifact.length > 0);
        continue;
      }
      assert.notEqual(target.status, "supported");
      if (target.status === "partial") {
        assert.equal(typeof target.routeArtifact, "string");
        assert.ok(target.routeArtifact.length > 0);
      } else {
        assert.equal(target.routeArtifact, null);
      }
    } else {
      assert.equal(target.status, "supported");
      assert.equal(typeof target.routeArtifact, "string");
    }
  }
});

test("the host target matrix rejects a false mobile supported claim", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-host-targets-"));
  try {
    mkdirSync(join(root, "checks"), { recursive: true });
    const catalog = JSON.parse(
      readFileSync(join(repoRoot, "checks/host-targets.json"), "utf8"),
    );
    const ios = catalog.targets.find(target => target.id === "ios");
    ios.status = "supported";
    ios.routeArtifact = null;
    writeFileSync(
      join(root, "checks/host-targets.json"),
      JSON.stringify(catalog, null, 2),
    );

    const result = validateHostTargets(root);
    assert.match(
      result.errors.join("\n"),
      /mobile host target ios must not claim supported/,
    );
    assert.match(
      result.errors.join("\n"),
      /supported host target ios has no route artifact/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a mobile partial claim must name an existing route artifact", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-host-partial-"));
  try {
    mkdirSync(join(root, "checks"), { recursive: true });
    const catalog = JSON.parse(
      readFileSync(join(repoRoot, "checks/host-targets.json"), "utf8"),
    );
    const ios = catalog.targets.find(target => target.id === "ios");
    ios.status = "partial";
    ios.routeArtifact = null;
    writeFileSync(
      join(root, "checks/host-targets.json"),
      JSON.stringify(catalog, null, 2),
    );

    let result = validateHostTargets(root);
    assert.match(
      result.errors.join("\n"),
      /partial host target ios has no route artifact/,
    );

    ios.routeArtifact = "scripts/ios/build.sh";
    writeFileSync(
      join(root, "checks/host-targets.json"),
      JSON.stringify(catalog, null, 2),
    );
    result = validateHostTargets(root);
    assert.match(
      result.errors.join("\n"),
      /partial host target ios route artifact does not exist/,
    );

    mkdirSync(join(root, "scripts/ios"), { recursive: true });
    writeFileSync(join(root, "scripts/ios/build.sh"), "#!/usr/bin/env bash\n");
    mkdirSync(join(root, "scripts/harmonyos"), { recursive: true });
    writeFileSync(
      join(root, "scripts/harmonyos/build.sh"),
      "#!/usr/bin/env bash\n",
    );
    mkdirSync(join(root, "scripts/android"), { recursive: true });
    writeFileSync(join(root, "scripts/android/build.sh"), "#!/usr/bin/env bash\n");
    mkdirSync(join(root, "moui_sun/softbuffer"), { recursive: true });
    writeFileSync(join(root, "moui_sun/softbuffer/native_renderer.c"), "\n");
    mkdirSync(join(root, "moui_sun_renderer"), { recursive: true });
    writeFileSync(join(root, "moui_sun_renderer/binding_factory.mbt"), "\n");
    result = validateHostTargets(root);
    assert.deepEqual(result.errors, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a route-backed mobile supported claim is accepted", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-host-supported-"));
  try {
    mkdirSync(join(root, "checks"), { recursive: true });
    mkdirSync(join(root, "scripts/ios"), { recursive: true });
    writeFileSync(join(root, "scripts/ios/build.sh"), "#!/usr/bin/env bash\n");
    mkdirSync(join(root, "scripts/harmonyos"), { recursive: true });
    writeFileSync(
      join(root, "scripts/harmonyos/build.sh"),
      "#!/usr/bin/env bash\n",
    );
    mkdirSync(join(root, "scripts/android"), { recursive: true });
    writeFileSync(join(root, "scripts/android/build.sh"), "#!/usr/bin/env bash\n");
    mkdirSync(join(root, "moui_sun/softbuffer"), { recursive: true });
    writeFileSync(join(root, "moui_sun/softbuffer/native_renderer.c"), "\n");
    mkdirSync(join(root, "moui_sun_renderer"), { recursive: true });
    writeFileSync(join(root, "moui_sun_renderer/binding_factory.mbt"), "\n");
    const catalog = JSON.parse(
      readFileSync(join(repoRoot, "checks/host-targets.json"), "utf8"),
    );
    const ios = catalog.targets.find(target => target.id === "ios");
    ios.status = "supported";
    ios.routeArtifact = "scripts/ios/build.sh";
    ios.presentRoute = "moui_sun/host/ios/native/ios_host.mm";
    writeFileSync(
      join(root, "checks/host-targets.json"),
      JSON.stringify(catalog, null, 2),
    );

    const result = validateHostTargets(root);
    assert.deepEqual(result.errors, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the host target matrix rejects a supported target with a missing route", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-host-route-"));
  try {
    mkdirSync(join(root, "checks"), { recursive: true });
    const catalog = JSON.parse(
      readFileSync(join(repoRoot, "checks/host-targets.json"), "utf8"),
    );
    const linux = catalog.targets.find(target => target.id === "linux");
    linux.routeArtifact = "moui_sun_renderer/does-not-exist.mbt";
    writeFileSync(
      join(root, "checks/host-targets.json"),
      JSON.stringify(catalog, null, 2),
    );

    const result = validateHostTargets(root);
    assert.match(
      result.errors.join("\n"),
      /supported host target linux route artifact does not exist/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the checked-in lab has no Skia dependency outside the optional package", () => {
  assert.deepEqual(findForbiddenProductionDependencies(), []);
  assert.deepEqual(findSkiaWorkspaceMembers(), []);
});

test("the closure scan rejects production Skia imports and allows optional packages", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-closure-"));
  try {
    mkdirSync(join(root, "moui_sun_renderer"), { recursive: true });
    writeFileSync(
      join(root, "moui_sun_renderer/moon.mod"),
      'name = "wzzc-dev/moui_sun_renderer"\nimport {\n  "wzzc-dev/moui_skia@0.11.2",\n}\n',
    );
    assert.deepEqual(findForbiddenProductionDependencies(root), [
      "moui_sun_renderer/moon.mod: wzzc-dev/moui_skia",
    ]);

    mkdirSync(join(root, "benchmarks/performance_budget"), { recursive: true });
    writeFileSync(
      join(root, "benchmarks/performance_budget/moon.pkg"),
      'import {\n  "wzzc-dev/moui_skia/native" @skia_native,\n}\n',
    );
    assert.deepEqual(findForbiddenProductionDependencies(root), [
      "moui_sun_renderer/moon.mod: wzzc-dev/moui_skia",
    ]);

    mkdirSync(join(root, "tests/parity/skia_matrix"), { recursive: true });
    writeFileSync(
      join(root, "tests/parity/skia_matrix/moon.mod"),
      'name = "tests/parity/skia_matrix"\nimport {\n  "wzzc-dev/moui_skia@0.11.3",\n  "wzzc-dev/moui_skia_renderer@0.11.3",\n}\n',
    );
    assert.deepEqual(findForbiddenProductionDependencies(root), [
      "moui_sun_renderer/moon.mod: wzzc-dev/moui_skia",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the workspace rejects Skia members by path or module name", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-skia-member-"));
  try {
    mkdirSync(join(root, "moui_skia"), { recursive: true });
    mkdirSync(join(root, "renamed_skia"), { recursive: true });
    writeFileSync(
      join(root, "moon.work"),
      [
        "members = [",
        '  "./moui_skia",',
        '  "./renamed_skia",',
        "]",
      ].join("\n"),
    );
    writeFileSync(
      join(root, "renamed_skia/moon.mod"),
      'name = "wzzc-dev/moui_skia_renderer"\nversion = "0.11.2"\n',
    );

    const violations = findSkiaWorkspaceMembers(root);
    assert.equal(violations.length, 2);
    assert.match(violations[0], /moui_skia: workspace path/);
    assert.match(
      violations[1],
      /renamed_skia\/moon.mod: workspace module name wzzc-dev\/moui_skia_renderer is forbidden/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the runtime closure rejects Skia reached from the MoUI base", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-runtime-closure-"));
  try {
    mkdirSync(join(root, "moui"), { recursive: true });
    writeFileSync(
      join(root, "moon.work"),
      'members = [\n  "./moui",\n]\n',
    );
    writeFileSync(
      join(root, "moui/moon.mod"),
      'name = "wzzc-dev/moui"\nversion = "0.11.2"\n',
    );
    writeFileSync(
      join(root, "moui/moon.pkg"),
      'import {\n  "wzzc-dev/moui_skia/native" @skia_native,\n}\n',
    );

    assert.deepEqual(findForbiddenRuntimeClosure(root), [
      "moui/moon.pkg: wzzc-dev/moui_skia",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("moon.work parsing rejects a missing members array", () => {
  assert.deepEqual(parseMoonWorkMembers("members = []").members, []);
  assert.match(parseMoonWorkMembers("nothing = true").error, /members array/);
});

test("MoUI dependency pins are exact and exclude Sun modules", () => {
  const text = [
    '"wzzc-dev/moui@0.11.3"',
    '"wzzc-dev/moui_skia@0.11.3"',
    '"wzzc-dev/moui_skia_renderer@0.11.3"',
    '"wzzc-dev/moui_sun@0.12.0"',
  ].join("\n");
  assert.deepEqual(findMouiRegistryPins(text), [
    ["wzzc-dev/moui", MOUI_REGISTRY_VERSION],
    ["wzzc-dev/moui_skia", MOUI_REGISTRY_VERSION],
    ["wzzc-dev/moui_skia_renderer", MOUI_REGISTRY_VERSION],
  ]);
  assert.deepEqual(findSunCorePins(text), [
    ["wzzc-dev/moui_sun", "0.12.0"],
  ]);
});

test("absolute workspace members are visible to the validator", () => {
  const text = 'members = [\n  "./moui_sun",\n  "/tmp/MoUI",\n]';
  assert.deepEqual(parseMoonWorkMembers(text).members, ["./moui_sun", "/tmp/MoUI"]);
  assert.ok(parseMoonWorkMembers(text).members.some(member => member.startsWith("/")));
});

test("closure rejects a previous release with fabricated facts", () => {
  const catalog = JSON.parse(
    readFileSync(join(repoRoot, "checks/release-modules.json"), "utf8"),
  );
  assert.deepEqual(validatePreviousReleaseMetadata(catalog), []);

  const claimed = JSON.parse(JSON.stringify(catalog));
  claimed.previousRelease.status = "unreleased";
  claimed.previousRelease.publicationClaimed = false;
  claimed.previousRelease.tag = "0.11.0";
  claimed.previousRelease.tagCommit = "deadbeef";
  claimed.previousRelease.releaseUrl =
    "https://github.com/moui-mbt/moui_sun/releases/tag/0.13.0";
  claimed.previousRelease.publishedAt = "2026-12-23T00:00:00Z";
  claimed.previousRelease.registryVerifiedAt = "2026-12-23";
  claimed.previousRelease.ownerApproval = "2026-12-30";
  claimed.previousRelease.registryResolution.verified = false;
  claimed.previousRelease.registryResolution.baseDependency = "wzzc-dev/moui@0.11.3";
  const errors = validatePreviousReleaseMetadata(claimed).join("\n");
  assert.match(errors, /previousRelease\.status is unreleased, expected released/);
  assert.match(errors, /previousRelease\.publicationClaimed must be true/);
  assert.match(errors, /previousRelease\.tag is 0\.11\.0, expected 0\.12\.0/);
  assert.match(errors, /previousRelease\.tagCommit is deadbeef, expected dc3d8e3a/);
  assert.match(errors, /previousRelease\.releaseUrl is .*\/releases\/tag\/0\.13\.0, expected .*\/releases\/tag\/0\.12\.0/);
  assert.match(errors, /previousRelease\.publishedAt is 2026-12-23T00:00:00Z, expected 2026-12-22T02:53:08Z/);
  assert.match(errors, /previousRelease\.registryVerifiedAt is 2026-12-23, expected 2026-12-22/);
  assert.match(errors, /previousRelease\.ownerApproval is 2026-12-30, expected 2026-12-20/);
  assert.match(errors, /previousRelease\.registryResolution\.verified must be true/);
  assert.match(errors, /previousRelease\.registryResolution\.baseDependency is wzzc-dev\/moui@0\.11\.3, expected wzzc-dev\/moui@0\.11\.2/);

  const missing = JSON.parse(JSON.stringify(catalog));
  delete missing.previousRelease;
  assert.match(
    validatePreviousReleaseMetadata(missing).join("\n"),
    /release catalog is missing previousRelease metadata/,
  );
});

test("closure rejects a candidate claimed as published or with fabricated facts", () => {
  const catalog = JSON.parse(
    readFileSync(join(repoRoot, "checks/release-modules.json"), "utf8"),
  );
  assert.deepEqual(validateCandidateMetadata(catalog), []);

  const claimed = JSON.parse(JSON.stringify(catalog));
  claimed.candidate.status = "released";
  claimed.candidate.publicationClaimed = true;
  claimed.candidate.tag = "0.12.2";
  claimed.candidate.tagCommit = "dc3d8e3a5200e1ab96607599363667cf4af9c671";
  claimed.candidate.releaseUrl =
    "https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2";
  claimed.candidate.publishedAt = "2026-12-31T00:00:00Z";
  claimed.candidate.registryVerifiedAt = "2026-12-31";
  claimed.candidate.ownerApproval = "2026-12-30";
  claimed.candidate.baseDependency = "wzzc-dev/moui@0.11.2";
  const errors = validateCandidateMetadata(claimed).join("\n");
  assert.match(errors, /candidate\.status is released, expected unreleased/);
  assert.match(errors, /candidate\.publicationClaimed must be false/);
  assert.match(errors, /candidate\.tag must be null until actually observed, got 0\.12\.2/);
  assert.match(errors, /candidate\.tagCommit must be null until actually observed/);
  assert.match(errors, /candidate\.releaseUrl must be null until actually observed/);
  assert.match(errors, /candidate\.publishedAt must be null until actually observed/);
  assert.match(errors, /candidate\.registryVerifiedAt must be null until actually observed/);
  assert.match(errors, /candidate\.ownerApproval is 2026-12-30, expected 2026-12-31/);
  assert.match(errors, /candidate\.baseDependency is wzzc-dev\/moui@0\.11\.2, expected wzzc-dev\/moui@0\.11\.3/);

  const missing = JSON.parse(JSON.stringify(catalog));
  delete missing.candidate;
  assert.match(
    validateCandidateMetadata(missing).join("\n"),
    /release catalog is missing candidate metadata/,
  );
});
