#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
case "$(uname -s)" in
  Darwin)
    exec bash "$root/scripts/accessibility-desktop/build-macos.sh"
    ;;
  Linux)
    exec bash "$root/scripts/accessibility-desktop/build-linux.sh"
    ;;
  *)
    if [[ "${OS:-}" == "Windows_NT" ]] && command -v pwsh >/dev/null 2>&1; then
      exec pwsh -File "$root/scripts/accessibility-desktop/build-windows.ps1"
    fi
    echo "SKIP: desktop accessibility build route requires Linux, macOS, or Windows PowerShell" >&2
    exit 1
    ;;
esac
