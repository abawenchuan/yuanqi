#!/bin/bash
# ============================================================
# Periodic Table APK build script (no gradle, pure SDK CLI tools)
# Usage: bash build-cli/build_apk.sh
# 关键：aapt2 对含中文的绝对路径会失败，必须用相对路径。
#       所以先 cd 到项目根目录，后续全部用相对路径。
# ============================================================
set -e

# 进入脚本所在项目的根目录（用 MSYS 路径，cd 可靠）
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

SDK="C:/Users/Administrator/AppData/Local/Android/Sdk"
BT="$SDK/build-tools/36.0.0"
PLATFORM="$SDK/platforms/android-34"
# JDK：用 cygpath 转成 Windows 绝对路径（javac/d8 能处理中文绝对路径，实测 OK）
JDK="$(cygpath -w "$PROJECT_DIR/../jdk17/jdk-17.0.2")"

echo "=== [1/6] clean ==="
mkdir -p build-cli/classes build-cli/dex build-cli/apk build-cli/staging/assets
/bin/rm -f build-cli/apk/base.apk build-cli/apk/aligned.apk build-cli/compiled.zip 2>/dev/null || true
/bin/rm -rf build-cli/staging/assets 2>/dev/null || true
/bin/rm -rf build-cli/res/res 2>/dev/null || true
/bin/rm -f build-cli/res/values/strings.xml 2>/dev/null || true

echo "=== [2/6] javac + d8 ==="
"$JDK/bin/javac.exe" -encoding UTF-8 -source 1.8 -target 1.8 -bootclasspath "$PLATFORM/android.jar" \
  -d build-cli/classes app/src/main/java/com/jianwu/periodic/MainActivity.java
"$JDK/bin/java.exe" -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release \
  --lib "$PLATFORM/android.jar" --output build-cli/dex \
  build-cli/classes/com/jianwu/periodic/MainActivity*.class

echo "=== [3/6] aapt2 compile + link ==="
cp -r app/src/main/res/. build-cli/res/
"$BT/aapt2.exe" compile --dir build-cli/res -o build-cli/compiled.zip
"$BT/aapt2.exe" link -o build-cli/apk/base.apk -I "$PLATFORM/android.jar" \
  --min-sdk-version 24 --target-sdk-version 33 \
  --manifest app/src/main/AndroidManifest.xml --auto-add-overlay build-cli/compiled.zip

echo "=== [4/6] add dex + assets ==="
mkdir -p build-cli/staging/assets
cp -r app/src/main/assets/. build-cli/staging/assets/
cp build-cli/dex/classes.dex build-cli/staging/
(cd build-cli/staging && "$JDK/bin/jar.exe" -uf ../apk/base.apk classes.dex assets)

echo "=== [5/6] zipalign ==="
"$BT/zipalign.exe" -f 4 build-cli/apk/base.apk build-cli/apk/aligned.apk

echo "=== [6/6] sign ==="
# 正式签名（RSA 4096）：备案 / 上架必须用正式签名，debug 签名商店一律拒收
export JAVA_HOME="$(cygpath -m "$JDK")"
export PATH="$JAVA_HOME/bin:$PATH"
"$BT/apksigner.bat" sign --ks build-cli/yuanqi-release.jks \
  --ks-pass pass:"YuanQi2026!Key" --key-pass pass:"YuanQi2026!Key" --ks-key-alias yuanqi \
  --out build-cli/periodic-table.apk build-cli/apk/aligned.apk
"$BT/apksigner.bat" verify --print-certs build-cli/periodic-table.apk | grep -E "MD5|SHA-1|SHA-256|DN" || true
"$BT/apksigner.bat" verify build-cli/periodic-table.apk && echo "sign OK"

# also copy with Chinese name for user convenience
cp build-cli/periodic-table.apk periodic-table-APP.apk
echo ""
echo "DONE: build-cli/periodic-table.apk"
