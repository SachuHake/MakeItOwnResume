#!/usr/bin/env bash
# Build the Android APK for Make It Own Resume.
# Usage:  bash build-apk.sh https://your-website.com
#   (for testing on the same Wi-Fi:  bash build-apk.sh http://192.168.1.20:4000)
set -euo pipefail
cd "$(dirname "$0")"

SITE_URL="${1:-${SITE_URL:-}}"
if [ -z "$SITE_URL" ]; then
  IP=$(hostname -I 2>/dev/null | awk '{print $1}')
  SITE_URL="http://${IP:-10.0.2.2}:4000"
  echo "No website URL given - using $SITE_URL (same Wi-Fi testing only)."
fi
CLEARTEXT=false; [[ "$SITE_URL" == http://* ]] && CLEARTEXT=true

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

cat > capacitor.config.json <<JSON
{
  "appId": "com.makeitownresume.app",
  "appName": "Make It Own Resume",
  "webDir": "www",
  "server": { "url": "$SITE_URL", "cleartext": $CLEARTEXT, "androidScheme": "https" },
  "android": { "allowMixedContent": $CLEARTEXT }
}
JSON

[ -d android ] || npx cap add android
# App icons (PNG, made from public/icon.svg); adaptive icon background colour is set below
[ -d icons ] && for d in icons/mipmap-*; do cp "$d"/*.png "android/app/src/main/res/$(basename "$d")/"; done
BG=android/app/src/main/res/values/ic_launcher_background.xml
[ -f "$BG" ] && sed -i -E 's|#[0-9A-Fa-f]{6}|#7C3AED|' "$BG"
npx cap sync android

mkdir -p ../dist
if [ -f keystore.properties ]; then
  # Release build: not debuggable, signed with your own key (release.keystore). Keep that key safe: every update needs it.
  (cd android && ./gradlew assembleRelease --no-daemon -q)
  cp android/app/build/outputs/apk/release/app-release.apk ../dist/MakeItOwnResume.apk
else
  # No release key yet: debug build, for testing only.
  (cd android && ./gradlew assembleDebug --no-daemon -q)
  cp android/app/build/outputs/apk/debug/app-debug.apk ../dist/MakeItOwnResume.apk
fi
echo "APK ready: $(cd ../dist && pwd)/MakeItOwnResume.apk  (opens $SITE_URL)"
