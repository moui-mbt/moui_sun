#!/usr/bin/env python3

# Bounded private-session helper for the Linux GTK3 + IBus composition probe.
# It runs inside dbus-run-session on a private Xvfb display, starts the
# installed IBus daemon and ibus-engine-simple, drives the GTK entry through
# xdotool, observes real IBus engine D-Bus signals, and writes one raw helper
# report. The Node runner normalizes this into the checked report schema.

from __future__ import annotations

import argparse
import json
import os
import re
import signal
import stat
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("Gio", "2.0")
gi.require_version("IBus", "1.0")

from gi.repository import Gdk, Gio, GLib, Gtk, IBus  # noqa: F401,E402

ENGINE_NAME = "xkb:us::eng"
ENGINE_COMPONENT_NAME = "org.freedesktop.IBus.Simple"
ENGINE_BINARY = "/usr/libexec/ibus-engine-simple"
ENGINE_COMPONENT_PATH = "/usr/share/ibus/component/simple.xml"
ENGINE_SIGNAL_INTERFACE = "org.freedesktop.IBus.Engine"
ENGINE_OBJECT_PREFIX = "/org/freedesktop/IBus/engine/simple/"
WINDOW_TITLE = "MoUISunIBusProbeWindow"
EXPECTED_GTK_IM_CONTEXT_EVIDENCE = (
    "gtk-entry-im-module-ibus-x11-key-dispatch-drives-real-ibus-engine-"
    "preedit-commit-and-entry-text-change"
)
GTK_IM_MODULE_FILE_CANDIDATES = [
    "/usr/lib/x86_64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
    "/usr/lib/aarch64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
    "/usr/lib/gtk-3.0/3.0.0/immodules/im-ibus.so",
    "/usr/lib/x86_64-linux-gnu/gtk-3.0/immodules/im-ibus.so",
    "/usr/lib/gtk-3.0/immodules/im-ibus.so",
]

COMMIT_SEQUENCE = {
    "chord": ["ctrl+shift+u"],
    "hexDigits": ["0", "0", "e", "9"],
    "commitKey": "space",
    "expectedPreedit": ["u", "u0", "u00", "u00e", "u00e9"],
    "expectedCommitText": "é",
}
CANCEL_SEQUENCE = {
    "chord": ["ctrl+shift+u"],
    "hexDigits": ["0", "0", "4", "1"],
    "cancelKey": "Escape",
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
    "Private Xvfb DBus GTK3 entry received IBus simple-engine preedit updates, "
    "committed é, and cancelled preedit without changing the committed entry text."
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
        return {
            "exitCode": None,
            "stdout": "",
            "stderr": f"command timed out after {timeout}s: {exc}",
        }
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


def wait_for(predicate, timeout_ms: int, interval_ms: int = 10) -> bool:
    deadline = time.monotonic() + (timeout_ms / 1000.0)
    while time.monotonic() < deadline:
        pump(interval_ms)
        if predicate():
            return True
    return False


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
    if not fields:
        return None
    return fields[0]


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
        return {
            "member": member,
            "text": text,
            "segments": segments,
        }
    if member == "HidePreeditText":
        return {"member": member}
    return {"member": member}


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
    engine = {
        "language": (engine_element.findtext("language") or "").strip(),
        "layout": (engine_element.findtext("layout") or "").strip(),
        "longName": (engine_element.findtext("longname") or "").strip(),
        "description": (engine_element.findtext("description") or "").strip(),
    }
    if not all(engine.values()):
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
        "engineLongName": engine["longName"],
        "engineDescription": engine["description"],
        "engineLayout": engine["layout"],
        "engineLanguage": engine["language"],
    }


def find_im_module_file() -> str:
    for path in GTK_IM_MODULE_FILE_CANDIDATES:
        if os.path.isfile(path):
            return path
    raise StageSkip(
        "gtk-im-context",
        "SKIP: GTK3 im-ibus.so module was not found in any known module path",
    )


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
        "display": display,
        "privateBusAddress": private_bus_address,
        "tempRoot": temp_root,
        "addressFile": None,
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


def base_gtk() -> dict:
    return {
        "windowTitle": WINDOW_TITLE,
        "widget": "Gtk.Entry",
        "imModule": "ibus",
        "imModuleProperty": "",
        "imModuleFile": "",
        "windowFocusExitCode": None,
        "entryFocusGained": False,
        "x11WindowIdObserved": False,
        "imContextEvidence": EXPECTED_GTK_IM_CONTEXT_EVIDENCE,
    }


def base_runtime() -> dict:
    return {
        "ibusAddress": "",
        "daemonPid": None,
        "enginePids": [],
        "engineProcessExe": "",
        "engineSignalSender": "",
        "x11WindowId": None,
    }


def base_cleanup() -> dict:
    return {
        "daemonStopped": False,
        "engineStopped": False,
        "windowDestroyed": False,
        "gtkConnectionClosed": False,
        "ibusObserverUnsubscribed": False,
        "leakedProcesses": [],
        "daemonExitCode": None,
    }


def build_input_sequence():
    return {
        "commit": {
            "chord": list(COMMIT_SEQUENCE["chord"]),
            "hexDigits": list(COMMIT_SEQUENCE["hexDigits"]),
            "commitKey": COMMIT_SEQUENCE["commitKey"],
            "expectedPreedit": list(COMMIT_SEQUENCE["expectedPreedit"]),
            "expectedCommitText": COMMIT_SEQUENCE["expectedCommitText"],
        },
        "cancel": {
            "chord": list(CANCEL_SEQUENCE["chord"]),
            "hexDigits": list(CANCEL_SEQUENCE["hexDigits"]),
            "cancelKey": CANCEL_SEQUENCE["cancelKey"],
            "expectedPreedit": list(CANCEL_SEQUENCE["expectedPreedit"]),
        },
    }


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
        description="Private Xvfb/DBus GTK3 + IBus composition helper"
    )
    parser.add_argument("--raw-out", required=True)
    parser.add_argument("--temp-root", required=True)
    # GTK/GDK strips its own --display option from sys.argv at import time.
    parser.add_argument("--probe-display", required=True)
    args = parser.parse_args()

    private_bus_address = os.environ.get("DBUS_SESSION_BUS_ADDRESS", "")
    session = base_session(
        args.probe_display, args.temp_root, private_bus_address
    )
    engine = base_engine()
    gtk = base_gtk()
    runtime = base_runtime()
    cleanup = base_cleanup()
    versions = {
        "platform": "linux",
        "ibusCli": "",
        "ibusDaemon": "",
        "gtk": "",
        "glib": "",
        "gi": str(getattr(gi, "__version__", "")),
        "python": sys.version.split()[0],
    }
    fixture = {"text": "", "cursor": 0, "selection": None}
    entry_snapshots = {
        "fixture": fixture,
        "midCommitPreedit": None,
        "beforeCommit": None,
        "afterCommit": None,
        "midCancelPreedit": None,
        "beforeCancel": None,
        "afterCancel": None,
    }
    commit = None
    cancel = None
    input_commands = []
    input_sequence = build_input_sequence()

    status = "passed"
    stage = "private-session"
    reason = PASSED_REASON
    current_stage = stage
    daemon = None
    connection = None
    subscription_id = None
    window = None
    entry = None
    engine_pids = []
    signal_state = {
        "events": [],
        "senders": set(),
        "objectObserved": False,
        "unpackErrors": [],
    }
    cleanup_errors = []

    def set_stage(next_stage: str) -> None:
        nonlocal current_stage
        current_stage = next_stage
        print(f"[ibus-compose-helper] stage={next_stage}", flush=True)

    def on_signal(_conn, sender, object_path, interface_name, member, parameters):
        if interface_name != ENGINE_SIGNAL_INTERFACE:
            return
        if not object_path.startswith(ENGINE_OBJECT_PREFIX):
            return
        sender_text = str(sender)
        signal_state["senders"].add(sender_text)
        signal_state["objectObserved"] = True
        try:
            unpacked = parameters.unpack()
            normalized = normalize_signal(member, unpacked)
        except Exception as exc:
            error_text = compact_error(str(exc))
            signal_state["unpackErrors"].append(error_text)
            signal_state["events"].append(
                {"member": member, "unpackError": error_text}
            )
            return
        signal_state["events"].append(normalized)

    def snapshot() -> dict:
        bounds = entry.get_selection_bounds()
        selection = (
            [int(bounds[0]), int(bounds[1])] if len(bounds) >= 2 else None
        )
        return {
            "text": entry.get_text(),
            "cursor": int(entry.get_position()),
            "selection": selection,
        }

    def record_xdotool(phase: str, key_args: list[str], failure_stage: str) -> None:
        result = run_command(["xdotool", *key_args], timeout=5)
        input_commands.append(
            {"phase": phase, "args": list(key_args), "exitCode": result["exitCode"]}
        )
        if result["exitCode"] != 0:
            raise StageFailure(
                failure_stage,
                f"xdotool {phase} exited {result['exitCode']}: "
                f"{compact_error(result['stderr'])}",
            )

    def chord_args() -> list[str]:
        return [
            "key",
            "--clearmodifiers",
            "--delay",
            "120",
            COMMIT_SEQUENCE["chord"][0],
        ]

    def key_args(key: str) -> list[str]:
        return ["key", "--delay", "120", key]

    def wait_preedit(expected_text: str, event_start: int, timeout_ms=2500) -> bool:
        return wait_for(
            lambda: any(
                event.get("member") == "UpdatePreeditText"
                and event.get("text") == expected_text
                for event in signal_state["events"][event_start:]
            ),
            timeout_ms,
        )

    def failure_diagnostic() -> str:
        observed = [
            event.get("text")
            for event in signal_state["events"]
            if event.get("member") == "UpdatePreeditText"
        ]
        members = [event.get("member") for event in signal_state["events"]]
        return f"observed preedit texts={observed!r}, members={members!r}"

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
                    f"SKIP: XDG_RUNTIME_DIR is not mode 0700",
                )
            session[flag] = True

    def collect_versions() -> None:
        cli = run_command(["ibus", "version"])
        cli_text = (
            (cli["stdout"] or cli["stderr"]).strip().splitlines()[0]
            if (cli["stdout"] or cli["stderr"]).strip()
            else ""
        )
        if cli["exitCode"] != 0 or "IBus" not in cli_text:
            raise StageSkip(
                "ibus-cli",
                f"SKIP: ibus version failed (exit {cli['exitCode']}): {compact_error(cli['stderr'])}",
            )
        daemon_version = run_command(["ibus-daemon", "--version"])
        daemon_text = (
            (daemon_version["stdout"] or daemon_version["stderr"]).strip()
        )
        if daemon_version["exitCode"] != 0 or "ibus-daemon" not in daemon_text:
            raise StageSkip(
                "ibus-daemon",
                f"SKIP: ibus-daemon --version failed (exit {daemon_version['exitCode']}): "
                f"{compact_error(daemon_version['stderr'])}",
            )
        versions.update(
            {
                "platform": "linux" if sys.platform.startswith("linux") else sys.platform,
                "ibusCli": cli_text,
                "ibusDaemon": daemon_text.splitlines()[0],
                "gtk": f"{Gtk.get_major_version()}.{Gtk.get_minor_version()}.{Gtk.get_micro_version()}",
                "glib": f"{GLib.MAJOR_VERSION}.{GLib.MINOR_VERSION}.{GLib.MICRO_VERSION}",
                "gi": str(getattr(gi, "__version__", "")),
                "python": sys.version.split()[0],
            }
        )
        if versions["platform"] != "linux":
            raise StageSkip(
                "private-session",
                f"SKIP: helper platform is {versions['platform']!r}, expected linux",
            )

    def wait_ibus_address(timeout_s: float = 6.0):
        config_bus_dir = Path(
            os.environ["XDG_CONFIG_HOME"], "ibus", "bus"
        )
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
                        text = address_file.read_text(
                            encoding="utf-8", errors="replace"
                        )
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
        listed_lines = [line.strip() for line in listed["stdout"].splitlines()]
        if listed["exitCode"] != 0:
            raise StageSkip(
                "engine-activation",
                f"SKIP: ibus list-engine failed (exit {listed['exitCode']}): "
                f"{compact_error(listed['stderr'])}",
            )
        if not any(
            line == ENGINE_NAME or line.startswith(f"{ENGINE_NAME} ")
            for line in listed_lines
        ):
            raise StageSkip(
                "engine-activation",
                f"SKIP: ibus list-engine did not expose engine {ENGINE_NAME}",
            )
        engine["engineListObserved"] = True
        selected = run_command(["ibus", "engine", ENGINE_NAME])
        if selected["exitCode"] != 0:
            raise StageSkip(
                "engine-activation",
                f"SKIP: ibus engine {ENGINE_NAME} failed (exit {selected['exitCode']}): "
                f"{compact_error(selected['stderr'])}",
            )
        active_result = run_command(["ibus", "engine"])
        active = (
            active_result["stdout"].strip().splitlines()[0]
            if active_result["stdout"].strip()
            else ""
        )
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

    def create_gtk_window() -> None:
        nonlocal window, entry
        if not os.path.isfile(find_im_module_file()):
            raise StageSkip("gtk-im-context", "SKIP: GTK im-ibus.so module is absent")
        gtk["imModuleFile"] = find_im_module_file()
        set_stage("gtk-window")
        try:
            window = Gtk.Window(title=WINDOW_TITLE)
            window.set_default_size(420, 100)
            box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
            window.add(box)
            entry = Gtk.Entry()
            entry.set_text("")
            try:
                entry.set_property("im-module", "ibus")
                im_property = entry.get_property("im-module")
            except Exception as exc:
                raise StageSkip(
                    "gtk-im-context",
                    f"SKIP: Gtk.Entry im-module property could not be set to ibus: "
                    f"{compact_error(str(exc))}",
                ) from exc
            if im_property != "ibus":
                raise StageSkip(
                    "gtk-im-context",
                    f"SKIP: Gtk.Entry im-module property read back {im_property!r}, expected 'ibus'",
                )
            gtk["imModuleProperty"] = str(im_property)
            box.pack_start(entry, False, False, 0)
            window.show_all()
            entry.grab_focus()
            pump(300)
        except StageSkip:
            raise
        except Exception as exc:
            raise StageSkip(
                "gtk-window",
                f"SKIP: GTK3 window creation failed: {compact_error(str(exc))}",
            ) from exc

        display = Gdk.Display.get_default()
        if display is None:
            raise StageSkip("gtk-window", "SKIP: GTK3 has no X11 display connection")
        gdk_window = window.get_window()
        window_id = None
        if gdk_window is not None:
            try:
                candidate = int(gdk_window.get_xid())
                if candidate > 0:
                    window_id = candidate
            except Exception:
                window_id = None
        if window_id is None:
            search = run_command(["xdotool", "search", "--name", WINDOW_TITLE])
            for line in search["stdout"].splitlines():
                if line.strip().isdigit():
                    window_id = int(line.strip())
                    break
        if window_id is None or window_id <= 0:
            raise StageSkip(
                "gtk-window",
                "SKIP: GTK3 window did not expose a positive X11 window ID",
            )
        runtime["x11WindowId"] = window_id
        gtk["x11WindowIdObserved"] = True
        focus_exit_code = None
        for _ in range(2):
            focus_result = run_command(
                ["xdotool", "windowfocus", "--sync", str(window_id)], timeout=5
            )
            focus_exit_code = focus_result["exitCode"]
            pump(300)
            if focus_exit_code == 0 and entry.is_focus():
                break
        gtk["windowFocusExitCode"] = focus_exit_code
        if focus_exit_code != 0 or not entry.is_focus():
            raise StageSkip(
                "gtk-window",
                f"SKIP: GTK entry did not gain X11 focus (windowfocus exit {focus_exit_code}, focus {entry.is_focus()})",
            )
        gtk["entryFocusGained"] = bool(entry.is_focus())
        pump(200)
        signal_state["events"].clear()
        signal_state["senders"].clear()

    def run_commit_transaction() -> None:
        nonlocal commit
        entry_snapshots["fixture"] = snapshot()
        signal_state["events"].clear()
        pump(100)

        event_start = len(signal_state["events"])
        record_xdotool("commit-chord", chord_args(), "preedit-updates")
        if not wait_preedit("u", event_start):
            raise StageFailure(
                "preedit-updates",
                f"commit chord did not produce preedit 'u'; {failure_diagnostic()}",
            )
        entry_snapshots["midCommitPreedit"] = snapshot()
        for digit, expected in zip(
            COMMIT_SEQUENCE["hexDigits"], COMMIT_SEQUENCE["expectedPreedit"][1:]
        ):
            event_start = len(signal_state["events"])
            record_xdotool(f"commit-digit-{digit}", key_args(digit), "preedit-updates")
            if not wait_preedit(expected, event_start):
                raise StageFailure(
                    "preedit-updates",
                    f"commit digit {digit} did not produce preedit {expected!r}; {failure_diagnostic()}",
                )
        pump(150)
        entry_snapshots["beforeCommit"] = snapshot()
        all_events = signal_state["events"]
        updates = preedit_records(all_events)
        expected_updates = expected_preedit_records(COMMIT_SEQUENCE["expectedPreedit"])
        if updates != expected_updates:
            raise StageFailure(
                "preedit-updates",
                f"commit preedit updates did not match the pinned simple-engine sequence: {updates!r}",
            )
        if hide_count(all_events) != 0 or not all(
            update["visible"] for update in updates
        ):
            raise StageFailure(
                "preedit-updates",
                "preedit was not visible before commit",
            )
        if entry_snapshots["beforeCommit"] != {
            "text": "",
            "cursor": 0,
            "selection": None,
        }:
            raise StageFailure(
                "preedit-updates",
                f"GTK entry before commit is {entry_snapshots['beforeCommit']!r}, expected empty fixture",
            )

        event_start = len(signal_state["events"])
        record_xdotool("commit-space", key_args("space"), "commit")
        committed = wait_for(
            lambda: any(
                event.get("member") == "CommitText"
                and event.get("text") == COMMIT_SEQUENCE["expectedCommitText"]
                for event in signal_state["events"][event_start:]
            )
            and hide_count(signal_state["events"]) == 1
            and entry.get_text() == COMMIT_SEQUENCE["expectedCommitText"],
            3500,
        )
        pump(300)
        entry_snapshots["afterCommit"] = snapshot()
        events = signal_state["events"]
        commit_events = commit_records(events)
        if not committed or commit_events != [
            {"text": COMMIT_SEQUENCE["expectedCommitText"], "segments": []}
        ]:
            raise StageFailure(
                "commit",
                f"commit did not produce exactly one é CommitText event: {commit_events!r}",
            )
        if hide_count(events) != 1:
            raise StageFailure(
                "commit",
                f"commit produced {hide_count(events)} HidePreeditText events, expected 1",
            )
        after = entry_snapshots["afterCommit"]
        if after != {"text": "é", "cursor": 1, "selection": None}:
            raise StageFailure(
                "commit",
                f"GTK entry after commit is {after!r}, expected é at cursor 1",
            )
        entry_text_changed = (
            entry_snapshots["beforeCommit"]["text"]
            != entry_snapshots["afterCommit"]["text"]
        )
        if not entry_text_changed:
            raise StageFailure("commit", "GTK entry text did not change on commit")
        commit = {
            "preeditUpdates": updates,
            "preeditVisibleBeforeCommit": True,
            "commitEvents": commit_events,
            "hidePreeditEvents": hide_count(events),
            "preeditHiddenAfterCommit": True,
            "entryBeforeCommit": entry_snapshots["beforeCommit"],
            "entryAfterCommit": entry_snapshots["afterCommit"],
            "entryTextChanged": entry_text_changed,
            "committedText": COMMIT_SEQUENCE["expectedCommitText"],
        }

    def run_cancel_transaction() -> None:
        nonlocal cancel
        signal_state["events"].clear()
        pump(100)
        committed_before = snapshot()

        event_start = len(signal_state["events"])
        record_xdotool("cancel-chord", chord_args(), "cancel-reset")
        if not wait_preedit("u", event_start):
            raise StageFailure(
                "cancel-reset",
                f"cancel chord did not produce preedit 'u'; {failure_diagnostic()}",
            )
        entry_snapshots["midCancelPreedit"] = snapshot()
        for digit, expected in zip(
            CANCEL_SEQUENCE["hexDigits"], CANCEL_SEQUENCE["expectedPreedit"][1:]
        ):
            event_start = len(signal_state["events"])
            record_xdotool(f"cancel-digit-{digit}", key_args(digit), "cancel-reset")
            if not wait_preedit(expected, event_start):
                raise StageFailure(
                    "cancel-reset",
                    f"cancel digit {digit} did not produce preedit {expected!r}; {failure_diagnostic()}",
                )
        pump(150)
        entry_snapshots["beforeCancel"] = snapshot()
        events = signal_state["events"]
        updates = preedit_records(events)
        expected_updates = expected_preedit_records(CANCEL_SEQUENCE["expectedPreedit"])
        if updates != expected_updates:
            raise StageFailure(
                "cancel-reset",
                f"cancel preedit updates did not match the pinned simple-engine sequence: {updates!r}",
            )
        if hide_count(events) != 0 or not all(update["visible"] for update in updates):
            raise StageFailure(
                "cancel-reset",
                "preedit was not visible before cancel",
            )

        record_xdotool("cancel-escape", key_args("Escape"), "cancel-reset")
        cleared = wait_for(
            lambda: hide_count(signal_state["events"]) == 1
            and not any(
                event.get("member") == "CommitText"
                for event in signal_state["events"]
            )
            and entry.get_text() == COMMITTED_ENTRY_TEXT,
            3000,
        )
        pump(300)
        entry_snapshots["afterCancel"] = snapshot()
        events = signal_state["events"]
        cancel_commit_events = commit_records(events)
        entry_text_unchanged = (
            entry_snapshots["beforeCancel"]["text"]
            == entry_snapshots["afterCancel"]["text"]
        )
        preedit_cleared = hide_count(events) == 1 and not cancel_commit_events
        if not cleared or hide_count(events) != 1 or cancel_commit_events:
            raise StageFailure(
                "cancel-reset",
                f"cancel did not hide preedit without commit: hide={hide_count(events)}, "
                f"commitEvents={cancel_commit_events!r}",
            )
        if entry_snapshots["beforeCancel"] != {
            "text": COMMITTED_ENTRY_TEXT,
            "cursor": 1,
            "selection": None,
        } or entry_snapshots["afterCancel"] != entry_snapshots["beforeCancel"]:
            raise StageFailure(
                "cancel-reset",
                f"cancel changed the committed entry: before={entry_snapshots['beforeCancel']!r}, "
                f"after={entry_snapshots['afterCancel']!r}",
            )
        cancel = {
            "preeditUpdates": updates,
            "preeditVisibleBeforeCancel": True,
            "hidePreeditEvents": hide_count(events),
            "commitEvents": cancel_commit_events,
            "noCommitOnCancel": not cancel_commit_events,
            "entryBeforeCancel": entry_snapshots["beforeCancel"],
            "entryAfterCancel": entry_snapshots["afterCancel"],
            "entryTextUnchanged": entry_text_unchanged,
            "preeditCleared": preedit_cleared,
        }

    COMMITTED_ENTRY_TEXT = "é"

    try:
        set_stage("private-session")
        verify_private_session()
        collect_versions()
        component = parse_component(ENGINE_COMPONENT_PATH)
        engine.update(component)
        if not os.path.exists(ENGINE_BINARY) or not os.access(
            ENGINE_BINARY, os.X_OK
        ):
            raise StageSkip(
                "ibus-engine-simple",
                f"SKIP: IBus simple engine binary {ENGINE_BINARY} is unavailable",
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
        try:
            address_file, address = wait_ibus_address()
        except StageSkip:
            raise
        session["ibusAddressFromIsolatedConfig"] = True
        session["addressFile"] = str(address_file)
        runtime["ibusAddress"] = address
        print(f"[ibus-compose-helper] ibus-address={address}", flush=True)

        set_stage("engine-activation")
        activate_engine()

        set_stage("ibus-engine-simple-process")
        verify_engine_process()

        set_stage("ibus-dbus-observer")
        connect_observer()

        set_stage("gtk-window")
        create_gtk_window()

        set_stage("preedit-updates")
        run_commit_transaction()

        set_stage("commit")
        # Commit assertions happen inside the transaction; this stage only
        # confirms the engine object and sender were observed before sealing.
        if signal_state.get("unpackErrors"):
            raise StageFailure("commit", "engine signal unpack error observed")
        if not signal_state["objectObserved"]:
            raise StageFailure(
                "commit", "no real IBus engine object signal was observed"
            )
        senders = sorted(signal_state["senders"])
        if len(senders) != 1 or not senders[0].startswith(":"):
            raise StageFailure(
                "commit",
                f"expected one D-Bus engine sender starting with ':', observed {senders!r}",
            )
        engine["engineDbusObjectObserved"] = True
        runtime["engineSignalSender"] = senders[0]

        set_stage("cancel-reset")
        run_cancel_transaction()

        set_stage("cleanup")
        status = "passed"
        stage = "complete"
        reason = PASSED_REASON
    except StageSkip as exc:
        status = "skipped"
        stage = exc.stage
        reason = exc.detail if exc.detail.startswith("SKIP:") else f"SKIP: {exc.detail}"
    except StageFailure as exc:
        status = "failed"
        stage = exc.stage
        reason = exc.detail
    except Exception as exc:
        status = "failed"
        stage = current_stage
        reason = f"unexpected helper error at {current_stage}: {compact_error(str(exc))}"

    # Deterministic cleanup runs on every path and is verified before a pass is
    # sealed. Absent resources count as absent/destroyed; started resources
    # must be demonstrably stopped.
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
                cleanup["gtkConnectionClosed"] = True
            except Exception as exc:
                cleanup_errors.append(f"connection close: {compact_error(str(exc))}")
        else:
            cleanup["gtkConnectionClosed"] = True
        if window is not None:
            try:
                window.destroy()
                pump(100)
                cleanup["windowDestroyed"] = True
            except Exception as exc:
                cleanup_errors.append(f"window destroy: {compact_error(str(exc))}")
        else:
            cleanup["windowDestroyed"] = True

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
                    cleanup_errors.append(
                        f"ibus-daemon pid {daemon.pid} remains alive"
                    )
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
                cleanup_errors.append(
                    f"ibus-engine-simple pids remain alive: {leftover}"
                )
        else:
            cleanup["daemonStopped"] = True
            cleanup["engineStopped"] = True
            cleanup["windowDestroyed"] = True
            cleanup["gtkConnectionClosed"] = True
            cleanup["ibusObserverUnsubscribed"] = True

        leaked = []
        if daemon is not None and process_alive(daemon.pid):
            leaked.append(
                f"pid={daemon.pid} cmd={process_command(daemon.pid)}"
            )
        for pid in engine_pids:
            if process_alive(pid):
                leaked.append(f"pid={pid} cmd={process_command(pid)}")
        cleanup["leakedProcesses"] = leaked
        if leaked:
            cleanup_errors.append(f"leaked processes: {leaked}")
    except Exception as exc:
        cleanup_errors.append(f"cleanup error: {compact_error(str(exc))}")

    if status == "passed":
        cleanup_required = [
            "daemonStopped",
            "engineStopped",
            "windowDestroyed",
            "gtkConnectionClosed",
            "ibusObserverUnsubscribed",
        ]
        if cleanup_errors or cleanup["leakedProcesses"] or not all(
            cleanup[flag] for flag in cleanup_required
        ):
            status = "failed"
            stage = "cleanup"
            reason = (
                "cleanup verification failed: "
                + "; ".join(cleanup_errors if cleanup_errors else cleanup_required)
            )

    # Ensure no accidentally observed partial transaction can be sealed as a
    # pass if any required observation slot is missing.
    if status == "passed":
        required_present = (
            commit is not None
            and cancel is not None
            and all(value is not None for value in entry_snapshots.values())
            and entry_snapshots["midCommitPreedit"]
            == {"text": "", "cursor": 0, "selection": None}
            and entry_snapshots["midCancelPreedit"]
            == {"text": "é", "cursor": 1, "selection": None}
        )
        if not required_present:
            status = "failed"
            stage = "preedit-updates"
            reason = "required composition observation slots are incomplete"

    raw = {
        "schemaVersion": 1,
        "kind": "moui-sun-ime-linux-ibus-compose-helper",
        "platform": "linux",
        "status": status,
        "stage": stage,
        "reason": reason,
        "generatedAt": iso_now(),
        "versions": versions,
        "session": session,
        "engine": engine,
        "gtk": gtk,
        "fixture": fixture,
        "inputSequence": input_sequence,
        "commit": commit,
        "cancel": cancel,
        "entrySnapshots": entry_snapshots,
        "inputCommands": input_commands,
        "runtime": runtime,
        "cleanup": cleanup,
        "cleanupErrors": cleanup_errors,
    }
    write_json_atomic(args.raw_out, raw)
    print(f"[ibus-compose-helper] status={status} stage={stage} raw={args.raw_out}", flush=True)
    if status == "failed":
        print(f"[ibus-compose-helper] failure={reason}", file=sys.stderr, flush=True)
    return 0 if status in ("passed", "skipped") else 1


if __name__ == "__main__":
    sys.exit(main())
