---
id: BACK-1113
title: Make the packaged browser check pass reliably on Intel Mac runners
status: Done
assignee:
  - '@claude'
created_date: '2026-12-24T13:30:39Z'
updated_date: '2026-12-24T14:17:30Z'
field_updated_at:
  content: '2026-12-24T14:17:30.736Z'
  status: '2026-12-24T14:17:30.736Z'
labels: []
dependencies: []
references:
  - scripts/smoke-compiled-build.ts
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
modified_files:
  - scripts/smoke-compiled-build.ts
priority: medium
type: bug
ordinal: 684000
workflow_history:
  - at: '2026-12-24T13:30:41Z'
    status: In Progress
  - at: '2026-12-24T14:17:30Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
CI and release builds open the packaged browser pages in WebKit on macOS and wait up to 8 seconds for the edited task to appear. Between 20 and 24 December 2026 this failed in 9 of 47 CI runs on the Intel runner, always on the first page that WebKit opens. It never failed in 48 CI runs on Apple Silicon. The same error stopped the v2.0.4 release build on 21 December until its Intel job was rerun. Each random failure blocks a pull request or a release until someone reruns the job, and it teaches people to rerun instead of reading the error.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Timings from fresh Intel runners show where the 8 seconds go, and the task records them
- [x] #2 The packaged browser check passes on 20 fresh Intel runners in a row
- [x] #3 A page that never shows the task still fails the check after the same 8 seconds as before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Measure on fresh Intel runners how long WebKit needs to start, how long the first page needs to load, and when the task appears. Use a temporary workflow on the task branch and remove it before review.
2. If starting WebKit is the slow part, start it before the page check with its own limit taken from the measurements. Keep the 8-second limit for each page.
3. Run the changed check on 20 fresh Intel runners. Prove that a page that never shows the task still fails after 8 seconds.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Measured on 10 fresh Intel runners with the old check and a longer limit, first run on each machine. WebKit needed 2.2 to 5.4 seconds (median 2.6) before it began to load the first page. The page then needed 1.2 to 3.3 seconds (median 1.6) to show the task. Together they took 3.6 to 8.3 seconds. The run at 8.3 seconds would have failed the old check although the page worked: WebKit took 5.1 seconds and the page 3.3 seconds.

Strictness check on macOS ARM64: a Backlog build with an emptied page script fails after 8000 ms with the same message before and after the change, on the live page and on the exported page.

Ran the changed check on 20 fresh Intel runners with a temporary workflow, now removed: all 20 passed. WebKit needed 1.3 to 6.8 seconds to start, the live page 1.2 to 4.1 seconds and the exported page 0.6 to 2.2 seconds. In 2 of the 20 runs the start and the live page together took over 8 seconds (8.4 and 10.9), so the old check would have failed there. One job first hung in the cache download, before the check, and was repeated.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The packaged browser check on macOS now starts WebKit on a blank page first, with its own 60-second limit, and then opens the live and the exported page in the same view. Each page keeps its 8-second limit, so a page that never shows the task fails exactly as before. The random Intel failures came from the slow first start of WebKit, which used to count against the first page. Verified on 20 fresh Intel runners and on macOS ARM64.
<!-- SECTION:FINAL_SUMMARY:END -->
