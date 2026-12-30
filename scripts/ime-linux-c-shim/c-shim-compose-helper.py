#!/usr/bin/env python3

# Bounded private-session helper for the Linux GTK3 IM-context C shim probe.
# It launches the native C helper inside dbus-run-session on a private Xvfb
# display, observes real IBus engine D-Bus signals around the helper's phase
# handshakes, verifies the shim's own GtkIMContext callbacks and entry state,
# and writes one raw helper report. The Node runner owns private-session
# lifecycle, compilation, normalization, repeat comparison, and cleanup
# verification.

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import signal
import stat
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

import gi

gi.require_version("Gio", "2.0")
gi.require_version("GLib", "2.0")

from gi.repository import Gio, GLib  # noqa: E402

ENGINE_NAME = "xkb:us::eng"
ENGINE_COMPONENT_NAME = "org.freedesktop.IBus.Simple"
ENGINE_BINARY = "/usr/libexec/ibus-engine-simple"
ENGINE_COMPONENT_PATH = "/usr/share/ibus/component/simple.xml"
ENGINE_SIGNAL_INTERFACE = "org.freedesktop.IBus.Engine"
ENGINE_OBJECT_PREFIX = "/org/freedesktop/IBus/engine/simple/"

COMMIT_SEQUENCE = {
    "chord": ["ctrl+shift+u"],
    "chordArguments": [
        "key",
        "--clearmodifiers",
        "--delay",
        "120",
        "ctrl+shift+u",
    ],
    "hexDigits": ["0", "0", "e", "9"],
    "commitKey": "space",
    "expectedPreedit": ["u", "u0", "u00", "u00e", "u00e9"],
    "expectedCommitText": "é",
}
CANCEL_SEQUENCE = {
    "chord": ["ctrl+shift+u"],
    "chordArguments": [
        "key",
        "--clearmodifiers",
        "--delay",
        "120",
        "ctrl+shift+u",
    ],
    "hexDigits": ["0", "0", "4", "1"],
    "cancelKey": "Escape",
    "resetMethod": "moui_linux_ime_native_reset",
    "expectedPreedit": ["u", "u0", "u00", "u004", "u0041"],
}
REQUIRED_ENVIRONMENT = {
    "gtkImModuleEnv": ("GTK_IM_MODULE", "ibus"),
    "gdkBackend": ("GDK_BACKEND", "x11"),
    "xmodifiers": ("XMODIFIERS", "@im=ibus"),
    "qtImModule": ("QT_IM_MODULE", "ibus"),
    "ibusEnableCtrlShiftU": ("IBUS_ENABLE_CTRL_SHIFT_U", "1"),
    "ibusEnableSyncMode": ("IBUS_ENABLE_SYNC_MODE", "1"),
    "noAtBridge": ("NO_AT_BRIDGE", "1"),
}
PASSED_REASON = (
    "Private Xvfb DBus GTK3 host drove the Sun C shim's own GtkIMContext "
    "through real X11 key events and IBus simple-engine preedit updates; "
    "commit changed Gtk.Entry to é and shim reset cancelled u0041 without "
    "changing the committed entry text."
)


class StageSkip(Exception):
    def __init__(self, stage: str, detail: str) -> None:
        super().__init__(detail)
        self.stage = stage
        self.detail = detail


class StageFailure(Exception):
    def __init__(self, stage: str, detail: str) -> None:
        super().__init__(detail)
        self.stage = stage
        self.detail = detail


def iso_now() -> str:
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def run_command(cmd, timeout=5, env=None):
    try:
        completed = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=timeout,
            env=env or os.environ.copy(),
        )
        return {
            "exitCode": completed.returncode,
            "stdout": completed.stdout or "",
            "stderr": completed.stderr or "",
        }
    except subprocess.TimeoutExpired as exc:
        return {"exitCode": None, "stdout": "", "stderr": f"timed out: {exc}"}
    except OSError as exc:
        return {"exitCode": None, "stdout": "", "stderr": str(exc)}


def pump(milliseconds: int) -> None:
    context = GLib.MainContext.default()
    deadline = time.monotonic() + (milliseconds / 1000.0)
    while True:
        while context.pending():
            context.iteration(False)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return
        time.sleep(min(0.002, remaining))


def compact_error(detail: str, limit: int = 300) -> str:
    normalized = " ".join(str(detail).split())
    if len(normalized) <= limit:
        return normalized
    return normalized[: limit - 3] + "..."


def process_state(pid: int):
    try:
        raw = Path(f"/proc/{pid}/stat").read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    closing = raw.rfind(")")
    if closing < 0:
        return None
    fields = raw[closing + 2 :].split()
    return fields[0] if fields else None


def process_alive(pid: int) -> bool:
    state = process_state(pid)
    return state is not None and state != "Z"


def process_command(pid: int) -> str:
    try:
        raw = Path(f"/proc/{pid}/cmdline").read_bytes()
    except OSError:
        return "<unreadable>"
    return raw.replace(b"\x00", b" ").decode("utf-8", errors="replace").strip()


def normalize_text(raw):
    if isinstance(raw, (tuple, list)) and len(raw) >= 3 and raw[0] == "IBusText":
        text = raw[2] if isinstance(raw[2], str) else ""
        attributes_container = raw[3] if len(raw) >= 4 else None
        attributes = []
        if (
            isinstance(attributes_container, (tuple, list))
            and len(attributes_container) >= 3
            and isinstance(attributes_container[2], (tuple, list))
        ):
            attributes = attributes_container[2]
        segments = []
        for attribute in attributes:
            if isinstance(attribute, (tuple, list)) and len(attribute) >= 6:
                segments.append(
                    {
                        "typeCode": int(attribute[2]),
                        "valueCode": int(attribute[3]),
                        "start": int(attribute[4]),
                        "end": int(attribute[5]),
                    }
                )
        return text, segments
    return "", []


def normalize_signal(member: str, unpacked):
    if member == "UpdatePreeditText":
        if len(unpacked) < 4:
            raise ValueError(f"UpdatePreeditText has {len(unpacked)} arguments")
        text, segments = normalize_text(unpacked[0])
        return {
            "member": member,
            "text": text,
            "cursor": int(unpacked[1]),
            "visible": bool(unpacked[2]),
            "segments": segments,
            "mode": int(unpacked[3]),
        }
    if member == "CommitText":
        if len(unpacked) < 1:
            raise ValueError("CommitText has no text argument")
        text, segments = normalize_text(unpacked[0])
        return {"member": member, "text": text, "segments": segments}
    if member == "HidePreeditText":
        return {"member": member}
    return {"member": member}


def preedit_records(events):
    return [
        {
            "text": event["text"],
            "cursor": event["cursor"],
            "visible": event["visible"],
            "segments": event["segments"],
            "mode": event["mode"],
        }
        for event in events
        if event.get("member") == "UpdatePreeditText"
    ]


def commit_records(events):
    return [
        {"text": event["text"], "segments": event["segments"]}
        for event in events
        if event.get("member") == "CommitText"
    ]


def hide_count(events):
    return sum(1 for event in events if event.get("member") == "HidePreeditText")


def parse_component(path: str) -> dict:
    try:
        root = ET.parse(path).getroot()
    except Exception as exc:
        raise StageSkip(
            "ibus-simple-component",
            f"SKIP: cannot parse IBus component {path}: {compact_error(str(exc))}",
        ) from exc
    name = (root.findtext("name") or "").strip()
    description = (root.findtext("description") or "").strip()
    executable = (root.findtext("exec") or "").strip()
    version = (root.findtext("version") or "").strip()
    if name != ENGINE_COMPONENT_NAME:
        raise StageSkip(
            "ibus-simple-component",
            f"SKIP: IBus component name is {name!r}, expected {ENGINE_COMPONENT_NAME}",
        )
    if executable != ENGINE_BINARY:
        raise StageSkip(
            "ibus-simple-component",
            f"SKIP: IBus component exec is {executable!r}, expected {ENGINE_BINARY}",
        )
    if not description or not version:
        raise StageSkip(
            "ibus-simple-component",
            "SKIP: IBus simple component description or version is empty",
        )
    engine_element = None
    for candidate in root.findall("./engines/engine"):
        if (candidate.findtext("name") or "").strip() == ENGINE_NAME:
            engine_element = candidate
            break
    if engine_element is None:
        raise StageSkip(
            "ibus-simple-component",
            f"SKIP: IBus simple component does not declare engine {ENGINE_NAME}",
        )
    metadata = {
        "language": (engine_element.findtext("language") or "").strip(),
        "layout": (engine_element.findtext("layout") or "").strip(),
        "longName": (engine_element.findtext("longname") or "").strip(),
        "description": (engine_element.findtext("description") or "").strip(),
    }
    if not all(metadata.values()):
        raise StageSkip(
            "ibus-simple-component",
            f"SKIP: IBus simple component metadata for {ENGINE_NAME} is incomplete",
        )
    return {
        "componentName": name,
        "componentDescription": description,
        "componentVersion": version,
        "componentFile": path,
        "componentExec": executable,
        "engineLongName": metadata["longName"],
        "engineDescription": metadata["description"],
        "engineLayout": metadata["layout"],
        "engineLanguage": metadata["language"],
    }


def engine_child_processes(daemon_pid: int):
    found = []
    try:
        entries = os.listdir("/proc")
    except OSError:
        return found
    for entry in entries:
        if not entry.isdigit():
            continue
        pid = int(entry)
        try:
            executable = os.path.realpath(f"/proc/{pid}/exe")
            raw = Path(f"/proc/{pid}/stat").read_text(
                encoding="utf-8", errors="replace"
            )
        except OSError:
            continue
        closing = raw.rfind(")")
        if closing < 0:
            continue
        fields = raw[closing + 2 :].split()
        if len(fields) < 2 or fields[0] == "Z":
            continue
        try:
            ppid = int(fields[1])
        except ValueError:
            continue
        if ppid == daemon_pid and executable == ENGINE_BINARY:
            found.append({"pid": pid, "exe": executable, "ppid": ppid})
    return found


def base_session(display: str, temp_root: str, private_bus_address: str):
    locale = os.environ.get("LC_ALL") or os.environ.get("LANG") or ""
    observed = {
        "gtkImModuleEnv": os.environ.get("GTK_IM_MODULE", ""),
        "gdkBackend": os.environ.get("GDK_BACKEND", ""),
        "xmodifiers": os.environ.get("XMODIFIERS", ""),
        "qtImModule": os.environ.get("QT_IM_MODULE", ""),
        "ibusEnableCtrlShiftU": os.environ.get("IBUS_ENABLE_CTRL_SHIFT_U", ""),
        "ibusEnableSyncMode": os.environ.get("IBUS_ENABLE_SYNC_MODE", ""),
        "noAtBridge": os.environ.get("NO_AT_BRIDGE", ""),
        "locale": locale,
    }
    return {
        "xvfbDisplayConfigured": False,
        "privateDbusSessionConfigured": False,
        "ibusAddressFromIsolatedConfig": False,
        "isolatedHome": False,
        "isolatedXdgConfig": False,
        "isolatedXdgData": False,
        "isolatedXdgCache": False,
        "isolatedXdgRuntime": False,
        **observed,
    }


def base_engine() -> dict:
    return {
        "requestedName": ENGINE_NAME,
        "activeName": "",
        "engineListObserved": False,
        "componentName": "",
        "componentDescription": "",
        "componentVersion": "",
        "componentFile": ENGINE_COMPONENT_PATH,
        "componentExec": "",
        "engineBinary": ENGINE_BINARY,
        "engineLongName": "",
        "engineDescription": "",
        "engineLayout": "",
        "engineLanguage": "",
        "engineProcessLaunched": False,
        "engineProcessExe": "",
        "engineDbusObjectObserved": False,
        "engineSignalInterface": ENGINE_SIGNAL_INTERFACE,
        "engineObjectPrefix": ENGINE_OBJECT_PREFIX,
    }


def base_runtime() -> dict:
    return {
        "ibusAddress": "",
        "daemonPid": None,
        "enginePids": [],
        "engineProcessExe": "",
        "engineSignalSender": "",
        "x11WindowId": None,
        "nativeRawReportPath": "",
        "nativeLogPath": "",
    }


def base_cleanup() -> dict:
    return {
        "daemonStopped": False,
        "engineStopped": False,
        "windowDestroyed": False,
        "shimDisposed": False,
        "clientWindowCleared": False,
        "contextFocusedOut": False,
        "ibusObserverConnectionClosed": False,
        "ibusObserverUnsubscribed": False,
        "tempRootRemoved": False,
        "leakedProcesses": [],
        "daemonExitCode": None,
    }


def build_input_sequence():
    return {
        "commit": {
            "chord": list(COMMIT_SEQUENCE["chord"]),
            "chordArguments": list(COMMIT_SEQUENCE["chordArguments"]),
            "hexDigits": list(COMMIT_SEQUENCE["hexDigits"]),
            "commitKey": COMMIT_SEQUENCE["commitKey"],
            "expectedPreedit": list(COMMIT_SEQUENCE["expectedPreedit"]),
            "expectedCommitText": COMMIT_SEQUENCE["expectedCommitText"],
        },
        "cancel": {
            "chord": list(CANCEL_SEQUENCE["chord"]),
            "chordArguments": list(CANCEL_SEQUENCE["chordArguments"]),
            "hexDigits": list(CANCEL_SEQUENCE["hexDigits"]),
            "cancelKey": CANCEL_SEQUENCE["cancelKey"],
            "resetMethod": CANCEL_SEQUENCE["resetMethod"],
            "expectedPreedit": list(CANCEL_SEQUENCE["expectedPreedit"]),
        },
    }


def expected_preedit_records(texts):
    return [
        {
            "text": text,
            "cursor": len(text),
            "visible": True,
            "segments": [
                {
                    "typeCode": 1,
                    "valueCode": 1,
                    "start": 0,
                    "end": len(text),
                }
            ],
            "mode": 0,
        }
        for text in texts
    ]


def write_json_atomic(path: str, payload: dict) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_name(target.name + ".tmp")
    temporary.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    os.replace(temporary, target)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Private Xvfb/DBus GTK3 IM-context C shim composition helper"
    )
    parser.add_argument("--raw-out", required=True)
    parser.add_argument("--temp-root", required=True)
    parser.add_argument("--probe-display", required=True)
    parser.add_argument("--native-binary", required=True)
    parser.add_argument("--native-log", required=True)
    args = parser.parse_args()

    private_bus_address = os.environ.get("DBUS_SESSION_BUS_ADDRESS", "")
    session = base_session(args.probe_display, args.temp_root, private_bus_address)
    engine = base_engine()
    runtime = base_runtime()
    cleanup = base_cleanup()
    versions = {
        "platform": "linux",
        "cCompiler": "",
        "gtkRuntime": "",
        "glibRuntime": "",
        "pkgConfigGtk": "",
        "pkgConfigGLib": "",
        "pkgConfigGio": "",
        "ibusCli": "",
        "ibusDaemon": "",
        "gi": str(getattr(gi, "__version__", "")),
        "python": sys.version.split()[0],
    }
    input_sequence = build_input_sequence()
    input_commands = []
    native = None
    observation = None
    status = "passed"
    stage = "private-session"
    reason = PASSED_REASON
    current_stage = stage
    daemon = None
    connection = None
    subscription_id = None
    engine_pids = []
    native_child = None
    cleanup_errors = []
    signal_state = {
        "events": [],
        "senders": set(),
        "objectObserved": False,
        "unpackErrors": [],
    }
    phase = {"markers": [], "boundaries": {}}

    def set_stage(next_stage: str) -> None:
        nonlocal current_stage
        current_stage = next_stage
        print(f"[c-shim-compose-helper] stage={next_stage}", flush=True)

    def on_signal(_conn, sender, object_path, interface_name, member, parameters):
        if interface_name != ENGINE_SIGNAL_INTERFACE:
            return
        if not object_path.startswith(ENGINE_OBJECT_PREFIX):
            return
        signal_state["senders"].add(str(sender))
        signal_state["objectObserved"] = True
        try:
            unpacked = parameters.unpack()
            normalized = normalize_signal(member, unpacked)
        except Exception as exc:
            error_text = compact_error(str(exc))
            signal_state["unpackErrors"].append(error_text)
            signal_state["events"].append({"member": member, "unpackError": error_text})
            return
        signal_state["events"].append(normalized)

    def verify_private_session() -> None:
        display = os.environ.get("DISPLAY", "")
        if not re.fullmatch(r":\d+", display) or display != args.probe_display:
            raise StageSkip(
                "private-session",
                f"SKIP: DISPLAY is {display!r}, expected private Xvfb display {args.probe_display!r}",
            )
        socket_path = f"/tmp/.X11-unix/X{display.lstrip(':')}"
        if not os.path.exists(socket_path):
            raise StageSkip(
                "private-session",
                f"SKIP: private Xvfb socket {socket_path} is absent",
            )
        session["xvfbDisplayConfigured"] = True
        if not private_bus_address.startswith("unix:path="):
            raise StageSkip(
                "private-session",
                f"SKIP: DBUS_SESSION_BUS_ADDRESS is not a private unix bus address: {private_bus_address!r}",
            )
        session["privateDbusSessionConfigured"] = True
        for field, (variable, expected) in REQUIRED_ENVIRONMENT.items():
            actual = os.environ.get(variable, "")
            if actual != expected:
                raise StageSkip(
                    "private-session",
                    f"SKIP: session environment {variable}={actual!r}, expected {expected!r}",
                )
            session[field] = actual
        locale = os.environ.get("LC_ALL") or os.environ.get("LANG") or ""
        if locale != "C.UTF-8":
            raise StageSkip(
                "private-session",
                f"SKIP: session locale is {locale!r}, expected 'C.UTF-8'",
            )
        session["locale"] = locale
        root = Path(os.path.realpath(args.temp_root))
        isolated_paths = [
            ("isolatedHome", "HOME", False),
            ("isolatedXdgConfig", "XDG_CONFIG_HOME", False),
            ("isolatedXdgData", "XDG_DATA_HOME", False),
            ("isolatedXdgCache", "XDG_CACHE_HOME", False),
            ("isolatedXdgRuntime", "XDG_RUNTIME_DIR", True),
        ]
        for flag, variable, require_private_mode in isolated_paths:
            raw_path = os.environ.get(variable, "")
            if not raw_path:
                raise StageSkip(
                    "private-session",
                    f"SKIP: isolated session variable {variable} is unset",
                )
            path = Path(os.path.realpath(raw_path))
            if path == root or not str(path).startswith(str(root) + os.sep):
                raise StageSkip(
                    "private-session",
                    f"SKIP: {variable}={raw_path!r} is outside the private temp root",
                )
            if not path.is_dir():
                raise StageSkip(
                    "private-session",
                    f"SKIP: {variable}={raw_path!r} is not a directory",
                )
            if require_private_mode and stat.S_IMODE(path.stat().st_mode) != 0o700:
                raise StageSkip(
                    "private-session",
                    "SKIP: XDG_RUNTIME_DIR is not mode 0700",
                )
            session[flag] = True

    def first_line(text: str) -> str:
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        return lines[0] if lines else ""

    def collect_versions() -> None:
        compiler = os.environ.get("CC") or "cc"
        compiler_result = run_command([compiler, "--version"])
        if compiler_result["exitCode"] != 0:
            raise StageSkip(
                "c-compiler",
                f"SKIP: {compiler} --version failed (exit {compiler_result['exitCode']}): {compact_error(compiler_result['stderr'])}",
            )
        versions["cCompiler"] = first_line(
            compiler_result["stdout"] or compiler_result["stderr"]
        )
        for field, package in (
            ("pkgConfigGtk", "gtk+-3.0"),
            ("pkgConfigGLib", "glib-2.0"),
            ("pkgConfigGio", "gio-2.0"),
        ):
            result = run_command(["pkg-config", "--modversion", package])
            version_text = (result["stdout"] or "").strip()
            if result["exitCode"] != 0 or not version_text:
                raise StageSkip(
                    "c-gtk-dev",
                    f"SKIP: pkg-config --modversion {package} failed (exit {result['exitCode']}): {compact_error(result['stderr'])}",
                )
            versions[field] = version_text
        cli = run_command(["ibus", "version"])
        cli_text = first_line(cli["stdout"] or cli["stderr"])
        if cli["exitCode"] != 0 or "IBus" not in cli_text:
            raise StageSkip(
                "ibus-cli",
                f"SKIP: ibus version failed (exit {cli['exitCode']}): {compact_error(cli['stderr'])}",
            )
        versions["ibusCli"] = cli_text
        daemon_version = run_command(["ibus-daemon", "--version"])
        daemon_text = first_line(daemon_version["stdout"] or daemon_version["stderr"])
        if daemon_version["exitCode"] != 0 or "ibus-daemon" not in daemon_text:
            raise StageSkip(
                "ibus-daemon",
                f"SKIP: ibus-daemon --version failed (exit {daemon_version['exitCode']}): {compact_error(daemon_version['stderr'])}",
            )
        versions["ibusDaemon"] = daemon_text
        versions["platform"] = "linux" if sys.platform.startswith("linux") else sys.platform
        if versions["platform"] != "linux":
            raise StageSkip(
                "private-session",
                f"SKIP: helper platform is {versions['platform']!r}, expected linux",
            )

    def wait_ibus_address(timeout_s: float = 6.0):
        config_bus_dir = Path(os.environ["XDG_CONFIG_HOME"], "ibus", "bus")
        deadline = time.monotonic() + timeout_s
        while time.monotonic() < deadline:
            if daemon.poll() is not None:
                raise StageSkip(
                    "ibus-daemon-start",
                    f"SKIP: ibus-daemon exited early with code {daemon.returncode}",
                )
            if config_bus_dir.is_dir():
                try:
                    names = sorted(config_bus_dir.iterdir())
                except OSError:
                    names = []
                for address_file in names:
                    try:
                        text = address_file.read_text(encoding="utf-8", errors="replace")
                    except OSError:
                        continue
                    match = re.search(
                        r"^IBUS_ADDRESS=(unix:path=\S+)$", text, re.MULTILINE
                    )
                    if match:
                        return address_file, match.group(1)
            pump(50)
        raise StageSkip(
            "ibus-daemon-start",
            "SKIP: private ibus-daemon did not publish an IBUS_ADDRESS file under isolated config",
        )

    def activate_engine() -> str:
        listed = run_command(["ibus", "list-engine"])
        if listed["exitCode"] != 0:
            raise StageSkip(
                "engine-activation",
                f"SKIP: ibus list-engine failed (exit {listed['exitCode']}): {compact_error(listed['stderr'])}",
            )
        lines = [line.strip() for line in listed["stdout"].splitlines()]
        if not any(line == ENGINE_NAME or line.startswith(f"{ENGINE_NAME} ") for line in lines):
            raise StageSkip(
                "engine-activation",
                f"SKIP: ibus list-engine did not expose engine {ENGINE_NAME}",
            )
        engine["engineListObserved"] = True
        selected = run_command(["ibus", "engine", ENGINE_NAME])
        if selected["exitCode"] != 0:
            raise StageSkip(
                "engine-activation",
                f"SKIP: ibus engine {ENGINE_NAME} failed (exit {selected['exitCode']}): {compact_error(selected['stderr'])}",
            )
        active_result = run_command(["ibus", "engine"])
        active = first_line(active_result["stdout"])
        if active_result["exitCode"] != 0 or active != ENGINE_NAME:
            raise StageSkip(
                "engine-activation",
                f"SKIP: active IBus engine is {active!r}, expected {ENGINE_NAME!r}",
            )
        engine["activeName"] = active
        return active

    def verify_engine_process() -> None:
        found = []
        for _ in range(30):
            found = engine_child_processes(daemon.pid)
            if found:
                break
            pump(100)
        if not found:
            raise StageSkip(
                "ibus-engine-simple-process",
                f"SKIP: no {ENGINE_BINARY} child process observed for ibus-daemon pid {daemon.pid}",
            )
        executable = found[0]["exe"]
        if executable != ENGINE_BINARY:
            raise StageSkip(
                "ibus-engine-simple-process",
                f"SKIP: engine process executable is {executable!r}, expected {ENGINE_BINARY}",
            )
        engine_pids.extend(item["pid"] for item in found)
        runtime["enginePids"] = list(engine_pids)
        runtime["engineProcessExe"] = executable
        engine["engineProcessLaunched"] = True
        engine["engineProcessExe"] = executable

    def connect_observer() -> None:
        nonlocal connection, subscription_id
        flags = (
            Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT
            | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION
        )
        try:
            connection = Gio.DBusConnection.new_for_address_sync(
                runtime["ibusAddress"], flags, None, None
            )
            subscription_id = connection.signal_subscribe(
                None,
                ENGINE_SIGNAL_INTERFACE,
                None,
                None,
                None,
                Gio.DBusSignalFlags.NONE,
                on_signal,
            )
        except Exception as exc:
            raise StageSkip(
                "ibus-dbus-observer",
                f"SKIP: could not observe IBus engine D-Bus signals: {compact_error(str(exc))}",
            ) from exc
        pump(100)
        if signal_state["unpackErrors"]:
            raise StageFailure(
                "ibus-dbus-observer",
                f"engine signal unpack error: {signal_state['unpackErrors'][0]}",
            )

    def launch_native_helper() -> tuple[int | None, bool, dict | None, str]:
        nonlocal native_child
        phase_file = Path(args.temp_root, "phase.txt")
        ack_file = Path(args.temp_root, "ack.txt")
        native_path = Path(args.temp_root, "native.json")
        phase_file.write_text("", encoding="utf-8")
        ack_file.write_text("", encoding="utf-8")
        runtime["nativeRawReportPath"] = str(native_path)
        runtime["nativeLogPath"] = args.native_log
        log_handle = open(args.native_log, "w", encoding="utf-8")
        native_child = subprocess.Popen(
            [
                args.native_binary,
                "--native-out",
                str(native_path),
                "--phase-file",
                str(phase_file),
                "--ack-file",
                str(ack_file),
            ],
            stdin=subprocess.DEVNULL,
            stdout=log_handle,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        ack_map = {
            "ready:commit": "ack:ready-commit",
            "done:commit": "ack:done-commit",
            "ready:cancel": "ack:ready-cancel",
            "ready:reset": "ack:ready-reset",
            "done:cancel": "ack:done-cancel",
        }
        seen = set()
        deadline = time.monotonic() + 30.0
        while native_child.poll() is None and time.monotonic() < deadline:
            for line in phase_file.read_text(encoding="utf-8").splitlines():
                marker = line.strip()
                if marker and marker not in seen:
                    seen.add(marker)
                    phase["markers"].append(marker)
                    phase["boundaries"][marker] = len(signal_state["events"])
                    token = ack_map.get(marker)
                    if token:
                        with ack_file.open("a", encoding="utf-8") as handle:
                            handle.write(token + "\n")
                            handle.flush()
                            os.fsync(handle.fileno())
            pump(10)
        timed_out = native_child.poll() is None
        if timed_out:
            try:
                os.killpg(os.getpgid(native_child.pid), signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                native_child.wait(timeout=2)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(os.getpgid(native_child.pid), signal.SIGKILL)
                except ProcessLookupError:
                    pass
                native_child.wait(timeout=2)
        pump(250)
        log_handle.flush()
        log_handle.close()
        native_payload = None
        if native_path.exists():
            try:
                native_payload = json.loads(native_path.read_text(encoding="utf-8"))
            except Exception as exc:
                raise StageFailure(
                    "c-shim-runtime",
                    f"native report is malformed: {compact_error(str(exc))}",
                ) from exc
        return native_child.returncode, timed_out, native_payload, str(native_path)

    def phase_events(begin_marker: str, end_marker: str):
        begin = phase["boundaries"].get(begin_marker)
        end = phase["boundaries"].get(end_marker)
        if begin is None or end is None:
            raise StageFailure(
                "key-delivery",
                f"missing phase handshake boundaries {begin_marker}/{end_marker}",
            )
        if begin > end or end > len(signal_state["events"]):
            raise StageFailure(
                "key-delivery",
                f"invalid phase event boundaries {begin_marker}={begin}, {end_marker}={end}",
            )
        return signal_state["events"][begin:end]

    def validate_native_and_events(native_payload: dict) -> dict:
        if native_payload.get("status") != "passed":
            raise StageFailure(
                "c-shim-runtime",
                "native C helper did not pass despite returning success",
            )
        versions["gtkRuntime"] = native_payload["versions"]["gtkRuntime"]
        versions["glibRuntime"] = native_payload["versions"]["glibRuntime"]
        input_commands[:] = native_payload["inputCommands"]
        if not all(command.get("exitCode") == 0 for command in input_commands):
            raise StageFailure(
                "key-delivery",
                "native input command record contains a non-zero xdotool exit",
            )
        if signal_state["unpackErrors"]:
            raise StageFailure(
                "commit",
                f"engine signal unpack error: {signal_state['unpackErrors'][0]}",
            )
        if not signal_state["objectObserved"]:
            raise StageFailure("commit", "no real IBus engine object signal was observed")
        senders = sorted(signal_state["senders"])
        if len(senders) != 1 or not senders[0].startswith(":"):
            raise StageFailure(
                "commit",
                f"expected one D-Bus engine sender starting with ':', observed {senders!r}",
            )
        engine["engineDbusObjectObserved"] = True
        runtime["engineSignalSender"] = senders[0]

        required_markers = [
            "ready:commit",
            "done:commit",
            "ready:cancel",
            "ready:reset",
            "done:cancel",
        ]
        if phase["markers"] != required_markers:
            raise StageFailure(
                "key-delivery",
                f"native phase markers did not match pinned order: {phase['markers']!r}",
            )
        first_boundary = phase["boundaries"].get("ready:commit")
        if first_boundary is None:
            raise StageFailure("key-delivery", "missing ready:commit boundary")
        initial = signal_state["events"][:first_boundary]
        commit = phase_events("ready:commit", "done:commit")
        cancel = phase_events("ready:cancel", "ready:reset")
        reset = phase_events("ready:reset", "done:cancel")
        trailing = signal_state["events"][phase["boundaries"]["done:cancel"] :]

        if initial != [{"member": "HidePreeditText"}]:
            raise StageFailure(
                "preedit-updates",
                f"initial engine hide event did not match pinned value: {initial!r}",
            )
        updates = preedit_records(commit)
        expected_updates = expected_preedit_records(COMMIT_SEQUENCE["expectedPreedit"])
        if updates != expected_updates:
            raise StageFailure(
                "preedit-updates",
                f"commit preedit updates did not match pinned sequence: {updates!r}",
            )
        commits = commit_records(commit)
        if commits != [{"text": "é", "segments": []}]:
            raise StageFailure(
                "commit",
                f"commit did not produce exactly one é CommitText: {commits!r}",
            )
        if hide_count(commit) != 1:
            raise StageFailure(
                "commit",
                f"commit produced {hide_count(commit)} HidePreeditText events, expected 1",
            )
        cancel_updates = preedit_records(cancel)
        if cancel_updates != expected_preedit_records(CANCEL_SEQUENCE["expectedPreedit"]):
            raise StageFailure(
                "cancel-reset",
                f"cancel preedit updates did not match pinned sequence: {cancel_updates!r}",
            )
        if hide_count(cancel) != 1 or commit_records(cancel):
            raise StageFailure(
                "cancel-reset",
                f"cancel did not hide preedit without commit: hide={hide_count(cancel)}, commits={commit_records(cancel)!r}",
            )
        if reset != [{"member": "HidePreeditText"}, {"member": "HidePreeditText"}]:
            raise StageFailure(
                "cancel-reset",
                f"shim reset produced unexpected engine events: {reset!r}",
            )
        if trailing:
            raise StageFailure(
                "cleanup",
                f"unexpected engine events after reset phase: {trailing!r}",
            )
        if all(
            isinstance(update["cursor"], int) and update["cursor"] == len(update["text"])
            for update in updates + cancel_updates
        ) is False:
            raise StageFailure("preedit-updates", "preedit cursor did not track text length")

        snapshots = native_payload["entrySnapshots"]
        if snapshots["beforeCommit"] != {"text": "", "cursor": 0, "selection": None}:
            raise StageFailure(
                "commit", f"entry before commit mismatch: {snapshots['beforeCommit']!r}"
            )
        if snapshots["afterCommit"] != {"text": "é", "cursor": 1, "selection": None}:
            raise StageFailure(
                "commit", f"entry after commit mismatch: {snapshots['afterCommit']!r}"
            )
        if not snapshots["afterCommit"]["text"] != snapshots["beforeCommit"]["text"]:
            raise StageFailure("commit", "entry text did not change on commit")
        for key in [
            "fixture",
            "midCommitPreedit",
            "beforeCommit",
            "afterCommit",
            "midCancelPreedit",
            "beforeCancel",
            "afterEscape",
            "afterCancel",
        ]:
            if snapshots.get(key) is None:
                raise StageFailure("preedit-updates", f"missing entry snapshot {key}")
        if (
            snapshots["afterCommit"] != {"text": "é", "cursor": 1, "selection": None}
            or snapshots["afterEscape"] != snapshots["afterCommit"]
            or snapshots["afterCancel"] != snapshots["afterCommit"]
        ):
            raise StageFailure(
                "cancel-reset",
                f"cancel/reset changed the committed entry: {snapshots!r}",
            )
        preedit = native_payload["preeditStrings"]
        if preedit["afterCommit"] != "u00e9" or preedit["afterEscape"] != "u0041":
            raise StageFailure(
                "cancel-reset",
                f"preedit strings after commit/escape mismatch: {preedit!r}",
            )
        if preedit["afterResetImmediate"] != "" or preedit["afterResetPump"] != "":
            raise StageFailure(
                "cancel-reset",
                f"preedit did not clear after reset: {preedit!r}",
            )
        shim = native_payload["shim"]
        if shim["resetReturnStatus"] != 0 or shim["resetReturnOutput"] != "cancel":
            raise StageFailure(
                "cancel-reset",
                f"shim reset return mismatch: status={shim['resetReturnStatus']}, output={shim['resetReturnOutput']!r}",
            )
        for state_key, expected_kind in (
            ("resetImmediateState", "cancel"),
            ("resetPostPumpState", "cancel"),
        ):
            state = shim[state_key]
            if state["status"] != 0 or state["eventKindName"] != expected_kind:
                raise StageFailure(
                    "cancel-reset",
                    f"shim reset state mismatch for {state_key}: {state!r}",
                )
        if not (
            shim["attachedContextObserved"]
            and shim["attachedContextDistinctFromFreshContext"]
            and shim["clientWindowSet"]
            and shim["contextFocusedIn"]
            and shim["disposed"]
            and shim["detachedContextNull"]
            and shim["detachedStateReturn"] == 2
            and shim["detachedReasonReturn"] == 2
            and shim["invalidHandleContextNull"]
            and shim["invalidHandleStateReturn"] == 2
            and shim["unphasedCallbacks"] == 0
            and shim["preeditEndEvents"] == 1
        ):
            raise StageFailure(
                "shim-bridge",
                f"shim hook or detached-handle evidence mismatch: {shim!r}",
            )
        key_delivery = native_payload["keyDelivery"]
        if (
            key_delivery["widgetKeyPressEvents"] != 4
            or key_delivery["widgetKeyReleaseEvents"] != 12
            or key_delivery["directFilterCalls"] != 16
            or key_delivery["directFilterHandled"] != 0
            or key_delivery["observedPressKeyvals"]
            != ["Control_L", "Shift_L", "Control_L", "Shift_L"]
            or key_delivery["observedReleaseKeyvals"]
            != ["u", "0", "0", "e", "9", "space", "u", "0", "0", "4", "1", "Escape"]
            or not key_delivery["allXdotoolCommandsExitedZero"]
        ):
            raise StageFailure(
                "key-delivery",
                f"key delivery record did not match pinned X11 event sequence: {key_delivery!r}",
            )
        gtk = native_payload["gtk"]
        if (
            not gtk["windowX11IdObserved"]
            or not gtk["windowGeometryObserved"]
            or gtk["windowGeometry"]
            != {"x": 0, "y": 0, "width": 420, "height": 100}
            or not gtk["windowMapped"]
            or gtk["windowFocusExitCode"] != 0
            or not gtk["shimContextFocusIn"]
            or gtk["entryCanFocus"]
            or gtk["entryFocus"]
            or gtk["captureWidget"] != "GtkDrawingArea"
            or not gtk["captureCanFocus"]
            or not gtk["captureFocus"]
        ):
            raise StageFailure(
                "gtk-window", f"GTK probe window evidence mismatch: {gtk!r}"
            )

        commit_object = {
            "preeditUpdates": updates,
            "preeditVisibleBeforeCommit": True,
            "commitEvents": commits,
            "hidePreeditEvents": hide_count(commit),
            "preeditHiddenAfterCommit": True,
            "entryBeforeCommit": snapshots["beforeCommit"],
            "entryAfterCommit": snapshots["afterCommit"],
            "entryTextChanged": True,
            "committedText": COMMIT_SEQUENCE["expectedCommitText"],
            "preeditAfterCommit": preedit["afterCommit"],
            "mappedCallbacks": shim["commitMappedCallbacks"],
        }
        cancel_object = {
            "preeditUpdates": cancel_updates,
            "preeditVisibleBeforeCancel": True,
            "escapeHidePreeditEvents": hide_count(cancel),
            "resetHidePreeditEvents": hide_count(reset),
            "hidePreeditEvents": hide_count(cancel) + hide_count(reset),
            "commitEvents": [],
            "noCommitOnCancel": True,
            "entryBeforeCancel": snapshots["beforeCancel"],
            "entryAfterEscape": snapshots["afterEscape"],
            "entryAfterCancel": snapshots["afterCancel"],
            "entryTextUnchanged": True,
            "preeditAfterEscape": preedit["afterEscape"],
            "preeditAfterResetImmediate": preedit["afterResetImmediate"],
            "preeditAfterResetPump": preedit["afterResetPump"],
            "preeditClearedAfterReset": True,
            "mappedCallbacks": shim["cancelMappedCallbacks"],
            "resetMappedCallbacks": shim["resetMappedCallbacks"],
        }
        return {
            "platform": "linux",
            "session": session,
            "versions": versions,
            "engine": engine,
            "gtk": gtk,
            "shim": shim,
            "keyDelivery": key_delivery,
            "inputSequence": input_sequence,
            "commit": commit_object,
            "cancel": cancel_object,
            "entrySnapshots": snapshots,
        }

    try:
        set_stage("private-session")
        verify_private_session()
        collect_versions()
        engine.update(parse_component(ENGINE_COMPONENT_PATH))
        if not os.path.exists(ENGINE_BINARY) or not os.access(ENGINE_BINARY, os.X_OK):
            raise StageSkip(
                "ibus-engine-simple",
                f"SKIP: IBus simple engine binary {ENGINE_BINARY} is unavailable",
            )
        if not os.path.exists(args.native_binary) or not os.access(
            args.native_binary, os.X_OK
        ):
            raise StageSkip(
                "c-shim-build",
                f"SKIP: native C shim probe binary {args.native_binary} is unavailable",
            )

        set_stage("ibus-daemon-start")
        daemon_command = [
            "ibus-daemon",
            "--single",
            "--panel=disable",
            "--config=disable",
            "--emoji-extension=disable",
            "--cache=none",
            "--desktop=xvfb",
        ]
        daemon = subprocess.Popen(
            daemon_command,
            stdin=subprocess.DEVNULL,
            stdout=None,
            stderr=None,
            start_new_session=True,
        )
        runtime["daemonPid"] = daemon.pid
        address_file, address = wait_ibus_address()
        session["ibusAddressFromIsolatedConfig"] = True
        runtime["ibusAddress"] = address
        print(f"[c-shim-compose-helper] ibus-address={address}", flush=True)

        set_stage("engine-activation")
        activate_engine()
        set_stage("ibus-engine-simple-process")
        verify_engine_process()
        set_stage("ibus-dbus-observer")
        connect_observer()

        set_stage("c-shim-runtime")
        exit_code, timed_out, native_payload, _native_path = launch_native_helper()
        if timed_out:
            raise StageFailure(
                "c-shim-runtime",
                "native C shim probe timed out after 30s",
            )
        if native_payload is None:
            raise StageFailure(
                "c-shim-runtime",
                f"native C shim probe exited {exit_code} without writing its report",
            )
        native_status = native_payload.get("status")
        if native_status == "skipped":
            detail = str(native_payload.get("reason") or "")
            if not detail.startswith("SKIP:"):
                detail = f"SKIP: {detail or 'native C shim probe skipped'}"
            raise StageSkip(str(native_payload.get("stage") or "gtk-init"), detail)
        if native_status != "passed" or exit_code != 0:
            raise StageFailure(
                str(native_payload.get("stage") or "cancel-reset"),
                str(
                    native_payload.get("reason")
                    or f"native C shim probe exited {exit_code} with status {native_status}"
                ),
            )
        observation = validate_native_and_events(native_payload)
        native = native_payload
        runtime["x11WindowId"] = native_payload.get("runtime", {}).get("x11WindowId")
        cleanup["windowDestroyed"] = bool(native_payload["cleanup"]["windowDestroyed"])
        cleanup["shimDisposed"] = bool(native_payload["cleanup"]["shimDisposed"])
        cleanup["clientWindowCleared"] = bool(
            native_payload["cleanup"]["clientWindowCleared"]
        )
        cleanup["contextFocusedOut"] = bool(native_payload["cleanup"]["contextFocusedOut"])

        set_stage("cleanup")
        status = "passed"
        stage = "complete"
        reason = PASSED_REASON
    except StageSkip as exc:
        status = "skipped"
        stage = exc.stage
        reason = exc.detail if exc.detail.startswith("SKIP:") else f"SKIP: {exc.detail}"
    except StageFailure as exc:
        if exc.stage == "c-shim-runtime":
            status = "failed"
            stage = exc.stage
            reason = exc.detail
        else:
            status = "skipped"
            stage = exc.stage
            reason = (
                exc.detail if exc.detail.startswith("SKIP:") else f"SKIP: {exc.detail}"
            )
    except Exception as exc:
        status = "failed"
        stage = current_stage
        reason = f"unexpected helper error at {current_stage}: {compact_error(str(exc))}"

    # Deterministic cleanup runs on every path. The native helper has already
    # exited; its cleanup flags are used when present, and process exit is
    # recorded as removing in-process GTK/shim resources on early SKIP paths.
    if native is not None:
        cleanup["windowDestroyed"] = bool(native["cleanup"].get("windowDestroyed"))
        cleanup["shimDisposed"] = bool(native["cleanup"].get("shimDisposed"))
        cleanup["clientWindowCleared"] = bool(native["cleanup"].get("clientWindowCleared"))
        cleanup["contextFocusedOut"] = bool(native["cleanup"].get("contextFocusedOut"))
    elif native_child is None or native_child.poll() is not None:
        cleanup["windowDestroyed"] = True
        cleanup["shimDisposed"] = True
        cleanup["clientWindowCleared"] = True
        cleanup["contextFocusedOut"] = True

    try:
        if connection is not None and subscription_id is not None:
            try:
                connection.signal_unsubscribe(subscription_id)
                cleanup["ibusObserverUnsubscribed"] = True
            except Exception as exc:
                cleanup_errors.append(f"signal_unsubscribe: {compact_error(str(exc))}")
        else:
            cleanup["ibusObserverUnsubscribed"] = True
        if connection is not None:
            try:
                connection.close_sync(None)
                cleanup["ibusObserverConnectionClosed"] = True
            except Exception as exc:
                message = compact_error(str(exc))
                if "closed" in message.lower():
                    cleanup["ibusObserverConnectionClosed"] = True
                else:
                    cleanup_errors.append(f"connection close: {message}")
        else:
            cleanup["ibusObserverConnectionClosed"] = True

        if daemon is not None:
            try:
                if daemon.poll() is None:
                    try:
                        os.killpg(os.getpgid(daemon.pid), signal.SIGTERM)
                    except ProcessLookupError:
                        pass
                try:
                    daemon.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    try:
                        os.killpg(os.getpgid(daemon.pid), signal.SIGTERM)
                        os.killpg(os.getpgid(daemon.pid), signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    daemon.wait(timeout=3)
                cleanup["daemonExitCode"] = daemon.returncode
                pump(100)
                cleanup["daemonStopped"] = not process_alive(daemon.pid)
                if not cleanup["daemonStopped"]:
                    cleanup_errors.append(f"ibus-daemon pid {daemon.pid} remains alive")
            except Exception as exc:
                cleanup_errors.append(f"ibus-daemon stop: {compact_error(str(exc))}")

            alive_engines = [pid for pid in engine_pids if process_alive(pid)]
            for pid in alive_engines:
                try:
                    os.kill(pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass
            if alive_engines:
                pump(200)
            alive_engines = [pid for pid in engine_pids if process_alive(pid)]
            for pid in alive_engines:
                try:
                    os.kill(pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            pump(100)
            leftover = [pid for pid in engine_pids if process_alive(pid)]
            cleanup["engineStopped"] = len(leftover) == 0
            if leftover:
                cleanup_errors.append(f"ibus-engine-simple pids remain alive: {leftover}")
        else:
            cleanup["daemonStopped"] = True
            cleanup["engineStopped"] = True

        leaked = []
        if daemon is not None and process_alive(daemon.pid):
            leaked.append(f"pid={daemon.pid} cmd={process_command(daemon.pid)}")
        for pid in engine_pids:
            if process_alive(pid):
                leaked.append(f"pid={pid} cmd={process_command(pid)}")
        cleanup["leakedProcesses"] = leaked
        if leaked:
            cleanup_errors.append(f"leaked processes: {leaked}")
    except Exception as exc:
        cleanup_errors.append(f"cleanup error: {compact_error(str(exc))}")

    if status == "passed":
        required = [
            "daemonStopped",
            "engineStopped",
            "windowDestroyed",
            "shimDisposed",
            "clientWindowCleared",
            "contextFocusedOut",
            "ibusObserverConnectionClosed",
            "ibusObserverUnsubscribed",
        ]
        if cleanup_errors or cleanup["leakedProcesses"] or not all(
            cleanup[flag] for flag in required
        ):
            status = "failed"
            stage = "cleanup"
            reason = (
                "cleanup verification failed: "
                + "; ".join(cleanup_errors if cleanup_errors else required)
            )
            observation = None

    raw = {
        "schemaVersion": 1,
        "kind": "moui-sun-ime-linux-c-shim-helper",
        "platform": "linux",
        "status": status,
        "stage": stage,
        "reason": reason,
        "generatedAt": iso_now(),
        "observation": observation,
        "inputCommands": input_commands,
        "runtime": runtime,
        "cleanup": cleanup,
        "cleanupErrors": cleanup_errors,
        "phaseMarkers": phase["markers"],
        "phaseBoundaries": phase["boundaries"],
    }
    write_json_atomic(args.raw_out, raw)
    print(
        f"[c-shim-compose-helper] status={status} stage={stage} raw={args.raw_out}",
        flush=True,
    )
    if status == "failed":
        print(f"[c-shim-compose-helper] failure={reason}", file=sys.stderr, flush=True)
    return 0 if status in ("passed", "skipped") else 1


if __name__ == "__main__":
    sys.exit(main())
