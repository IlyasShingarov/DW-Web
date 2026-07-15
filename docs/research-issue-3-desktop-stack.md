# Технологический фундамент Desktop-клиента

Дата проверки: 2026-07-15. Вопрос issue: какой актуальный поддерживаемый стек закрывает браузерный SPA, UI-примитивы, docking/floating workspace, виртуализированный длинный чат, локальное хранение, тестирование и будущие адаптеры — и какие ограничения нужно принять до проектирования интерфейса.

## Вывод

Рекомендуемый фундамент:

| Зона | Решение | Почему |
| --- | --- | --- |
| Приложение | TypeScript + React 19.2 + Vite | React 19.2 стабилен; Vite даёт быстрый client-only dev/build pipeline и production target для современных браузеров. [React 19.2](https://react.dev/blog/2025/10/01/react-19-2), [Vite browser support](https://vite.dev/guide/#browser-support) |
| UI-примитивы | `react-aria-components` + собственный CSS/design tokens | Unstyled-компоненты с поведением, keyboard/focus и ARIA-паттернами; внешний вид остаётся под контролем продукта. [React Aria getting started](https://react-aria.adobe.com/getting-started), [официальный репозиторий и Apache-2.0](https://github.com/adobe/react-spectrum) |
| Рабочее пространство | `dockview-react` | Готовые tabs/groups/split views, drag-and-drop, floating groups, popout windows и сериализация layout; MIT. [Официальный репозиторий Dockview](https://github.com/mathuo/dockview) |
| Состояние | Zustand только для UI/session orchestration; TanStack Query для асинхронных портов | Zustand даёт vanilla store и селекторы без provider; Query разделяет server/runtime state, cache и mutations. [Zustand](https://github.com/pmndrs/zustand), [TanStack Query queries](https://tanstack.com/query/latest/docs/framework/react/guides/queries) |
| Длинная история/чат | `@tanstack/react-virtual` | Headless virtualization с variable/dynamic measurement, overscan и scroll-to-index; разметка и accessibility-контракт остаются у приложения. [TanStack Virtual](https://tanstack.com/virtual/latest/docs/framework/react/react-virtual), [headless design](https://tanstack.com/virtual/v3/docs/introduction) |
| Локальное хранение | Dexie + IndexedDB; версия схемы и миграции в коде | IndexedDB рассчитан на большие структурированные данные; Dexie упрощает schema/version/transaction API. [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API), [Dexie API](https://old.dexie.org/docs/API-Reference) |
| Component/integration tests | Vitest + React Testing Library + `@testing-library/user-event` | Быстрые тесты в Vite ecosystem, queries по accessibility tree и пользовательские взаимодействия вместо implementation details. [Vitest](https://github.com/vitest-dev/vitest), [Vitest Browser Mode](https://vitest.dev/guide/browser/), [React Testing Library](https://testing-library.com/docs/react-testing-library/intro/), [Testing Library queries](https://testing-library.com/docs/queries/about/) |
| Browser/E2E tests | Playwright: Chromium, Firefox, WebKit; branded Chrome/Edge smoke runs | Одна API для трёх движков, с отдельной возможностью запускать установленный Chrome/Edge. [Playwright browsers](https://playwright.dev/docs/browsers), [Playwright repository/license](https://github.com/microsoft/playwright) |

Это client-only SPA: SSR/SSG не нужны для игрового рабочего пространства. React поддерживает SSR/RSC, но это не причина добавлять framework с серверным рендерингом: он усложнил бы границы вокруг IndexedDB, `window`, Dockview и mock runtime, не закрывая требований issue. Если позже понадобится публичная индексируемая оболочка, её можно вынести в отдельный route/app без изменения frontend-owned ports.

## Как разложить ответственность

Frontend должен владеть портами, а не импортировать runtime напрямую. Минимальный контур:

```text
UI components
  -> application hooks / Zustand UI state
  -> frontend-owned ports (CampaignRuntime, HistoryStore, WorkspaceStore)
  -> mock adapter now | network/runtime adapter later
```

`Dockview` является механизмом представления layout, но не доменной моделью рабочего пространства. Сохранять нужно версионируемый DTO пресета раскладки (например, preset id, panel ids, group/split/floating metadata), проверять его при загрузке и иметь fallback на два канонических пресета. Не считать сериализованный объект Dockview публичным форматом: его можно мигрировать только через собственный адаптер.

Историю следует хранить как нормализованные игровые события/записи, а не как HTML или готовые React-узлы. Виртуализатор получает count, стабильные item keys и измерение высоты; renderer отвечает за группировку, markdown/текст, anchors, focus и scroll-to-latest. Для reverse feed нужны отдельные правила сохранения scroll anchor при добавлении старых записей и явное различение “пользователь читает историю” и “следуем за новыми событиями”.

## Ограничения, которые принять до дизайна

### Браузеры и размеры

Vite в production ориентируется на Baseline Widely Available, а development предполагает современный браузер; целевые текущие Chrome, Edge, Firefox и Safari укладываются в этот класс, но конкретный минимальный baseline всё равно нужно зафиксировать в browserslist/CI. [Vite production targets](https://vite.dev/guide/build.html#browser-compatibility)

Docking, floating и popout должны рассматриваться как browser behavior, а не как нативные desktop windows. Popout зависит от `window.open`, пользовательского жеста, popup policy и жизненного цикла отдельного window; Safari и разные профильные настройки могут вести себя иначе. Первым классом должны быть in-page floating groups, а popout — progressive enhancement с возвратом панели в основное рабочее пространство.

CSS Grid/Flexbox подходят для контейнеров: CSS Grid имеет Baseline Widely available и работает в основных браузерах много лет. [CSS Grid compatibility](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/grid) Это не отменяет smoke-тесты resize/overflow именно на Safari/WebKit.

### Доступность

WCAG 2.2 — рекомендация W3C; целевой AA означает acceptance criteria продукта, а не свойство выбранного пакета. [WCAG 2.2 Recommendation](https://www.w3.org/TR/WCAG22/)

React Aria снижает риск для buttons, dialogs, menus, listboxes, focus rings и keyboard interaction, но не делает доступным произвольный Dockview workspace. Нужно заранее спроектировать:

- логический tab order, landmarks и keyboard-команды для выбора/перемещения/закрытия панели;
- доступное имя и состояние каждого panel tab, split handle, floating panel и обязательного решения;
- escape/focus return при закрытии overlay и понятный non-drag keyboard path;
- контраст, zoom/reflow и минимальные hit targets на 1280x720;
- тесты клавиатурой, screen reader smoke и axe-проверки как дополнение, не как доказательство AA.

Виртуализация физически не монтирует большую часть списка: screen reader не может пройти по невмонтированным строкам. Поэтому история должна иметь семантическую навигацию, стабильные accessible names и альтернативу для поиска/перехода к событию; нельзя полагаться только на `aria-setsize` как на замену реально доступному контенту.

### Virtualization

TanStack Virtual headless — хороший fit для чата, потому что он не навязывает DOM/CSS и поддерживает measured dynamic rows. Цена — приложение само решает measurement, overscan, scroll anchoring, сохранение позиции при prepend, sticky date separators, selection и взаимодействие с focus. В React 19 документация отдельно указывает возможное предупреждение `flushSync`; для React 19 следует явно проверить `useFlushSync: false` в реальном скролле и browser tests. [TanStack React adapter and `useFlushSync`](https://tanstack.com/virtual/latest/docs/framework/react/react-virtual)

### Persistence и сериализация

IndexedDB асинхронен и versioned, поэтому все repository methods должны быть async и ошибки должны быть частью контракта. Dexie упрощает транзакции, но правила IndexedDB остаются: transaction может автокоммититься, если код уступил текущую task; нельзя бездумно держать транзакцию открытой через произвольные async API. [Dexie transaction limitation](https://old.dexie.org/docs/API-Reference)

Браузерное хранилище по умолчанию best-effort: quota, storage pressure и Safari proactive eviction возможны; `navigator.storage.persist()` не гарантирует разрешение. Нужны quota/error UI, экспорт/импорт кампании и восстановление после schema migration. [Storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), [StorageManager persistence](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist)

`localStorage` оставить только для маленьких настроек/feature flags: он синхронен и ограничен строковыми значениями; чат и события туда не помещать. Ключи TanStack Query должны быть JSON-serializable, но cache — не долговременная база истины; IndexedDB repository остаётся source of truth для локальной истории. [TanStack Query keys](https://tanstack.com/query/latest/docs/framework/react/guides/query-keys)

### Тестирование

Vitest Browser Mode полезен для DOM/layout-sensitive тестов, но его встроенная browser support matrix не должна подменять требуемую E2E-проверку: документация указывает provider-specific наборы (Playwright: Chromium/WebKit/Firefox; WebdriverIO: Chrome/Edge/Firefox/Safari). [Vitest Browser Mode](https://vitest.dev/guide/browser/)

Распределение:

1. Vitest: pure domain/ports, reducers, workspace DTO migrations, persistence repository с IndexedDB fake/test DB.
2. Testing Library: доступные роли, focus/keyboard, panel states, chat loading/scroll semantics; `getByRole` — основной query, test id — escape hatch.
3. Browser Mode/Playwright component or integration: real layout measurements, Dockview resize/floating, virtualized dynamic rows.
4. Playwright E2E: два layout presets, reload/restore, quota/error fallback, keyboard-only critical paths, 1280x720 и 2560x1440 на Chromium/Firefox/WebKit. Отдельно smoke installed Chrome и Edge.

Snapshots Dockview layout и большие DOM snapshots не должны быть главным доказательством: они хрупки и не проверяют пользовательский keyboard/accessibility contract.

## Альтернативы и причины выбора

- `@radix-ui/react-*` — viable MIT альтернатива для accessible unstyled primitives. [Radix repository/license](https://github.com/radix-ui/primitives) React Aria предпочтительнее здесь из-за более широкого набора interaction/focus/i18n patterns и единого package surface; Radix остаётся разумным вариантом, если команда уже стандартизирована на нём.
- Самописный CSS Grid + pointer drag — не выбирать для первого фундамента: легко сделать два пресета, но дорого и рискованно воспроизвести docking graph, floating, keyboard path и сериализацию. Dockview уже заявляет именно эти механизмы и MIT license. [Dockview features](https://github.com/mathuo/dockview#features)
- Самописный virtual list — не выбирать: чат с variable height, prepend и anchor correction — отдельный performance subsystem. TanStack Virtual оставляет продукту DOM и styling, но предоставляет базовую scroll math/measurement.
- `localStorage`/только Zustand persist — не выбирать для истории: это JSON string storage и не IndexedDB-sized/queryable persistence. Zustand можно оставить для ephemeral UI; Dexie — для данных кампании/сессии.

## Лицензии и maintenance risk

Основные выбранные библиотеки имеют permissive лицензии: Dockview MIT, React Spectrum/React Aria Apache-2.0, Vitest MIT, Playwright Apache-2.0; для каждого релиза всё равно сохранять lockfile и NOTICE/license inventory. [Dockview license](https://github.com/mathuo/dockview#license), [React Spectrum license](https://github.com/adobe/react-spectrum#license), [Vitest license](https://github.com/vitest-dev/vitest#license), [Playwright license](https://github.com/microsoft/playwright#license)

Главный риск — не лицензия, а coupling к Dockview internal layout schema и недостаток гарантии, что composite desktop workspace доступен “из коробки”. Поэтому спрятать Dockview за `WorkspaceLayoutPort`, зафиксировать собственный DTO/migrations и покрыть keyboard/resize/persistence контракт browser tests. Второй риск — browser-engine drift: Playwright WebKit — upstream WebKit, а не branded Safari; финальный Safari smoke на macOS нужен перед релизом. [Playwright WebKit limitation](https://playwright.dev/docs/browsers#webkit)

## Решение для проектирования

Можно проектировать интерфейс на этом фундаменте при следующих обязательных правилах: два layout preset являются доменными fixtures; panel ids и события стабильны; runtime доступен только через frontend-owned ports; layout и история имеют отдельные versioned repositories; virtualized chat не является единственным способом навигации по истории; каждая draggable операция имеет keyboard equivalent; in-page floating работает без popup permission; browser matrix и WCAG 2.2 AA checks входят в definition of done.
