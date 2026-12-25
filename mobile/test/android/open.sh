#!/usr/bin/env bash
# Installs the release APK on the emulator that is running, opens it, and fails when it closes or shows nothing.
set -uo pipefail
apk=$1
out=$2
app=com.fortixtech.zemenstock
mkdir -p "$out"

adb install -r "$apk" || exit 1
adb logcat -c
adb shell am start -W -n "$app/.MainActivity"

seen=""
for _ in $(seq 1 20); do
  sleep 3
  adb shell uiautomator dump /sdcard/screen.xml >/dev/null 2>&1
  adb shell cat /sdcard/screen.xml > "$out/screen.xml" 2>/dev/null
  if grep -qE 'package="com.fortixtech.zemenstock"' "$out/screen.xml" && grep -qE 'text="[^"]+"' "$out/screen.xml"; then
    seen=yes
    break
  fi
done
adb exec-out screencap -p > "$out/screen.png"
adb logcat -d > "$out/logcat.txt"
adb logcat -d -b crash > "$out/crash.txt"

echo "== crash log"
head -80 "$out/crash.txt"
echo "== messages from the app"
grep -E "ReactNative|AndroidRuntime|SoLoader|libc *:|DEBUG *:|Expo" "$out/logcat.txt" | grep -E " [EF] " | head -80
echo "== words on the screen"
grep -oE 'text="[^"]+"' "$out/screen.xml" | head -30

if ! adb shell pidof "$app" >/dev/null; then
  echo "::error::The app closed by itself after it was opened."
  exit 1
fi
if [ -z "$seen" ]; then
  echo "::error::The app is running but its screen has no words on it."
  exit 1
fi
echo "The app opened."
