#!/usr/bin/env bash
# Minimal, pinned SDK components for the Linux cloud workspace.
set -euo pipefail
cd "$(dirname "$0")/.."
sdk=${ANDROID_HOME:-/workspace/scratch/ashline-sdk}
mkdir -p "$sdk"
install_component() {
  local archive=$1 checksum=$2 source=$3 target=$4
  if [[ ! -f "$sdk/$archive" ]]; then
    curl -fsSL --retry 2 "https://dl.google.com/android/repository/$archive" -o "$sdk/$archive.download"
    mv "$sdk/$archive.download" "$sdk/$archive"
  fi
  echo "$checksum  $sdk/$archive" | sha256sum --check
  if [[ ! -d "$sdk/$target" ]]; then
    local dest
    dest=$(mktemp -d "$sdk/stage.XXXXXX")
    unzip -q "$sdk/$archive" -d "$dest"
    mkdir -p "$sdk/$(dirname "$target")"
    mv "$dest/$source" "$sdk/$target"
    rmdir "$dest"
  fi
}
install_component build-tools_r35_linux.zip bd3a4966912eb8b30ed0d00b0cda6b6543b949d5ffe00bea54c04c81e1561d88 android-15 build-tools/35.0.0
install_component platform-35_r02.zip 0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0 android-35 platforms/android-35
