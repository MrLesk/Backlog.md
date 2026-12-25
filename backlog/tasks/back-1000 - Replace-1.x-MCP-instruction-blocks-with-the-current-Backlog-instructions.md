---
id: BACK-1000
title: Replace 1.x MCP instruction blocks with the current Backlog instructions
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:14Z'
updated_date: '2026-12-15T23:02:17Z'
field_updated_at:
  status: '2026-12-15T22:09:02.760Z'
  assignee: '2026-12-15T22:00:37.633Z'
  content: '2026-12-15T23:02:17.659Z'
labels: []
dependencies: []
references:
  - src/agent-instructions.ts
  - agent-instructions
modified_files:
  - src/test/agent-instructions.test.ts
  - src/agent-instructions.ts
  - src/test/crlf-template-init.ts
  - src/guidelines/index.ts
type: bug
ordinal: 579000
workflow_history:
  - at: '2026-12-15T21:52:15Z'
    status: To Do
  - at: '2026-12-15T22:00:37Z'
    from: To Do
    status: In Progress
  - at: '2026-12-15T22:09:02Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5, 6], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Projects set up for MCP with Backlog.md 1.x have a managed MCP block in AGENTS.md, CLAUDE.md or both. Backlog 2.0 removed the MCP server, but the block stays and still tells agents they must read `backlog://workflow/overview`, which no longer exists. The instruction refresh ignores the block, and running `backlog init` again adds the 2.0 block below it, so agents get two contradicting sets of instructions. 1.57.4 removed the MCP block when it wrote the CLI block. Owners who upgrade the binary should get working instructions without editing files by hand.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When Backlog refreshes the instruction files of a project, a 1.x MCP block in AGENTS.md or CLAUDE.md is replaced in place by the current Backlog block.
- [x] #2 Running `backlog init` again in such a project leaves each of those files with exactly one Backlog block and no MCP block, and reports the file as updated.
- [x] #3 Text outside the block, the file's line endings and another product's block are unchanged, and the refresh creates no instruction file.
- [x] #4 An MCP start marker without its end marker, and marker names quoted inside a sentence, are left alone.
- [x] #5 A file that holds both an MCP block and a Backlog block ends with only the current Backlog block.
- [x] #6 A second run changes nothing.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. In src/agent-instructions.ts, beside the current markers, add the retired 1.x MCP marker pair and one pure function that replaces the first own-line MCP block in place with the current Backlog block (CRLF kept), or removes it when the file already holds a Backlog block. A start marker without its own end marker is left alone, by the same own-line rule the refresh uses.
2. Call it first in refreshAgentInstructions and in mergeGuidelineBlock (init). No other code learns the MCP markers.
3. Marker forms: check every v1.* tag for the markers the MCP writer used.
4. Function-level regression tests in src/test/agent-instructions.test.ts for refresh and init: in-place replacement, CRLF, other product block, both blocks, malformed and quoted markers, second run.
5. Checks: check:types, check, focused tests, full suite, codehygiene.
6. Review round: init must never cut text outside a block, and must keep CRLF. Replace init's indexOf strip with the refresh's own-line block rule, and write init's block with the file's line endings.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Marker forms checked in every v1.* tag (`git show <tag>:src/agent-instructions.ts`): MCP blocks were written only by v1.16.0 to v1.57.4 (`ensureMcpGuidelines`), always as `<!-- BACKLOG.MD MCP GUIDELINES START -->` and `<!-- BACKLOG.MD MCP GUIDELINES END -->` on their own lines, into AGENTS.md, CLAUDE.md or GEMINI.md. v1.16.0 to v1.47.x wrote no version line inside the block; v1.48.0 onward added `<!-- backlog.md-instructions-version: X -->`. `getMarkers` also had a `# === BACKLOG.MD MCP GUIDELINES START ===` form for .cursorrules, but the MCP writer never targeted .cursorrules, so that form never reached a repository. Releases before v1.16.0 had no MCP block.

Design: `wholeBlockPattern` is the one own-line block rule (it also captures the line break after the end marker). `keepOneCurrentBlock` turns the first whole block with given markers into the current block in place and removes later ones. `replaceRetiredMcpBlocks` applies it to MCP blocks (all removed when the file already has a Backlog block). The refresh runs it first, then its version-based refresh. Init runs it first, then `keepOneCurrentBlock` on Backlog blocks, or appends when the file has no start marker. `withLineEndingsOf` is the one CRLF rule for both.

Review round (cold review of PR #1336): init used an indexOf scan from the first start marker anywhere, so a start marker quoted in prose before an MCP block (or before any Backlog block) made init delete the text up to the block. Init now uses the same own-line rule as the refresh; `stripGuidelineSection` is gone. Init also wrote LF into CRLF files; it now keeps the file's line endings, for CLI blocks too.

Regression tests in src/test/agent-instructions.test.ts: "1.x MCP instruction blocks" (4 tests) and "keeps CRLF line endings when it replaces or appends the block". Each new check failed before its fix; removing the second-start-marker guard makes the malformed-marker test fail.

Manual smoke with the source CLI in a scratch folder (first round): planted 1.57.4 MCP blocks in AGENTS.md and CLAUDE.md were replaced in place by `task list` (startup refresh) and by `init` (reported "Updated: AGENTS.md, CLAUDE.md"; a second init reported "Unchanged").

Init behaviour changes beyond MCP blocks, all for files already holding Backlog markers: a block is replaced exactly in place (no extra blank line added before a block at the top of a file, no line break added after a block at the end), a start marker without a whole block (quoted or missing its end) leaves the file unchanged instead of cutting text, and indented markers are no longer treated as a block, as in the refresh.

Windows round (CI windows-latest failed 5 tests on the review-round head): `.gitattributes` has `* text=auto`, so a Windows checkout gives cli-agent-nudge.md CRLF, and the windows-x64 release binary is built on windows-latest with that text bundled. `withLineEndingsOf` then saw `\r\n` inside the current block and converted text that already had CRLF, writing `\r\r\n`, so init never reported "unchanged". Fix: `CLI_AGENT_NUDGE` is normalized to LF in src/guidelines/index.ts, and `withLineEndingsOf` names its LF-only input `lfText`. Reproduced on macOS: src/test/crlf-template-init.ts runs init twice in a child process with a Bun plugin that serves the real cli-agent-nudge.md in CRLF; the new test "keeps each file's line endings when the bundled template has CRLF, as in a Windows build" fails without the fix (second init "updated") and passes with it. Running agent-instructions.test.ts with the same plugin as preload reproduced exactly the four Windows failures in that file without the fix and passes with it; the Cursor CLI init scenario replayed with the plugin in the CLI process reported "Updated" twice and wrote `\r\r` without the fix, "Unchanged" with it.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Backlog.md 1.16.0 to 1.57.4 wrote a `<!-- BACKLOG.MD MCP GUIDELINES START -->` block for its MCP server. 2.0 ignored it on refresh, and init appended its own block below it. Now src/agent-instructions.ts has one pure function, `replaceRetiredMcpBlocks`, beside the markers; the refresh and init both call it first. The first MCP block becomes the current Backlog block in place, or is removed when the file already holds a Backlog block. A start marker without its own end marker and quoted marker names are left alone.

After the cold review, init uses the same own-line block rule as the refresh instead of an indexOf scan, so it never cuts text from a start marker quoted in prose, and it keeps a CRLF file CRLF (for CLI blocks too). `stripGuidelineSection` is removed.

Verification: function-level tests in src/test/agent-instructions.test.ts ("1.x MCP instruction blocks" and the CRLF init test), each failing before its fix; manual source-CLI smoke on planted 1.57.4 blocks; `bun run check:types`, `bun run check .`, full `bun run test`.

GEMINI.md and Copilot files are BACK-1001.

Windows: the bundled instruction template is normalized to LF (a Windows checkout and the windows-x64 binary carry it with CRLF), so init writes each file's own line endings and a second init reports "unchanged". Covered by a child-process test that serves the template in CRLF.
<!-- SECTION:FINAL_SUMMARY:END -->
