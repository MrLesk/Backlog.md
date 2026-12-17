# Migrating to Backlog.md 2.0

Backlog.md 2.0 is the largest release since launch. It introduces multi-repo workspaces, a rebuilt Web Studio and 9-tab Terminal UI, dependency Flow, the **Waiting for you** review inbox, embedded Groma architecture maps, and a canonical CLI-first agent workflow.

Existing Markdown tasks, documents, decisions, and milestones in your repository continue to work. This guide covers the breaking changes, automatic instruction upgrades, and platform notes when moving from 1.x to 2.0.

## Summary of 1.x to 2.0 changes

| Area | Backlog.md 1.x | Backlog.md 2.0 |
| --- | --- | --- |
| AI agent integration | Local `backlog mcp` server + CLI | Canonical CLI only (`backlog agent-instructions`); `backlog mcp` retired |
| Finishing tasks | `backlog task complete <id>` | Set final status (`backlog task edit <id> -s Done`), then move off-board with `backlog task archive <id>` or `backlog cleanup` |
| Completed vs. archived tasks | Mixed archive handling | Finished tasks move to `backlog/completed/` (`backlog task list --completed`); unfinished/canceled tasks move to `backlog/archive/tasks/` |
| Deleting completed records | Direct deletion after archive | `backlog task delete <id>` deletes archived unfinished tasks directly; completed tasks in `backlog/completed/` require `--force` |
| Unchecked AC / DoD guard | Moving to final status allowed | Moving a task into the final status with unchecked acceptance criteria or DoD items requires `--force` |
| Machine-readable output | Unversioned / mixed output | Versioned `schemaVersion: 2` JSON envelopes across read commands (`--json`), plus `--watch` on `task list --json` |
| Frontmatter format | Mixed header parsing | Standard YAML frontmatter between `---` lines at the top of each Markdown file |

## Retiring the 1.x MCP server

In Backlog.md 2.0, AI agents use the canonical `backlog` CLI directly instead of running a separate MCP server. CLI execution removes tool-schema token bloat, guarantees 100% parity with human workflows, and returns compact, versioned JSON.

### Automatic instruction block refresh

`backlog init` writes a short managed workflow block into `AGENTS.md` and updates `CLAUDE.md` when it exists. It also refreshes any block that Backlog.md 1.x previously wrote into `GEMINI.md` or `.github/copilot-instructions.md` without adding new blocks there.

Opening the terminal UI (`backlog`, `backlog board`, `backlog overview`) or `backlog browser` automatically refreshes older or unversioned Backlog instruction blocks in the project or workspace root and reports the updated files. If an existing agent setup still invokes the removed `backlog mcp` entrypoint, Backlog.md 2.0 refreshes those managed blocks automatically and exits with upgrade guidance.

Managed blocks carry their own instruction version, so unrelated Backlog.md releases leave your instruction files untouched. Remove the managed block to opt out until the next `backlog init` (and permanently in `GEMINI.md` and `.github/copilot-instructions.md`).

### Cleaning up old MCP configs

Remove any `backlog` MCP server entry from your coding agent's MCP configuration (for example `.mcp.json`, Claude Desktop/Code settings, Cursor MCP settings, or Codex config). Once removed, agents only need the standard `backlog` binary on `PATH` and the managed instruction block pointing them to `backlog agent-instructions`.

## Updating scripts and automation

### Replace `backlog task complete`

`backlog task complete` was removed in 2.0. Update scripts and workflows:

```bash
# Mark work Done (requires all AC and DoD checked, or pass --force)
backlog task edit BACK-42 -s Done

# Move finished tasks off the board into backlog/completed/
backlog task archive BACK-42

# Or sweep older Done tasks into backlog/completed/ in one step
backlog cleanup
```

Both `backlog/completed/` and `backlog/archive/tasks/` preserve task IDs and dependency links, stay readable via `backlog task view <id>`, and can be returned to the board with `backlog task restore <id>`.

### Versioned JSON envelopes (`schemaVersion: 2`)

Read commands support `--json` with stable, versioned envelopes:

- `backlog task list --json` (add `--watch` to stream full JSON replacements as records change)
- `backlog task flow --json`
- `backlog task view <id> --json` (and the `backlog task <id> --json` shorthand)
- `backlog draft list --json`
- `backlog decision list --json`
- `backlog doc search "<query>" --json`
- `backlog search "<query>" --json`
- `backlog workspace list --json`

JSON mode is strictly non-interactive and keeps successful `stdout` machine-readable.

### YAML frontmatter check

Backlog.md 2.0 reads record metadata strictly as YAML between `---` lines at the top of each Markdown file. If a custom or legacy file uses a different header format, convert its metadata header to YAML frontmatter before opening the repository with 2.0.

## Platform and installation notes

### Running with Nix

Run Backlog.md directly from the repository flake:

```bash
nix run github:MrLesk/Backlog.md -- --version
```

Or install the named package into your Nix profile:

```bash
nix profile install github:MrLesk/Backlog.md#backlog-md
```

The Nix flake supports `x86_64-linux`, `aarch64-linux`, and `aarch64-darwin`. The `x86_64-linux` package uses [Bun's unified x64 runtime](https://bun.com/docs/installation#cpu-requirements) with an SSE4.2 minimum and automatic CPU-specific paths (pre-AVX2 compatibility is verified under Ivy Bridge emulation). Intel macOS users should install via npm, Bun, or Homebrew instead.

### Apple Silicon (macOS) troubleshooting

On M-series Macs, `backlog` can fail with `illegal hardware instruction` or `Binary package not installed for darwin-...` when Node, Bun, or Homebrew run under Rosetta (x64 emulation) and install the Intel binary instead of the arm64 one, or vice versa. The launcher runs whichever darwin variant (`arm64` or `x64`) is installed, but a clean native-architecture install is the most reliable fix.

Check what your current shell and tools report:

```bash
uname -m                            # arm64 = Apple Silicon hardware; x86_64 = Intel or a Rosetta shell
node -p process.arch                # architecture of your Node/Bun runtime
sysctl -in sysctl.proc_translated   # 1 = current shell runs under Rosetta
which brew                          # /opt/homebrew = arm64 brew, /usr/local = Intel brew
```

If the architectures disagree, reinstall with the native binary:

```bash
# Homebrew: make sure `which brew` prints /opt/homebrew, then:
brew reinstall backlog-md

# npm
arch -arm64 npm i -g backlog.md

# Bun
arch -arm64 bun add -g backlog.md
```

Running an x64 Node runtime under Rosetta intentionally is also supported: `backlog` falls back to whichever `backlog.md-darwin-*` package is present.
