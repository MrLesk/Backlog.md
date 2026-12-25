#!/bin/bash
set -euo pipefail

binary=${1:?Pass the compiled macOS executable}
: "${APPLE_CERTIFICATE_BASE64:?Missing Developer ID Application certificate}"
: "${APPLE_CERTIFICATE_PASSWORD:?Missing certificate password}"
: "${APPLE_NOTARY_KEY_BASE64:?Missing App Store Connect team key}"
: "${APPLE_NOTARY_KEY_ID:?Missing key ID}"
: "${APPLE_NOTARY_ISSUER_ID:?Missing issuer ID}"

umask 077
work=$(mktemp -d "$RUNNER_TEMP/macos-signing.XXXXXXXX")
keychain="$work/signing.keychain-db"
cleanup() {
  security delete-keychain "$keychain" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$keychain"
security unlock-keychain -p "$password" "$keychain"
printf '%s' "$APPLE_CERTIFICATE_BASE64" | base64 -D > "$work/signing.p12"
security import "$work/signing.p12" -k "$keychain" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null

identity=$(security find-identity -v -p codesigning "$keychain" | awk '/"Developer ID Application: / {print $2}')
if [[ ! $identity =~ ^[[:xdigit:]]{40}$ ]]; then
  echo 'Expected one valid Developer ID Application identity in the exported .p12' >&2
  exit 1
fi

# codesign builds the certificate chain from the user search list. Deleting the
# temporary keychain on exit removes its entry and leaves the others in place.
security list-keychains -d user > "$work/search-list"
keychains=("$keychain")
while IFS='"' read -r _ path _; do
  if [[ -n "$path" ]]; then keychains+=("$path"); fi
done < "$work/search-list"
security list-keychains -d user -s "${keychains[@]}"

codesign --force --sign "$identity" --identifier md.backlog.cli \
  --options runtime --timestamp --entitlements scripts/macos-entitlements.plist "$binary"
codesign --verify --strict --verbose=2 "$binary"

# Apple accepts a ZIP for submission. The ticket belongs to the signed executable inside.
zip -qj "$work/backlog.zip" "$binary"
printf '%s' "$APPLE_NOTARY_KEY_BASE64" | base64 -D > "$work/key.p8"
auth=(--key "$work/key.p8" --key-id "$APPLE_NOTARY_KEY_ID" --issuer "$APPLE_NOTARY_ISSUER_ID")
if ! xcrun notarytool submit "$work/backlog.zip" "${auth[@]}" --wait --output-format json | tee "$work/result.json" ||
   ! jq -e '.status == "Accepted"' "$work/result.json" >/dev/null; then
  if id=$(jq -er '.id' "$work/result.json"); then
    xcrun notarytool log "$id" "${auth[@]}"
  fi
  exit 1
fi
