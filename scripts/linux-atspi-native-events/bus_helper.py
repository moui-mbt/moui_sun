#!/usr/bin/env python3

import argparse
import json
import os
import signal
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Atspi", "2.0")
gi.require_version("Gio", "2.0")
from gi.repository import Atspi, Gio, GLib, Gtk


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
    parser.add_argument("--meta", required=True)
    return parser.parse_args()


def version_triplet(get_major, get_minor, get_micro):
    return f"{get_major()}.{get_minor()}.{get_micro()}"


def main():
    args = parse_args()
    GLib.set_prgname("Sun native AT-SPI bus helper")
    GLib.set_application_name("Sun native AT-SPI bus helper")

    session_bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    reply = session_bus.call_sync(
        "org.a11y.Bus",
        "/org/a11y/bus",
        "org.a11y.Bus",
        "GetAddress",
        None,
        GLib.VariantType.new("(s)"),
        Gio.DBusCallFlags.NONE,
        8000,
        None,
    )
    address = reply.unpack()[0]
    if not isinstance(address, str) or not address.strip():
        raise RuntimeError("org.a11y.Bus.GetAddress returned no accessibility bus address")
    Atspi.init()

    window = Gtk.Window(title="Sun native AT-SPI bus helper")
    window.set_default_size(48, 24)
    window.set_resizable(False)
    window.get_accessible().set_name("Sun native AT-SPI bus helper")

    state = {"quitting": False}

    def quit_helper(*_args):
        if state["quitting"]:
            return False
        state["quitting"] = True
        window.destroy()
        Gtk.main_quit()
        return False

    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, quit_helper)
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGINT, quit_helper)
    window.connect("destroy", lambda *_args: quit_helper())
    window.show_all()

    atspi_version = Atspi.get_version()
    metadata = {
        "ready": True,
        "pid": os.getpid(),
        "toolkitName": "gtk",
        "toolkitVersion": version_triplet(
            Gtk.get_major_version,
            Gtk.get_minor_version,
            Gtk.get_micro_version,
        ),
        "atspiVersion": f"{atspi_version.major}.{atspi_version.minor}.{atspi_version.micro}",
        "giVersion": ".".join(str(part) for part in gi.version_info),
        "pythonVersion": sys.version.split()[0],
        "accessibilityBusAddress": address,
        "getAddressMethod": "org.a11y.Bus.GetAddress",
        "process": "bus_helper.py",
    }
    write_json_atomic(args.meta, metadata)
    print("GTK_HELPER_READY", flush=True)
    Gtk.main()
    print("GTK_HELPER_EXITED", flush=True)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print(f"GTK_HELPER_ERROR: {error}", file=sys.stderr, flush=True)
        sys.exit(1)
