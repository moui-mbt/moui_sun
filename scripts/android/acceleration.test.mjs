#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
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

function shellFunction(name) {
  const runner = readFileSync(runnerPath, "utf8");
  const start = runner.indexOf(`${name}() {`);
  assert.notEqual(start, -1, `missing shell function ${name}`);
  const end = runner.indexOf("\n}\n", start);
  assert.notEqual(end, -1, `unterminated shell function ${name}`);
  return runner.slice(start, end + 3);
}

function runShell(script, env = {}) {
  return spawnSync("bash", ["-c", script], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

function runTimeoutSelection(functionName, args) {
  const variableNames = {
    select_proof_timeout: ["PROOF_TIMEOUT", "PROOF_TIMEOUT_CAP"],
    select_script_timeout: ["SCRIPT_TIMEOUT", "SCRIPT_TIMEOUT_CAP"],
    select_package_readiness_timeout: [
      "PACKAGE_READINESS_TIMEOUT",
      "PACKAGE_READINESS_TIMEOUT_CAP",
    ],
    select_stability_timeout: ["STABILITY_TIMEOUT", "STABILITY_TIMEOUT_CAP"],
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

test("pre-install stability wait defaults to 15s and is capped at 15s", () => {
  assert.deepEqual(runTimeoutSelection("select_stability_timeout", [""]), {
    timeout: "15",
    cap: "15",
  });
  assert.equal(
    runTimeoutSelection("select_stability_timeout", ["12"]).timeout,
    "12",
  );
  assert.equal(
    runTimeoutSelection("select_stability_timeout", ["30"]).timeout,
    "15",
  );
  assert.equal(
    runTimeoutSelection("select_stability_timeout", ["not-a-number"]).timeout,
    "15",
  );
  assert.equal(
    runTimeoutSelection("select_stability_timeout", ["0"]).timeout,
    "15",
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
  assert.match(
    runner,
    /select_stability_timeout "\$\{ANDROID_STABILITY_TIMEOUT:-\}"/,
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
  assert.match(runner, /STABILITY_BOUND="\$STABILITY_TIMEOUT"/);
  assert.match(runner, /STABILITY_DEADLINE > OUTER_DEADLINE/);
  assert.match(runner, /bounded_remaining_seconds/);
  assert.match(runner, /stability_probe_seconds/);
  assert.match(runner, /STABILITY_PROBE_START/);
  assert.match(runner, /stability_probe_seconds "\$STABILITY_PROBE_START"/);
  assert.match(runner, /probe_status_is_timeout/);
  assert.match(runner, /stability_probe_exhausted_deadline_budget/);
  assert.match(runner, /STABILITY_PROBES_COMPLETED == 1/);
  assert.match(runner, /STABILITY_DEADLINE < OUTER_DEADLINE/);
  assert.match(runner, /resolve_stability_deadline_boundary/);
  assert.match(runner, /handle_stability_probe_failure/);
  assert.match(runner, /STABILITY_BOUNDARY_EXHAUSTED=0/);
  assert.match(runner, /STABILITY_BOUNDARY_EXHAUSTED=1/);
  assert.match(runner, /bounded_remaining_seconds 3/);
  assert.match(runner, /run_with_timeout "\$pidof_budget"/);
  assert.match(runner, /deadline budget exhaustion accepted/);
  assert.match(runner, /handle_stability_probe_failure "package"/);
  assert.match(runner, /handle_stability_probe_failure "boot"/);
  assert.match(runner, /handle_stability_probe_failure "system_server"/);
  assert.match(
    runner,
    /run_with_timeout "\$probe_seconds" \\\n\s+"\$ADB" -s "\$EMULATOR_SERIAL" shell cmd package list packages/,
  );
  assert.match(
    runner,
    /run_with_timeout "\$probe_seconds" \\\n\s+"\$ADB" -s "\$EMULATOR_SERIAL" shell getprop sys\.boot_completed/,
  );
  assert.match(
    runner,
    /run_with_timeout "\$probe_seconds" \\\n\s+"\$ADB" -s "\$EMULATOR_SERIAL" shell pidof system_server/,
  );
  assert.match(runner, /pidof_probe_is_alive/);
  assert.match(runner, /pidof_probe_is_absent/);
  assert.match(runner, /system_server_logcat_has_watchdog/);
  assert.match(runner, /system_server_logcat_has_dead_system/);
  assert.match(runner, /tcg_system_server_death_evidence_ready/);
  assert.match(runner, /install_output_has_unrelated_failure/);
  assert.match(runner, /emit_tcg_system_server_skip/);
  assert.match(runner, /STABILITY_PROBES_COMPLETED == 0/);
  assert.match(runner, /capture_logcat_bounded/);
  assert.match(runner, /INSTALL_TIMEOUT_BOUND="\$\(remaining_script_seconds\)"/);
  assert.match(
    runner,
    /run_with_timeout "\$INSTALL_TIMEOUT_BOUND" \\\n\s+"\$ADB" -s "\$EMULATOR_SERIAL" install -r -t "\$APK"/,
  );
  assert.match(runner, /bounded_remaining_seconds 10/);
  assert.match(
    runner,
    /run_with_timeout 10 "\$ADB" -s "\$EMULATOR_SERIAL" uninstall "\$APP_PACKAGE"/,
  );
  assert.match(
    runner,
    /run_with_timeout 10 "\$ADB" -s "\$EMULATOR_SERIAL" emu kill/,
  );
  assert.match(runner, /stabilityGateBoundSeconds=\$\{STABILITY_BOUND\}/);
  assert.match(runner, /stabilityGateElapsedSeconds=\$\{STABILITY_ELAPSED\}/);
  assert.match(runner, /installBoundSeconds=\$\{INSTALL_TIMEOUT_BOUND\}/);
  assert.match(runner, /installElapsedSeconds=\$\{INSTALL_ELAPSED\}/);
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

test("bounded stability probe helpers respect caps, deadlines, and probe failure", () => {
  const bounded = shellFunction("bounded_remaining_seconds");
  const stability = shellFunction("stability_probe_seconds");
  const script = `set -u
remaining_script_seconds() { printf '%s\\n' "\${STUB_REMAINING:-0}"; }
${bounded}
${stability}
printf 'bounded_max=%s\\n' "$(STUB_REMAINING=2 bounded_remaining_seconds 10)"
printf 'bounded_cap=%s\\n' "$(STUB_REMAINING=100 bounded_remaining_seconds 10)"
printf 'bounded_floor=%s\\n' "$(STUB_REMAINING=0 bounded_remaining_seconds 10)"
STABILITY_DEADLINE=$(( $(date +%s) + 1 ))
printf 'near_deadline=%s\\n' "$(STUB_REMAINING=100 stability_probe_seconds)"
STABILITY_DEADLINE=$(( $(date +%s) + 20 ))
printf 'far_deadline=%s\\n' "$(STUB_REMAINING=100 stability_probe_seconds)"
printf 'script_truncated=%s\\n' "$(STUB_REMAINING=3 stability_probe_seconds)"
STABILITY_DEADLINE=$(( $(date +%s) - 1 ))
printf 'past_deadline=%s\\n' "$(STUB_REMAINING=100 stability_probe_seconds)"
`;
  const result = runShell(script);
  assert.equal(result.status, 0, result.stderr);
  const values = {};
  for (const line of result.stdout.trim().split("\n")) {
    const separator = line.indexOf("=");
    values[line.slice(0, separator)] = line.slice(separator + 1);
  }
  assert.equal(values.bounded_max, "2");
  assert.equal(values.bounded_cap, "10");
  assert.equal(values.bounded_floor, "1");
  assert.ok(
    values.near_deadline === "0" || values.near_deadline === "1",
    `near-deadline probe must stay within the deadline, got ${values.near_deadline}`,
  );
  assert.equal(values.far_deadline, "10");
  assert.equal(values.script_truncated, "3");
  assert.equal(values.past_deadline, "0");
});

test("deadline-boundary budget exhaustion requires a completed cycle, timeout, and full remaining-budget consumption", () => {
  const timeout = shellFunction("probe_status_is_timeout");
  const exhausted = shellFunction("stability_probe_exhausted_deadline_budget");
  const script = `set -u
date() { printf '%s\\n' "$STUB_NOW"; }
${timeout}
${exhausted}
if stability_probe_exhausted_deadline_budget "$PROBE_STATUS" "$PROBE_SECONDS" "$PROBE_STARTED_AT"; then accepted=1; else accepted=0; fi
printf 'accepted=%s\\n' "$accepted"
`;
  function classify({
    probeStatus,
    probeSeconds,
    probeStartedAt,
    deadline,
    outerDeadline = 200,
    completed = 1,
    now = 100,
  }) {
    const result = runShell(script, {
      PROBE_STATUS: String(probeStatus),
      PROBE_SECONDS: String(probeSeconds),
      PROBE_STARTED_AT: String(probeStartedAt),
      STABILITY_DEADLINE: String(deadline),
      OUTER_DEADLINE: String(outerDeadline),
      STABILITY_PROBES_COMPLETED: String(completed),
      STUB_NOW: String(now),
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim() === "accepted=1";
  }
  assert.equal(
    classify({
      probeStatus: 124,
      probeSeconds: 3,
      probeStartedAt: 97,
      deadline: 100,
    }),
    true,
  );
  assert.equal(
    classify({
      probeStatus: 137,
      probeSeconds: 3,
      probeStartedAt: 97,
      deadline: 100,
    }),
    true,
  );
  assert.equal(
    classify({
      probeStatus: 124,
      probeSeconds: 3,
      probeStartedAt: 97,
      deadline: 100,
      now: 99,
    }),
    false,
  );
  assert.equal(
    classify({
      probeStatus: 1,
      probeSeconds: 3,
      probeStartedAt: 97,
      deadline: 100,
    }),
    false,
  );
  assert.equal(
    classify({
      probeStatus: 124,
      probeSeconds: 3,
      probeStartedAt: 97,
      deadline: 100,
      completed: 0,
    }),
    false,
  );
  assert.equal(
    classify({
      probeStatus: 124,
      probeSeconds: 3,
      probeStartedAt: 97,
      deadline: 100,
      outerDeadline: 100,
    }),
    false,
  );
  assert.equal(
    classify({
      probeStatus: 124,
      probeSeconds: 2,
      probeStartedAt: 97,
      deadline: 100,
    }),
    false,
  );
  assert.equal(
    classify({
      probeStatus: 124,
      probeSeconds: 1,
      probeStartedAt: 100,
      deadline: 100,
    }),
    false,
  );
});

test("package service death evidence keeps concrete PR #123 phrases and ignores activity warnings", () => {
  const output = [
    "WARNING | adb command failed: 'cmd: Failure calling service activity: Broken pipe (32)'",
    "Performing Incremental Install",
    "cmd: Failure calling service package: Broken pipe (32)",
    "Performing Streamed Install",
    "adb: failed to install /tmp/MoUISunAndroidProof.apk: cmd: Can't find service: package",
  ].join("\n");
  const detector = shellFunction("package_probe_output_shows_death");
  const extractor = shellFunction("extract_package_service_death_phrase");
  const detected = runShell(
    `${detector}\npackage_probe_output_shows_death "$PROBE_OUTPUT"\n`,
    { PROBE_OUTPUT: output },
  );
  assert.equal(detected.status, 0, detected.stderr);
  assert.equal(
    runShell(`${detector}\npackage_probe_output_shows_death "$PROBE_OUTPUT"\n`, {
      PROBE_OUTPUT: "package:com.android.settings\n",
    }).status,
    1,
  );
  const extracted = runShell(
    `${extractor}\nextract_package_service_death_phrase "$PROBE_OUTPUT"\n`,
    { PROBE_OUTPUT: output },
  );
  assert.equal(extracted.status, 0, extracted.stderr);
  assert.match(
    extracted.stdout,
    /Failure calling service package: Broken pipe \(32\)/,
  );
  assert.match(extracted.stdout, /Can't find service: package/);
  assert.doesNotMatch(extracted.stdout, /activity/i);
  assert.equal(
    (extracted.stdout.match(/Broken pipe/g) ?? []).length,
    1,
  );
  assert.doesNotMatch(extracted.stdout, /^Broken pipe|;Broken pipe/);
  const deduplicated = runShell(
    `${extractor}\nextract_package_service_death_phrase "$PROBE_OUTPUT"\n`,
    {
      PROBE_OUTPUT:
        "cmd: Failure calling service package: Broken pipe (32)\ncmd: Failure calling service package: Broken pipe (32)\n",
    },
  );
  assert.equal(
    (deduplicated.stdout.match(/Failure calling service package/g) ?? [])
      .length,
    1,
  );
});

test("pidof probes distinguish empty absence from timeout, error, and live system_server", () => {
  const absent = shellFunction("pidof_probe_is_absent");
  const alive = shellFunction("pidof_probe_is_alive");
  const script = `${absent}\n${alive}
if pidof_probe_is_absent "$PIDOF_STATUS" "$PIDOF_OUTPUT"; then absent=1; else absent=0; fi
if pidof_probe_is_alive "$PIDOF_STATUS" "$PIDOF_OUTPUT"; then alive=1; else alive=0; fi
printf 'absent=%s alive=%s\\n' "$absent" "$alive"
`;
  function classify(status, output) {
    const result = runShell(script, {
      PIDOF_STATUS: String(status),
      PIDOF_OUTPUT: output,
    });
    assert.equal(result.status, 0, result.stderr);
    const match = result.stdout.match(/absent=(\d) alive=(\d)/);
    assert.ok(match, result.stdout);
    return { absent: match[1] === "1", alive: match[2] === "1" };
  }
  assert.deepEqual(classify(0, ""), { absent: true, alive: false });
  assert.deepEqual(classify(1, ""), { absent: true, alive: false });
  assert.deepEqual(classify(124, ""), { absent: false, alive: false });
  assert.deepEqual(classify(137, ""), { absent: false, alive: false });
  assert.deepEqual(classify(0, "1234\n"), { absent: false, alive: true });
  assert.deepEqual(classify(0, "1234 5678\n"), { absent: false, alive: true });
  assert.deepEqual(classify(1, "1234\n"), { absent: false, alive: false });
  assert.deepEqual(classify(124, "1234\n"), { absent: false, alive: false });
  assert.deepEqual(classify(0, "cmd: Can't find service: package\n"), {
    absent: false,
    alive: false,
  });
  assert.deepEqual(classify(0, "not found\n"), { absent: false, alive: false });
  assert.deepEqual(classify(0, "not-a-pid\n"), { absent: false, alive: false });
});

test("logcat scanners require concrete Watchdog kill or DeadSystemException evidence", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "moui-android-logcat-"));
  try {
    const watchdog = join(tempDir, "watchdog.txt");
    writeFileSync(
      watchdog,
      "12-30 11:56:02.879  613  650 W Watchdog: *** WATCHDOG KILLING SYSTEM PROCESS: Blocked in handler on main thread\n",
    );
    const goodbye = join(tempDir, "goodbye.txt");
    writeFileSync(
      goodbye,
      "12-30 11:56:03.369  613  650 W Watchdog: *** GOODBYE!\n",
    );
    const benignWatchdog = join(tempDir, "benign-watchdog.txt");
    writeFileSync(
      benignWatchdog,
      "12-30 11:55:27.931  613  1025 I Watchdog: Pausing of HandlerChecker: monitor thread might be slow\n",
    );
    const deadSystem = join(tempDir, "dead-system.txt");
    writeFileSync(
      deadSystem,
      "12-30 11:56:11.760 E AndroidRuntime: DeadSystemException: The system died; earlier logs will point to the root cause\n",
    );
    const benign = join(tempDir, "benign.txt");
    writeFileSync(
      benign,
      "12-30 11:55:20.000 I ActivityManager: Start proc 1234 for system_server\n",
    );

    const helpers = `${shellFunction("system_server_logcat_has_watchdog")}\n${shellFunction("system_server_logcat_has_dead_system")}\n`;
    function predicate(fn, path) {
      return runShell(`${helpers}${fn} "$LOG_PATH"\n`, { LOG_PATH: path }).status;
    }
    assert.equal(
      predicate("system_server_logcat_has_watchdog", watchdog),
      0,
    );
    assert.equal(predicate("system_server_logcat_has_watchdog", goodbye), 0);
    assert.equal(
      predicate("system_server_logcat_has_watchdog", benignWatchdog),
      1,
    );
    assert.equal(predicate("system_server_logcat_has_watchdog", benign), 1);
    assert.equal(
      predicate("system_server_logcat_has_dead_system", deadSystem),
      0,
    );
    assert.equal(predicate("system_server_logcat_has_dead_system", benign), 1);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("install failures unrelated to system_server death are never classified as SKIP evidence", () => {
  const checker = shellFunction("install_output_has_unrelated_failure");
  function unrelated(output) {
    return (
      runShell(
        `${checker}\ninstall_output_has_unrelated_failure "$INSTALL_OUTPUT"\n`,
        { INSTALL_OUTPUT: output },
      ).status === 0
    );
  }
  assert.equal(
    unrelated(
      "adb: failed to install /tmp/proof.apk: Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]",
    ),
    true,
  );
  assert.equal(
    unrelated(
      "adb: failed to install /tmp/proof.apk: Failure [INSTALL_PARSE_FAILED_NO_CERTIFICATES]",
    ),
    true,
  );
  assert.equal(unrelated("Failure [DELETE_FAILED_INTERNAL_ERROR]"), true);
  assert.equal(unrelated("adb: install failed: Permission denied"), true);
  assert.equal(unrelated("adb: install failed: No space left on device"), true);
  assert.equal(unrelated("adb: failed to open /tmp/proof.apk"), true);
  assert.equal(
    unrelated(
      [
        "WARNING | adb command failed: 'cmd: Failure calling service activity: Broken pipe (32)'",
        "cmd: Failure calling service package: Broken pipe (32)",
        "adb: failed to install /tmp/proof.apk: cmd: Can't find service: package",
      ].join("\n"),
    ),
    false,
  );
});

test("TCG system_server death classification stays bounded to concrete post-readiness evidence", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "moui-android-death-"));
  try {
    const watchdog = join(tempDir, "watchdog.txt");
    writeFileSync(
      watchdog,
      "12-30 11:56:02.879  613  650 W Watchdog: *** WATCHDOG KILLING SYSTEM PROCESS: Blocked in handler on main thread\n",
    );
    const deadSystem = join(tempDir, "dead-system.txt");
    writeFileSync(
      deadSystem,
      "12-30 11:56:11.760 E AndroidRuntime: DeadSystemException: The system died\n",
    );
    const benign = join(tempDir, "benign.txt");
    writeFileSync(benign, "12-30 11:55:20.000 I ActivityManager: Start proc 1234\n");

    const helpers = [
      shellFunction("system_server_logcat_has_watchdog"),
      shellFunction("system_server_logcat_has_dead_system"),
      shellFunction("install_output_has_unrelated_failure"),
      shellFunction("package_probe_output_shows_death"),
      shellFunction("pidof_probe_is_absent"),
      shellFunction("tcg_system_server_death_evidence_ready"),
    ].join("\n");
    function evidence({
      mode = "tcg-software",
      emulatorAlive = true,
      packageOutput,
      pidofStatus,
      pidofOutput,
      logcatPath,
      failureKind,
    }) {
      const result = runShell(
        `set -u
ACCELERATION_MODE="${mode}"
EMULATOR_PID="${emulatorAlive ? process.pid : "999999999"}"
${helpers}
tcg_system_server_death_evidence_ready "$PACKAGE_OUTPUT" "$PIDOF_STATUS" "$PIDOF_OUTPUT" "$LOGCAT_PATH" "$FAILURE_KIND"
`,
        {
          PACKAGE_OUTPUT: packageOutput,
          PIDOF_STATUS: pidofStatus,
          PIDOF_OUTPUT: pidofOutput,
          LOGCAT_PATH: logcatPath,
          FAILURE_KIND: failureKind,
        },
      );
      return result.status === 0;
    }
    const packageDeath =
      "cmd: Failure calling service package: Broken pipe (32)\ncmd: Can't find service: package\n";
    const packageReady = "package:com.android.settings\n";
    const benignInstallFailure =
      "adb: failed to install /tmp/proof.apk: Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]\n";

    assert.equal(
      evidence({
        packageOutput: packageDeath,
        pidofStatus: 0,
        pidofOutput: "",
        logcatPath: watchdog,
        failureKind: "stability",
      }),
      true,
    );
    assert.equal(
      evidence({
        packageOutput: packageReady,
        pidofStatus: 0,
        pidofOutput: "",
        logcatPath: watchdog,
        failureKind: "stability",
      }),
      true,
    );
    assert.equal(
      evidence({
        packageOutput: packageReady,
        pidofStatus: 0,
        pidofOutput: "",
        logcatPath: benign,
        failureKind: "stability",
      }),
      false,
    );
    assert.equal(
      evidence({
        packageOutput: packageDeath,
        pidofStatus: 0,
        pidofOutput: "",
        logcatPath: deadSystem,
        failureKind: "install",
      }),
      true,
    );
    assert.equal(
      evidence({
        packageOutput: packageReady,
        pidofStatus: 0,
        pidofOutput: "",
        logcatPath: watchdog,
        failureKind: "install",
      }),
      false,
    );
    assert.equal(
      evidence({
        packageOutput: `${packageDeath}${benignInstallFailure}`,
        pidofStatus: 0,
        pidofOutput: "",
        logcatPath: watchdog,
        failureKind: "install",
      }),
      false,
    );
    assert.equal(
      evidence({
        mode: "kvm",
        packageOutput: packageDeath,
        pidofStatus: 0,
        pidofOutput: "",
        logcatPath: watchdog,
        failureKind: "install",
      }),
      false,
    );
    assert.equal(
      evidence({
        emulatorAlive: false,
        packageOutput: packageDeath,
        pidofStatus: 0,
        pidofOutput: "",
        logcatPath: watchdog,
        failureKind: "install",
      }),
      false,
    );
    assert.equal(
      evidence({
        packageOutput: packageDeath,
        pidofStatus: 0,
        pidofOutput: "",
        logcatPath: benign,
        failureKind: "stability",
      }),
      false,
    );
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("CI wires the 60s package-readiness bound and honest passed/SKIP gate", () => {
  const workflow = readFileSync(
    join(dir, "..", "..", ".github", "workflows", "ci.yml"),
    "utf8",
  );
  assert.match(workflow, /ANDROID_PACKAGE_READINESS_TIMEOUT: "60"/);
  assert.match(
    workflow,
    /node --test scripts\/android\/write-device-proof\.test\.mjs scripts\/android\/acceleration\.test\.mjs scripts\/android\/check-device-proof\.test\.mjs scripts\/android\/run-emulator-proof\.test\.mjs scripts\/android\/write-gles-proof\.test\.mjs scripts\/android\/check-gles-proof\.test\.mjs/,
  );
  assert.match(
    workflow,
    /node scripts\/android\/check-device-proof\.mjs artifacts\/android\/device-proof\.json/,
  );
  assert.match(
    workflow,
    /node scripts\/android\/check-gles-proof\.mjs artifacts\/android\/gles-proof\.json/,
  );
  assert.match(
    workflow,
    /bash -n scripts\/android\/acceleration\.sh scripts\/android\/run-emulator-proof\.sh scripts\/android\/build-proof-apk\.sh scripts\/android\/build\.sh/,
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
