#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export IPHONEOS_DEPLOYMENT_TARGET=17.0
sdk=iphoneos
platform=iOS
target=aarch64-apple-ios
if [[ ${1:-} == simulator ]]; then
  sdk=iphonesimulator
  platform="iOS Simulator"
  target=aarch64-apple-ios-sim
fi
cargo build --locked -p lanxfer-ios --target "$target"
swift Icon.swift
xcodegen generate
out="$PWD/../../dist/$sdk"
xcodebuild -project LanXfer.xcodeproj -scheme LanXfer -configuration Release \
  -destination "generic/platform=$platform" \
  -sdk "$sdk" -derivedDataPath "$out/DerivedData" CONFIGURATION_BUILD_DIR="$out" \
  CODE_SIGNING_ALLOWED=NO build
plutil -lint "$out/LanXfer.app/Info.plist"
if [[ $sdk == iphoneos ]]; then
  stage=$(mktemp -d)
  mkdir "$stage/Payload"
  ditto "$out/LanXfer.app" "$stage/Payload/LanXfer.app"
  ditto -c -k --keepParent "$stage/Payload" "$out/LanXfer-unsigned.ipa"
  unzip -tq "$out/LanXfer-unsigned.ipa"
fi
