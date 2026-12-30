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
  const variableNames = {
    select_proof_timeout: ["PROOF_TIMEOUT", "PROOF_TIMEOUT_CAP"],
    select_script_timeout: ["SCRIPT_TIMEOUT", "SCRIPT_TIMEOUT_CAP"],
    select_package_readiness_timeout: [
      "PACKAGE_READINESS_TIMEOUT",
      "PACKAGE_READINESS_TIMEOUT_CAP",
    ],
  };
  const [timeoutVariable, capVariable] = variableNames[functionName] ?? [];
  assert.ok(timeoutVariable, `unknown timeout selector: ${functionName}`);
  const script = [
    "set -euo pipefail",
    `source ${JSON.stringify(libraryPath)}`,
    `${functionName} ${args.map((arg) => JSON.stringify(arg)).join(" ")}`,
    'printf "timeout=%s\\ncap=%s\\n" "$' +
      timeoutVariable +
      '" "$' +
      capVariable +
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

test("package-service readiness wait defaults to and is capped at 60s", () => {
  assert.deepEqual(runTimeoutSelection("select_package_readiness_timeout", [""]), {
    timeout: "60",
    cap: "60",
  });
  assert.equal(
    runTimeoutSelection("select_package_readiness_timeout", ["120"]).timeout,
    "60",
  );
  assert.equal(
    runTimeoutSelection("select_package_readiness_timeout", ["30"]).timeout,
    "30",
  );
  assert.equal(
    runTimeoutSelection("select_package_readiness_timeout", ["not-a-number"]).timeout,
    "60",
  );
  assert.equal(
    runTimeoutSelection("select_package_readiness_timeout", ["0"]).timeout,
    "60",
  );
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
  assert.match(
    runner,
    /select_package_readiness_timeout "\$\{ANDROID_PACKAGE_READINESS_TIMEOUT:-\}"/,
  );
  assert.match(runner, /MOUI_PACKAGE_SERVICE_STATUS="\$PACKAGE_SERVICE_STATUS"/);
  assert.match(
    runner,
    /MOUI_PACKAGE_SERVICE_WAIT_SECONDS="\$PACKAGE_WAIT_SECONDS"/,
  );
  assert.match(
    runner,
    /MOUI_PACKAGE_SERVICE_WAIT_BOUND_SECONDS="\$PACKAGE_WAIT_BOUND"/,
  );
  assert.match(runner, /PACKAGE_WAIT_BOUND="\$PACKAGE_READINESS_TIMEOUT"/);
  assert.match(runner, /PACKAGE_DEADLINE > OUTER_DEADLINE/);
  assert.match(runner, /shell cmd package list packages/);
  assert.match(runner, /package_probe_output_is_ready/);
  assert.match(runner, /packageService unavailable/);
  assert.match(runner, /bootStatus=\$\{BOOT_STATUS\}/);
  assert.match(runner, /sysBootCompleted=\$\{SYS_BOOT\}/);
  assert.match(runner, /bootDurationSeconds=\$\{BOOT_DURATION\}/);
  assert.match(runner, /packageServiceStatus=\$\{PACKAGE_SERVICE_STATUS\}/);
  assert.match(runner, /packageWaitSeconds=\$\{PACKAGE_WAIT_SECONDS\}/);
  assert.match(
    runner,
    /packageWaitBoundSeconds=\$\{PACKAGE_WAIT_BOUND\}/,
  );
  assert.match(runner, /SKIP_DEADLINE="\$PACKAGE_WAIT_BOUND"/);
  assert.match(runner, /SKIP_ELAPSED="\$PACKAGE_WAIT_SECONDS"/);
  assert.match(runner, /env -u XDG_CONFIG_HOME/);
  assert.match(runner, /create avd -n "\$AVD_NAME" \\\n/);
  assert.match(runner, /--path "\$AVD_DIR"/);
  assert.match(runner, /export ANDROID_AVD_HOME="\$AVD_HOME"/);
  assert.match(runner, /accelerationEnv=%s/);
  assert.match(runner, /android-emulator-software-tcg-not-physical-device-L3/);
  assert.doesNotMatch(runner, /\[\[ ! -r \/dev\/kvm/);
  assert.doesNotMatch(runner, /\[\[ ! -w \/dev\/kvm/);
});

test("package readiness probe accepts package lines and rejects PR #118 service errors", () => {
  const runner = readFileSync(runnerPath, "utf8");
  const functionStart = runner.indexOf("package_probe_output_is_ready() {");
  assert.notEqual(functionStart, -1);
  const functionEnd = runner.indexOf("\n}\n", functionStart);
  assert.notEqual(functionEnd, -1);
  const functionText = runner.slice(functionStart, functionEnd + 3);
  const script = `${functionText}\npackage_probe_output_is_ready "$1" "$2"\n`;

  function runProbe(status, output) {
    return spawnSync("bash", ["-c", script, "_", status, output], {
      encoding: "utf8",
    });
  }

  const readyOutput = "package:com.android.settings\npackage:com.moui.sun.proof\n";
  assert.equal(runProbe("0", readyOutput).status, 0);
  assert.equal(
    runProbe("0", "cmd: Can not find service: package\n").status,
    1,
  );
  assert.equal(
    runProbe("0", "cmd: Can't find service: package\n").status,
    1,
  );
  assert.equal(
    runProbe(
      "0",
      "cmd: Failure calling service package: Broken pipe (32)\npackage:com.moui.sun.proof\n",
    ).status,
    1,
  );
  assert.equal(runProbe("1", readyOutput).status, 1);
  assert.equal(runProbe("0", "").status, 1);
});

test("CI wires the 60s package-readiness bound and honest passed/SKIP gate", () => {
  const workflow = readFileSync(
    join(dir, "..", "..", ".github", "workflows", "ci.yml"),
    "utf8",
  );
  assert.match(workflow, /ANDROID_PACKAGE_READINESS_TIMEOUT: "60"/);
  assert.match(
    workflow,
    /node --test scripts\/android\/write-device-proof\.test\.mjs scripts\/android\/acceleration\.test\.mjs scripts\/android\/check-device-proof\.test\.mjs/,
  );
  assert.match(
    workflow,
    /node scripts\/android\/check-device-proof\.mjs artifacts\/android\/device-proof\.json/,
  );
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
