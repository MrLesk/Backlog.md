---
id: BACK-1108
title: Keep property labels and decision statuses on one line in the browser
status: Done
assignee:
  - '@claude'
created_date: '2026-12-23T16:37:57Z'
updated_date: '2026-12-23T16:48:03Z'
field_updated_at:
  content: '2026-12-23T16:48:03.894Z'
  status: '2026-12-23T16:48:03.894Z'
labels: []
dependencies: []
references:
  - src/web/components/TaskProperties.tsx
  - src/web/components/RecordPage.tsx
modified_files:
  - src/web/components/RecordPage.tsx
  - src/web/components/TaskPageLayout.tsx
  - src/web/components/TaskProperties.tsx
type: bug
ordinal: 681000
workflow_history:
  - at: '2026-12-23T16:37:59Z'
    status: In Progress
  - at: '2026-12-23T16:48:03Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In 2.0.5 single words break in the middle of Properties. On the German task page Abhängigkeiten loses its last letter to a second line. On decision pages in narrower windows Proposed breaks into two lines, and the German Vorgeschlagen into three. The languages are new, so these are the first things readers of a translated page notice.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Abhängigkeiten stays on one line in task Properties, on the full page and in the side panel, and no other language breaks a word there
- [x] #2 The four standard decision statuses stay on one line in every language in windows from 360px wide
- [x] #3 Long custom statuses still wrap inside the Properties card, and decision pages in wide windows look the same as before
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
- [x] #4 Compare before and after in a browser in German and English at wide and narrow widths
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Measure every property label and standard status in all nine languages against the space each layout leaves.
2. Widen the shared label column of task Properties so the longest single word fits, and widen the smallest task sidebar by the same 8px so values keep their space.
3. Keep the record page sidebar at its full 280px whenever it sits beside the text, instead of letting it shrink below 220px.
4. Rebuild and compare both pages across languages and widths, then run types, lint and the web tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Abhängigkeiten needs 92.5px and had 88px. Proposed needs 53.5px and Vorgeschlagen 84px, but the shrinking sidebar left them about 44px. With only the label column widened, the Spanish and Portuguese dependency placeholders wrapped onto a second line, so the smallest task sidebar grew from 260px to 268px. At 320px Vorgeschlagen still breaks, about 1px short, as it did in 2.0.5.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Property labels and decision statuses no longer break in the middle of a word. The task label column is 8px wider, and the smallest task sidebar grew by the same amount. Document and decision pages keep their 280px sidebar in narrower windows, which takes up to about 70px from the text there. Compared 2.0.5 with the fix in a browser. On the final build, 864 combinations of page, language and width, including the side panel and all four statuses, leave one break: Vorgeschlagen at 320px. At 1440px the decision page has the same layout as before. A long custom status still wraps at spaces, and edit mode is correct. Types, lint and 153 web tests pass.
<!-- SECTION:FINAL_SUMMARY:END -->
