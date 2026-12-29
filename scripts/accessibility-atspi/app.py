#!/usr/bin/env python3

import argparse
import json
import os
import signal
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, GLib, Gtk


TITLE = "MoUI Sun AT-SPI Probe"
BUTTON_NAME = "Activate probe"
LABEL_TEXT_BEFORE = "Probe status: idle"
LABEL_TEXT_AFTER = "Probe status: activated"


def version_triplet(get_major, get_minor, get_micro):
    return f"{get_major()}.{get_minor()}.{get_micro()}"


def gtk_version():
    return version_triplet(
        Gtk.get_major_version,
        Gtk.get_minor_version,
        Gtk.get_micro_version,
    )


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


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--meta", required=True, help="path for app metadata JSON")
    return parser.parse_args()


def main():
    args = parse_args()
    GLib.set_prgname(TITLE)
    GLib.set_application_name(TITLE)

    window = Gtk.Window(title=TITLE)
    window.set_default_size(360, 140)
    window.set_resizable(False)

    box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
    button = Gtk.Button(label=BUTTON_NAME)
    button.set_size_request(360, 34)
    button.get_accessible().set_name(BUTTON_NAME)

    status = Gtk.Label(label=LABEL_TEXT_BEFORE)
    status.get_accessible().set_name(LABEL_TEXT_BEFORE)

    state = {"activated": False, "quitting": False}

    def on_clicked(_button):
        state["activated"] = True
        status.set_text(LABEL_TEXT_AFTER)
        status.get_accessible().set_name(LABEL_TEXT_AFTER)
        print("APP_CLICKED", flush=True)

    def quit_app(*_args):
        if state["quitting"]:
            return False
        state["quitting"] = True
        window.destroy()
        Gtk.main_quit()
        return False

    button.connect("clicked", on_clicked)
    window.connect("destroy", lambda *_args: quit_app())
    box.pack_start(button, False, False, 0)
    box.pack_start(status, False, False, 0)
    window.add(box)
    window.show_all()

    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, quit_app)
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGINT, quit_app)

    metadata = {
        "ready": True,
        "appPid": os.getpid(),
        "toolkitName": "gtk",
        "toolkitVersion": gtk_version(),
        "gtkVersion": gtk_version(),
        "atspiVersion": atspi_version(),
        "giVersion": gi_version(),
        "pythonVersion": python_version(),
        "process": "app.py",
    }
    write_json_atomic(args.meta, metadata)
    print("APP_READY", flush=True)
    Gtk.main()
    print("APP_EXITED", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
