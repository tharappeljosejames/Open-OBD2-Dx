#!/usr/bin/env bash
set -euo pipefail

RELEASE_MODE=0
if [[ "${1:-}" == "--release" ]]; then
  RELEASE_MODE=1
  shift
fi

ROOT="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_HOME:-/opt/android-sdk}"
BT="${SDK}/build-tools/${BUILD_TOOLS_VERSION:-35.0.0}"
PLATFORM="${SDK}/platforms/android-35/android.jar"
OUT="${ROOT}/build"
APK_OUT="${1:-${ROOT}/build/TataEV_Care_Pro_v6_1_0.apk}"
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

USING_DEV_KS=0
if [[ "$KS_PATH" == "${ROOT}/build-keystore.jks" || "$KS_PASS" == "android" ]]; then
  USING_DEV_KS=1
fi
if [[ "$RELEASE_MODE" -eq 1 && "$USING_DEV_KS" -eq 1 ]]; then
  echo "ERROR: --release refused: local dev keystore or default password detected!" >&2
  echo "Set KEYSTORE_PATH, KEYSTORE_ALIAS, and KEYSTORE_PASS to your production release keystore." >&2
  exit 1
fi
if [[ "$RELEASE_MODE" -eq 1 && ! -f "$KS_PATH" ]]; then
  echo "ERROR: --release keystore not found at: $KS_PATH" >&2
  exit 1
fi

if [[ -f "${ROOT}/scripts/bundle_web.py" ]]; then
  echo "[0/6] Syncing SSOT audit-core & bundling modular src/web/ into assets/index.html..."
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
  --version-code 610 \
  --version-name "6.1.0" \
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

CERT_OUT=$("$BT/apksigner" verify --verbose --print-certs "$APK_OUT")
echo "$CERT_OUT"
CERT_SHA=$(echo "$CERT_OUT" | awk '/Signer #1 certificate SHA-256 digest:/{print $NF; exit}')
echo "SIGNER SHA-256: ${CERT_SHA:-unknown}"
if [[ "$USING_DEV_KS" -eq 1 ]]; then
  echo "WARNING: Signed with LOCAL DEV KEYSTORE — do NOT publish this APK as an in-place upgrade!" >&2
fi
ls -lh "$APK_OUT"
echo "BUILD SUCCESS: $APK_OUT"
