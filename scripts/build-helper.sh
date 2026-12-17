#!/usr/bin/env bash
# 编译 macOS 原生助手 orbit-helper（需要 Xcode Command Line Tools）
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname)" != "Darwin" ]]; then
  echo "skip: orbit-helper 仅支持 macOS"
  exit 0
fi
mkdir -p resources/bin
tmp_dir=$(mktemp -d)
trap 'rm -rf "$tmp_dir"' EXIT
for arch in arm64 x86_64; do
  swiftc -O -target "$arch-apple-macos12.0" \
    -framework AppKit -framework Vision -framework ApplicationServices \
    native/orbit-helper.swift -o "$tmp_dir/orbit-helper-$arch"
done
lipo -create "$tmp_dir/orbit-helper-arm64" "$tmp_dir/orbit-helper-x86_64" -output resources/bin/orbit-helper
echo "built universal resources/bin/orbit-helper"
