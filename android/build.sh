#!/usr/bin/env bash
# 构建离线安卓应用：把 dist/ 全部资源打进 APK，由应用内置的回环地址静态服务提供给 WebView。
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -W)"
SDK="${ANDROID_SDK_ROOT:-E:/Android/Sdk}"
BT="$SDK/build-tools/36.0.0"
ANDROID_JAR="$SDK/platforms/android-37.0/android.jar"
export JAVA_HOME="${JAVA_HOME:-C:/Users/xjy/tools/jdk-17.0.21.1+2}"
DIST="$HERE/../dist"
OUT="$HERE/build"
APK_NAME="piano-stage-1.0.3.apk"

[ -f "$DIST/index.html" ] || { echo "缺少 dist 构建产物，请先运行 npm run build"; exit 1; }

rm -rf "$OUT"
mkdir -p "$OUT/app/assets/www" "$OUT/classes" "$OUT/dex"

cp -r "$DIST/." "$OUT/app/assets/www/"
rm -f "$OUT/app/assets/www/sw.js"

"$BT/aapt2.exe" compile --dir "$HERE/res" -o "$OUT/res.zip"

"$BT/aapt2.exe" link \
  -I "$ANDROID_JAR" \
  --manifest "$HERE/AndroidManifest.xml" \
  -o "$OUT/base.apk" \
  "$OUT/res.zip"

"$JAVA_HOME/bin/javac.exe" -encoding UTF-8 -classpath "$ANDROID_JAR" \
  -d "$OUT/classes" "$HERE/src/com/pianostage/app/"*.java

"$BT/d8.bat" --lib "$ANDROID_JAR" --min-api 24 --output "$OUT/dex" \
  "$OUT/classes/com/pianostage/app/"*.class

# 资源由自己写入：aapt2 在 Windows 上会生成反斜杠条目名，安卓无法识别。
"$JAVA_HOME/bin/javac.exe" -encoding UTF-8 -d "$OUT/tools" "$HERE/tools/AddAssets.java"
"$JAVA_HOME/bin/java.exe" -cp "$OUT/tools" AddAssets \
  "$OUT/base.apk" "$OUT/app/assets" "$OUT/dex/classes.dex" "$OUT/assets.apk"

"$BT/zipalign.exe" -p -f 4 "$OUT/assets.apk" "$OUT/aligned.apk"

KS_DIR="$HERE/keystore"
KS="$KS_DIR/piano-stage.jks"
PW_FILE="$KS_DIR/password.txt"
if [ ! -f "$KS" ]; then
  mkdir -p "$KS_DIR"
  PW="$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
  printf '%s' "$PW" > "$PW_FILE"
  "$JAVA_HOME/bin/keytool.exe" -genkeypair -keystore "$KS" -alias pianostage \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PW" -keypass "$PW" \
    -dname "CN=Piano Stage, OU=Personal, O=Piano Stage, C=CN" >/dev/null
  echo "已生成签名密钥：$KS"
fi
PW="$(cat "$PW_FILE")"

"$BT/apksigner.bat" sign --ks "$KS" --ks-key-alias pianostage \
  --ks-pass "pass:$PW" --key-pass "pass:$PW" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --out "$OUT/$APK_NAME" "$OUT/aligned.apk"

"$BT/apksigner.bat" verify --print-certs "$OUT/$APK_NAME" | head -4

# 条目名必须是正斜杠，否则安卓读不到任何资源。
ENTRIES="$("$JAVA_HOME/bin/jar.exe" tf "$OUT/$APK_NAME")"
if printf '%s\n' "$ENTRIES" | grep -q '\\'; then
  echo "错误：APK 条目名出现反斜杠，安卓无法读取资源"
  exit 1
fi
ASSET_COUNT="$(printf '%s\n' "$ENTRIES" | grep -c '^assets/www/')"
if [ "$ASSET_COUNT" -eq 0 ]; then
  echo "错误：APK 内没有 assets/www/ 资源条目"
  exit 1
fi
echo "资源条目：$ASSET_COUNT 个（条目名均为正斜杠）"

ls -l "$OUT/$APK_NAME"
