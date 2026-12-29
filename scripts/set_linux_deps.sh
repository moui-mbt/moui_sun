#!/usr/bin/env bash
set -euo pipefail

packages=(
  build-essential
  git
  curl
  ca-certificates
  pkg-config
  unzip
  python3
  python3-gi
  gir1.2-gtk-3.0
  gir1.2-atspi-2.0
  gir1.2-ibus-1.0
  ibus
  ibus-gtk3
  libwayland-dev
  libwayland-bin
  wayland-protocols
  libglib2.0-dev
  libatspi2.0-dev
  libdbus-1-dev
  dbus-daemon
  dbus-x11
  at-spi2-core
  xdotool
  libgtk-3-dev
  zlib1g-dev
  libx11-dev
  libxext-dev
  libxrandr-dev
  xvfb
  x11-utils
  x11-apps
  weston
  libegl1
  libegl-mesa0
  libgles2
  mesa-vulkan-drivers
  zenity
  libfontconfig1-dev
  libfreetype-dev
  libharfbuzz-dev
  ninja-build
  clang
  fonts-noto-cjk
  fonts-noto-core
  fonts-dejavu-core
  fonts-noto-color-emoji
  libvulkan-dev
  libxcb1-dev
  scrot
  ffmpeg
  xauth
)

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "Linux dependencies can only be installed on Linux." >&2
  exit 1
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "apt-get was not found; install these packages manually:" >&2
  printf '  %s\n' "${packages[@]}" >&2
  exit 1
fi

missing=()
for package in "${packages[@]}"; do
  if ! dpkg-query -W -f='${Status}' "$package" 2>/dev/null | grep -Fq 'install ok installed'; then
    missing+=("$package")
  fi
done

if [[ ${#missing[@]} -eq 0 ]]; then
  echo "Linux dependencies are installed."
  exit 0
fi

apt=(apt-get)
if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  if ! command -v sudo >/dev/null 2>&1; then
    echo "sudo was not found; rerun as root." >&2
    exit 1
  fi
  apt=(sudo apt-get)
fi

export DEBIAN_FRONTEND=noninteractive
"${apt[@]}" -o Acquire::Retries=5 update
"${apt[@]}" -o Acquire::Retries=5 install -y "${missing[@]}"
