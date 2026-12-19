#!/bin/bash
set -euo pipefail

# Exercise the release script on a copy. Keep the build used by other checks intact.
umask 077
fixture=$(mktemp -d "$RUNNER_TEMP/signing-test.XXXXXXXX")
trap 'rm -rf "$fixture"' EXIT
cp "$1" "$fixture/cli"
security list-keychains -d user > "$fixture/before"

# Use the system OpenSSL for a .p12 format that the macOS keychain accepts.
export APPLE_CERTIFICATE_PASSWORD=local-test
/usr/bin/openssl req -new -x509 -newkey rsa:2048 -nodes -days 1 \
  -keyout "$fixture/key" -out "$fixture/cert" -config /dev/stdin <<'EOF'
[req]
prompt = no
distinguished_name = subject
x509_extensions = extensions
[subject]
CN = Developer ID Application: Local CI
[extensions]
keyUsage = critical,digitalSignature
extendedKeyUsage = codeSigning
EOF
/usr/bin/openssl pkcs12 -export -in "$fixture/cert" -inkey "$fixture/key" \
  -out "$fixture/identity.p12" -passout env:APPLE_CERTIFICATE_PASSWORD
APPLE_CERTIFICATE_BASE64=$(base64 -i "$fixture/identity.p12")
APPLE_NOTARY_KEY_BASE64=$(printf 'fixture' | base64)
APPLE_NOTARY_KEY_ID=fixture
APPLE_NOTARY_ISSUER_ID=fixture

(
  # Include the untrusted test identity without granting it trust on this Mac.
  security() {
    if [[ $1 == find-identity && $2 == -v ]]; then
      shift 2
      command security find-identity "$@"
    else
      command security "$@"
    fi
  }

  # The private key must be visible to codesign through the user's search list.
  # Sign locally without requesting a timestamp from Apple.
  codesign() {
    if [[ $1 == --force ]]; then
      command security find-identity -p codesigning | grep -F '"Developer ID Application: Local CI"' >/dev/null || {
        echo 'Temporary identity is missing from the keychain search list' >&2
        return 1
      }
    fi
    command codesign "${@/--timestamp/--timestamp=none}"
  }

  # Inspect the submission locally. Only a real release contacts Apple's notary.
  xcrun() {
    [[ $1 == notarytool && $2 == submit ]] || return 1
    unzip -p "$3" | cmp - "$fixture/cli" || return 1
    echo '{"status":"Accepted"}'
  }

  source scripts/sign-macos.sh "$fixture/cli"
)

security list-keychains -d user | cmp "$fixture/before" -
codesign --verify --strict -R='certificate leaf[subject.CN] = "Developer ID Application: Local CI"' "$fixture/cli"
"$fixture/cli" --version
