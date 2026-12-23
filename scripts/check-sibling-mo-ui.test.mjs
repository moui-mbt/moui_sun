#!/usr/bin/env node

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  EXPECTED_MODULE_NAME,
  checkSiblingBaseline,
} from "./check-sibling-mo-ui.mjs";

const REPO_ROOT = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "..",
);
const GUARD_PATH = join(REPO_ROOT, "scripts", "check-sibling-mo-ui.mjs");

function git(cwd, args) {
  const result = spawnSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

function writeCheckout(root, {
  moduleName = EXPECTED_MODULE_NAME,
  includeMember = true,
  missingModuleManifest = false,
} = {}) {
  mkdirSync(join(root, "moui"), { recursive: true });
  writeFileSync(
    join(root, "moon.work"),
    `members = [\n${includeMember ? '  "./moui",\n' : ""}  "./examples"\n]\n`,
  );
  if (!missingModuleManifest) {
    writeFileSync(
      join(root, "moui", "moon.mod"),
      `name = "${moduleName}"\n\nversion = "0.10.7"\n`,
    );
  }
}

function makeGitFixture(options = {}) {
  const directory = mkdtempSync(join(tmpdir(), "moui-sun-sibling-guard-"));
  writeCheckout(directory, options);
  git(directory, ["init"]);
  git(directory, ["config", "user.email", "guard-test@example.invalid"]);
  git(directory, ["config", "user.name", "Sibling Guard Test"]);
  git(directory, ["add", "."]);
  git(directory, ["commit", "-m", "baseline fixture"]);
  return directory;
}

function withFixture(directory, callback) {
  try {
    callback(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("pinned sibling baseline succeeds and remains unmodified", () => {
  const directory = makeGitFixture();
  withFixture(directory, () => {
    const headBefore = git(directory, ["rev-parse", "HEAD"]);
    const result = checkSiblingBaseline({
      siblingPath: directory,
      expectedPin: headBefore,
      requirePinned: true,
    });
    assert.equal(result.exitCode, 0);
    assert.equal(result.status, "pinned");
    assert.equal(result.observedHead, headBefore);
    assert.match(result.lines.join("\n"), /Result: PASS/);
    assert.match(result.lines.join("\n"), /Pinned commit object present.*: yes/);
    assert.equal(git(directory, ["rev-parse", "HEAD"]), headBefore);
  });
});

test("HEAD drift warns without --require-pinned and explains strict usage", () => {
  const directory = makeGitFixture();
  withFixture(directory, () => {
    const pinned = git(directory, ["rev-parse", "HEAD"]);
    writeFileSync(
      join(directory, "moui", "moon.mod"),
      `name = "${EXPECTED_MODULE_NAME}"\n\nversion = "0.10.8"\n`,
    );
    git(directory, ["add", "moui/moon.mod"]);
    git(directory, ["commit", "-m", "newer sibling head"]);
    const headBefore = git(directory, ["rev-parse", "HEAD"]);
    const result = checkSiblingBaseline({
      siblingPath: directory,
      expectedPin: pinned,
      requirePinned: false,
    });
    assert.equal(result.exitCode, 0);
    assert.equal(result.status, "drift-warning");
    assert.equal(result.observedHead, headBefore);
    const output = result.lines.join("\n");
    assert.match(output, /Result: WARNING/);
    assert.match(output, /Pinned commit object present.*: yes/);
    assert.match(output, /--require-pinned/);
    assert.equal(git(directory, ["rev-parse", "HEAD"]), headBefore);
  });
});

test("HEAD drift fails closed with --require-pinned", () => {
  const directory = makeGitFixture();
  withFixture(directory, () => {
    const pinned = git(directory, ["rev-parse", "HEAD"]);
    writeFileSync(
      join(directory, "moui", "moon.mod"),
      `name = "${EXPECTED_MODULE_NAME}"\n\nversion = "0.10.8"\n`,
    );
    git(directory, ["add", "moui/moon.mod"]);
    git(directory, ["commit", "-m", "newer sibling head"]);
    const headBefore = git(directory, ["rev-parse", "HEAD"]);
    const result = checkSiblingBaseline({
      siblingPath: directory,
      expectedPin: pinned,
      requirePinned: true,
    });
    assert.equal(result.exitCode, 1);
    assert.equal(result.status, "drift-failure");
    assert.match(result.lines.join("\n"), /Result: FAIL/);
    assert.match(result.lines.join("\n"), /Remediation:/);
    assert.equal(git(directory, ["rev-parse", "HEAD"]), headBefore);
  });
});

test("missing or incomplete sibling checkouts fail closed", () => {
  const missing = join(tmpdir(), `moui-sun-missing-${process.pid}`);
  const missingResult = checkSiblingBaseline({
    siblingPath: missing,
    requirePinned: false,
  });
  assert.equal(missingResult.exitCode, 1);
  assert.match(missingResult.lines.join("\n"), /sibling directory is missing/);

  const incomplete = makeGitFixture({ missingModuleManifest: true });
  withFixture(incomplete, () => {
    const result = checkSiblingBaseline({
      siblingPath: incomplete,
      requirePinned: false,
    });
    assert.equal(result.exitCode, 1);
    assert.match(result.lines.join("\n"), /moui\/moon\.mod is missing/);
  });

  const noMember = makeGitFixture({ includeMember: false });
  withFixture(noMember, () => {
    const result = checkSiblingBaseline({
      siblingPath: noMember,
      requirePinned: false,
    });
    assert.equal(result.exitCode, 1);
    assert.match(result.lines.join("\n"), /does not include \.\/moui/);
  });
});

test("wrong module identity fails even without --require-pinned", () => {
  const directory = makeGitFixture({ moduleName: "wzzc-dev/not-moui" });
  withFixture(directory, () => {
    const result = checkSiblingBaseline({
      siblingPath: directory,
      requirePinned: false,
    });
    assert.equal(result.exitCode, 1);
    assert.equal(result.identity.code, "wrong-identity");
    assert.match(result.lines.join("\n"), /wrong module identity/);
    assert.match(result.lines.join("\n"), /wzzc-dev\/not-moui/);
  });
});

test("unusable or non-Git sibling fails closed", () => {
  const directory = mkdtempSync(join(tmpdir(), "moui-sun-non-git-"));
  writeCheckout(directory);
  withFixture(directory, () => {
    const result = checkSiblingBaseline({
      siblingPath: directory,
      requirePinned: false,
    });
    assert.equal(result.exitCode, 1);
    assert.match(result.lines.join("\n"), /unusable or is not a Git checkout/);
    assert.match(result.lines.join("\n"), /never.*mutate/i);
  });
});

test("CLI reports drift warning and strict failure against a synthetic checkout", () => {
  const directory = makeGitFixture();
  withFixture(directory, () => {
    const warning = spawnSync(process.execPath, [
      GUARD_PATH,
      "--sibling",
      directory,
    ], { encoding: "utf8" });
    assert.equal(warning.status, 0);
    assert.match(warning.stdout, /Result: WARNING/);
    assert.match(warning.stdout, /Expected pinned commit: 47f71a7416b986ee7f5413a82f92ee6c88c28a1b/);

    const strict = spawnSync(process.execPath, [
      GUARD_PATH,
      "--sibling",
      directory,
      "--require-pinned",
    ], { encoding: "utf8" });
    assert.equal(strict.status, 1);
    assert.match(strict.stdout, /Result: FAIL/);
    assert.match(strict.stdout, /--require-pinned/);
  });
});
