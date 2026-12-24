---
type: C4 Component
title: Charts
status: stable
groma:
  id: charts
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/charts/ActivityHeatmap.tsx
    - scanner: typescript
      file: src/web/components/charts/ActivityHeatmap.tsx
    - scanner: react
      file: src/web/components/charts/DonutChart.tsx
    - scanner: typescript
      file: src/web/components/charts/DonutChart.tsx
    - scanner: react
      file: src/web/components/charts/GaugeRing.tsx
    - scanner: typescript
      file: src/web/components/charts/GaugeRing.tsx
    - scanner: react
      file: src/web/components/charts/HistogramChart.tsx
    - scanner: typescript
      file: src/web/components/charts/HistogramChart.tsx
    - scanner: typescript
      file: src/web/components/charts/index.ts
    - scanner: typescript
      file: src/web/components/charts/scales.ts
    - scanner: react
      file: src/web/components/charts/Sparkline.tsx
    - scanner: typescript
      file: src/web/components/charts/Sparkline.tsx
    - scanner: react
      file: src/web/components/charts/StackedBar.tsx
    - scanner: typescript
      file: src/web/components/charts/StackedBar.tsx
    - scanner: react
      file: src/web/components/charts/StackedMatrixChart.tsx
    - scanner: typescript
      file: src/web/components/charts/StackedMatrixChart.tsx
    - scanner: typescript
      file: src/web/components/charts/treemap-layout.ts
    - scanner: react
      file: src/web/components/charts/TreemapChart.tsx
    - scanner: typescript
      file: src/web/components/charts/TreemapChart.tsx
    - scanner: react
      file: src/web/components/charts/TrendComboChart.tsx
    - scanner: typescript
      file: src/web/components/charts/TrendComboChart.tsx
  technology: SVG, CSS
description: Chart components for the Statistics page
---

Draws the heatmap, donut, gauge, histogram, sparkline, stacked bar, matrix, treemap and trend charts in the colours of the app. A chart gets its numbers, labels and click actions from the page and loads no data.
