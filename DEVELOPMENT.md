## Local Development

> **Runtime requirements:** CI, release builds and Nix use Bun 1.5.0 and Node.js 26.13.1.

Run these commands to bootstrap the project:

```bash
bun install --linker=isolated
```

Bun 1.5.0 keeps the upstream Brotli decoder and compromised eMudhra
certificate fixes from Bun 1.4.4. Release executables embed that runtime;
updating a separate Bun installation does not patch an existing executable. CI
still constructs its own filtered certificate bundle for project-controlled
downloads. The Nix lock updater uses the pinned Node/npm build tools to
download its generator. Hosted runner trust during initial action preparation
remains the runner vendor's responsibility.

The shipped Backlog CLI delegates remote fetches to native Git. Git uses the
user's certificate, proxy and verification configuration. Backlog does not
replace the user's certificate store or impose its own HTTPS-proxy policy.
These environment settings remain the responsibility of the installed tools;
Backlog's build and release workflows manage their own download trust.

Run tests:

```bash
bun run test
```

Type-check with Bun's built-in checker:

```bash
bun run check:types
```

CI runs this full check with `bun --check`. For repeated local checks, use
`bun run check:types:incremental`. Bun reuses results in
`tsconfig.bun-check.tsbuildinfo`, which Git ignores. TypeScript stays installed
for editor support.

Check formatting, imports and lint rules without changing files:

```bash
bun run check
```

This runs Bun's error-level lint rules on `src` and `scripts`, then Biome.
The `--no-script` flag selects Bun's built-in commands because this project
defines its own `check` and `lint` scripts. The project's `bun run lint` writes fixes.

For contribution guidelines, see [CONTRIBUTING.md](CONTRIBUTING.md).

The external Groma map action installs its own Node.js 26.12.1 and npm 12.2.1.
These versions are fixed in the [action](https://github.com/MrLesk/groma.md-action/blob/v1.2.4/action.yml)
and its [installer](https://github.com/MrLesk/groma.md-action/blob/v1.2.4/prepare-trust.mjs).
That npm copy still contains ip-address 10.7.2
([advisory](https://github.com/advisories/GHSA-rxp7-6hxx-x8q5)) and Undici 6.29.0
([upstream fix](https://github.com/nodejs/undici/releases/tag/v6.29.1)).

## Standalone Builds

`bun run build` produces a standalone executable. CI and release workflows
build and test it with Bun 1.5.0 on the target operating system and CPU
architecture. A build on a matching host uses
[ahead-of-time compilation](https://bun.com/docs/compiler/aot) (AOT), which
compiles code before startup. AOT only builds for the platform it runs on, so a
cross-target build uses ESM bytecode. Every Bun 1.5 build is
[trimmed](https://bun.com/docs/compiler/size). With AOT, trimming removes the
runtime features Backlog never calls. With bytecode, it removes only the
embedded `bun` command line, which Backlog never runs. Builds with Bun older
than 1.5 use bytecode without trimming. `scripts/build.ts` chooses the mode and
prints it.

The build embeds the browser files and sets the `embedded-browser` flag.
Only a source run of `backlog browser export` needs the browser builder.
Run `bun scripts/smoke-compiled-build.ts dist/backlog "$(bun -p 'require("./package.json").version')"`
to check the packaged CLI, static export and live browser.
On macOS this also opens both task pages in WebKit and checks that the edited
task appears after the JavaScript runs.

For cross compilation, run `node scripts/prepare-bun-runtime.cjs <target>` with
patched Node first, then set `BACKLOG_BUILD_EXECUTABLE_PATH` to its printed
executable path. The helper verifies the official release SHA-256 before
extracting the target runtime. CI exports this path automatically, keeping
every target on the same verified Bun release.

Set `BACKLOG_BUILD_OUTDIR` to emit JavaScript and browser assets instead. Nix
and integration tests use this bundle path, which has no bytecode, AOT or
trimming.

## Nix Packaging

The flake uses bun2nix v2 to turn the repository's `bun.lock` into an offline
dependency cache. It applies `package.json`'s `patchedDependencies` through
bun2nix's patch helper, using the same patch files as Bun installation.
Regenerate `bun.nix` whenever `bun.lock` changes:

```bash
SSL_CERT_FILE=/path/to/incident-filtered-ca-bundle.pem bun run update-nix
```

The command requires patched Node 26.12.1 or later and a readable, nonempty
filtered CA bundle before resolving the generator. Inside `nix develop`, it uses
the local bun2nix only after verifying version 2.1.2. Otherwise it requires npm
12.2.0 or later (CI and Nix pin 12.2.3) and downloads the exact bun2nix 2.1.2
package through native npm under that same Node, with explicit `--cafile` and `--strict-ssl=true`. npm retains
its normal authentication, registry and proxy configuration. The generator then
runs locally; it does not download packages through Bun. Commit the resulting
`bun.nix` change together with the lockfile change. bun2nix 2.1.2 requires
Bun lock format 1; update the existing lock instead of regenerating format 2.
Validate the package with:

```bash
nix build .#backlog-md
./result/bin/backlog --version
nix flake check
```

The package build also checks task creation, reading, listing, editing and failed-write exit status.
It starts the installed browser server and verifies that the 1.x upgrade protects completed tasks. Lock
generation does not require Docker and package installation does not rewrite
Nix files.

The flake is intentionally limited to `x86_64-linux`, `aarch64-linux`, and
`aarch64-darwin`, which are the systems supported by the current Nixpkgs Bun
package. On x86_64 Linux, the application runs with the official Bun 1.5.0
unified x64 runtime. It requires SSE4.2 and selects CPU-specific paths at
runtime. Dependency installation, the non-compile bundle build, the development
shell, and the installed application all use that runtime. Project format and
lint commands use the Biome version pinned in `bun.lock` rather than a second
Nix-provided version. The development shell uses official Node.js 26.13.1
archives with published SHA-256 digests and npm 12.2.3 from its integrity-pinned
registry archive. On Linux, `patchelf --no-sort` preserves the Node binary's header
order. The pinned Nixpkgs provides Brotli 1.2.1, which includes the decoder fix for
CVE-2026-111497 used by curl and Git.
The development shell pins tools without overriding the host's Git/npm
certificate or proxy settings. Build checks use their own filtered certificate
bundle. Commands that download dependencies use an explicit CA bundle as shown
above; entering the shell does not select that bundle for unrelated commands.

The Nix install check executes the packaged CLI natively and under QEMU's Ivy
Bridge CPU model. JSC's JIT is disabled only for the emulated check because it
is not reliable under QEMU user mode; normal packaged execution keeps JIT
enabled. A negative control verifies that the same emulated CPU rejects a
pinned AVX2-only Bun 1.3.13 archive before accepting the unified runtime.

## Agent instructions

Backlog.md 2.0 removed the MCP server. If your agent still tries to start it,
follow the [CLI migration steps](MIGRATING-TO-2.0.md#switch-your-agent-to-the-cli).

The agent guides live in `src/guidelines/cli-instructions/`. To check the
instructions your agent sees, run `backlog agent-instructions` in a test
project, then open a guide such as `backlog agent-instructions task-creation`.

## Release

Backlog.md now relies on npm Trusted Publishing with GitHub Actions OIDC. The
release workflow builds binaries, publishes all npm packages, and records
provenance automatically. Follow the steps below to keep the setup healthy.

### Prerequisites

- Choose the release version and ensure your git tag follows the
  `v<major.minor.patch>` pattern. The workflow automatically rewrites
  `package.json` files to match the tag, so you do **not** need to edit the
  version field manually.
- In npm's **Trusted publishers** settings, link the
  `MrLesk/Backlog.md` repository and the `Release multi-platform executables`
  workflow for each package: `backlog.md`,
  `backlog.md-linux-{x64,arm64}`, `backlog.md-darwin-{x64,arm64}`, and
  `backlog.md-windows-x64`.
- Remove the legacy `NODE_AUTH_TOKEN` repository secret. Publishing now uses
  the GitHub-issued OIDC token, so no long-lived npm tokens should remain.
- The workflow pins Node.js 26.13.1 and npm 12.2.3 for trusted publishing.
  Review both pins together when updating release tooling.

### macOS release signing

The prepared release tag builds the Apple Silicon and Intel CLIs. Only the macOS release jobs need Apple credentials.
[Release](.github/workflows/release.yml) runs [the signing script](scripts/sign-macos.sh) before uploading
the binary used by both npm and GitHub. Apple must accept the submission and the signed CLI must launch.
The ZIP is only for submission. macOS looks up the ticket online because
[Apple cannot attach a ticket to a standalone executable](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow).

1. Create a GitHub Actions environment named `macos-signing` in the repository settings.
   Under **Deployment branches and tags**, select **Selected branches and tags** and allow only the tag pattern `v*.*.*`.
2. In Xcode, use **Settings → Apple Accounts → Manage Certificates** to create or select a
   [Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/).
   Export it with its private key as a password-protected `.p12`.
3. In [App Store Connect](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api),
   open **Users and Access → Integrations → App Store Connect API → Team Keys**. Generate a key with the
   **Developer** role. Save the `.p8` download, Key ID and Issuer ID. Keep both files outside the checkout.
4. Set the five environment secrets from a Mac. Replace the file paths below. The last three commands
   prompt for the export password, Key ID and Issuer ID.

```sh
repo=MrLesk/Backlog.md
base64 -i /path/to/certificate.p12 | gh secret set APPLE_CERTIFICATE_BASE64 -R "$repo" --env macos-signing
base64 -i /path/to/AuthKey_KEYID.p8 | gh secret set APPLE_NOTARY_KEY_BASE64 -R "$repo" --env macos-signing
gh secret set APPLE_CERTIFICATE_PASSWORD -R "$repo" --env macos-signing
gh secret set APPLE_NOTARY_KEY_ID -R "$repo" --env macos-signing
gh secret set APPLE_NOTARY_ISSUER_ID -R "$repo" --env macos-signing
```

### Publishing steps

1. Publish a GitHub Release from the merged commit with a new `v<major.minor.patch>` tag.
   The workflow prepares the tagged source and sets the version automatically.
2. Monitor the workflow run:
   - `Dry run trusted publish` and `Dry run platform publish` confirm that
     npm accepts the trusted publisher token before any real publish.
   - Publishing uses trusted publishing (no tokens) so npm automatically records
     provenance; no additional CLI flags are required.
3. After the workflow completes, verify provenance on npm by opening each
   package's **Provenance** tab or by running `npm view <package> --json | jq '.dist.provenance'`.

[← Back to README](README.md)
