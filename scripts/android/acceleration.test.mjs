#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const libraryPath = join(dir, "acceleration.sh");
const runnerPath = join(dir, "run-emulator-proof.sh");

function runSelection(args) {
  const script = [
    "set -euo pipefail",
    `source ${JSON.stringify(libraryPath)}`,
    `select_acceleration ${args.map((arg) => JSON.stringify(arg)).join(" ")}`,
    'printf "mode=%s\\nflag=%s\\nenv=%s\\nreason=%s\\ntimeout=%s\\ncap=%s\\n" "$ACCELERATION_MODE" "$ACCELERATION_PLANNED_FLAG" "$ACCELERATION_ENV" "$ACCELERATION_REASON" "$BOOT_TIMEOUT" "$BOOT_TIMEOUT_CAP"',
  ].join("\n");
  const result = spawnSync("bash", ["-c", script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const values = {};
  for (const line of result.stdout.trim().split("\n")) {
    const separator = line.indexOf("=");
    values[line.slice(0, separator)] = line.slice(separator + 1);
  }
  return values;
}

function runTimeoutSelection(functionName, args) {
  const script = [
    "set -euo pipefail",
    `source ${JSON.stringify(libraryPath)}`,
    `${functionName} ${args.map((arg) => JSON.stringify(arg)).join(" ")}`,
    'printf "timeout=%s\\ncap=%s\\n" "$' +
      (functionName === "select_proof_timeout" ? "PROOF_TIMEOUT" : "SCRIPT_TIMEOUT") +
      '" "$' +
      (functionName === "select_proof_timeout" ? "PROOF_TIMEOUT_CAP" : "SCRIPT_TIMEOUT_CAP") +
      '"',
  ].join("\n");
  const result = spawnSync("bash", ["-c", script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const values = {};
  for (const line of result.stdout.trim().split("\n")) {
    const separator = line.indexOf("=");
    values[line.slice(0, separator)] = line.slice(separator + 1);
  }
  return values;
}

test("usable KVM selects KVM acceleration with a 180s capped budget", () => {
  const selected = runSelection(["1", "1", "1", "runner", ""]);
  assert.equal(selected.mode, "kvm");
  assert.equal(selected.flag, "-accel auto");
  assert.equal(selected.env, "none");
  assert.equal(selected.timeout, "180");
  assert.equal(selected.cap, "180");
  assert.match(selected.reason, /readable\/writable by runner/);
  assert.match(selected.reason, /KVM acceleration/);
});

test("absent or inaccessible KVM selects software TCG with a 900s capped budget", () => {
  for (const [exists, readable, writable, pattern] of [
    ["0", "0", "0", /\/dev\/kvm is absent/],
    ["1", "0", "1", /exists but is not readable\/writable by runner/],
    ["1", "1", "0", /exists but is not readable\/writable by runner/],
  ]) {
    const selected = runSelection([exists, readable, writable, "runner", ""]);
    assert.equal(selected.mode, "tcg-software");
    assert.equal(selected.flag, "-accel off");
    assert.equal(selected.env, "ANDROID_I_WANT_MY_TCG=yes");
    assert.equal(selected.timeout, "900");
    assert.equal(selected.cap, "900");
    assert.match(selected.reason, pattern);
    assert.match(selected.reason, /software-emulation TCG CPU/);
    assert.match(selected.reason, /ANDROID_I_WANT_MY_TCG=yes/);
  }
});

test("ANDROID_BOOT_TIMEOUT overrides are allowed but capped by acceleration mode", () => {
  const lower = runSelection(["0", "0", "0", "runner", "120"]);
  assert.equal(lower.timeout, "120");
  const cappedTcg = runSelection(["0", "0", "0", "runner", "1200"]);
  assert.equal(cappedTcg.timeout, "900");
  assert.match(cappedTcg.reason, /capped to 900s/);
  const cappedKvm = runSelection(["1", "1", "1", "runner", "300"]);
  assert.equal(cappedKvm.timeout, "180");
  assert.match(cappedKvm.reason, /capped to 180s/);
  const invalid = runSelection(["0", "0", "0", "runner", "not-a-number"]);
  assert.equal(invalid.timeout, "900");
  assert.match(invalid.reason, /invalid ANDROID_BOOT_TIMEOUT=not-a-number ignored/);
});

test("proof and outer script deadlines stay bounded by their caps", () => {
  assert.deepEqual(runTimeoutSelection("select_proof_timeout", [""]), {
    timeout: "90",
    cap: "90",
  });
  assert.equal(runTimeoutSelection("select_proof_timeout", ["120"]).timeout, "90");
  assert.equal(runTimeoutSelection("select_proof_timeout", ["45"]).timeout, "45");
  assert.deepEqual(runTimeoutSelection("select_script_timeout", ["900", "90", ""]), {
    timeout: "1290",
    cap: "1740",
  });
  assert.deepEqual(runTimeoutSelection("select_script_timeout", ["180", "90", ""]), {
    timeout: "570",
    cap: "1740",
  });
  assert.equal(runTimeoutSelection("select_script_timeout", ["900", "90", "5000"]).timeout, "1740");
});

test("emulator runner shell syntax and acceleration-aware bounded wiring are valid", () => {
  for (const script of ["acceleration.sh", "run-emulator-proof.sh"]) {
    const result = spawnSync("bash", ["-n", join(dir, script)], {
      encoding: "utf8",
    });
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }

  const runner = readFileSync(runnerPath, "utf8");
  assert.match(runner, /source "\$ROOT\/scripts\/android\/acceleration\.sh"/);
  assert.match(runner, /launch_emulator_with_flag "-no-accel"/);
  assert.match(runner, /flag_args=\(-accel off\)/);
  assert.match(runner, /flag_args=\(-accel auto\)/);
  assert.match(runner, /export ANDROID_I_WANT_MY_TCG=yes/);
  assert.match(runner, /unset ANDROID_I_WANT_MY_TCG/);
  assert.match(runner, /--es accelerationMode "\$ACCELERATION_MODE"/);
  assert.match(runner, /trap cleanup EXIT/);
  assert.match(runner, /trap on_outer_deadline TERM/);
  assert.match(runner, /start_deadline_watchdog/);
  assert.match(runner, /MOUI_ACCELERATION_MODE="\$ACCELERATION_MODE"/);
  assert.match(runner, /MOUI_ACCELERATION_ENV="\$ACCELERATION_ENV"/);
  assert.match(runner, /MOUI_ACCELERATION_REASON="\$ACCELERATION_REASON"/);
  assert.match(runner, /env -u XDG_CONFIG_HOME/);
  assert.match(runner, /create avd -n "\$AVD_NAME" \\\n/);
  assert.match(runner, /--path "\$AVD_DIR"/);
  assert.match(runner, /export ANDROID_AVD_HOME="\$AVD_HOME"/);
  assert.match(runner, /accelerationEnv=%s/);
  assert.match(runner, /android-emulator-software-tcg-not-physical-device-L3/);
  assert.doesNotMatch(runner, /\[\[ ! -r \/dev\/kvm/);
  assert.doesNotMatch(runner, /\[\[ ! -w \/dev\/kvm/);
});

test("proof Activity accepts the selected acceleration mode and labels TCG honestly", () => {
  const activity = readFileSync(
    join(dir, "harness", "DeviceProofActivity.java"),
    "utf8",
  );
  assert.match(activity, /getIntent\(\)\.getStringExtra\("accelerationMode"\)/);
  assert.match(activity, /"tcg-software"\.equals\(accelerationMode\)/);
  assert.match(
    activity,
    /"android-emulator-software-tcg-not-physical-device-L3"/,
  );
  assert.match(activity, /"emulator-route-level-not-physical-device-L3"/);
});
