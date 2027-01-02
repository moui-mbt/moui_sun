#!/usr/bin/env python3

import argparse
import json
import os
import re
import signal
import subprocess
import sys
import time


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
APP_PATH = os.path.join(SCRIPT_DIR, "app.py")
CLIENT_PATH = os.path.join(SCRIPT_DIR, "client.py")
REPO_ROOT = os.path.dirname(os.path.dirname(SCRIPT_DIR))
APP_READY_TIMEOUT = 8.0
CLIENT_TIMEOUT = 18.0
APP_STOP_TIMEOUT = 2.0
DAEMON_STOP_TIMEOUT = 1.0
DISPLAY_ERROR = re.compile(
    r"cannot open display|unable to init server|cannot open display|"
    r"gtk-warning.*display|gdk.*display|fail(?:ed)? to start xvfb|x11.*display",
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


def read_text_tail(path, limit=16000):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    except OSError as exc:
        return f"<log unavailable: {exc}>"
    if len(text) > limit:
        return f"<log truncated to last {limit} chars>\n" + text[-limit:]
    return text


def print_log(label, path):
    print(f"--- {label} ---", flush=True)
    print(read_text_tail(path).rstrip(), flush=True)
    print(f"--- {label} END ---", flush=True)


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--result", required=True, help="session result JSON path")
    return parser.parse_args()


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


def private_atspi_pids(runtime_dir):
    if not runtime_dir:
        return []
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
        if executable == "dbus-daemon":
            is_atspi_config = any(
                "at-spi2/accessibility.conf" in token for token in cmdline
            )
            if is_atspi_config and runtime_dir in joined:
                matches.append(pid)
            continue
        if executable in ("at-spi-bus-launcher", "at-spi2-registryd"):
            environ = read_proc_environ(pid)
            if (
                f"XDG_RUNTIME_DIR={runtime_dir}" in environ
                or runtime_dir in joined
                or any(runtime_dir in item for item in environ)
            ):
                matches.append(pid)
    return sorted(set(matches))


def pid_alive(pid):
    if pid is None:
        return False
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def kill_pids(pids, killed):
    for pid in pids:
        try:
            os.kill(pid, signal.SIGTERM)
            killed.add(pid)
        except (ProcessLookupError, PermissionError):
            continue
    deadline = time.monotonic() + DAEMON_STOP_TIMEOUT
    remaining = set(pids)
    while remaining and time.monotonic() < deadline:
        remaining = {pid for pid in remaining if pid_alive(pid)}
        if remaining:
            time.sleep(0.05)
    for pid in remaining:
        try:
            os.kill(pid, signal.SIGKILL)
            killed.add(pid)
        except (ProcessLookupError, PermissionError):
            continue
    if remaining:
        time.sleep(0.15)
    return {pid for pid in remaining if pid_alive(pid)}


def terminate_subprocess(proc, killed, timeout):
    if proc is None:
        return
    if proc.poll() is not None:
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


def process_facts(app_proc, client_proc, app_started_before_client):
    if app_proc is None or client_proc is None:
        return None
    return {
        "appPid": app_proc.pid,
        "clientPid": client_proc.pid,
        "separateProcesses": app_proc.pid != client_proc.pid,
        "appStartedBeforeClient": bool(app_started_before_client),
    }


def run_session(args):
    runtime_dir = os.environ.get("XDG_RUNTIME_DIR") or os.environ.get("MOUI_ATSPI_RUNTIME_DIR") or ""
    display = os.environ.get("DISPLAY") or None
    app_log = os.path.join(runtime_dir, "app.log") if runtime_dir else ""
    client_log = os.path.join(runtime_dir, "client.log") if runtime_dir else ""
    app_meta_path = os.path.join(runtime_dir, "app-meta.json") if runtime_dir else ""
    client_result_path = os.path.join(runtime_dir, "client-result.json") if runtime_dir else ""

    status = "failed"
    stage = None
    reason = "AT-SPI2 round-trip session did not complete"
    observation = None
    session_environment = None
    app_metadata = None

    app_proc = None
    client_proc = None
    app_started_before_client = False
    killed_pids = set()
    client_was_timed_out = False

    try:
        if not runtime_dir or not os.path.isdir(runtime_dir):
            status = "skipped"
            stage = "tooling"
            reason = "SKIP: private XDG_RUNTIME_DIR is unavailable"
            return finish(args, runtime_dir, display, status, stage, reason, None, None, None, None, None, killed_pids)
        if not display or not display.startswith(":"):
            status = "skipped"
            stage = "display"
            reason = "SKIP: Xvfb DISPLAY is unset or invalid"
            return finish(args, runtime_dir, display, status, stage, reason, None, None, None, None, None, killed_pids)

        app_error_file = open(app_log, "wb")
        try:
            app_proc = subprocess.Popen(
                [sys.executable, APP_PATH, "--meta", app_meta_path],
                cwd=REPO_ROOT,
                env={
                    **os.environ,
                    "PYTHONUNBUFFERED": "1",
                },
                stdout=app_error_file,
                stderr=subprocess.STDOUT,
            )
        finally:
            app_error_file.close()

        meta_ready = False
        deadline = time.monotonic() + APP_READY_TIMEOUT
        while time.monotonic() < deadline:
            if os.path.exists(app_meta_path):
                try:
                    app_metadata = read_json(app_meta_path)
                    if app_metadata.get("ready") is True:
                        meta_ready = True
                        break
                except (OSError, json.JSONDecodeError):
                    pass
            if app_proc.poll() is not None:
                break
            time.sleep(0.05)

        if not meta_ready:
            app_log_text = read_text_tail(app_log)
            if app_proc.poll() is not None:
                if DISPLAY_ERROR.search(app_log_text):
                    status = "skipped"
                    stage = "display"
                    reason = (
                        f"SKIP: GTK3 probe app could not use the Xvfb display "
                        f"(exit={app_proc.returncode}); see app log"
                    )
                else:
                    status = "failed"
                    stage = None
                    reason = (
                        f"GTK3 probe app exited before exposing metadata "
                        f"(exit={app_proc.returncode})"
                    )
            else:
                status = "failed"
                stage = None
                reason = (
                    f"GTK3 probe app did not become ready within "
                    f"{APP_READY_TIMEOUT:.1f}s"
                )
            return finish(
                args,
                runtime_dir,
                display,
                status,
                stage,
                reason,
                observation,
                session_environment,
                app_metadata if meta_ready else None,
                app_proc,
                client_proc,
                killed_pids,
                app_started_before_client,
            )

        if not isinstance(app_metadata, dict) or not app_metadata.get("ready"):
            status = "failed"
            stage = None
            reason = "GTK3 probe app metadata is malformed or not ready"
            return finish(args, runtime_dir, display, status, stage, reason, None, None, None, app_proc, None, killed_pids, False)

        client_env = {
            **os.environ,
            "PYTHONUNBUFFERED": "1",
            "MOUI_ATSPI_APP_STARTED_BEFORE_CLIENT": "1",
        }
        client_error_file = open(client_log, "wb")
        try:
            client_proc = subprocess.Popen(
                [sys.executable, CLIENT_PATH, "--meta", app_meta_path, "--result", client_result_path],
                cwd=REPO_ROOT,
                env=client_env,
                stdout=client_error_file,
                stderr=subprocess.STDOUT,
            )
        finally:
            client_error_file.close()
        app_started_before_client = True

        try:
            client_proc.wait(timeout=CLIENT_TIMEOUT)
        except subprocess.TimeoutExpired:
            client_was_timed_out = True
            terminate_subprocess(client_proc, killed_pids, APP_STOP_TIMEOUT)

        if client_was_timed_out:
            status = "failed"
            stage = None
            reason = f"AT-SPI2 client timed out after {CLIENT_TIMEOUT:.1f}s"
            return finish(args, runtime_dir, display, status, stage, reason, None, None, app_metadata, app_proc, client_proc, killed_pids, app_started_before_client)

        if not os.path.exists(client_result_path):
            status = "failed"
            stage = None
            reason = (
                f"AT-SPI2 client exited (exit={client_proc.returncode}) "
                "without writing a result JSON"
            )
            return finish(args, runtime_dir, display, status, stage, reason, None, None, app_metadata, app_proc, client_proc, killed_pids, app_started_before_client)

        try:
            client_result = read_json(client_result_path)
        except Exception as exc:
            status = "failed"
            stage = None
            reason = f"AT-SPI2 client result JSON could not be parsed: {exc}"
            return finish(args, runtime_dir, display, status, stage, reason, None, None, app_metadata, app_proc, client_proc, killed_pids, app_started_before_client)

        client_status = client_result.get("status") if isinstance(client_result, dict) else None
        client_stage = client_result.get("stage") if isinstance(client_result, dict) else None
        client_reason = client_result.get("reason") if isinstance(client_result, dict) else None
        session_environment = (
            client_result.get("sessionEnvironment")
            if isinstance(client_result, dict)
            else None
        )
        if client_status == "passed":
            observation = client_result.get("observation")
            if not isinstance(observation, dict) or not isinstance(session_environment, dict):
                status = "failed"
                stage = None
                reason = "AT-SPI2 client reported passed without complete observation/environment evidence"
                observation = None
            else:
                status = "passed"
                stage = None
                reason = str(
                    client_reason
                    or "observed AT-SPI2 query, action, and state/text change"
                )
        elif client_status == "skipped" and isinstance(client_stage, str):
            status = "skipped"
            stage = client_stage
            reason = str(client_reason or "SKIP: AT-SPI2 stage unavailable")
            partial_observation = client_result.get("observation")
            observation = (
                partial_observation
                if client_stage == "event-delivery"
                and isinstance(partial_observation, dict)
                else None
            )
        elif client_status == "failed":
            status = "failed"
            stage = None
            reason = str(client_reason or "AT-SPI2 client failed without a reason")
            observation = None
        else:
            status = "failed"
            stage = None
            reason = f"AT-SPI2 client returned malformed status {client_status!r}"
            observation = None
    except Exception as exc:
        status = "failed"
        stage = None
        reason = f"AT-SPI2 session orchestrator failed: {exc}"
        observation = None

    return finish(
        args,
        runtime_dir,
        display,
        status,
        stage,
        reason,
        observation,
        session_environment,
        app_metadata,
        app_proc,
        client_proc,
        killed_pids,
        app_started_before_client,
    )


def finish(
    args,
    runtime_dir,
    display,
    status,
    stage,
    reason,
    observation,
    session_environment,
    app_metadata,
    app_proc,
    client_proc,
    killed_pids,
    app_started_before_client=False,
):
    terminate_subprocess(client_proc, killed_pids, APP_STOP_TIMEOUT)
    terminate_subprocess(app_proc, killed_pids, APP_STOP_TIMEOUT)

    remaining_daemons = kill_pids(private_atspi_pids(runtime_dir), killed_pids)
    cleanup_complete = (
        (app_proc is None or app_proc.poll() is not None)
        and (client_proc is None or client_proc.poll() is not None)
        and not remaining_daemons
    )

    if runtime_dir:
        app_log = os.path.join(runtime_dir, "app.log")
        client_log = os.path.join(runtime_dir, "client.log")
        if os.path.exists(app_log):
            print_log("APP_LOG", app_log)
        if os.path.exists(client_log):
            print_log("CLIENT_LOG", client_log)

    payload = {
        "schemaVersion": 1,
        "status": status,
        "stage": stage,
        "reason": reason,
        "display": display,
        "runtimeDir": runtime_dir,
        "observation": (
            observation
            if status == "passed"
            or (status == "skipped" and stage == "event-delivery")
            else None
        ),
        "sessionEnvironment": session_environment,
        "appMetadata": app_metadata,
        "processes": process_facts(app_proc, client_proc, app_started_before_client),
        "cleanup": {
            "complete": bool(cleanup_complete),
            "killedPids": sorted(killed_pids),
        },
    }
    write_json_atomic(args.result, payload)
    return 0 if status in ("passed", "skipped") else 1


def main():
    args = parse_args()
    return run_session(args)


if __name__ == "__main__":
    sys.exit(main())
