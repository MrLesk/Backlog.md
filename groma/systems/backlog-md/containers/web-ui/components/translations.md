---
type: C4 Component
title: Translations
status: stable
groma:
  id: translations
  parent: web-ui
  code:
    - scanner: typescript
      file: src/web/i18n/index.ts
    - scanner: typescript
      file: src/web/i18n/locales/de.ts
      symbol: de
    - scanner: typescript
      file: src/web/i18n/locales/en.ts
    - scanner: typescript
      file: src/web/i18n/locales/es.ts
      symbol: es
    - scanner: typescript
      file: src/web/i18n/locales/fr.ts
      symbol: fr
    - scanner: typescript
      file: src/web/i18n/locales/it.ts
      symbol: it
    - scanner: typescript
      file: src/web/i18n/locales/ja.ts
      symbol: ja
    - scanner: typescript
      file: src/web/i18n/locales/ko.ts
      symbol: ko
    - scanner: typescript
      file: src/web/i18n/locales/pt-BR.ts
      symbol: ptBR
    - scanner: typescript
      file: src/web/i18n/locales/zh-CN.ts
      symbol: zhCN
    - scanner: react
      file: src/web/contexts/I18nContext.tsx
    - scanner: typescript
      file: src/web/contexts/I18nContext.tsx
    - scanner: react
      file: src/web/components/LanguageSwitcher.tsx
    - scanner: typescript
      file: src/web/components/LanguageSwitcher.tsx
      symbol: LanguageSwitcher
description: Interface text in nine languages
---

Pages ask for their text by key. The language follows the browser's settings until a person picks one in the sidebar, in Settings or on the setup screen, and that choice is kept in the browser. English is used when the browser asks for a language the app does not have. Text written by people, such as task titles, is not translated.
