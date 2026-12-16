---
id: BACK-1013
title: Count active collisions and predicted overlaps separately in web Statistics
status: Done
assignee:
  - '@claude'
created_date: '2026-12-15T21:52:29Z'
updated_date: '2026-12-16T01:29:22Z'
field_updated_at:
  status: '2026-12-16T01:14:22.774Z'
  assignee: '2026-12-16T00:59:47.313Z'
  content: '2026-12-16T01:29:22.968Z'
labels: []
dependencies: []
references:
  - src/web/components/StatisticsSections.tsx
modified_files:
  - src/test/web-statistics-studio.test.tsx
  - src/web/components/StatisticsSections.tsx
  - src/web/i18n/locales/en.ts
  - src/web/i18n/locales/de.ts
  - src/web/i18n/locales/es.ts
  - src/web/i18n/locales/fr.ts
  - src/web/i18n/locales/it.ts
  - src/web/i18n/locales/ja.ts
  - src/web/i18n/locales/ko.ts
  - src/web/i18n/locales/pt-BR.ts
  - src/web/i18n/locales/zh-CN.ts
type: bug
ordinal: 592000
workflow_history:
  - at: '2026-12-15T21:52:30Z'
    status: To Do
  - at: '2026-12-16T00:59:47Z'
    from: To Do
    status: In Progress
  - at: '2026-12-16T01:04:55Z'
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-16T01:14:22Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The browser's Statistics page shows two different collision counts for the same project. The tile on the first tab says 0 collisions, while the panel "Concurrent file collisions" shows 1, because the panel adds predicted overlaps (open tasks that will touch the same file) to the count of active collisions (in-progress tasks on the same file). Core, the plain report and the terminal keep the two apart, so only the browser panel mixes them under one title.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With no active collision and one predicted overlap, the panel no longer shows a collision count of 1; active collisions and predicted overlaps are counted separately.
- [x] #2 The active collision count in the panel equals the count in the "Execution risk" tile.
- [x] #3 Every other number, list and link on the page is unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Core already keeps the two apart: rigor.collisionPairs (in-progress tasks sharing a file) and rigor.predictedCollisions (ready tasks whose references touch an active file). Every interface reads the same two lists, so the counts are their lengths and nothing new goes into core. Only the browser Workload panel adds them (StatisticsSections.tsx badge collisionPairs + predictedCollisions).
2. Words today: plain "Active File Collisions (N pairs)" and "Predicted File Overlaps"; terminal panel "(N active pairs · N predicted)"; terminal and browser Execution risk tiles "N collisions" (active only). The browser panel follows them: title "File collisions" (was "Concurrent file collisions", wrong for predicted overlaps), badge with two counts, "N active" and "N predicted", in the colours of their cards. A zero count is neutral, as the tiles are.
3. i18n: replace stats.activeCollisions with stats.fileCollisions, stats.activeCollisionCount and stats.predictedOverlapCount in all nine locales.
4. Test in src/test/web-statistics-studio.test.tsx: no active collision and one predicted overlap: Execution risk says 0 collisions, the panel says 0 active and 1 predicted, and no combined count; update the existing title assertion. Show it failing first.
5. Browser check on a throwaway project (port above 6500, --config to the worktree bunfig.toml), stop by PID. Rebase onto BACK-1043 when it lands. Types, Biome, focused tests, full suite, codehygiene.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Words used across interfaces: plain prints "Active File Collisions (N pairs)" and "Predicted File Overlaps (N ready vs active)"; the terminal panel prints "(N active pairs · N predicted)"; both Execution risk tiles print "N collisions" from rigor.collisionPairs. The browser panel now uses the same two counts: "N active" and "N predicted" beside the title "File collisions". The old title "Concurrent file collisions" did not fit predicted overlaps, which are ready tasks and not yet concurrent.

No core change: core already returns rigor.collisionPairs and rigor.predictedCollisions as two lists, and every interface reads their lengths.

Each count chip takes the colour of its cards (blocked for active pairs, the waiting colour for predicted overlaps) and turns neutral at zero, as the Now tiles do.

Verified in the source browser UI on a throwaway project: 0 active and 1 predicted with the tile at 0 collisions; after adding an active pair, 1 active and 1 predicted with the tile at 1 collisions; dark and light themes.

Verification: the new test "counts active collisions and predicted overlaps separately, with the active count matching Execution risk" failed before the fix (panel badge ["1"] while the tile said 0 collisions) and passes after. bun run check:types and bun run check . pass. Full bun run test on base abeb1265: 1948 pass, 13 skip, 3 fail, the known environment-only failures in scripts/update-nix.test.cjs. Rebased onto origin/main 14a9e667 (BACK-1043, BACK-1009): clean, BACK-1043's statisticsRecordLink and LiveCard link changes kept; types, Biome and the focused tests (web-statistics-studio, statistics, cli-and-workspace-statistics: 33 pass) rerun there. codehygiene: no findings on the changed lines.

Round 1 (review finding 1): the count chips were plural-only in es, fr, it and pt-BR, so one read "1 activas" or "1 previstas". They now use tPlural, as the file already does for stats.openOne/openOther and stats.readyCountOne/Other, with stats.activeCollisionCountOne/Other and stats.predictedOverlapCountOne/Other in all nine locales (singular forms in es, fr, it and pt-BR; the same text twice in en, de, ja, ko and zh-CN). tPlural picks the form through Intl.PluralRules of the locale, which returns "one" for 0 and 1 in French and Brazilian Portuguese, so those read "0 active" and "0 ativa" correctly. The test now also renders the Workload tab in Spanish and expects "0 activas" and "1 prevista"; run against the previous commit it failed with "1 previstas". It finds the panel by its title now, not by the English card text. The Execution risk tile's "1 collisions" and the terminal wording are BACK-1068 and unchanged here. Rebased onto origin/main 26d5facf; bun run check:types and bun run check . pass; web-statistics-studio and statistics tests: 29 pass; codehygiene finds nothing on the changed lines. The full suite was not rerun for this round.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Web Statistics, Workload & hotspots tab: the collision panel no longer adds predicted overlaps to active collisions. Its badge now shows two counts, "N active" (pairs of in-progress tasks on the same file, the number the Execution risk tile calls collisions) and "N predicted" (ready tasks whose references touch an active file), each in the colour of its cards and neutral at zero. The title is now "File collisions" instead of "Concurrent file collisions", which did not fit predicted overlaps. The words follow the terminal panel ("N active pairs · N predicted") and the plain report (Active File Collisions, Predicted File Overlaps). Core already returned the two lists separately, so nothing changed there; the cards, hotspots and links are unchanged. The locale key stats.activeCollisions became stats.fileCollisions, and the two counts use tPlural with stats.activeCollisionCountOne/Other and stats.predictedOverlapCountOne/Other, in all nine locales, so languages that inflect the words read correctly for one (Spanish "1 prevista", "0 activas"; French also takes the singular for 0 through Intl.PluralRules).
<!-- SECTION:FINAL_SUMMARY:END -->
