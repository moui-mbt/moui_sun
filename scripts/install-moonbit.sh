#!/usr/bin/env bash
set -euo pipefail

repo_root="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
toolchain_file="$repo_root/.moonbit-toolchain"
version="$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).moonc || "")' "$toolchain_file")"
if [[ -z "$version" ]]; then
  echo "MoonBit toolchain file is missing a valid moonc version: $toolchain_file" >&2
  exit 1
fi

if command -v moon >/dev/null 2>&1 &&
  moon_output="$(moon version --all 2>/dev/null)" &&
  [[ "$moon_output" == *"$version"* ]]; then
  echo "Reusing MoonBit toolchain $version"
else
  echo "Installing MoonBit toolchain $version"
  curl -fsSL https://cli.moonbitlang.com/install/unix.sh | bash -s "$version"
fi

export PATH="$HOME/.moon/bin:$PATH"
if ! moon_output="$(moon version --all)" || [[ "$moon_output" != *"$version"* ]]; then
  echo "Installed MoonBit toolchain does not match $version" >&2
  exit 1
fi
if [[ -n "${GITHUB_PATH:-}" ]]; then
  echo "$HOME/.moon/bin" >> "$GITHUB_PATH"
fi
