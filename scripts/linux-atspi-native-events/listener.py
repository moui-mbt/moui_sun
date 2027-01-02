#!/usr/bin/env python3

import argparse
import datetime
import json
import os
import signal
import sys

import gi

gi.require_version("Gio", "2.0")
from gi.repository import Gio, GLib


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


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--address", required=True)
    parser.add_argument("--ready", required=True)
    parser.add_argument("--result", required=True)
    return parser.parse_args()


def variant_fact(value):
    type_string = value.get_type_string()
    if type_string == "v":
        contained = value.get_variant()
        if contained is None:
            return {
                "type": "v",
                "containedType": None,
                "value": None,
            }
        return {
            "type": "v",
            "containedType": contained.get_type_string(),
            "value": variant_fact(contained),
        }
    if type_string.startswith("a{") and type_string.endswith("}"):
        entries = []
        for index in range(value.n_children()):
            entry = value.get_child_value(index)
            key = entry.get_child_value(0).unpack()
            wrapped = entry.get_child_value(1)
            contained = wrapped.get_variant()
            entries.append(
                {
                    "key": key,
                    "containedType": contained.get_type_string(),
                    "value": variant_fact(contained),
                }
            )
        return {"type": type_string, "entries": entries}
    if type_string.startswith("(") and type_string.endswith(")"):
        return {
            "type": type_string,
            "value": [
                variant_fact(value.get_child_value(index))
                for index in range(value.n_children())
            ],
        }
    if type_string.startswith("a") and type_string != "ay":
        return {
            "type": type_string,
            "value": [
                variant_fact(value.get_child_value(index))
                for index in range(value.n_children())
            ],
        }
    if type_string == "ay":
        raw = value.get_data_as_bytes()
        return {
            "type": type_string,
            "value": list(raw.get_data()),
        }
    return {"type": type_string, "value": value.unpack()}


def signal_body(parameters):
    if parameters is None:
        return {"signature": None, "args": []}
    if not parameters.get_type_string().startswith("("):
        return {
            "signature": parameters.get_type_string(),
            "args": [variant_fact(parameters)],
        }
    children = []
    for index in range(parameters.n_children()):
        children.append(variant_fact(parameters.get_child_value(index)))
    return {
        "signature": parameters.get_type_string(),
        "args": children,
    }


def main():
    args = parse_args()
    events = []
    callback_errors = []
    state = {
        "loop": GLib.MainLoop.new(None, False),
        "stopping": False,
        "subscribed": False,
        "subscription_id": None,
        "connection": None,
    }

    def on_signal(
        _connection,
        sender_name,
        object_path,
        interface_name,
        member,
        parameters,
        _user_data,
    ):
        try:
            body = signal_body(parameters)
            events.append(
                {
                    "arrivalOrder": len(events),
                    "receivedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                    "sender": sender_name,
                    "path": object_path,
                    "interface": interface_name,
                    "member": member,
                    "signature": body["signature"],
                    "args": body["args"],
                }
            )
        except Exception as error:
            callback_errors.append(
                f"signal callback failed for sender={sender_name!r} path={object_path!r} "
                f"interface={interface_name!r} member={member!r}: {error}"
            )

    def schedule_stop(*_args):
        if state["stopping"]:
            return False
        state["stopping"] = True

        def quit_loop():
            state["loop"].quit()
            return False

        GLib.timeout_add(120, quit_loop)
        return False

    status = "failed"
    reason = "listener did not complete"
    try:
        flags = (
            Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT
            | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION
        )
        connection = Gio.DBusConnection.new_for_address_sync(
            args.address,
            flags,
            None,
            None,
        )
        if connection is None or not connection.get_unique_name():
            raise RuntimeError(
                "separate listener could not connect to the private accessibility bus"
            )
        state["connection"] = connection
        subscription = connection.signal_subscribe(
            None,
            None,
            None,
            None,
            None,
            Gio.DBusSignalFlags.NONE,
            on_signal,
            None,
        )
        if subscription is None:
            raise RuntimeError("broad signal subscription failed")
        state["subscription_id"] = subscription
        state["subscribed"] = True
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, schedule_stop)
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGINT, schedule_stop)
        write_json_atomic(
            args.ready,
            {
                "ready": True,
                "pid": os.getpid(),
                "subscribed": True,
                "scope": "all-signals-on-private-accessibility-bus",
                "senderFilter": None,
                "interfaceFilter": None,
                "memberFilter": None,
                "pathFilter": None,
                "readyAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            },
        )
        print("LISTENER_SUBSCRIBED", flush=True)
        state["loop"].run()
        status = (
            "passed"
            if callback_errors == []
            else "failed"
        )
        if status == "passed":
            reason = (
                f"broad signal subscription observed {len(events)} signal(s) "
                "without callback errors"
            )
        else:
            reason = (
                f"signal callback recorded {len(callback_errors)} error(s)"
            )
    except Exception as error:
        status = "failed"
        reason = f"separate listener failed: {error}"
    finally:
        if state["connection"] is not None and state["subscription_id"] is not None:
            try:
                state["connection"].signal_unsubscribe(state["subscription_id"])
            except Exception as error:
                callback_errors.append(f"signal_unsubscribe failed: {error}")
        if state["connection"] is not None:
            try:
                state["connection"].flush_sync(None)
            except Exception as error:
                callback_errors.append(f"D-Bus flush failed: {error}")
        if callback_errors:
            status = "failed"
            reason = f"signal callback/unsubscribe/flush recorded {len(callback_errors)} error(s)"

    result = {
        "schemaVersion": 1,
        "kind": "moui-sun-linux-atspi-native-events-listener",
        "status": status,
        "reason": reason,
        "pid": os.getpid(),
        "stoppedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "subscription": {
            "scope": "all-signals-on-private-accessibility-bus",
            "senderFilter": None,
            "interfaceFilter": None,
            "memberFilter": None,
            "pathFilter": None,
        },
        "callbackErrors": callback_errors,
        "eventCount": len(events),
        "events": events,
        "pythonVersion": sys.version.split()[0],
        "giVersion": ".".join(str(part) for part in gi.version_info),
    }
    write_json_atomic(args.result, result)
    print(f"LISTENER_OBSERVED events={len(events)} callbackErrors={len(callback_errors)}", flush=True)
    return 0 if status == "passed" else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print(f"LISTENER_ERROR: {error}", file=sys.stderr, flush=True)
        sys.exit(1)
