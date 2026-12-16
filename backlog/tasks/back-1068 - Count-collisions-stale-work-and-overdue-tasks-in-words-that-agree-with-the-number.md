---
id: BACK-1068
title: >-
  Count collisions, stale work and overdue tasks in words that agree with the
  number
status: Done
assignee:
  - '@claude'
created_date: '2026-12-16T01:23:34Z'
updated_date: '2026-12-16T01:52:46Z'
field_updated_at:
  status: '2026-12-16T01:52:46.055Z'
  assignee: '2026-12-16T01:44:38.748Z'
  content: '2026-12-16T01:52:39.266Z'
labels: []
dependencies:
  - BACK-1013
references:
  - src/web/components/Statistics.tsx
  - src/ui/statistics-tui.ts
  - src/ui/statistics-tui-model.ts
modified_files:
  - src/test/web-statistics-studio.test.tsx
  - src/test/statistics-tui-model.test.ts
  - src/test/tui-statistics.test.ts
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
  - src/web/components/Statistics.tsx
  - src/web/components/StatisticsSections.tsx
  - src/ui/statistics-tui-model.ts
  - src/ui/statistics-tui.ts
type: bug
ordinal: 647000
workflow_history:
  - at: '2026-12-16T01:23:45Z'
    status: To Do
  - at: '2026-12-16T01:44:38Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:52:39Z'
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-16T01:52:46Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser Statistics' Execution risk tile prints "1 collisions" in English in every language, because the Now tiles build their text in Statistics.tsx instead of the locale files. The terminal Statistics prints "1 collisions" and "1 active pairs" too (statistics-tui-model.ts, statistics-tui.ts). The collision panel's new "N active" and "N predicted" chips from BACK-1013 already use singular and plural forms; the tiles and the terminal should read as naturally.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The browser Now tiles read naturally for 0, 1 and many in every shipped language.
- [x] #2 The terminal Statistics collision counts read naturally for 0, 1 and many.
- [x] #3 The numbers and what they count do not change.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Browser, Now tiles (LiveActionCards in src/web/components/Statistics.tsx): every count in the tile texts moves to locale keys with One and Other forms, read through tPlural as BACK-1013 does for the collision chips: questions and decisions (Waiting on you), open work, unknown and archived (Blocked), collisions, stale WIP and overdue (Execution risk), unassigned and active (Ready now). The tile title "Execution risk" also moves to a key, because it is the one tile title still in English. The existing stats.unassignedCount ("{count} unassigned", plural-only in fr and it) becomes stats.unassignedCountOne/Other, and its other use, the Assignee workload badge in StatisticsSections.tsx, reads it the same way. Real translations in all nine locales; English words stay as they are except the singular forms.
2. Terminal: the Now cards (buildLiveNowActionCards in src/ui/statistics-tui-model.ts) and the Codebase Hotspots & File Collisions label (src/ui/statistics-tui.ts) use the inline count === 1 ternary the terminal and the plain report already use ("1 pair" / "N pairs"), for collisions, active pairs, questions and decisions. Questions and decisions are included because the terminal Now cards mirror the browser tiles and should use the same words. No helper and no second plural system.
3. The numbers and what they count stay the same.
4. Tests: web-statistics-studio renders the Now tiles for one collision and one question in English and French (French also takes the singular for 0); statistics-tui-model extends the Now card check with a singular decision and a singular collision; tui-statistics renders the Workload tab with one active pair. Show them failing first.
5. Types, Biome, focused statistics tests (no full suite), codehygiene.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Statistics now words its counts in the singular or plural the number needs, in the browser and in the terminal. The numbers and what they count are unchanged.

Browser: the four Now tiles (Waiting on you, Blocked, Execution risk, Ready now) built their counts as inline English, so every language showed "1 collisions" or "1 questions". Each count is now a One/Other locale key read through tPlural, as the collision panel chips from BACK-1013 already do, with real translations in all nine locales. The Execution risk title moved to a key too, since it was the one tile title left in English. The key names follow the snapshot fields they count (for example stats.blockedByWorkCount, stats.inProgressCount). The old single stats.unassignedCount key became stats.unassignedCountOne/Other, and its other use, the Assignee workload badge, reads it the same way. In Japanese, Korean and Chinese the unassigned wording now uses the same counter form as its sibling counts.

Terminal: the Now cards and the Codebase Hotspots & File Collisions label use the inline count === 1 form that the terminal and the plain report already use: "1 collision", "1 active pair", "1 question", "1 decision". The Waiting card's question and decision counts are included so the terminal cards keep matching the browser tiles.

Tests: web-statistics-studio renders the Now tiles with one collision and one question in English and in French, where 0 also takes the singular; statistics-tui-model checks the Now cards for 0 and 1; tui-statistics renders the Workload tab with one active pair. All three failed on the old wording.

Not changed: the Now heading, "Live board queue" and the drafts row ("Drafts to triage", "oldest", "Open drafts") in the same section are still English only; they hold no counts that disagree with their number. The locale keys stats.staleCount and stats.blockedCount are not used anywhere.
<!-- SECTION:FINAL_SUMMARY:END -->
