#!/usr/bin/env python3

import argparse
import datetime
import json
import os
import re
import signal
import subprocess
import sys
import time


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
BUS_HELPER = os.path.join(SCRIPT_DIR, "bus_helper.py")
LISTENER = os.path.join(SCRIPT_DIR, "listener.py")
HELPER_READY_TIMEOUT = 8.0
LISTENER_READY_TIMEOUT = 8.0
PROBE_TIMEOUT = 20.0
PROCESS_STOP_TIMEOUT = 3.0

ROOT_ID = "root"
FOCUS_NODE_ID = "native-focus-button"
STATUS_NODE_ID = "native-status"
ANNOUNCEMENT_TEXT = "Sun native announcement ready"
PATH_PREFIX = "/org/a11y/atspi/accessible/moui/"
EVENT_INTERFACE = "org.a11y.atspi.Event.Object"
EVENT_SIGNATURE = "(siiva{sv})"
FOCUS_STATE_BITSET = 1124079872
LIVE_POLITE = 1

SENDER_PATTERN = re.compile(r"^:[0-9]+(?:\.[0-9]+)?$")
DISPLAY_ERROR = re.compile(
    r"cannot open display|unable to init server|cannot open display|"
    r"gtk-warning.*display|gdk.*display|x11.*display",
    re.IGNORECASE,
)
GI_ERROR = re.compile(
    r"Namespace .* not available|ImportError|No module named ['\"]gi|"
    r"ValueError: Namespace|PyGObject",
    re.IGNORECASE,
)
BUS_START_ERROR = re.compile(
    r"org\.a11y\.Bus\.GetAddress returned no accessibility bus address|"
    r"accessibility bus.*(?:unavailable|not reachable|cannot|failed)|"
    r"(?:cannot|failed to|could not) connect.*bus|"
    r"connection to the bus can't be made|"
    r"A connection to the bus can't be made",
    re.IGNORECASE,
)


def write_json_atomic(path, payload):
    directory = os.path.dirname(os.path.abspath(path))
    os.makedirs(directory, exist_ok=True)
    temporary = f"{path}.tmp-{os.getpid()}"
    with open(temporary, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2, sort_keys=True)
        handle.write("\n")
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(temporary, path)


def read_json(path):
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)


def read_text(path, limit=24000):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    except OSError:
        return ""
    if len(text) > limit:
        return text[:limit] + f"\n...[truncated after {limit} characters]"
    return text


def utc_now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--result", required=True)
    return parser.parse_args()


def adapter_node_path(node_id):
    hash_value = 1469598103934665603
    mask = (1 << 64) - 1
    for byte in node_id.encode("utf-8"):
        hash_value ^= byte
        hash_value = (hash_value * 1099511628211) & mask
    return PATH_PREFIX + f"{hash_value:016x}"


def read_proc_cmdline(pid):
    try:
        raw = open(f"/proc/{pid}/cmdline", "rb").read()
    except OSError:
        return []
    return [part.decode("utf-8", errors="replace") for part in raw.split(b"\0") if part]


def read_proc_environ(pid):
    try:
        raw = open(f"/proc/{pid}/environ", "rb").read()
    except OSError:
        return []
    return [part.decode("utf-8", errors="replace") for part in raw.split(b"\0") if part]


def private_atspi_processes(runtime_dir):
    matches = []
    for name in os.listdir("/proc"):
        if not name.isdigit():
            continue
        pid = int(name)
        if pid in (os.getpid(), os.getppid()):
            continue
        cmdline = read_proc_cmdline(pid)
        if not cmdline:
            continue
        executable = os.path.basename(cmdline[0])
        joined = " ".join(cmdline)
        environ = read_proc_environ(pid)
        if executable == "dbus-daemon":
            if any("at-spi2/accessibility.conf" in token for token in cmdline):
                if runtime_dir in joined:
                    matches.append(pid)
            continue
        if executable in ("at-spi-bus-launcher", "at-spi2-registryd"):
            if (
                f"XDG_RUNTIME_DIR={runtime_dir}" in environ
                or runtime_dir in joined
                or any(runtime_dir in entry for entry in environ)
            ):
                matches.append(pid)
    return sorted(set(matches))


def process_record(proc, name, log_path, killed):
    return {
        "name": name,
        "pid": proc.pid if proc is not None else None,
        "exitCode": proc.poll() if proc is not None else None,
        "log": log_path,
        "killed": proc is not None and proc.pid in killed,
    }


def terminate_subprocess(proc, killed, timeout=PROCESS_STOP_TIMEOUT):
    if proc is None or proc.poll() is not None:
        return
    try:
        proc.send_signal(signal.SIGTERM)
        killed.add(proc.pid)
    except ProcessLookupError:
        return
    try:
        proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        try:
            proc.kill()
            killed.add(proc.pid)
        except ProcessLookupError:
            pass
        try:
            proc.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            pass


def environment_skip_from_log(log_text):
    if DISPLAY_ERROR.search(log_text):
        return "display", "SKIP: GTK3 helper could not use the private Xvfb display"
    if GI_ERROR.search(log_text):
        return "tooling", "SKIP: GI Gtk 3.0 / Atspi 2.0 / Gio 2.0 tooling is unavailable"
    if BUS_START_ERROR.search(log_text):
        return "bus", "SKIP: private AT-SPI accessibility bus could not be started"
    return None


def helper_environment(runtime_dir, display):
    parent_session = os.environ.get("MOUI_NATIVE_EVENTS_PARENT_SESSION_BUS_ADDRESS", "")
    child_session = os.environ.get("DBUS_SESSION_BUS_ADDRESS", "")
    return {
        "xvfb": {
            "wrapper": "xvfb-run",
            "version": os.environ.get("MOUI_NATIVE_EVENTS_XVFB_VERSION", ""),
            "display": display,
            "screen": os.environ.get("MOUI_NATIVE_EVENTS_XVFB_SCREEN", "640x480x24"),
            "private": bool(display and display.startswith(":")),
        },
        "dbus": {
            "wrapper": "dbus-run-session",
            "version": os.environ.get("MOUI_NATIVE_EVENTS_DBUS_VERSION", ""),
            "sessionBusAddress": child_session or None,
            "sessionBusPrivate": bool(child_session and child_session != parent_session),
            "parentSessionBusAddress": parent_session or None,
            "childSessionBusAddressDiffersFromParent": bool(
                child_session and child_session != parent_session
            ),
            "accessibilityBusAddress": None,
            "accessibilityBusAddressKind": None,
            "accessibilityBusAddressUnderPrivateRuntimeDir": False,
            "getAddressMethod": None,
            "registryActive": False,
            "accessibilityDaemonPids": [],
            "registryDaemonPids": [],
        },
        "runtime": {
            "privateRuntimeDir": runtime_dir,
            "removedAfterRun": False,
            "leftoverPidsAfterExit": [],
        },
        "versions": {},
        "processes": {
            "helperPid": None,
            "listenerPid": None,
            "probePid": None,
            "separateListenerProcess": False,
            "helperStartedBeforeListener": False,
            "listenerSubscribedBeforeProbe": False,
        },
        "cleanup": {
            "complete": False,
            "killedPids": [],
        },
    }


def expected_focus_args():
    return [
        {"type": "s", "value": "focused"},
        {"type": "i", "value": 1},
        {"type": "i", "value": 0},
        {
            "type": "v",
            "containedType": "u",
            "value": {"type": "u", "value": FOCUS_STATE_BITSET},
        },
        {
            "type": "a{sv}",
            "entries": [
                {
                    "key": "state",
                    "containedType": "u",
                    "value": {"type": "u", "value": FOCUS_STATE_BITSET},
                }
            ],
        },
    ]


def expected_announcement_args():
    return [
        {"type": "s", "value": ANNOUNCEMENT_TEXT},
        {"type": "i", "value": LIVE_POLITE},
        {"type": "i", "value": 0},
        {
            "type": "v",
            "containedType": "s",
            "value": {"type": "s", "value": ANNOUNCEMENT_TEXT},
        },
        {
            "type": "a{sv}",
            "entries": [
                {
                    "key": "live",
                    "containedType": "u",
                    "value": {"type": "u", "value": LIVE_POLITE},
                }
            ],
        },
    ]


def expected_event_slots():
    return {
        "focusState": {
            "path": adapter_node_path(FOCUS_NODE_ID),
            "interface": EVENT_INTERFACE,
            "member": "StateChanged",
            "signature": EVENT_SIGNATURE,
            "args": expected_focus_args(),
        },
        "announcement": {
            "path": adapter_node_path(STATUS_NODE_ID),
            "interface": EVENT_INTERFACE,
            "member": "Announcement",
            "signature": EVENT_SIGNATURE,
            "args": expected_announcement_args(),
        },
    }


def parse_probe(stdout_text):
    raw_lines = stdout_text.splitlines()
    expected_paths = {
        ROOT_ID: adapter_node_path(ROOT_ID),
        FOCUS_NODE_ID: adapter_node_path(FOCUS_NODE_ID),
        STATUS_NODE_ID: adapter_node_path(STATUS_NODE_ID),
    }
    failures = []
    normalized_lines = []
    sender = None

    if len(raw_lines) != 10:
        failures.append(
            f"probe stdout must contain exactly 10 canonical lines; observed {len(raw_lines)}"
        )
    if len(raw_lines) >= 1:
        probe_match = re.fullmatch(
            r"NATIVE_PROBE availability=native-ready sender=([^ ]+)", raw_lines[0]
        )
        if probe_match is None:
            failures.append("first canonical probe line is malformed")
        else:
            sender = probe_match.group(1)
            if SENDER_PATTERN.fullmatch(sender) is None:
                failures.append(
                    f"probe-reported native sender is not a unique D-Bus bus name: {sender!r}"
                )
            normalized_lines.append(
                "NATIVE_PROBE availability=native-ready senderClass=unique-dbus-bus-name"
            )
    if len(raw_lines) >= 4:
        for index, node_id in enumerate([ROOT_ID, FOCUS_NODE_ID, STATUS_NODE_ID], start=1):
            expected_line = f"NATIVE_PATH node={node_id} path={expected_paths[node_id]}"
            if raw_lines[index] != expected_line:
                failures.append(
                    f"NATIVE_PATH line {index + 1} does not match adapter contract: "
                    f"expected {expected_line!r}; observed {raw_lines[index]!r}"
                )
            normalized_lines.append(expected_line)
    expected_remaining = [
        "NATIVE_PUBLISH revision=1 nodes=3 result=ok",
        f"NATIVE_FOCUS revision=1 node={FOCUS_NODE_ID} result=ok",
        (
            f"NATIVE_ANNOUNCE revision=1 node={STATUS_NODE_ID} priority=polite "
            f"message={ANNOUNCEMENT_TEXT} result=ok"
        ),
        (
            "NATIVE_POST published_revision=1 live_nodes=3 publish_count=1 "
            "focus_requests=1 announcements=1 queued_actions=0 retained=0"
        ),
        "NATIVE_DISPOSE disposed=true retained=0 reason=disposed",
        "NATIVE_PROBE_DONE",
    ]
    if len(raw_lines) >= 10:
        for offset, expected in enumerate(expected_remaining):
            index = offset + 4
            if raw_lines[index] != expected:
                failures.append(
                    f"probe canonical line {index + 1} is malformed or contradictory: "
                    f"expected {expected!r}; observed {raw_lines[index]!r}"
                )
            normalized_lines.append(expected)
    if len(raw_lines) > 10:
        failures.append(
            f"probe emitted {len(raw_lines) - 10} unexpected stdout line(s)"
        )

    parsed = {
        "availability": "native-ready",
        "sender": sender,
        "senderKind": "unique-dbus-bus-name",
        "exitCode": 0,
        "stdoutLines": raw_lines,
        "normalizedLines": normalized_lines,
        "paths": expected_paths,
        "publish": {"revision": 1, "nodes": 3, "result": "ok"},
        "focus": {
            "revision": 1,
            "node": FOCUS_NODE_ID,
            "result": "ok",
        },
        "announcement": {
            "revision": 1,
            "node": STATUS_NODE_ID,
            "priority": "polite",
            "message": ANNOUNCEMENT_TEXT,
            "result": "ok",
        },
        "post": {
            "published_revision": 1,
            "live_nodes": 3,
            "publish_count": 1,
            "focus_requests": 1,
            "announcements": 1,
            "queued_actions": 0,
            "retained": 0,
        },
        "dispose": {
            "disposed": True,
            "retained": 0,
            "reason": "disposed",
        },
        "done": True,
    }
    return parsed, normalized_lines, failures


def classify_events(listener_result, probe_sender):
    failures = []
    raw_events = listener_result.get("events")
    callback_errors = listener_result.get("callbackErrors")
    if not isinstance(raw_events, list):
        failures.append("listener result events field is not an array")
        raw_events = []
    if not isinstance(callback_errors, list):
        failures.append("listener result callbackErrors field is not an array")
        callback_errors = ["callbackErrors field is malformed"]
    if listener_result.get("status") != "passed":
        failures.append(
            f"separate listener reported status {listener_result.get('status')!r}: "
            f"{listener_result.get('reason')}"
        )
    if callback_errors:
        failures.append(
            f"separate listener reported {len(callback_errors)} callback error(s): "
            + "; ".join(str(item) for item in callback_errors[:4])
        )

    slots = expected_event_slots()
    matched = {name: [] for name in slots}
    unrelated = []
    unexpected_sun = []
    malformed = []
    for index, event in enumerate(raw_events):
        if not isinstance(event, dict):
            malformed.append(f"listener event[{index}] is not an object")
            continue
        required = ["sender", "path", "interface", "member", "signature", "args"]
        if any(key not in event for key in required):
            malformed.append(f"listener event[{index}] is missing required fields")
            continue
        sender = event.get("sender")
        if sender == probe_sender:
            matched_slot = None
            for slot_name, expected in slots.items():
                if (
                    event.get("interface") == expected["interface"]
                    and event.get("member") == expected["member"]
                    and event.get("path") == expected["path"]
                ):
                    matched_slot = slot_name
                    break
            if matched_slot is None:
                unexpected_sun.append(event)
            else:
                matched[matched_slot].append(event)
        else:
            unrelated.append(event)

    if malformed:
        failures.extend(malformed)
    if unexpected_sun:
        failures.append(
            "probe sender emitted unexpected/unscoped event(s): "
            + ", ".join(
                f"{item.get('interface')}.{item.get('member')}@{item.get('path')}"
                for item in unexpected_sun[:6]
            )
        )

    delivered_raw = {}
    delivered_canonical = {}
    for slot_name, expected in slots.items():
        candidates = matched[slot_name]
        if len(candidates) == 0:
            failures.append(
                f"required delivered event {slot_name} on {expected['path']} was not observed"
            )
            continue
        if len(candidates) > 1:
            failures.append(
                f"required delivered event {slot_name} was observed {len(candidates)} times"
            )
            continue
        event = candidates[0]
        if event.get("signature") != expected["signature"]:
            failures.append(
                f"{slot_name} signature expected {expected['signature']!r}; "
                f"observed {event.get('signature')!r}"
            )
        if event.get("args") != expected["args"]:
            failures.append(
                f"{slot_name} payload does not match the adapter contract"
            )
        delivered_raw[slot_name] = {
            "sender": event.get("sender"),
            "path": event.get("path"),
            "interface": event.get("interface"),
            "member": event.get("member"),
            "signature": event.get("signature"),
            "args": event.get("args"),
        }
        delivered_canonical[slot_name] = {
            "path": event.get("path"),
            "interface": event.get("interface"),
            "member": event.get("member"),
            "signature": event.get("signature"),
            "args": event.get("args"),
        }

    provenance = None
    if probe_sender is not None and delivered_raw:
        focus_sender = delivered_raw.get("focusState", {}).get("sender")
        announcement_sender = delivered_raw.get("announcement", {}).get("sender")
        matches = (
            focus_sender == probe_sender
            and announcement_sender == probe_sender
            and SENDER_PATTERN.fullmatch(probe_sender) is not None
        )
        provenance = {
            "probeReportedSender": probe_sender,
            "focusStateSender": focus_sender,
            "announcementSender": announcement_sender,
            "matchesProbeReportedSender": matches,
            "senderKind": "unique-dbus-bus-name",
        }
        if not matches:
            failures.append(
                "delivered event senders do not match the probe-reported unique bus name"
            )

    return {
        "failures": failures,
        "deliveredRaw": delivered_raw,
        "deliveredCanonical": delivered_canonical,
        "provenance": provenance,
        "callbackErrors": callback_errors,
        "unrelatedEvents": unrelated,
        "unrelatedEventCount": len(unrelated),
        "unexpectedSunEvents": unexpected_sun,
        "rawEventCount": len(raw_events),
    }


class SessionState:
    def __init__(self, args, runtime_dir, display):
        self.args = args
        self.runtime_dir = runtime_dir
        self.display = display
        self.helper_proc = None
        self.listener_proc = None
        self.probe_proc = None
        self.killed_pids = set()
        self.helper_meta = None
        self.listener_ready = None
        self.listener_result = None
        self.probe_started_at = None
        self.listener_log_path = os.path.join(runtime_dir, "listener.log")
        self.helper_log_path = os.path.join(runtime_dir, "helper.log")
        self.probe_stdout_path = os.path.join(runtime_dir, "probe.stdout.log")
        self.probe_stderr_path = os.path.join(runtime_dir, "probe.stderr.log")
        self.environment = helper_environment(runtime_dir, display)
        self.failure_reason = None
        self.stage = None

    def fail(self, reason, stage=None):
        if self.failure_reason is None:
            self.failure_reason = reason
            self.stage = stage

    def build_environment(self):
        env = self.environment
        if self.helper_meta is not None:
            for key in [
                "toolkitName",
                "toolkitVersion",
                "atspiVersion",
                "giVersion",
                "pythonVersion",
            ]:
                env["versions"][key] = self.helper_meta.get(key)
            address = self.helper_meta.get("accessibilityBusAddress")
            env["dbus"]["accessibilityBusAddress"] = address
            env["dbus"]["getAddressMethod"] = self.helper_meta.get("getAddressMethod")
            if isinstance(address, str) and address.startswith("unix:path="):
                path_part = address.split(",", 1)[0].removeprefix("unix:path=")
                env["dbus"]["accessibilityBusAddressKind"] = "unix:path"
                env["dbus"]["accessibilityBusAddressUnderPrivateRuntimeDir"] = path_part.startswith(
                    self.runtime_dir.rstrip("/") + "/"
                )
            else:
                env["dbus"]["accessibilityBusAddressKind"] = "non-unix-or-malformed"

        atspi_pids = private_atspi_processes(self.runtime_dir)
        daemon_pids = []
        registry_pids = []
        for pid in atspi_pids:
            cmdline = read_proc_cmdline(pid)
            executable = os.path.basename(cmdline[0]) if cmdline else ""
            if executable in ("at-spi-bus-launcher", "dbus-daemon"):
                daemon_pids.append(pid)
            if executable == "at-spi2-registryd":
                registry_pids.append(pid)
        env["dbus"]["accessibilityDaemonPids"] = sorted(daemon_pids)
        env["dbus"]["registryDaemonPids"] = sorted(registry_pids)
        env["dbus"]["registryActive"] = bool(registry_pids)
        env["processes"]["helperPid"] = self.helper_proc.pid if self.helper_proc else None
        env["processes"]["listenerPid"] = (
            self.listener_proc.pid if self.listener_proc else None
        )
        env["processes"]["probePid"] = self.probe_proc.pid if self.probe_proc else None
        env["processes"]["separateListenerProcess"] = bool(
            self.listener_proc is not None
            and self.probe_proc is not None
            and self.listener_proc.pid != self.probe_proc.pid
        )
        env["processes"]["helperStartedBeforeListener"] = bool(
            self.helper_proc is not None and self.listener_proc is not None
        )
        ready_at = self.listener_ready.get("readyAt") if isinstance(self.listener_ready, dict) else None
        env["processes"]["listenerSubscribedBeforeProbe"] = bool(
            ready_at
            and self.probe_started_at
            and self._parse_time(ready_at) <= self._parse_time(self.probe_started_at)
        )
        env["processes"]["listenerReadyAt"] = ready_at
        env["processes"]["probeStartedAt"] = self.probe_started_at
        env["processes"]["probeStderr"] = read_text(self.probe_stderr_path, 8000)
        env["cleanup"]["killedPids"] = sorted(self.killed_pids)
        return env

    def _parse_time(self, value):
        try:
            return datetime.datetime.fromisoformat(value).timestamp()
        except Exception:
            return float("inf")

    def cleanup(self):
        terminate_subprocess(self.listener_proc, self.killed_pids)
        terminate_subprocess(self.probe_proc, self.killed_pids)
        terminate_subprocess(self.helper_proc, self.killed_pids)
        alive = [
            proc.pid
            for proc in (self.listener_proc, self.probe_proc, self.helper_proc)
            if proc is not None and proc.poll() is None
        ]
        if self.listener_proc is not None:
            self.environment["processes"]["listenerExitCode"] = self.listener_proc.poll()
        if self.helper_proc is not None:
            self.environment["processes"]["helperExitCode"] = self.helper_proc.poll()
        if self.probe_proc is not None:
            self.environment["processes"]["probeExitCode"] = self.probe_proc.poll()
        self.environment["cleanup"]["cleanupComplete"] = True
        self.environment["cleanup"]["sessionLeftoverPids"] = alive
        self.environment["cleanup"]["complete"] = len(alive) == 0
        self.environment["cleanup"]["killedPids"] = sorted(self.killed_pids)


def finish(state, status, stage, reason, observation=None):
    state.cleanup()
    environment = state.build_environment() if state.helper_meta is not None else state.environment
    environment["runtime"]["removedAfterRun"] = False
    environment["runtime"]["leftoverPidsAfterExit"] = []
    cleanup_complete = bool(environment["cleanup"].get("complete"))
    result = {
        "schemaVersion": 1,
        "kind": "moui-sun-linux-atspi-native-events-session",
        "status": status,
        "stage": stage,
        "reason": reason,
        "observation": observation if status == "passed" else None,
        "sessionEnvironment": environment,
        "helperMetadata": state.helper_meta,
        "helperLog": read_text(state.helper_log_path, 12000),
        "listenerLog": read_text(state.listener_log_path, 12000),
        "probeStdout": read_text(state.probe_stdout_path, 12000),
        "probeStderr": read_text(state.probe_stderr_path, 12000),
        "cleanup": environment["cleanup"],
    }
    write_json_atomic(state.args.result, result)
    print(
        f"SESSION_{status.upper()} status={status} stage={stage or 'none'} reason={reason}",
        flush=True,
    )
    return 0 if status in ("passed", "skipped") else 1


def wait_for_json(path, proc, timeout):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if os.path.exists(path):
            try:
                payload = read_json(path)
                if isinstance(payload, dict) and payload.get("ready") is True:
                    return payload
            except (OSError, json.JSONDecodeError):
                pass
        if proc.poll() is not None:
            break
        time.sleep(0.05)
    return None


def run_session(args):
    runtime_dir = os.environ.get("XDG_RUNTIME_DIR") or os.environ.get(
        "MOUI_NATIVE_EVENTS_RUNTIME_DIR", ""
    )
    display = os.environ.get("DISPLAY") or None
    if not runtime_dir or not os.path.isdir(runtime_dir):
        # Create a minimal state without writing logs into an invalid directory.
        result = {
            "schemaVersion": 1,
            "kind": "moui-sun-linux-atspi-native-events-session",
            "status": "skipped",
            "stage": "tooling",
            "reason": "SKIP: private XDG_RUNTIME_DIR is unavailable",
            "observation": None,
            "sessionEnvironment": None,
            "helperMetadata": None,
            "helperLog": "",
            "listenerLog": "",
            "probeStdout": "",
            "probeStderr": "",
            "cleanup": None,
        }
        write_json_atomic(args.result, result)
        print("SESSION_SKIPPED status=skipped stage=tooling reason=private runtime unavailable", flush=True)
        return 0

    state = SessionState(args, runtime_dir, display)
    if not display or not display.startswith(":"):
        return finish(
            state,
            "skipped",
            "display",
            "SKIP: private Xvfb DISPLAY is unset or invalid",
        )

    helper_meta_path = os.path.join(runtime_dir, "helper-meta.json")
    helper_log = open(state.helper_log_path, "wb")
    try:
        state.helper_proc = subprocess.Popen(
            [sys.executable, BUS_HELPER, "--meta", helper_meta_path],
            cwd=os.path.dirname(os.path.dirname(SCRIPT_DIR)),
            env={**os.environ, "PYTHONUNBUFFERED": "1"},
            stdout=helper_log,
            stderr=subprocess.STDOUT,
        )
    finally:
        helper_log.close()
    state.helper_meta = wait_for_json(helper_meta_path, state.helper_proc, HELPER_READY_TIMEOUT)
    if state.helper_meta is None:
        helper_log_text = read_text(state.helper_log_path)
        unavailable = environment_skip_from_log(helper_log_text)
        if unavailable is not None:
            stage, reason = unavailable
            return finish(state, "skipped", stage, reason)
        return finish(
            state,
            "failed",
            None,
            f"GTK3 helper did not become ready within {HELPER_READY_TIMEOUT:.1f}s "
            f"(exit={state.helper_proc.poll()}, see helper.log)",
        )

    address = state.helper_meta.get("accessibilityBusAddress")
    if (
        not isinstance(address, str)
        or not address.startswith("unix:path=")
        or not address.split(",", 1)[0].removeprefix("unix:path=").startswith(
            runtime_dir.rstrip("/") + "/"
        )
    ):
        return finish(
            state,
            "skipped",
            "bus",
            "SKIP: private AT-SPI accessibility bus did not start under the private XDG_RUNTIME_DIR",
        )

    listener_ready_path = os.path.join(runtime_dir, "listener-ready.json")
    listener_result_path = os.path.join(runtime_dir, "listener-result.json")
    listener_log = open(state.listener_log_path, "wb")
    try:
        state.listener_proc = subprocess.Popen(
            [
                sys.executable,
                LISTENER,
                "--address",
                address,
                "--ready",
                listener_ready_path,
                "--result",
                listener_result_path,
            ],
            cwd=os.path.dirname(os.path.dirname(SCRIPT_DIR)),
            env={**os.environ, "PYTHONUNBUFFERED": "1"},
            stdout=listener_log,
            stderr=subprocess.STDOUT,
        )
    finally:
        listener_log.close()
    state.listener_ready = wait_for_json(
        listener_ready_path, state.listener_proc, LISTENER_READY_TIMEOUT
    )
    if state.listener_ready is None:
        listener_log_text = read_text(state.listener_log_path)
        unavailable = environment_skip_from_log(listener_log_text)
        if unavailable is not None and unavailable[0] in ("tooling", "bus"):
            stage, reason = unavailable
            return finish(state, "skipped", stage, reason)
        return finish(
            state,
            "failed",
            None,
            f"separate listener did not subscribe within {LISTENER_READY_TIMEOUT:.1f}s "
            f"(exit={state.listener_proc.poll()}, see listener.log)",
        )

    probe_binary = os.environ.get("MOUI_LINUX_NATIVE_PROBE", "")
    if not probe_binary or not os.path.exists(probe_binary):
        return finish(
            state,
            "failed",
            None,
            "built MoonBit Linux native events probe binary is unavailable",
        )

    state.probe_started_at = utc_now()
    probe_stdout = open(state.probe_stdout_path, "wb")
    probe_stderr = open(state.probe_stderr_path, "wb")
    try:
        state.probe_proc = subprocess.Popen(
            [probe_binary],
            cwd=os.path.dirname(os.path.dirname(SCRIPT_DIR)),
            env={**os.environ, "PYTHONUNBUFFERED": "1"},
            stdout=probe_stdout,
            stderr=probe_stderr,
        )
    finally:
        probe_stdout.close()
        probe_stderr.close()
    try:
        state.probe_proc.wait(timeout=PROBE_TIMEOUT)
    except subprocess.TimeoutExpired:
        terminate_subprocess(state.probe_proc, state.killed_pids)
        return finish(
            state,
            "failed",
            None,
            f"Sun native events probe timed out after {PROBE_TIMEOUT:.1f}s",
        )

    # Let the listener main loop dispatch the terminal signals before shutdown.
    time.sleep(0.35)
    terminate_subprocess(state.listener_proc, state.killed_pids)

    probe_exit = state.probe_proc.returncode
    probe_stdout_text = read_text(state.probe_stdout_path)
    probe_stderr_text = read_text(state.probe_stderr_path)
    if state.listener_proc.poll() is None:
        terminate_subprocess(state.listener_proc, state.killed_pids)
    else:
        # Ensure the listener result exists after its normal SIGTERM shutdown.
        if not os.path.exists(listener_result_path):
            return finish(
                state,
                "failed",
                None,
                f"separate listener exited (exit={state.listener_proc.returncode}) without writing its result",
            )

    explicit_skip_lines = [
        line for line in probe_stdout_text.splitlines() if line.startswith("SKIP:")
    ]
    if probe_exit == 0 and len(explicit_skip_lines) == 1:
        skip_reason = explicit_skip_lines[0]
        if "unavailable" in skip_reason.lower() or "not reachable" in skip_reason.lower():
            return finish(state, "skipped", "bus", skip_reason)
        return finish(
            state,
            "skipped",
            "bridge",
            skip_reason,
        )
    if probe_exit != 0:
        failure_lines = [
            line for line in probe_stdout_text.splitlines() if line.startswith("FAIL:")
        ]
        detail = "; ".join(failure_lines) if failure_lines else probe_stderr_text.strip()
        return finish(
            state,
            "failed",
            None,
            f"Sun native events probe exited with code {probe_exit}"
            + (f": {detail[:1600]}" if detail else " without a FAIL line"),
        )

    parsed_probe, normalized_probe_lines, probe_failures = parse_probe(probe_stdout_text)
    if probe_failures:
        return finish(
            state,
            "failed",
            None,
            "probe canonical output failed validation: " + "; ".join(probe_failures[:6]),
        )

    if not os.path.exists(listener_result_path):
        return finish(
            state,
            "failed",
            None,
            "separate listener did not write its result file",
        )
    try:
        listener_result = read_json(listener_result_path)
    except Exception as error:
        return finish(
            state,
            "failed",
            None,
            f"listener result JSON could not be parsed: {error}",
        )
    if not isinstance(listener_result, dict):
        return finish(
            state,
            "failed",
            None,
            "listener result JSON is not an object",
        )
    state.listener_result = listener_result

    classified = classify_events(listener_result, parsed_probe["sender"])
    if classified["failures"]:
        return finish(
            state,
            "failed",
            None,
            "delivered-event validation failed: " + "; ".join(classified["failures"][:8]),
        )

    state.environment = state.build_environment()
    if not state.listener_ready.get("subscribed") is True:
        return finish(
            state,
            "failed",
            None,
            "listener readiness did not prove prior subscription",
        )
    if (
        not state.environment["dbus"]["sessionBusPrivate"]
        or not state.environment["dbus"]["accessibilityBusAddressUnderPrivateRuntimeDir"]
    ):
        return finish(
            state,
            "failed",
            None,
            "private D-Bus/accessibility-bus provenance is incomplete or contradictory",
        )
    if not state.environment["dbus"]["registryActive"]:
        return finish(
            state,
            "failed",
            None,
            "AT-SPI registry daemon is not active on the private accessibility bus",
        )

    canonical_facts = {
        "normalizedProbeLines": normalized_probe_lines,
        "deliveredEvents": classified["deliveredCanonical"],
    }
    observation = {
        "probe": parsed_probe,
        "listener": {
            "pid": state.listener_proc.pid,
            "subscribed": True,
            "readyAt": state.listener_ready.get("readyAt"),
            "subscriptionScope": "all-signals-on-private-accessibility-bus",
            "readyBeforeProbeStart": state.environment["processes"][
                "listenerSubscribedBeforeProbe"
            ],
        },
        "deliveredEvents": classified["deliveredRaw"],
        "senderProvenance": classified["provenance"],
        "callbackErrors": classified["callbackErrors"],
        "rawEventCount": classified["rawEventCount"],
        "unrelatedEventCount": classified["unrelatedEventCount"],
        "unrelatedEvents": classified["unrelatedEvents"][:64],
        "unrelatedEventsTruncated": classified["unrelatedEventCount"] > 64,
        "unexpectedSunEvents": classified["unexpectedSunEvents"],
        "canonicalFacts": canonical_facts,
    }
    return finish(
        state,
        "passed",
        None,
        "separate listener observed Sun adapter focus StateChanged and Announcement events; "
        "probe exited cleanly with zero retained nodes",
        observation,
    )


def main():
    args = parse_args()
    try:
        return run_session(args)
    except Exception as error:
        result = {
            "schemaVersion": 1,
            "kind": "moui-sun-linux-atspi-native-events-session",
            "status": "failed",
            "stage": None,
            "reason": f"private-session orchestrator failed: {error}",
            "observation": None,
            "sessionEnvironment": None,
            "helperMetadata": None,
            "helperLog": "",
            "listenerLog": "",
            "probeStdout": "",
            "probeStderr": "",
            "cleanup": None,
        }
        write_json_atomic(args.result, result)
        print(f"SESSION_FAILED status=failed reason={result['reason']}", flush=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
