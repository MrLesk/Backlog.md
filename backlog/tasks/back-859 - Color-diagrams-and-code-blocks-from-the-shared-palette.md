---
id: BACK-859
title: Color diagrams and code blocks from the shared palette
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-01T21:42:38Z'
updated_date: '2026-12-01T22:49:18Z'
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
- [ ] #1 Diagrams in tasks, documents and decisions draw their boxes, lines, labels and backgrounds in colors from the shared tokens, in light and in dark
- [ ] #2 Switching the theme recolors the diagrams on the page without a reload
- [ ] #3 Code blocks in rendered Markdown color keywords, strings, numbers and comments with the same syntax tokens the file viewer uses, in light and in dark
- [ ] #4 Text inside diagrams and code blocks keeps a contrast of at least 4.5 to 1 against its background in both themes
- [ ] #5 The colors have one source, the token block of the stylesheet; the diagram code reads them from there and repeats no color value
- [ ] #6 Flowchart and sequence diagrams are checked in both themes, and a diagram kind that keeps colors of its own is named in the task notes
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 bun run check:types passes when TypeScript touched
- [ ] #2 bun run check . passes when formatting/linting touched
- [ ] #3 bun test (or scoped test) passes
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
     - line: clusterBorder, noteBorderColor, labelBoxBorderColor, actorLineColor
     - ink-3: nodeBorder, actorBorder, activationBorderColor, lineColor, arrowheadColor, signalColor
     - ink: textColor, nodeTextColor, titleColor, actorTextColor, signalTextColor, loopTextColor, noteTextColor
     - on-ink: sequenceNumberColor
   - labelTextColor (the word "loop" or "alt" on a frame) stays at Mermaid's value: in light, Mermaid's default theme also derives the labels of mindmap, timeline and kanban sections from it, and setting it would make two of those harder to read.
   - In words: boxes (flowchart nodes, participants, activation bars, loop and alt labels) are surface-2 with an ink-3 outline. Subgraphs and notes are surface with a hairline. Lifelines and loop and alt frames are hairlines. Edges, messages and arrowheads are ink-3. All text is ink, and edge labels sit on surface.
   - Theme switch: kept as it works today. ThemeProvider writes `dark` on <html> in an effect. MermaidMarkdown is keyed by the theme, so it remounts and draws in a requestAnimationFrame that runs after that effect. initializeMermaid initializes again when the theme differs and now reads the tokens at that moment.

2. Markdown code: src/web/styles/source.css.
   - New rules in @layer utilities, with !important like the overrides beside them, because the library's token rules are unlayered and reach a specificity of 0,5,0.
   - Every `.wmde-markdown .token` inherits the text color (ink).
   - keyword, boolean, rule (the CSS at-keyword) and key (YAML and TOML field names; the file viewer colors YAML fields as keywords) take syntax-keyword.
   - string, char and attr-value take syntax-string. number takes syntax-number.
   - comment, prolog, doctype and cdata take ink-3 in italic, the file viewer's comment style.
   - A diff's inserted lines take syntax-string and its deleted lines take blocked, without the library's line backgrounds.
   - Every other kind Prism emits keeps ink: function, class-name, property, tag, selector, operator, punctuation, builtin, variable, constant, regex, url, atrule, entity, color, important, coord and the rest.
   - Old dark block: remove string, keyword and variable (only rendered Markdown read them) and markup-heading, markup-italic, markup-list and markup-code-bg (no stylesheet reads them). Keep comment, constant, entity and markup-bold, which the editor's own text area reads (the editor's colors are out of scope), and retitle their comment.
   - The new rules sit beside the .task-markdown overrides, so their comment, which still says documents and decisions keep the library's colors, is corrected: their pages use .task-markdown too.

3. Test: extend the existing theme-switch test in src/test/mermaid.test.ts. Load the token blocks of source.css into the JSDOM page, draw in light, add `dark` to <html> and draw again. Assert that every color handed to Mermaid is a token value of the theme on the page. No CSS test; the rendered result is checked in a browser.

4. Checks: bun run check:types, bun run check ., the focused test, then bun run test; codehygiene on the changed lines; modified files recorded as they change. The contrast numbers and the kinds that keep their own colors go into the notes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Why Mermaid's stock themes stay underneath instead of `base`, measured with Mermaid 12.3.0's own theme code (getThemeVariables) and the token values:
- `base` derives every other kind's colors from the box color. With surface-2 as the box color, pie slices come out 1.14:1 against the page in light, mindmap and timeline sections reach 0% lightness in dark, and git branches turn muted gray.
- `base` keeps light-only constants: in dark, gantt done tasks reach 1.26:1 and alternate sections 1.19:1 (light text on lightgrey and white).
- With the stock theme underneath, pie, gantt, git graph and section colors stay as they were. Mermaid 12.3.0 applies `themeVariables` on top of each stock theme in the theme's calculate(); every override was checked to land in both themes.
- In dark, the overrides also reach other kinds through Mermaid's dark theme: gantt alternate sections, state boxes and the xychart, packet and wardley backgrounds follow the navy page, and pie, venn and cynefin text becomes ink. Gantt task text keeps 4.84:1 (4.99:1 before).

The one variable deliberately left at Mermaid's value: labelTextColor, the word "loop", "alt" or "opt" on a sequence frame. In light, Mermaid derives it from actorTextColor, so it is ink anyway (11.90:1 on surface-2). In dark it is Mermaid's lightgrey #D3D3D3 (10.56:1 on surface-2; ink would be 13.33:1). Setting it would make Mermaid's light theme recompute the labels of mindmap, timeline and kanban sections, and two of those would go from white to a light peach: 3.06 to 2.07:1 and 2.57 to 1.75:1 on lavender.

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
| Not text, lines and box outlines: ink-3 on surface | 5.77 | 5.97 |
| Not text, hairlines: line on surface | 1.36 | 1.46 |

A diagram in a question's answer sits on surface-2; the ink on surface-2 values apply there.

Diagram kinds that keep colors of their own (Mermaid's stock theme for the mode):
- Pie slices, gantt bars and sections, git graph branches, the section colors of mindmap, timeline, kanban and journey, quadrant chart fills, xychart plot colors, sankey nodes, C4 elements, requirement boxes, venn sets.
- Class, state and ER diagrams share the box, line and text variables, so they take part of the tokens and keep the rest of Mermaid's colors: state boxes stay lavender in light, state transitions stay Mermaid's gray, ER attribute rows are Mermaid's.
- Sequence box and rect blocks keep the author's color, and a rect block keeps Mermaid's drop shadow.
- Colors an author sets with classDef, style or linkStyle, and Mermaid's drawing of a syntax error.

Code blocks: the colors per kind match the file viewer, but the two highlighters do not classify everything alike. JSON keys are green in the viewer (it colors every quoted text as a string) and ink in Markdown (Prism marks them as properties). In a template string, Prism leaves the code inside ${...} in ink, while the viewer colors the whole string. Prism also colors parts of a regular expression through its own aliases, such as quantifiers as numbers.

Not verified here: the rendered diagrams and code blocks in a browser.
<!-- SECTION:NOTES:END -->
