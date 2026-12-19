#!/usr/bin/env bash
# Standalone Android SDK build, no Gradle daemon or downloaded plugins.
set -euo pipefail
cd "$(dirname "$0")/.."
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
tools=${BUILD_TOOLS:-"$sdk/build-tools/35.0.0"}
jar=${ANDROID_JAR:-"$sdk/platforms/android-35/android.jar"}
test -f "$jar" && test -x "$tools/aapt2" || { echo "Install Android SDK Platform 35 and Build Tools 35.0.0, then set ANDROID_HOME"; exit 1; }
mkdir -p out
dir=$(mktemp -d "$PWD/out/build.XXXXXX")
mkdir -p "$dir"/{classes,dex}
"$tools/aapt2" compile --dir android/res -o "$dir/res.zip"
"$tools/aapt2" link -I "$jar" --manifest android/AndroidManifest.xml -A dist -o "$dir/base.apk" "$dir/res.zip"
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -bootclasspath "$jar:$tools/core-lambda-stubs.jar" -d "$dir/classes" android/BattleActivity.java android/LanRoom.java
"$tools/d8" --min-api 26 --lib "$jar" --output "$dir/dex" "$dir"/classes/game/ashline/ridge/*.class
(cd "$dir/dex" && zip -q -0 ../base.apk classes.dex)
"$tools/zipalign" -f -p 4 "$dir/base.apk" "$dir/aligned.apk"
if [[ ! -f out/debug.jks ]]; then
  keytool -genkeypair -keystore out/debug.jks -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=Ashline Local Debug"
fi
"$tools/apksigner" sign --ks out/debug.jks --ks-pass pass:android --out out/Ashline-debug.apk "$dir/aligned.apk"
"$tools/apksigner" verify --verbose out/Ashline-debug.apk
"$tools/aapt" dump badging out/Ashline-debug.apk | grep -E '^package:|^launchable-activity:'
du -h out/Ashline-debug.apk
