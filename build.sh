#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_HOME:-/opt/android-sdk}"
BT="${SDK}/build-tools/${BUILD_TOOLS_VERSION:-35.0.0}"
PLATFORM="${SDK}/platforms/android-35/android.jar"
OUT="${ROOT}/build"
APK_OUT="${1:-${ROOT}/build/TataEV_Care_Pro_v5_4_1.apk}"
KS_PATH="${KEYSTORE_PATH:-${ROOT}/build-keystore.jks}"
KS_ALIAS="${KEYSTORE_ALIAS:-punchev}"
KS_PASS="${KEYSTORE_PASS:-android}"

for tool in "$BT/aapt2" "$BT/d8" "$BT/zipalign" "$BT/apksigner" javac keytool python3; do
  if ! command -v "$tool" >/dev/null 2>&1 && [[ ! -x "$tool" ]]; then
    echo "ERROR: Missing required tool: $tool" >&2
    exit 1
  fi
done
if [[ ! -f "$PLATFORM" ]]; then
  echo "ERROR: Missing Android SDK platform jar: $PLATFORM" >&2
  exit 1
fi

if [[ -f "${ROOT}/scripts/bundle_web.py" ]]; then
  echo "[0/6] Bundling modular src/web/ into assets/index.html..."
  python3 "${ROOT}/scripts/bundle_web.py"
fi

rm -rf "$OUT"
mkdir -p "$OUT"/{res_compiled,gen,obj,dex}

echo "[1/6] Compiling Android resources (aapt2)..."
"$BT/aapt2" compile --dir "${ROOT}/res" -o "${OUT}/res_compiled/res.zip"

echo "[2/6] Linking resources, manifest & assets (aapt2)..."
"$BT/aapt2" link \
  -I "$PLATFORM" \
  --manifest "${ROOT}/AndroidManifest.xml" \
  --min-sdk-version 26 \
  --target-sdk-version 35 \
  --version-code 541 \
  --version-name "5.4.1" \
  -A "${ROOT}/assets" \
  --java "${OUT}/gen" \
  -o "${OUT}/unaligned.apk" \
  "${OUT}/res_compiled/res.zip"

echo "[3/6] Compiling Java sources (javac)..."
mapfile -t JAVA_FILES < <(find "${ROOT}/src" "${OUT}/gen" -name "*.java" | sort)
javac --release 11 -encoding UTF-8 -Xlint:deprecation -cp "$PLATFORM" -d "${OUT}/obj" "${JAVA_FILES[@]}"

echo "[4/6] Dexing bytecode (d8)..."
mapfile -t CLASS_FILES < <(find "${OUT}/obj" -name "*.class" | sort)
"$BT/d8" --lib "$PLATFORM" --min-api 26 --output "${OUT}/dex" "${CLASS_FILES[@]}"

echo "[5/6] Packaging classes.dex & zipaligning..."
cp "${OUT}/unaligned.apk" "${OUT}/with_dex.apk"
python3 - "$OUT/with_dex.apk" "$OUT/dex/classes.dex" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], "a", compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(sys.argv[2], "classes.dex")
PY
"$BT/zipalign" -f -p 4 "${OUT}/with_dex.apk" "${OUT}/aligned.apk"

echo "[6/6] Signing & verifying APK (apksigner)..."
if [[ ! -f "$KS_PATH" ]]; then
  echo "  Generating local signing keystore (gitignored): $KS_PATH"
  keytool -genkeypair -v \
    -keystore "$KS_PATH" \
    -storepass "$KS_PASS" \
    -keypass "$KS_PASS" \
    -alias "$KS_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=PunchEV Care Pro, OU=Open Source EV Diagnostics, O=Community, C=IN" >/dev/null 2>&1
fi

mkdir -p "$(dirname "$APK_OUT")"
"$BT/apksigner" sign \
  --ks "$KS_PATH" \
  --ks-pass "pass:${KS_PASS}" \
  --ks-key-alias "$KS_ALIAS" \
  --key-pass "pass:${KS_PASS}" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$APK_OUT" \
  "${OUT}/aligned.apk"

"$BT/apksigner" verify --verbose "$APK_OUT"
ls -lh "$APK_OUT"
echo "BUILD SUCCESS: $APK_OUT"
