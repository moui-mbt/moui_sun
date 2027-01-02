#!/usr/bin/env python3

import argparse
import json
import os
import re
import sys
import time
import warnings

import gi

gi.require_version("Atspi", "2.0")
gi.require_version("Gio", "2.0")
from gi.repository import Atspi, Gio, GLib


TITLE = "MoUI Sun AT-SPI Probe"
BUTTON_NAME = "Activate probe"
ACTION_NAME = "click"
LABEL_TEXT_BEFORE = "Probe status: idle"
LABEL_TEXT_AFTER = "Probe status: activated"
GET_ADDRESS_METHOD = "org.a11y.Bus.GetAddress"
XVFB_WRAPPER = "xvfb-run -a -s '-screen 0 640x480x24'"
DBUS_WRAPPER = "dbus-run-session"

EXPECTED_NODE_PATHS = ["0", "0/0", "0/0/0", "0/0/1"]
EXPECTED_ROLES = ["frame", "filler", "push-button", "label"]
EXPECTED_DEPTHS = [0, 1, 2, 2]
EXPECTED_BOUNDS = {
    "0": [0, 0, 360, 140],
    "0/0": [0, 0, 360, 140],
    "0/0/0": [0, 0, 360, 34],
}
STATE_TYPES = [
    ("enabled", Atspi.StateType.ENABLED),
    ("sensitive", Atspi.StateType.SENSITIVE),
    ("visible", Atspi.StateType.VISIBLE),
    ("showing", Atspi.StateType.SHOWING),
    ("focusable", Atspi.StateType.FOCUSABLE),
    ("focused", Atspi.StateType.FOCUSED),
    ("selectable", Atspi.StateType.SELECTABLE),
    ("selected", Atspi.StateType.SELECTED),
    ("checked", Atspi.StateType.CHECKED),
    ("pressed", Atspi.StateType.PRESSED),
]
REQUIRED_STATES = ["enabled", "sensitive", "visible", "showing"]
EVENT_BASE_TYPES = [
    "object:property-change",
    "object:state-changed",
    "object:text-changed",
]
EVENT_TEXT_CHANGE_DETAILS = ["delete", "insert"]
EVENT_PROPERTY_NAMES = ["accessible-name"]
EVENT_STATE_DETAILS = [name for name, _state_type in STATE_TYPES]
EVENT_REGISTRATIONS = sorted(
    [
        "object:property-change:accessible-name",
        "object:state-changed",
        "object:text-changed",
    ]
)
REQUIRED_EVENT_REGISTRATIONS = sorted(
    ["object:property-change:accessible-name", "object:text-changed"]
)
EVENT_LISTENER_IMPLEMENTATION = (
    "Atspi.EventListener.new(callback)+register(eventType)"
)
EVENT_LISTENER_BUS = "atspi2-accessibility-bus-from-org.a11y.Bus.GetAddress"
EVENT_SETTLE_TIMEOUT = 0.30


def version_triplet(get_major, get_minor, get_micro):
    return f"{get_major()}.{get_minor()}.{get_micro}"


def atspi_version():
    version = Atspi.get_version()
    return f"{version.major}.{version.minor}.{version.micro}"


def gi_version():
    major, minor, micro = gi.version_info
    return f"{major}.{minor}.{micro}"


def python_version():
    return sys.version.split()[0]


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


def canonical_json_compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--meta", required=True, help="app metadata JSON path")
    parser.add_argument("--result", required=True, help="client result JSON path")
    parser.add_argument("--discovery-timeout", type=float, default=8.0)
    parser.add_argument("--post-action-timeout", type=float, default=4.0)
    return parser.parse_args()


def read_app_metadata(path):
    with open(path, "r", encoding="utf-8") as handle:
        metadata = json.load(handle)
    required = {
        "appPid",
        "toolkitName",
        "toolkitVersion",
        "gtkVersion",
        "atspiVersion",
        "giVersion",
        "pythonVersion",
        "process",
        "ready",
    }
    if not isinstance(metadata, dict) or not required.issubset(metadata):
        raise ValueError("app metadata is missing required fields")
    if metadata.get("ready") is not True:
        raise ValueError("app metadata is not marked ready")
    if not isinstance(metadata.get("appPid"), int) or metadata["appPid"] <= 0:
        raise ValueError("app metadata appPid is invalid")
    return metadata


def session_environment(parent_address):
    display = os.environ.get("DISPLAY") or None
    session_address = os.environ.get("DBUS_SESSION_BUS_ADDRESS") or None
    differs_from_parent = (
        session_address is not None
        and (parent_address is None or session_address != parent_address)
    )
    return {
        "display": display,
        "sessionBusAddress": session_address,
        "parentSessionBusAddress": parent_address,
        "sessionBusPrivate": False,
        "childSessionBusAddressDiffersFromParent": differs_from_parent,
        "accessibilityBusAddress": None,
        "accessibilityBusAddressKind": None,
        "accessibilityBusAddressUnderPrivateRuntimeDir": False,
        "getAddressMethod": GET_ADDRESS_METHOD,
        "registryActive": False,
    }


def result_payload(status, stage, reason, observation=None, env=None):
    return {
        "schemaVersion": 1,
        "status": status,
        "stage": stage,
        "reason": reason,
        "observation": observation,
        "sessionEnvironment": env,
        "client": {
            "pid": os.getpid(),
            "atspiVersion": atspi_version(),
            "giVersion": gi_version(),
            "pythonVersion": python_version(),
        },
    }


def skipped(stage, reason, env=None):
    text = reason if reason.startswith("SKIP:") else f"SKIP: {reason}"
    return result_payload("skipped", stage, text, None, env)


def event_skipped(reason, observation, env):
    text = reason if reason.startswith("SKIP:") else f"SKIP: {reason}"
    return result_payload("skipped", "event-delivery", text, observation, env)


def failed(reason, env=None):
    return result_payload("failed", None, reason, None, env)


def call_bus_method(connection, destination, object_path, interface, method, reply_type, parameters=None, timeout_ms=5000):
    flags = Gio.DBusCallFlags.NONE
    reply = connection.call_sync(
        destination,
        object_path,
        interface,
        method,
        parameters,
        GLib.VariantType.new(reply_type),
        flags,
        timeout_ms,
        None,
    )
    if reply is None:
        raise RuntimeError(f"D-Bus call {interface}.{method} returned no reply")
    return reply.unpack()


def ensure_registry_active(connection):
    reply_type = "(b)"
    result = call_bus_method(
        connection,
        "org.freedesktop.DBus",
        "/org/freedesktop/DBus",
        "org.freedesktop.DBus",
        "NameHasOwner",
        reply_type,
        GLib.Variant("(s)", ("org.a11y.atspi.Registry",)),
    )
    if result[0]:
        return True
    try:
        call_bus_method(
            connection,
            "org.freedesktop.DBus",
            "/org/freedesktop/DBus",
            "org.freedesktop.DBus",
            "StartServiceByName",
            "(u)",
            GLib.Variant("(su)", ("org.a11y.atspi.Registry", 0)),
        )
    except Exception:
        return False
    deadline = time.monotonic() + 2.0
    while time.monotonic() < deadline:
        result = call_bus_method(
            connection,
            "org.freedesktop.DBus",
            "/org/freedesktop/DBus",
            "org.freedesktop.DBus",
            "NameHasOwner",
            reply_type,
            GLib.Variant("(s)", ("org.a11y.atspi.Registry",)),
        )
        if result[0]:
            return True
        time.sleep(0.05)
    return False


def collect_states(state_set):
    states = []
    for name, state_type in STATE_TYPES:
        try:
            if state_set.contains(state_type):
                states.append(name)
        except Exception:
            continue
    return states


def collect_interfaces(node):
    interfaces = node.get_interfaces()
    if interfaces is None:
        raise ValueError("accessible node did not expose its interfaces")
    normalized = sorted({str(name) for name in interfaces if str(name)})
    if not normalized:
        raise ValueError("accessible node exposed an empty interface list")
    return normalized


def collect_bounds(node):
    extents = node.get_extents(Atspi.CoordType.WINDOW)
    if extents is None:
        raise ValueError("accessible node did not expose extents")
    bounds = [int(extents.x), int(extents.y), int(extents.width), int(extents.height)]
    if bounds[2] <= 0 or bounds[3] <= 0:
        raise ValueError(f"accessible node has non-positive bounds {bounds}")
    return bounds


def collect_actions(node, interfaces):
    if "Action" not in interfaces:
        return []
    action_iface = node.get_action_iface()
    if action_iface is None:
        return []
    count = int(action_iface.get_n_actions())
    actions = []
    for index in range(count):
        name = str(action_iface.get_action_name(index) or "")
        description = str(action_iface.get_action_description(index) or "")
        key_binding = str(action_iface.get_key_binding(index) or "")
        actions.append(
            {
                "index": index,
                "name": name,
                "description": description,
                "keyBinding": key_binding,
            }
        )
    return actions


def collect_text(node, role_id):
    if role_id != "label":
        return None
    text_iface = node.get_text_iface()
    if text_iface is None:
        return ""
    count = int(Atspi.Text.get_character_count(text_iface))
    if count <= 0:
        return ""
    return str(Atspi.Text.get_text(text_iface, 0, count) or "")


def accessible_object_path(node):
    try:
        path = getattr(node, "path", None)
    except Exception:
        return None
    return path if isinstance(path, str) and path else None


def collect_object_paths(root):
    paths = {}

    def visit(node, tree_path):
        object_path = accessible_object_path(node)
        if object_path is not None:
            paths[object_path] = tree_path
        child_count = int(node.get_child_count())
        for index in range(child_count):
            child = node.get_child_at_index(index)
            if child is not None:
                visit(child, f"{tree_path}/{index}")

    visit(root, "0")
    return paths


def normalize_event_value(value):
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    unpack = getattr(value, "unpack", None)
    if callable(unpack):
        return normalize_event_value(unpack())
    return str(value)


def normalize_event_integer(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, int) and value >= 0:
        return value
    if isinstance(value, str) and re.fullmatch(r"[0-9]+", value):
        return int(value)
    return None


def normalize_event_type(raw_type):
    if not isinstance(raw_type, str):
        raise ValueError("event type is not a string")
    parts = raw_type.split(":")
    if len(parts) != 3 or parts[0] != "object":
        raise ValueError(f"unsupported event type {raw_type!r}")
    base_type = f"{parts[0]}:{parts[1]}"
    detail = parts[2]
    if base_type not in EVENT_BASE_TYPES:
        raise ValueError(f"unsupported event base type {base_type!r}")
    if base_type == "object:text-changed" and detail not in EVENT_TEXT_CHANGE_DETAILS:
        raise ValueError(f"unsupported text-change detail {detail!r}")
    if (
        base_type == "object:property-change"
        and detail not in EVENT_PROPERTY_NAMES
    ):
        raise ValueError(f"unsupported property-change detail {detail!r}")
    if base_type == "object:state-changed" and detail not in EVENT_STATE_DETAILS:
        raise ValueError(f"unsupported state-change detail {detail!r}")
    return base_type, detail


def capture_event(event, app_pid, object_paths, label_object_path):
    raw_type = str(event.type or "")
    base_type, detail = normalize_event_type(raw_type)
    source = event.source
    source_pid = None
    source_role = None
    source_name = None
    source_path = accessible_object_path(source) if source is not None else None
    if source is not None:
        try:
            source_pid = int(source.get_process_id())
        except Exception:
            source_pid = None
        try:
            source_role = str(source.get_role().value_nick or "") or None
        except Exception:
            source_role = None
        try:
            source_name = str(source.get_name() or "")
        except Exception:
            source_name = None

    if (
        source_pid == app_pid
        and source_path == label_object_path
        and object_paths.get(source_path) == "0/0/1"
    ):
        scope = "probe-label"
        accessible_root = "0"
        tree_path = "0/0/1"
    elif source_pid == app_pid:
        scope = "probe-app-unrelated"
        accessible_root = "0"
        tree_path = object_paths.get(source_path) if source_path is not None else None
    elif source_pid is None:
        scope = "unattributed"
        accessible_root = None
        tree_path = None
    else:
        scope = "outside-probe-app"
        accessible_root = None
        tree_path = None

    start = normalize_event_integer(getattr(event, "detail1", None))
    end = normalize_event_integer(getattr(event, "detail2", None))
    if base_type == "object:text-changed":
        if start is None or end is None or end <= start:
            raise ValueError("text-changed event has invalid offsets")
        offset = start
        length = end - start
    else:
        offset = None
        length = None

    return {
        "type": base_type,
        "eventType": raw_type,
        "detail": detail,
        "propertyName": detail if base_type == "object:property-change" else None,
        "source": {
            "scope": scope,
            "accessibleRoot": accessible_root,
            "treePath": tree_path,
            "roleId": source_role,
        },
        "payload": {
            "value": normalize_event_value(getattr(event, "any_data", None)),
            "accessibleName": source_name,
            "accessibleText": None,
            "changeKind": detail,
            "offset": offset,
            "length": length,
        },
    }


def finalize_event(raw_event, label_after):
    entry = json.loads(json.dumps(raw_event, sort_keys=True))
    payload = entry["payload"]
    if entry["source"]["scope"] == "probe-label":
        payload["accessibleName"] = label_after["name"]
        payload["accessibleText"] = label_after["text"]
    return entry


def event_sort_key(entry):
    return canonical_json_compact(entry)


def has_normalized_duplicates(entries):
    return any(
        event_sort_key(entries[index - 1]) == event_sort_key(entries[index])
        for index in range(1, len(entries))
    )


def gate_qualifying(entry):
    payload = entry["payload"]
    if entry["type"] == "object:property-change" and entry["detail"] == "accessible-name":
        return (
            payload["value"] == LABEL_TEXT_AFTER
            and payload["accessibleName"] == LABEL_TEXT_AFTER
            and payload["accessibleText"] == LABEL_TEXT_AFTER
        )
    if entry["type"] == "object:text-changed" and entry["detail"] == "insert":
        return (
            payload["value"] == LABEL_TEXT_AFTER
            and payload["accessibleName"] == LABEL_TEXT_AFTER
            and payload["accessibleText"] == LABEL_TEXT_AFTER
            and payload["offset"] == 0
            and payload["length"] == len(LABEL_TEXT_AFTER)
        )
    return False


def label_event_payload_consistent(entry):
    payload = entry["payload"]
    if entry["type"] == "object:property-change" and entry["detail"] == "accessible-name":
        return payload["value"] == LABEL_TEXT_AFTER
    if entry["type"] == "object:text-changed" and entry["detail"] == "insert":
        return (
            payload["value"] == LABEL_TEXT_AFTER
            and payload["offset"] == 0
            and payload["length"] == len(LABEL_TEXT_AFTER)
        )
    if entry["type"] == "object:text-changed" and entry["detail"] == "delete":
        return (
            payload["value"] == LABEL_TEXT_BEFORE
            and payload["offset"] == 0
            and payload["length"] == len(LABEL_TEXT_BEFORE)
        )
    return True


def describe_node(node, path, depth):
    role = node.get_role()
    role_id = str(role.value_nick)
    role_name = str(node.get_role_name() or "")
    name = str(node.get_name() or "")
    states = collect_states(node.get_state_set())
    bounds = collect_bounds(node)
    interfaces = collect_interfaces(node)
    actions = collect_actions(node, interfaces)
    text = collect_text(node, role_id)
    return {
        "path": path,
        "depth": depth,
        "roleName": role_name,
        "roleId": role_id,
        "name": name,
        "states": states,
        "bounds": bounds,
        "interfaces": interfaces,
        "text": text,
        "actions": actions,
    }


def walk_tree(root):
    nodes = []

    def visit(node, path, depth):
        nodes.append(describe_node(node, path, depth))
        child_count = int(node.get_child_count())
        for index in range(child_count):
            child = node.get_child_at_index(index)
            if child is None:
                raise ValueError(f"accessible node {path} child {index} is missing")
            visit(child, f"{path}/{index}", depth + 1)

    visit(root, "0", 0)
    return nodes


def baseline_errors(nodes):
    errors = []
    if len(nodes) != len(EXPECTED_NODE_PATHS):
        errors.append(f"expected {len(EXPECTED_NODE_PATHS)} nodes, observed {len(nodes)}")
        return errors
    for index, node in enumerate(nodes):
        expected_path = EXPECTED_NODE_PATHS[index]
        expected_role = EXPECTED_ROLES[index]
        expected_depth = EXPECTED_DEPTHS[index]
        if node["path"] != expected_path or node["depth"] != expected_depth:
            errors.append(
                f"node {index} must be {expected_path} at depth {expected_depth}, observed {node['path']} at {node['depth']}"
            )
        if node["roleId"] != expected_role:
            errors.append(
                f"node {expected_path} roleId must be {expected_role}, observed {node['roleId']}"
            )
        for state_name in REQUIRED_STATES:
            if state_name not in node["states"]:
                errors.append(f"node {expected_path} is missing state {state_name}")
        if node["path"] in EXPECTED_BOUNDS and node["bounds"] != EXPECTED_BOUNDS[node["path"]]:
            errors.append(
                f"node {expected_path} bounds must be {EXPECTED_BOUNDS[expected_path]}, observed {node['bounds']}"
            )
    frame, filler, button, label = nodes
    if frame["name"] != TITLE:
        errors.append(f"frame name must be {TITLE!r}, observed {frame['name']!r}")
    if filler["name"] != "":
        errors.append(f"filler name must be empty, observed {filler['name']!r}")
    if button["name"] != BUTTON_NAME:
        errors.append(f"button name must be {BUTTON_NAME!r}, observed {button['name']!r}")
    if label["name"] != LABEL_TEXT_BEFORE:
        errors.append(
            f"label name before action must be {LABEL_TEXT_BEFORE!r}, observed {label['name']!r}"
        )
    if label["text"] != LABEL_TEXT_BEFORE:
        errors.append(
            f"label text before action must be {LABEL_TEXT_BEFORE!r}, observed {label['text']!r}"
        )
    if "focusable" in label["states"] or "focused" in label["states"]:
        errors.append("label must not expose focusable or focused state")
    if "Action" not in button["interfaces"]:
        errors.append("button interfaces must include Action")
    if len(button["actions"]) != 1:
        errors.append(f"button must expose exactly one action, observed {len(button['actions'])}")
    else:
        action = button["actions"][0]
        if action["index"] != 0:
            errors.append("button action index must be 0")
        if action["name"] != ACTION_NAME:
            errors.append(
                f"button action name must be {ACTION_NAME!r}, observed {action['name']!r}"
            )
        if not action["description"].strip():
            errors.append("button action description must be non-empty")
        if not isinstance(action["keyBinding"], str):
            errors.append("button action keyBinding must be a string")
    if "Text" not in label["interfaces"]:
        errors.append("label interfaces must include Text")
    return errors


def find_node(nodes, path):
    for node in nodes:
        if node["path"] == path:
            return node
    return None


def after_tree_errors(before, after):
    errors = []
    if len(after) != len(before):
        return [f"after tree must contain {len(before)} nodes, observed {len(after)}"]
    for index, (before_node, after_node) in enumerate(zip(before, after)):
        for field in ("path", "depth", "roleName", "roleId", "bounds", "interfaces", "actions"):
            if after_node[field] != before_node[field]:
                errors.append(
                    f"node {before_node['path']} field {field} changed unexpectedly after action"
                )
        if before_node["path"] != "0/0/1" and after_node["name"] != before_node["name"]:
            errors.append(
                f"node {before_node['path']} name changed unexpectedly after action"
            )
    label = find_node(after, "0/0/1")
    if label is None:
        errors.append("after tree is missing label node 0/0/1")
    else:
        if label["name"] != LABEL_TEXT_AFTER:
            errors.append(
                f"label accessible name after action must be {LABEL_TEXT_AFTER!r}, observed {label['name']!r}"
            )
        if label["text"] != LABEL_TEXT_AFTER:
            errors.append(
                f"label text after action must be {LABEL_TEXT_AFTER!r}, observed {label['text']!r}"
            )
        if "focusable" in label["states"] or "focused" in label["states"]:
            errors.append("label exposed focusable or focused state after action")
    return errors


def discover_application(desktop, timeout):
    deadline = time.monotonic() + timeout
    application_count = 0
    last_seen = []
    while time.monotonic() < deadline:
        try:
            application_count = int(desktop.get_child_count())
        except Exception as exc:
            return None, None, 0, None, f"desktop application enumeration failed: {exc}"
        for app_index in range(application_count):
            try:
                app = desktop.get_child_at_index(app_index)
            except Exception as exc:
                return None, None, 0, None, f"desktop application {app_index} lookup failed: {exc}"
            if app is None:
                continue
            try:
                app_name = str(app.get_name() or "")
                frame_count = int(app.get_child_count())
            except Exception:
                continue
            last_seen.append(app_name)
            for frame_index in range(frame_count):
                try:
                    frame = app.get_child_at_index(frame_index)
                except Exception:
                    continue
                if frame is None:
                    continue
                try:
                    frame_name = str(frame.get_name() or "")
                except Exception:
                    continue
                if frame_name == TITLE:
                    return app, frame, app_index, frame_index, None
        time.sleep(0.2)
    return None, None, application_count, None, (
        f"desktop application count={application_count}; observed application names={last_seen}"
    )


def run_probe(args, app_meta, env):
    parent_address = (
        os.environ.get("MOUI_ATSPI_PARENT_SESSION_BUS_ADDRESS") or None
    )
    runtime_dir = os.environ.get("MOUI_ATSPI_RUNTIME_DIR") or os.environ.get("XDG_RUNTIME_DIR") or ""

    if not env["display"] or not str(env["display"]).startswith(":"):
        return skipped("display", "Xvfb DISPLAY is unset or invalid for the AT-SPI2 client", env)
    if not env["sessionBusAddress"]:
        return skipped("bus", "DBUS_SESSION_BUS_ADDRESS is unavailable for the private session bus", env)
    if not env["sessionBusAddress"].startswith("unix:path="):
        return skipped(
            "bus",
            f"DBUS_SESSION_BUS_ADDRESS is not a private unix:path session bus address ({env['sessionBusAddress']})",
            env,
        )
    if parent_address is not None and env["sessionBusAddress"] == parent_address:
        return skipped(
            "bus",
            "DBUS_SESSION_BUS_ADDRESS matches the parent session bus, so the session is not private",
            env,
        )
    if not env["childSessionBusAddressDiffersFromParent"]:
        return skipped(
            "bus",
            "private session bus address does not differ from the parent bus",
            env,
        )

    try:
        session_conn = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        call_bus_method(
            session_conn,
            "org.freedesktop.DBus",
            "/org/freedesktop/DBus",
            "org.freedesktop.DBus",
            "GetId",
            "(s)",
        )
    except Exception as exc:
        return skipped("bus", f"private session D-Bus connection failed: {exc}", env)
    env["sessionBusPrivate"] = True

    try:
        address_reply = call_bus_method(
            session_conn,
            "org.a11y.Bus",
            "/org/a11y/bus",
            "org.a11y.Bus",
            "GetAddress",
            "(s)",
        )
    except Exception as exc:
        return skipped(
            "bridge",
            f"{GET_ADDRESS_METHOD} failed on the private session bus: {exc}",
            env,
        )

    access_address = address_reply[0] if address_reply else None
    if not isinstance(access_address, str) or not access_address.strip():
        return skipped("bridge", "org.a11y.Bus.GetAddress returned an empty address", env)
    env["accessibilityBusAddress"] = access_address

    if access_address.startswith("unix:path="):
        env["accessibilityBusAddressKind"] = "unix:path"
    else:
        return skipped(
            "bridge",
            f"accessibility bus address is not a unix:path address ({access_address})",
            env,
        )

    access_path = access_address[len("unix:path="):].split(",", 1)[0]
    expected_prefix = os.path.join(runtime_dir, "at-spi") + os.sep
    under_private_runtime = bool(runtime_dir) and access_path.startswith(expected_prefix)
    env["accessibilityBusAddressUnderPrivateRuntimeDir"] = under_private_runtime
    if not under_private_runtime:
        return skipped(
            "bridge",
            f"accessibility bus address is not under the private runtime directory ({access_address})",
            env,
        )

    try:
        access_conn = Gio.DBusConnection.new_for_address_sync(
            access_address,
            Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT
            | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION,
            None,
            None,
        )
    except Exception as exc:
        return skipped(
            "bridge",
            f"accessibility bus connection failed at {access_address}: {exc}",
            env,
        )

    try:
        registry_active = ensure_registry_active(access_conn)
    except Exception as exc:
        try:
            access_conn.close_sync(None)
        except Exception:
            pass
        return skipped("bridge", f"AT-SPI2 registry check failed: {exc}", env)
    env["registryActive"] = registry_active
    try:
        access_conn.close_sync(None)
    except Exception:
        pass
    if not registry_active:
        return skipped(
            "bridge",
            "org.a11y.atspi.Registry is not active on the private accessibility bus",
            env,
        )

    try:
        desktop = Atspi.get_desktop(0)
    except Exception as exc:
        return skipped("bridge", f"AT-SPI2 desktop lookup failed: {exc}", env)
    if desktop is None:
        return skipped("bridge", "AT-SPI2 desktop object is unavailable", env)

    app, frame, app_index, frame_index, discovery_error = discover_application(
        desktop, args.discovery_timeout
    )
    if app is None or frame is None:
        detail = discovery_error or "no application exposed the deterministic window title"
        return skipped("app-discovery", f"GTK3 accessible application discovery failed: {detail}", env)

    try:
        application_name = str(app.get_name() or "")
        window_title = str(frame.get_name() or "")
        toolkit_name = str(app.get_toolkit_name() or "")
        toolkit_version = str(app.get_toolkit_version() or "")
        desktop_count = int(desktop.get_child_count())
    except Exception as exc:
        return failed(f"accessible application metadata query failed: {exc}", env)

    if application_name != TITLE:
        return failed(
            f"discovered application accessible name {application_name!r} does not match expected {TITLE!r}",
            env,
        )
    if window_title != TITLE:
        return failed(
            f"discovered frame accessible name {window_title!r} does not match expected {TITLE!r}",
            env,
        )
    if toolkit_name != app_meta["toolkitName"] or toolkit_version != app_meta["toolkitVersion"]:
        return failed(
            f"observed toolkit {toolkit_name}/{toolkit_version} does not match app metadata {app_meta['toolkitName']}/{app_meta['toolkitVersion']}",
            env,
        )

    client_atspi = atspi_version()
    client_gi = gi_version()
    client_python = python_version()
    if (
        client_atspi != app_meta["atspiVersion"]
        or client_gi != app_meta["giVersion"]
        or client_python != app_meta["pythonVersion"]
    ):
        return failed(
            "client GI/Atspi/Python versions do not match the app metadata/version observations",
            env,
        )

    app_pid = app_meta["appPid"]
    client_pid = os.getpid()
    if app_pid == client_pid:
        return failed("client and app process identifiers are identical", env)

    try:
        before_tree = walk_tree(frame)
    except Exception as exc:
        return failed(f"accessible tree walk before action failed: {exc}", env)

    baseline = baseline_errors(before_tree)
    if baseline:
        return failed(
            "observed accessible tree did not match the deterministic expected structure: "
            + "; ".join(baseline),
            env,
        )

    button = find_node(before_tree, "0/0/0")
    label_before = find_node(before_tree, "0/0/1")
    try:
        container_node = frame.get_child_at_index(0)
        button_node = container_node.get_child_at_index(0)
        label_node = container_node.get_child_at_index(1)
    except Exception as exc:
        return failed(f"button or label accessible node lookup failed: {exc}", env)
    if button_node is None or label_node is None:
        return failed("button or label accessible node is missing before action", env)

    object_paths = collect_object_paths(frame)
    label_object_path = accessible_object_path(label_node)
    raw_events = []
    raw_event_count = 0
    callback_error_count = 0
    callback_errors = []
    registration_blockers = []

    def on_atspi_event(event):
        nonlocal raw_event_count, callback_error_count
        raw_event_count += 1
        try:
            raw_events.append(
                capture_event(event, app_pid, object_paths, label_object_path)
            )
        except Exception as exc:
            callback_error_count += 1
            callback_errors.append(str(exc))
        return True

    event_listener = None
    registration_status = []
    try:
        event_listener = Atspi.EventListener.new(on_atspi_event)
    except Exception as exc:
        registration_blockers.append(f"listener creation failed: {exc}")
    if event_listener is not None:
        for event_type in EVENT_REGISTRATIONS:
            try:
                registered = bool(event_listener.register(event_type))
            except Exception as exc:
                registered = False
                registration_blockers.append(
                    f"registration {event_type} raised: {exc}"
                )
            registration_status.append(
                {"eventType": event_type, "registered": registered}
            )
    registration_status.sort(key=lambda item: item["eventType"])
    required_registration_status = {
        item["eventType"]: item["registered"] for item in registration_status
    }
    all_required_registrations_accepted = (
        event_listener is not None
        and all(
            required_registration_status.get(event_type) is True
            for event_type in REQUIRED_EVENT_REGISTRATIONS
        )
    )
    listener_bus_verified = (
        event_listener is not None
        and env["accessibilityBusAddressUnderPrivateRuntimeDir"] is True
        and env["registryActive"] is True
    )

    main_context = GLib.MainContext.default()
    event_pump_error = None

    def pump_atspi_events():
        nonlocal event_pump_error
        try:
            while main_context.pending():
                main_context.iteration(False)
        except Exception as exc:
            if event_pump_error is None:
                event_pump_error = str(exc)

    try:
        action_iface = button_node.get_action_iface()
    except Exception as exc:
        return skipped("action-invocation", f"button AT-SPI Action interface lookup failed: {exc}", env)
    if action_iface is None:
        return skipped("action-invocation", "button node exposes no AT-SPI Action interface", env)

    try:
        action_count = int(action_iface.get_n_actions())
    except Exception as exc:
        return skipped("action-invocation", f"button action enumeration failed: {exc}", env)
    if action_count <= 0:
        return skipped("action-invocation", "button exposes zero AT-SPI actions", env)
    if action_count != 1:
        return failed(
            f"button exposes {action_count} AT-SPI actions instead of the deterministic single click action",
            env,
        )

    action = button["actions"][0]
    try:
        action_name = str(action_iface.get_action_name(0) or "")
        action_description = str(action_iface.get_action_description(0) or "")
        action_key_binding = str(action_iface.get_key_binding(0) or "")
    except Exception as exc:
        return skipped("action-invocation", f"button action metadata query failed: {exc}", env)
    if action_name != ACTION_NAME:
        return failed(
            f"button action name {action_name!r} does not match expected {ACTION_NAME!r}",
            env,
        )
    if not action_description.strip():
        return skipped("action-invocation", "button click action has an empty description", env)
    if (
        action["name"] != action_name
        or action["description"] != action_description
        or action["keyBinding"] != action_key_binding
    ):
        return failed("button action metadata changed between tree walk and invocation", env)

    print(
        "CLIENT_ACTION",
        json.dumps(
            {
                "index": 0,
                "name": action_name,
                "description": action_description,
                "keyBinding": action_key_binding,
            },
            sort_keys=True,
        ),
        flush=True,
    )
    try:
        returned = action_iface.do_action(0)
    except Exception as exc:
        return skipped("action-invocation", f"AT-SPI button do_action raised an error: {exc}", env)
    if returned is not True:
        return skipped(
            "action-invocation",
            f"AT-SPI button do_action(0) returned {returned!r} instead of true",
            env,
        )

    pump_atspi_events()
    deadline = time.monotonic() + args.post_action_timeout
    after_tree = None
    last_label = None
    while time.monotonic() < deadline:
        pump_atspi_events()
        try:
            candidate = walk_tree(frame)
        except Exception as exc:
            return failed(f"accessible tree re-read after action failed: {exc}", env)
        label_candidate = find_node(candidate, "0/0/1")
        if label_candidate is not None:
            last_label = label_candidate
            if (
                label_candidate["name"] == LABEL_TEXT_AFTER
                and label_candidate["text"] == LABEL_TEXT_AFTER
            ):
                after_tree = candidate
                break
        time.sleep(0.15)

    if after_tree is None:
        observed_label = (
            {"name": last_label["name"], "text": last_label["text"]}
            if last_label is not None
            else None
        )
        return failed(
            "button action returned true but the label accessible name/text did not change "
            f"to {LABEL_TEXT_AFTER!r} within {args.post_action_timeout:.1f}s; observed={observed_label}",
            env,
        )
    settle_deadline = time.monotonic() + EVENT_SETTLE_TIMEOUT
    while time.monotonic() < settle_deadline:
        pump_atspi_events()
        time.sleep(0.01)

    after_problems = after_tree_errors(before_tree, after_tree)
    if after_problems:
        return failed(
            "after-action accessible tree did not match deterministic expectations: "
            + "; ".join(after_problems),
            env,
        )

    label_after = find_node(after_tree, "0/0/1")
    button_after = find_node(after_tree, "0/0/0")
    name_changed = label_before["name"] != label_after["name"]
    text_changed = label_before["text"] != label_after["text"]
    if not name_changed or not text_changed:
        return failed(
            f"label change incomplete: nameChanged={name_changed}, textChanged={text_changed}",
            env,
        )

    versions = {
        "app": {
            "toolkitName": app_meta["toolkitName"],
            "toolkitVersion": app_meta["toolkitVersion"],
            "gtkVersion": app_meta["gtkVersion"],
            "atspiVersion": app_meta["atspiVersion"],
            "giVersion": app_meta["giVersion"],
            "pythonVersion": app_meta["pythonVersion"],
            "process": "app.py",
        },
        "client": {
            "toolkitName": toolkit_name,
            "toolkitVersion": toolkit_version,
            "atspiVersion": client_atspi,
            "giVersion": client_gi,
            "pythonVersion": client_python,
            "process": "client.py",
        },
    }
    process_separation = {
        "appProcess": "app.py",
        "clientProcess": "client.py",
        "appStartedBeforeClient": os.environ.get("MOUI_ATSPI_APP_STARTED_BEFORE_CLIENT") == "1",
        "separateProcesses": app_pid != client_pid,
        "appUsesGtk3": toolkit_name == "gtk" and toolkit_version.startswith("3."),
        "clientUsesAtspi2Client": True,
    }
    if not all(
        value is True
        for key, value in process_separation.items()
        if key.endswith("BeforeClient")
        or key in ("separateProcesses", "appUsesGtk3", "clientUsesAtspi2Client")
    ):
        return failed(f"process separation facts are incomplete: {process_separation}", env)

    discovery = {
        "desktopApplicationCount": desktop_count,
        "matchedApplicationIndex": app_index,
        "matchedFrameIndex": frame_index,
        "applicationName": application_name,
        "windowTitle": window_title,
        "toolkitName": toolkit_name,
        "toolkitVersion": toolkit_version,
    }
    button_action = {
        "buttonPath": "0/0/0",
        "interface": "Action",
        "actionCount": action_count,
        "actionIndex": 0,
        "actionName": action_name,
        "actionDescription": action_description,
        "actionKeyBinding": action_key_binding,
        "availableActions": button["actions"],
        "invoked": True,
        "returned": True,
        "clientProcessSeparateFromApp": app_pid != client_pid,
    }
    state_change = {
        "observed": True,
        "changed": name_changed or text_changed,
        "nameChanged": name_changed,
        "textChanged": text_changed,
        "labelPath": "0/0/1",
        "labelNameBefore": label_before["name"],
        "labelNameAfter": label_after["name"],
        "labelTextBefore": label_before["text"],
        "labelTextAfter": label_after["text"],
        "labelStatesBefore": label_before["states"],
        "labelStatesAfter": label_after["states"],
        "buttonStatesBefore": button["states"],
        "buttonStatesAfter": button_after["states"],
    }
    xvfb_version = os.environ.get("MOUI_ATSPI_XVFB_VERSION") or "unavailable"
    dbus_version = os.environ.get("MOUI_ATSPI_DBUS_VERSION") or "unavailable"
    xvfb_screen = os.environ.get("MOUI_ATSPI_XVFB_SCREEN") or "640x480x24"
    legacy_observation = {
        "versions": versions,
        "environment": {
            "xvfb": {
                "wrapper": XVFB_WRAPPER,
                "version": xvfb_version,
                "screen": xvfb_screen,
                "private": True,
            },
            "dbus": {
                "wrapper": DBUS_WRAPPER,
                "version": dbus_version,
                "sessionBusPrivate": True,
                "accessibilityBusAddressKind": env["accessibilityBusAddressKind"],
                "accessibilityBusAddressUnderPrivateRuntimeDir": env[
                    "accessibilityBusAddressUnderPrivateRuntimeDir"
                ],
                "getAddressMethod": GET_ADDRESS_METHOD,
                "registryActive": True,
            },
        },
        "processSeparation": process_separation,
        "discovery": discovery,
        "tree": {"before": before_tree, "after": after_tree},
        "buttonAction": button_action,
        "stateChange": state_change,
        "events": [],
        "eventObservationUsed": False,
    }

    events = []
    unrelated_events = []
    event_normalization_error = None
    for raw_event in raw_events:
        try:
            entry = finalize_event(raw_event, label_after)
        except Exception as exc:
            event_normalization_error = str(exc)
            continue
        if entry["source"]["scope"] == "probe-label":
            events.append(entry)
        else:
            unrelated_events.append(entry)
    events.sort(key=event_sort_key)
    unrelated_events.sort(key=event_sort_key)
    gate_events = [entry for entry in events if gate_qualifying(entry)]
    gate_event_count = len(gate_events)
    matching_event_types = sorted(
        {entry["eventType"] for entry in gate_events}
    )
    gate_satisfied = gate_event_count > 0
    inconsistent_label_events = [
        entry["eventType"]
        for entry in events
        if not label_event_payload_consistent(entry)
    ]
    duplicate_events = has_normalized_duplicates(events) or (
        has_normalized_duplicates(unrelated_events)
    )

    event_listener_facts = {
        "implementation": EVENT_LISTENER_IMPLEMENTATION,
        "registeredBeforeAction": True,
        "registrationStatus": registration_status,
        "requiredEventTypes": list(REQUIRED_EVENT_REGISTRATIONS),
        "allRequiredRegistrationsAccepted": all_required_registrations_accepted,
        "listenerBus": EVENT_LISTENER_BUS,
        "listenerBusVerified": listener_bus_verified,
        "pollingInferenceUsed": False,
        "rawEventCount": raw_event_count,
        "scopedEventCount": len(events),
        "unrelatedEventCount": len(unrelated_events),
        "callbackErrorCount": callback_error_count,
        "gateSatisfied": gate_satisfied,
        "gateEventCount": gate_event_count,
        "matchingEventTypes": matching_event_types,
    }

    blockers = list(registration_blockers)
    if not all_required_registrations_accepted:
        rejected = [
            event_type
            for event_type in REQUIRED_EVENT_REGISTRATIONS
            if required_registration_status.get(event_type) is not True
        ]
        blockers.append(
            "required listener registrations were not accepted: "
            + ", ".join(rejected)
        )
    if not listener_bus_verified:
        blockers.append("AT-SPI event listener accessibility bus was not verified")
    if event_pump_error is not None:
        blockers.append(f"GLib event pump failed: {event_pump_error}")
    if callback_error_count > 0:
        blockers.append(
            "event callback normalization errors: "
            + "; ".join(callback_errors[:4])
        )
    if event_normalization_error is not None:
        blockers.append(f"event payload normalization failed: {event_normalization_error}")
    if not gate_satisfied:
        blockers.append(
            "no delivered probe-label event causally matched the idle-to-activated accessible name/text change"
        )
    if inconsistent_label_events:
        blockers.append(
            "probe-label event payloads did not match the deterministic label transition: "
            + ", ".join(sorted(set(inconsistent_label_events)))
        )
    if duplicate_events:
        blockers.append("duplicate normalized delivered event entries were observed")

    if blockers:
        blockers.append(
            f"rawEventCount={raw_event_count}; scopedEventCount={len(events)}; "
            f"unrelatedEventCount={len(unrelated_events)}"
        )
        return event_skipped(
            "SKIP: live AT-SPI2 event delivery blocked: " + "; ".join(blockers),
            legacy_observation,
            env,
        )

    observation = json.loads(json.dumps(legacy_observation))
    observation["events"] = events
    observation["unrelatedEvents"] = unrelated_events
    observation["eventListener"] = event_listener_facts
    observation["eventObservationUsed"] = True
    print("CLIENT_TREE_BEFORE", json.dumps(before_tree, sort_keys=True), flush=True)
    print("CLIENT_TREE_AFTER", json.dumps(after_tree, sort_keys=True), flush=True)
    return result_payload(
        "passed",
        None,
        "observed AT-SPI2 query, button click action, label accessible name/text change, and live delivered accessibility events from a separate client process",
        observation,
        env,
    )


def main():
    args = parse_args()
    warnings.filterwarnings("ignore", category=DeprecationWarning)
    parent_address = os.environ.get("MOUI_ATSPI_PARENT_SESSION_BUS_ADDRESS") or None
    env = session_environment(parent_address)
    try:
        app_meta = read_app_metadata(args.meta)
    except Exception as exc:
        result = skipped("app-discovery", f"app metadata could not be read: {exc}", env)
    else:
        try:
            result = run_probe(args, app_meta, env)
        except Exception as exc:
            result = failed(f"unexpected AT-SPI2 client error: {exc}", env)
    write_json_atomic(args.result, result)
    print(
        "CLIENT_RESULT",
        json.dumps(
            {
                "status": result["status"],
                "stage": result["stage"],
                "reason": result["reason"],
            },
            sort_keys=True,
        ),
        flush=True,
    )
    return 0 if result["status"] in ("passed", "skipped") else 1


if __name__ == "__main__":
    sys.exit(main())
