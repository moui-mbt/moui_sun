#!/usr/bin/env node
import assert from "node:assert/strict";
import test from "node:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const INSTALLER = join(REPO_ROOT, "scripts", "install-moonbit.sh");
const TOOLCHAIN_VERSION = JSON.parse(
  readFileSync(join(REPO_ROOT, ".moonbit-toolchain"), "utf8"),
).moonc;
const FILLER_LINE_COUNT = 20000;

function makeTempDir(label) {
  return mkdtempSync(join(tmpdir(), `moui-sun-install-moonbit-${label}-`));
}

function writeExecutable(path, source) {
  writeFileSync(path, source, "utf8");
  chmodSync(path, 0o755);
}

function moonStubSource() {
  return `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "\${MOON_TEST_VERSION:?MOON_TEST_VERSION is required}"
for ((line = 0; line < ${FILLER_LINE_COUNT}; line += 1)); do
  printf 'filler-line-%05d\\n' "$line"
done
`;
}

function runInstaller({ home, binDir, moonVersion, moonStubPath = "" }) {
  const nodeDir = dirname(process.execPath);
  const githubPath = join(home, "github-path.txt");
  const result = spawnSync("bash", [INSTALLER], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 15000,
    env: {
      HOME: home,
      PATH: `${binDir}:${nodeDir}:/usr/bin:/bin`,
      MOON_TEST_VERSION: moonVersion,
      MOON_STUB_SOURCE: moonStubPath,
      GITHUB_PATH: githubPath,
      TMPDIR: home,
    },
  });
  return { result, githubPath };
}

function installCurlStubSource() {
  return `#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$HOME/.moon/bin"
cp "$MOON_STUB_SOURCE" "$HOME/.moon/bin/moon"
chmod +x "$HOME/.moon/bin/moon"
`;
}

test("reuse check drains moon output instead of closing the pipe early", () => {
  const directory = makeTempDir("reuse");
  try {
    const home = join(directory, "home");
    const binDir = join(directory, "bin");
    mkdirSync(home, { recursive: true });
    mkdirSync(binDir, { recursive: true });
    writeExecutable(join(binDir, "moon"), moonStubSource());
    writeExecutable(
      join(binDir, "curl"),
      `#!/usr/bin/env bash\necho "unexpected curl call" >&2\nexit 99\n`,
    );
    const { result } = runInstaller({
      home,
      binDir,
      moonVersion: TOOLCHAIN_VERSION,
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(
      result.status,
      0,
      `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
    assert.match(result.stdout, /Reusing MoonBit toolchain/);
    assert.doesNotMatch(result.stdout, /Installing MoonBit toolchain/);
    assert.doesNotMatch(result.stderr, /does not match/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("post-install check drains moon output and accepts matching version", () => {
  const directory = makeTempDir("post-install");
  try {
    const home = join(directory, "home");
    const binDir = join(directory, "bin");
    mkdirSync(home, { recursive: true });
    mkdirSync(binDir, { recursive: true });
    const moonStubPath = join(directory, "moon-stub.sh");
    writeExecutable(moonStubPath, moonStubSource());
    writeExecutable(join(binDir, "curl"), installCurlStubSource());
    const { result, githubPath } = runInstaller({
      home,
      binDir,
      moonVersion: TOOLCHAIN_VERSION,
      moonStubPath,
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(
      result.status,
      0,
      `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
    assert.match(result.stdout, /Installing MoonBit toolchain/);
    assert.doesNotMatch(result.stderr, /does not match/);
    assert.equal(
      readFileSync(githubPath, "utf8").trim(),
      join(home, ".moon", "bin"),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("post-install mismatch still fails closed", () => {
  const directory = makeTempDir("mismatch");
  try {
    const home = join(directory, "home");
    const binDir = join(directory, "bin");
    mkdirSync(home, { recursive: true });
    mkdirSync(binDir, { recursive: true });
    const moonStubPath = join(directory, "moon-stub.sh");
    writeExecutable(moonStubPath, moonStubSource());
    writeExecutable(join(binDir, "curl"), installCurlStubSource());
    const { result } = runInstaller({
      home,
      binDir,
      moonVersion: "0.0.0-not-the-pinned-toolchain",
      moonStubPath,
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Installed MoonBit toolchain does not match/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("post-install moon failure still fails closed even when output matches", () => {
  const directory = makeTempDir("nonzero-exit");
  try {
    const home = join(directory, "home");
    const binDir = join(directory, "bin");
    mkdirSync(home, { recursive: true });
    mkdirSync(binDir, { recursive: true });
    const moonStubPath = join(directory, "moon-stub.sh");
    writeExecutable(
      moonStubPath,
      `#!/usr/bin/env bash
printf '%s\\n' "\${MOON_TEST_VERSION:?MOON_TEST_VERSION is required}"
exit 7
`,
    );
    writeExecutable(join(binDir, "curl"), installCurlStubSource());
    const { result } = runInstaller({
      home,
      binDir,
      moonVersion: TOOLCHAIN_VERSION,
      moonStubPath,
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Installed MoonBit toolchain does not match/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
