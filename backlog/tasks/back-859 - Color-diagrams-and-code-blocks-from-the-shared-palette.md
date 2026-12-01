---
id: BACK-859
title: Color diagrams and code blocks from the shared palette
status: Done
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:38Z'
updated_date: '2026-12-01T23:51:44Z'
labels:
  - web
dependencies:
  - BACK-831
references:
  - src/web/utils/mermaid.ts
  - src/web/components/MermaidMarkdown.tsx
  - src/web/lib/code-tokens.ts
  - src/web/styles/source.css
  - src/test/mermaid.test.ts
modified_files:
  - src/web/utils/mermaid.ts
  - src/web/styles/source.css
  - src/test/mermaid.test.ts
type: enhancement
ordinal: 452000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Mermaid diagrams render with the stock themes of the Mermaid library: lavender boxes in light, gray in dark. Neither belongs to the palette of the product, so a diagram in a document looks pasted in from another tool. Code blocks in rendered Markdown have the same problem in a smaller way: they color keywords and strings with a different set of colors than the file viewer, so the same lines look different in a document and in the viewer.

The stylesheet already defines the palette and the syntax colors of the file viewer as tokens. Diagrams and Markdown code should read those tokens.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Diagrams in tasks, documents and decisions draw their boxes, lines, labels and backgrounds in colors from the shared tokens, in light and in dark
- [x] #2 Switching the theme recolors the diagrams on the page without a reload
- [x] #3 Code blocks in rendered Markdown color keywords, strings, numbers and comments with the same syntax tokens the file viewer uses, in light and in dark
- [x] #4 Text inside diagrams and code blocks keeps a contrast of at least 4.5 to 1 against its background in both themes
- [x] #5 The colors have one source, the token block of the stylesheet; the diagram code reads them from there and repeats no color value
- [x] #6 Flowchart and sequence diagrams are checked in both themes, and a diagram kind that keeps colors of its own is named in the task notes
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Diagrams: src/web/utils/mermaid.ts, which initializes Mermaid. MermaidMarkdown.tsx stays as it is.
   - Keep Mermaid's stock theme for the mode underneath (`default` in light, `dark` in dark) and pass `themeVariables` that override the roles flowcharts and sequence diagrams draw. Mermaid 12.3.0 applies `themeVariables` over every theme (`calculate(overrides)` in each theme class), not only over `base`.
   - Why not `base`: it derives the colors of every other kind from the box color. With a token as the box color, pie slices, git branches and mindmap sections turn near-white in light and near-black in dark, and its light-only constants put gantt done tasks and alternate sections at 1.2:1 in dark. With the stock themes those kinds keep today's colors.
   - A comment at the initialization says why the stock theme stays underneath and that this relies on Mermaid applying `themeVariables` on top of a stock theme, checked for 12.3.0, so whoever upgrades Mermaid knows where to look if diagrams turn lavender again.
   - One table in mermaid.ts lists, per token, the Mermaid variables drawn with it. At (re)initialization the values are read from getComputedStyle(document.documentElement), so TypeScript holds no color value. Mermaid's top-level `fontFamily` takes `--font-sans`; the top-level setting also reaches the sequence renderer's inline fonts.
   - Mapping:
     - surface: background, clusterBkg, edgeLabelBackground, noteBkgColor
     - surface-2: mainBkg, actorBkg, activationBkgColor, labelBoxBkgColor
     - line: clusterBorder, noteBorderColor, actorLineColor
     - ink-3: nodeBorder, actorBorder, activationBorderColor, labelBoxBorderColor, lineColor, arrowheadColor, signalColor
     - ink: textColor, nodeTextColor, titleColor, actorTextColor, signalTextColor, loopTextColor, noteTextColor
     - on-ink: sequenceNumberColor
   - labelTextColor (the word "loop" or "alt" on a frame) stays at Mermaid's value: in light, Mermaid's default theme also derives the labels of mindmap, timeline and kanban sections from it, and setting it would make two of those harder to read.
   - In words: boxes (flowchart nodes, participants, activation bars, loop and alt labels) are surface-2 with an ink-3 outline. Subgraphs and notes are surface with a hairline, and lifelines are hairlines. Loop and alt frames, edges, messages and arrowheads are ink-3. All text is ink, and edge labels sit on surface.
   - Theme switch: kept as it works today. ThemeProvider writes `dark` on <html> in an effect. MermaidMarkdown is keyed by the theme, so it remounts and draws in a requestAnimationFrame that runs after that effect. initializeMermaid initializes again when the theme differs and now reads the tokens at that moment.

2. Markdown code: src/web/styles/source.css.
   - New rules in @layer utilities, with !important like the overrides beside them, because the library's token rules are unlayered and reach a specificity of 0,5,0.
   - Every `.wmde-markdown .token` inherits the text color (ink) and weight, so no token is bold.
   - keyword, boolean, rule (the CSS at-keyword) and key (YAML and TOML field names; the file viewer colors YAML fields as keywords) take syntax-keyword.
   - string, char and attr-value take syntax-string. number takes syntax-number.
   - comment, prolog, doctype and cdata take ink-3 in italic, the file viewer's comment style.
   - A diff's inserted lines take syntax-string and its deleted lines take blocked, without the library's line backgrounds.
   - Every other kind Prism emits keeps ink: function, class-name, property, tag, selector, operator, punctuation, builtin, variable, constant, regex, url, atrule, entity, color, important, coord and the rest.
   - Old dark block: remove string, keyword and variable (only rendered Markdown read them) and markup-heading, markup-italic, markup-list and markup-code-bg (no stylesheet reads them). Keep comment, constant, entity and markup-bold, which the editor's own text area reads (the editor's colors are out of scope), and retitle their comment.
   - The new rules sit beside the .task-markdown overrides, so their comment, which still says documents and decisions keep the library's colors, is corrected: their pages use .task-markdown too.

3. Test: extend the existing theme-switch test in src/test/mermaid.test.ts. Load the token blocks of source.css into the JSDOM page, draw in light, add `dark` to <html> and draw again. Assert that every color handed to Mermaid is a token value of the theme on the page. A second test hands those colors to the real Mermaid core and asserts that its resolved config keeps every one, in both themes; it fails when a token uses a notation Mermaid cannot parse (oklch(), color-mix()) or when a Mermaid upgrade stops applying themeVariables over a stock theme. The token comment of source.css asks for hex, rgb() or hsl(). No CSS test; the rendered result is checked in a browser.

4. Checks: bun run check:types, bun run check ., the focused test, then bun run test; codehygiene on the changed lines; modified files recorded as they change. The contrast numbers and the kinds that keep their own colors go into the notes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Diagram mapping (src/web/utils/mermaid.ts, token: Mermaid theme variables):

| Token | Variables |
| --- | --- |
| surface | background, clusterBkg, edgeLabelBackground, noteBkgColor |
| surface-2 | mainBkg, actorBkg, activationBkgColor, labelBoxBkgColor |
| line | clusterBorder, noteBorderColor, actorLineColor |
| ink-3 | nodeBorder, actorBorder, activationBorderColor, labelBoxBorderColor, lineColor, arrowheadColor, signalColor |
| ink | textColor, nodeTextColor, titleColor, actorTextColor, signalTextColor, loopTextColor, noteTextColor |
| on-ink | sequenceNumberColor |

Loop and alt frames (labelBoxBorderColor) moved from line to ink-3 in review: as hairlines (1.36:1 light, 1.46:1 dark) they nearly disappeared in dark, and a reader has to see where a loop or a branch ends. Lifelines stay hairlines.

Why Mermaid's stock themes stay underneath instead of `base`, measured with Mermaid 12.3.0's own theme code (getThemeVariables) and the token values:
- `base` derives every other kind's colors from the box color. With surface-2 as the box color, pie slices come out 1.14:1 against the page in light, mindmap and timeline sections reach 0% lightness in dark, and git branches turn muted gray.
- `base` keeps light-only constants: in dark, gantt done tasks reach 1.26:1 and alternate sections 1.19:1 (light text on lightgrey and white).
- With the stock theme underneath, pie, gantt, git graph and section colors stay as they were. Mermaid 12.3.0 applies `themeVariables` on top of each stock theme in the theme's calculate(); the real-Mermaid test in src/test/mermaid.test.ts fails if an upgrade stops doing that.
- In dark, the overrides also reach other kinds through Mermaid's dark theme: gantt alternate sections, state boxes and the xychart, packet and wardley backgrounds follow the navy page, and pie, venn and cynefin text becomes ink. Gantt task text keeps 4.84:1 (4.99:1 before).

The one variable deliberately left at Mermaid's value: labelTextColor, the word "loop", "alt" or "opt" on a sequence frame. In light, Mermaid derives it from actorTextColor, so it is ink anyway (11.90:1 on surface-2). In dark it is Mermaid's lightgrey #D3D3D3 (10.56:1 on surface-2; ink would be 13.33:1). Setting it would make Mermaid's light theme recompute the labels of mindmap, timeline and kanban sections, and two of those would go from white to a light peach: 3.06 to 2.07:1 and 2.57 to 1.75:1 on lavender.

Token notation: Mermaid parses the surface and surface-2 values to derive other colors (in its dark theme) and rejects oklch() and color-mix(), so a token written that way left every dark diagram as code. The token comment of source.css asks for hex, rgb() or hsl(), and the real-Mermaid test fails on such a value (checked with the dark surface-2 written as oklch).

Contrast (WCAG 2), from the token values:

| Pair | Light | Dark |
| --- | --- | --- |
| Diagram text in boxes: ink on surface-2 | 11.90 | 13.33 |
| Diagram text on the page, edge labels, notes, subgraph titles: ink on surface | 13.51 | 14.84 |
| Number of an autonumbered message: on-ink on ink-3 | 5.77 | 6.40 |
| Code text: ink on surface-2 | 11.90 | 13.33 |
| Keyword: syntax-keyword on surface-2 | 4.71 | 8.13 |
| String and added diff line: syntax-string on surface-2 | 4.65 | 10.29 |
| Number: syntax-number on surface-2 | 4.65 | 8.17 |
| Comment: ink-3 on surface-2 | 5.08 | 5.36 |
| Removed diff line: blocked on surface-2 | 5.76 | 6.62 |
| Prism namespace (ink at 70% opacity) on surface-2 | 4.94 | 7.22 |
| Not text, edges, messages, box outlines, loop and alt frames: ink-3 on surface | 5.77 | 5.97 |
| Not text, outlines of subgraphs and notes, lifelines: line on surface | 1.36 | 1.46 |

A diagram in a question's answer sits on surface-2; the ink on surface-2 values apply there.

Diagram kinds that keep colors of their own (Mermaid's stock theme for the mode):
- Pie slices, gantt bars and sections, git graph branches, the section colors of mindmap, timeline, kanban and journey, quadrant chart fills, xychart plot colors, sankey nodes, C4 elements, requirement boxes, venn sets.
- Class, state and ER diagrams share the box, line and text variables, so they take part of the tokens and keep the rest of Mermaid's colors: state boxes stay lavender in light, state transitions stay Mermaid's gray, ER attribute rows are Mermaid's.
- Sequence box and rect blocks keep the author's color, and a rect block keeps Mermaid's drop shadow.
- Colors an author sets with classDef, style or linkStyle, and Mermaid's drawing of a syntax error.

Code blocks: the colors per kind match the file viewer, and no token is bold (Prism marks YAML true, false and null as important, which the library drew bold). The two highlighters do not classify everything alike: JSON keys are green in the viewer (it colors every quoted text as a string) and ink in Markdown (Prism marks them as properties); in a template string, Prism leaves the code inside ${...} in ink, while the viewer colors the whole string; Prism also colors parts of a regular expression through its own aliases, such as quantifiers as numbers; YAML null stays ink.

Verification:
- Browser check by the coordinator: code token colors equal the file viewer's in both themes, switching the theme recolors the diagrams of an open document, and the pie chart is unchanged by the change.
- Independent cold review: nothing blocking; it recomputed the contrast table and rendered the whole flowchart from the build, with fills, strokes and text equal to the tokens in both themes.
- Tests: src/test/mermaid.test.ts and src/test/mermaid-markdown.test.tsx pass (28 tests). The theme-switch test fails on the previous mermaid.ts, and the real-Mermaid test fails when the dark surface-2 is written as oklch.
- bun run check:types and bun run check . pass. The full suite, run before the branch moved onto BACK-856 to BACK-858, failed the same 24 tests with and without this change (scripts/update-nix.test.cjs needs a patched Node; the other files pass on their own).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Mermaid diagrams and code blocks in rendered Markdown now take their colors from the shared tokens of src/web/styles/source.css, in light and dark.

- Diagrams: src/web/utils/mermaid.ts reads the tokens from the root's computed style each time Mermaid initializes and hands them to Mermaid as themeVariables over its stock theme for the mode. Flowcharts and sequence diagrams draw in the palette and the app's typeface, other kinds such as pie, gantt and git graph keep legible colors of their own, and switching the theme redraws diagrams in the new colors.
- Code: rendered Markdown code uses the file viewer's syntax tokens for keywords, strings and numbers, ink-3 italic for comments, syntax-string and blocked for a diff's added and removed lines, and no bold. The values of the old dark override block that only rendered code read are removed.
- Verified by the coordinator's browser check (code colors equal the file viewer's in both themes, the theme switch recolors diagrams, the pie chart is unchanged) and by an independent review that rendered the flowchart from the build with fills, strokes and text equal to the tokens. Tests prove that every diagram color comes from source.css and that the real Mermaid keeps them in both themes; they fail on a token Mermaid cannot parse, such as oklch(), and if a Mermaid upgrade stops applying themeVariables over a stock theme. Type check, Biome and the focused tests pass.
- Left as they were: labelTextColor keeps Mermaid's value (reason in the notes); the rest of the old "Custom Blue-Dark Theme for MDEditor" block and the copy button's hover color are a noted follow-up.
<!-- SECTION:FINAL_SUMMARY:END -->
