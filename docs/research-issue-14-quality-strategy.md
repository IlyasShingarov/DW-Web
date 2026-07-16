# Стратегия качества Desktop-клиента

Дата исследования: 2026-07-16. Контекст:
[issue #14](https://github.com/IlyasShingarov/DW-Web/issues/14),
[технологический фундамент](./research-issue-3-desktop-stack.md),
[frontend-модель и порты](./research-issue-4-frontend-model-and-ports.md),
[mock runtime](./decision-issue-6-mock-runtime.md),
[игровая история](./decision-issue-10-game-history.md),
[сохранение UI](./decision-issue-13-ui-persistence.md),
[режим администратора](./decision-issue-17-admin-mode.md) и
[визуальная система](./design/visual-system.md).

## Вердикт

Production-ready для этого клиента означает не один большой E2E-набор и не процент
coverage, а семь независимых доказательств:

1. application-инварианты и миграции проверены быстрыми unit-тестами;
2. компоненты проверены через доступные имена, состояния и пользовательские действия;
3. геометрия Dockview, виртуализация, IndexedDB и focus проверены в настоящем браузере;
4. критические journeys проходят на одном и том же детерминированном mock runtime;
5. визуальные эталоны защищают выбранную систему «Пиксельная хроника»;
6. WCAG 2.2 AA подтверждается сочетанием axe, keyboard-тестов и ручной проверки;
7. размеры, отзывчивость, длинная история и восстановление укладываются в явные
   бюджеты.

Стек остаётся принятым в #3: Vitest, React Testing Library,
`@testing-library/user-event`, Vitest Browser Mode и Playwright. Для автоматических
accessibility-проверок добавляется `@axe-core/playwright`, для лабораторного
контроля загрузки — Lighthouse CI. Отдельный облачный visual-сервис, Cypress и
transport-mocking библиотека не нужны для первой production-версии: Playwright уже
умеет сравнивать screenshots, а продуктовые тесты должны управлять frontend-портами
через `ScenarioControl`, не перехватывать пока не выбранные HTTP/WebSocket вызовы.

## Уровни проверок

| Уровень | Среда и инструмент | Что является предметом проверки | Что сюда не переносить |
| --- | --- | --- | --- |
| Unit | Vitest в Node | reducers событий, state machines команд/realtime, capabilities, route canonicalization, layout constraints, scroll-anchor math, миграции DTO/records, privacy serializers, scenario compiler | DOM, пиксели, реальные IndexedDB/Dockview |
| Component semantics | Vitest + React Testing Library + `user-event` | роли и accessible names, default/pending/error/confirmed states, keyboard/focus, длинный русский текст, вызовы малого порта | CSS-геометрия и browser APIs |
| Browser component | Vitest Browser Mode с Playwright provider | измерение размеров, overflow, ResizeObserver, focus, React Aria, Dockview adapter, TanStack Virtual, настоящая IndexedDB | полный маршрут приложения |
| Integration/journey | Playwright + production build + mock runtime | маршрутизация, adapters/stores/repositories, reload/reconnect, два пресета, приватность player/admin, все критические journeys | внутренние backend endpoints |
| Adapter contract | один общий suite против mock и будущего real test harness | schema validation, capabilities, commands, события, snapshots, lookup/catch-up, typed problems | DOM и визуальный вид |
| Visual | Playwright `toHaveScreenshot` | компоненты и устойчивые композиции в фиксированной среде | доменные assertions и динамические timestamps |
| Accessibility | Testing Library, Playwright + axe, ручная проверка | WCAG 2.2 AA, focus, reading/navigation model, keyboard equivalent для drag | предположение, что ноль axe-ошибок означает conformance |
| Performance | bundle/LHCI gates + Playwright scale profiles + field telemetry | transfer size, Web Vitals, responsiveness, bounded DOM, anchor stability, restore/catch-up | один нестабильный общий Lighthouse score |

Vitest Browser Mode запускает тесты нативно в браузере и при Playwright provider
поддерживает Chromium, Firefox и WebKit; preview provider для CI не подходит, потому
что симулирует события. Это делает Browser Mode подходящим для компактных
layout-sensitive component suites, но не заменяет маршруты production build в
Playwright ([Vitest Browser Mode](https://vitest.dev/guide/browser/)).

Testing Library рекомендует `getByRole` с accessible name как основной query, а
`user-event` моделирует полное взаимодействие, включая focus и проверку доступности
элемента, вместо отправки одиночного DOM event. Поэтому `data-testid` допустим только
для невидимых harness-якорей, не для продуктовых controls
([приоритет queries](https://testing-library.com/docs/queries/about/),
[`user-event`](https://testing-library.com/docs/user-event/intro/)).

## Unit-контракт

### Обязательные таблицы решений

- `GameEventEnvelope`: монотонная `position`, дедупликация по `eventId`, gap,
  неизвестная версия и атомарная замена snapshot.
- `CommandState`: `draft → submitting → accepted → confirmed | rejected` и
  `outcome-unknown → lookup/catch-up`; повтор сохраняет исходный `commandId`.
- Realtime: `offline/connecting/live/catching-up/degraded/reconnecting/fatal`,
  причём `live` недоступен до закрытия gap.
- Capabilities и route guards для гостя, игрока, владельца кампании и исчезнувшего
  права на режим администратора.
- Обязательное решение: блокируется только игровое действие ответственного игрока,
  сообщение вне игры остаётся доступным, чужой ответ отклоняется.
- `WorkspaceLayout`: оба `presetId`, min/max истории, tabs/groups/floating,
  constrained projection и возврат к исходной топологии после resize.
- `ReadingState`: anchor по `eventId + offset`, prepend, dynamic measurement,
  отсутствующее событие и цепочка fallback.
- Миграции `databaseSchemaVersion`, `recordVersion`, `workspaceLayoutVersion` и
  `presetVersion`: каждый поддержанный старый fixture, последовательный upgrade,
  повторное идемпотентное открытие и category-specific recovery.
- Scope/privacy: ключи cache/repository разделены по campaign/session/player/mode;
  сериализованный player snapshot никогда не содержит admin-only types, reason или
  payload.
- Scenario compiler: ссылки, уникальные id, позиции, schema version, barriers,
  fault rules, виртуальные часы и одинаковый logical trace для одинакового seed.

Coverage собирается через Vitest V8 provider; Vitest поддерживает отдельные
thresholds для lines/functions/branches/statements
([Vitest coverage](https://vitest.dev/guide/coverage.html),
[coverage thresholds](https://vitest.dev/guide/cli#coverage-thresholds-lines)).
Начальный guardrail: не менее `80%` lines и `80%` branches для production-кода,
не менее `95%` branches для event/command/realtime reducers, migrations и privacy
serializers. Важнее процентов — каждая строка перечисленных таблиц решений имеет
именованный тест; повышение coverage не разрешает удалить такой тест.

## Component- и browser-контракт

Каждый переиспользуемый control проверяется как минимум в применимых состояниях
`default`, `hover`, `active`, `focus-visible`, `disabled`, `pending`, `success` и
`error`. Для поля намерения дополнительно проверяются режимы «Действие», «Речь» и
«Вне игры», accepted/confirmed/rejected/outcome-unknown и сохранение черновика.

Browser-component suite покрывает реальные механизмы, которые DOM emulator не
может доказать:

- Dockview: открыть/сфокусировать/скрыть/вернуть панель, tabs, resize, split,
  in-page floating, reset и restore через frontend-owned envelope;
- доступный splitter и tablist: arrow/Home/End/Enter, имя и текущее значение;
- история: строки разной высоты, prepend, streaming block, scene anchors,
  follow-latest, уход пользователя вверх и восстановление focus/anchor;
- overlays и обязательное решение: focus trap, Escape, focus return и отсутствие
  перекрытия floating-панелью;
- IndexedDB: reload, quota/migration error, quarantined draft, сброс только layout
  и сохранение ledger неизвестной команды;
- `prefers-reduced-motion`, 200% zoom, `1280×720`, `2560×1440`, временная узкая
  проекция и возврат без перезаписи раскладки.

Tabs и focus проверяются против keyboard-модели WAI-ARIA APG; для resize handles
используется keyboard-модель focusable `separator` с `aria-valuenow/min/max`.
При этом APG прямо отмечает, что Window Splitter pattern ещё не завершил review,
поэтому фактическая проверка screen reader обязательна
([Tabs Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/),
[Window Splitter Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/)).

## Integration journeys и mock-сценарии

Сценарий — версионированный `scenarioId + schemaVersion`, фиксированные identity,
seed и виртуальное время. Playwright управляет сбоями только через test-only
`ScenarioControl`. Product UI видит тот же `FrontendRuntime`, что и будущий real
adapter. Каждый тест сохраняет сокращённый diagnostic trace, а при падении — полный
trace без утечки приватной причины в player-facing artifact.

### Release journeys

1. Новый владелец: главная → mock-вход → создание кампании → персонаж → лобби →
   готовность → подтверждённый `SessionStarted` → рабочее пространство.
2. Новый игрок: preview приглашения → вход с `returnTo` → повторная проверка →
   явное присоединение → персонаж → лобби → сессия.
3. Вернувшийся игрок: свежий snapshot канонизирует маршрут, восстанавливаются
   черновик, preset/layout и reading anchor.
4. Сессия: длинная история, Spotlight, действие и речь, ход/бросок, смена сцены,
   NarrationProgress и подтверждённое игровое событие.
5. Обязательное решение: ответственный и другой игрок, ответ, accepted/confirmed,
   сообщение вне игры во время блокировки и административная отмена.
6. Завершение сессии: review → подтверждение → центр кампании; неподтверждённое
   завершение не меняет фазу.
7. Режим администратора: вход владельца, draft → review → коррекция → приватный
   журнал → встречная коррекция → возврат с player-layout/focus/draft.
8. Reload/reconnect recovery: checkpoint, missed batch, lookup pending command,
   дедупликация и возврат в `live` только после catch-up.

### Обязательные variants/faults

- invitation: invalid, revoked, expired, full и unavailable;
- identity: guest, new/returning player, owner-player, incomplete character,
  expired mock session;
- lobby/presence: incomplete, not ready, ready-but-offline, reconnecting и
  одновременная смена readiness;
- command: delayed acceptance/confirmation, typed rejection, stale revision,
  две команды на одной revision, разрыв `beforeAccepted`, `afterAccepted` и
  `afterConfirmedBeforeDelivery`;
- realtime: empty/multi-event catch-up, duplicate last event, out-of-order, gap,
  old checkpoint, unknown event version и snapshot refresh;
- narrator unavailable без автоматического повтора; game unavailable с читаемым
  подтверждённым read-only snapshot;
- storage: quota, blocked/open/migration failure, corrupted layout, старые fixtures,
  quarantine draft и невозможность долговечно записать `commandId`;
- privacy: player/admin feeds, смена identity/mode, cache purge, отсутствие причины,
  автора и admin payload в player DOM, storage, query cache и artifacts;
- scale: 10 000 событий неодинаковой высоты, большая кампания и крупный catch-up.

После journey harness обязан подтвердить не только DOM: все ожидаемые команды и
fault rules использованы; неожиданных команд нет; scheduler и subscriptions в
ожидаемом состоянии; позиции монотонны; id уникальны; trace детерминирован; player
projection проходит автоматический privacy assertion. Неиспользованное ожидание —
падение теста.

## Visual regression

Playwright `toHaveScreenshot` создаёт и сравнивает эталоны, но результат зависит от
OS, версии браузера, hardware и настроек. Поэтому hard-gate snapshots генерируются
только в закреплённом CI image с lockfile, Playwright browser revision, загруженными
webfonts, фиксированными locale/timezone/viewport, seed/virtual time и отключённой
необязательной анимацией. Baseline меняется только отдельным review diff, не
автоматически ([Playwright visual comparisons](https://playwright.dev/docs/test-snapshots)).

Матрица эталонов:

- primitives/component states на светлых поверхностях и `focus-visible`;
- главная, приглашение, создание кампании, персонаж и лобби;
- оба пресета workspace в `1280×720` и `2560×1440`;
- история: narration/action/speech/OOC/move/roll/state change, streaming,
  обязательное решение и длинный русский текст;
- каждая вспомогательная панель в compact/expanded/attention/error;
- admin gateway: selection, draft, review, pending/conflict/confirmed и журнал;
- 200% zoom/reduced motion и узкая аварийная проекция — behavioral + targeted
  screenshots, а не один огромный full-page snapshot.

Chromium snapshots являются PR hard gate. Firefox/WebKit получают собственные
небольшие эталоны только для критической геометрии; их основное доказательство —
semantic/layout assertions, поскольку рендеринг между движками различается.
Динамические timestamps, caret и progress скрываются стилем теста, но product
content и focus ring не маскируются. Большие DOM snapshots и сериализованный
Dockview JSON эталонами UI не являются.

## Accessibility gate

Цель — WCAG 2.2 AA. Для workspace особенно применимы keyboard/no trap, reflow,
non-text contrast, visible and unobscured focus, dragging alternative, target size,
name/role/value и status messages. WCAG 2.2 добавляет на уровне AA требования
`Focus Not Obscured`, `Dragging Movements` и минимальную цель `24×24 CSS px`;
принятые проектом `36×36` Desktop targets строже минимума
([WCAG 2.2](https://www.w3.org/TR/WCAG22/),
[обзор критериев](https://www.w3.org/WAI/WCAG22/Understanding/)).

Автоматический gate:

- axe scan с WCAG 2 A/AA tags после загрузки и после раскрытия каждого важного
  состояния; ноль violations и ноль подавленных правил без issue/owner/срока;
- role/name/state assertions и небольшие ARIA snapshots для landmark, tablist,
  обязательного решения и status messages;
- полный keyboard-only critical path, focus order/return, отсутствие ловушки и
  видимый focus, который не закрывают Header/Footer/floating panels;
- contrast токенов и фактических foreground/background, статус не только цветом;
- reduced motion, text spacing, проектный check при 200% zoom и WCAG Reflow при
  ширине `320 CSS px` (эквивалент 400% zoom для viewport 1280px) без потери
  primary action; исключения для действительно двумерного контента проверяются
  и документируются поэлементно;
- drag любой панели имеет видимую command/menu альтернативу.

Playwright официально предупреждает, что автоматические accessibility-тесты находят
только часть нарушений и должны сочетаться с ручной оценкой
([Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing)).
Перед release candidate вручную проходят как минимум:

- NVDA + актуальный Chrome/Edge на Windows;
- VoiceOver + актуальный Safari на macOS;
- оба пресета: landmarks, чтение истории, tablist/splitter, launcher, composer,
  обязательное решение, admin review и возврат focus;
- 200% zoom для плотного workspace, Reflow при `320 CSS px`, keyboard-only и
  reduced motion.

WCAG 2.2 Understanding для `1.4.10 Reflow` связывает критерий с шириной
`320 CSS px`, что соответствует 400% zoom при исходной ширине 1280 CSS px;
двумерный layout не считается автоматическим исключением для всего приложения
([Understanding Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)).

Виртуализированная история не может считать `aria-setsize` заменой доступному
контенту. Следует проверить модель `feed/article`, перемещение к соседнему событию,
scene/unread/latest anchors и загрузку/удержание сфокусированной записи. WAI-ARIA
Feed pattern возлагает на страницу ответственность загружать/не удалять статьи
вокруг DOM focus и корректно снимать `aria-busy`
([Feed Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/feed/)).

## Бюджеты производительности

Это стартовые production budgets, а не измерение текущих throwaway-прототипов.
Размеры являются hard gate сразу; временные lab budgets фиксируются на одном CI
runner после появления production vertical slice и затем могут только ужесточаться
или меняться отдельным решением с trace.

### Загрузка и assets

| Бюджет production build | Порог |
| --- | --- |
| Initial JavaScript для входного route, compressed transfer | `≤ 250 KiB` |
| Суммарный JavaScript до interactive Story Workspace, compressed transfer | `≤ 400 KiB` |
| Initial CSS, compressed transfer | `≤ 50 KiB` |
| Загружаемые на первом workspace fonts, compressed transfer | `≤ 180 KiB` |
| Все initial static resources workspace без snapshot/API data | `≤ 600 KiB` |
| Один необязательный route/panel chunk | `≤ 100 KiB` compressed |

Vite manifest/bundle report проверяет каждый chunk, Lighthouse CI — resource summary.
Lighthouse CI позволяет assert audit values, resource sizes и собственные
`performance.mark/measure`; для снижения вариативности запускается пять раз в
одинаковой среде, а отчёты сохраняются локальным CI artifact
([Lighthouse CI configuration](https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/configuration.md),
[вариативность Lighthouse](https://github.com/GoogleChrome/lighthouse/blob/main/docs/variability.md)).

### Пользовательские метрики

| Метрика | Budget |
| --- | --- |
| Field LCP, p75 Desktop | `≤ 2.5 s` |
| Field INP, p75 Desktop | `≤ 200 ms` |
| Field CLS, p75 Desktop | `≤ 0.1` |
| Lab TBT на entry и workspace, median из 5 | `≤ 200 ms` |
| `snapshot-ready → workspace-interactive`, median | `≤ 1 000 ms` |
| Открытие/активация панели и смена tab, p95 в scale profile | `≤ 100 ms` |
| Собственная main-thread task при обычном interaction | `< 50 ms` |
| Восстановление reading anchor после prepend/reload/resize | ошибка `≤ 2 CSS px` |
| Mounted history articles при 10 000 событиях | `≤ 100`, кроме временно удержанных focus items |
| Catch-up 1 000 событий | `≤ 1 000 ms` до consistent projection, UI остаётся responsive/readable |

Порог Core Web Vitals взят из актуальной модели Google: LCP `2.5 s`, INP `200 ms`,
CLS `0.1` на p75. Эти полевые SLO нельзя заменить Lighthouse score
([Web Vitals](https://web.dev/articles/vitals)). Long Tasks API определяет task от
`50 ms`, но имеет ограниченную browser availability, поэтому это Chromium lab
diagnostic; cross-browser gate опирается на измеренные user timings и observable
responsiveness ([Long Tasks API](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceLongTaskTiming)).

Scale-тест использует фиксированные 10 000 событий, переменные высоты, 100 событий
prepend, переход к scene/unread/latest, streaming replacement, resize обоих
пресетов и reload. Помимо времени проверяются неизменность anchor, отсутствие
дубликатов, bounded DOM и то, что focused article не размонтируется. Отдельный
30-минутный Chromium soak с actor scripts и 1 000 realtime deliveries ищет рост
подписок, detached nodes и pending tasks; до появления стабильной memory telemetry
это диагностический release check, не flaky PR gate.

## Browser matrix и CI

Playwright projects позволяют запускать один suite в Chromium, Firefox, WebKit и
branded Chrome/Edge channels
([Playwright projects](https://playwright.dev/docs/test-projects),
[browser support](https://playwright.dev/docs/browsers)). Матрица проекта:

| Частота | Проверки |
| --- | --- |
| На каждый PR | typecheck/build; все unit/component; Chromium browser components; все Chromium journeys; Chromium visual; axe; bundle hard budgets |
| На каждый merge в main | критические journeys и layout/accessibility assertions в Chromium + Firefox + WebKit; LHCI 5 runs |
| Nightly | полный fault/scale catalog на трёх Playwright engines; branded stable Chrome и Edge smoke; migration fixtures; soak diagnostic |
| Перед release | полный green main; ручной актуальный Safari на macOS; NVDA + Chrome/Edge; VoiceOver + Safari; 200% workspace zoom, Reflow при `320 CSS px`, reduced motion |

Критический cross-browser набор включает вход/приглашение, оба пресета, keyboard
panel operations, dynamic history/anchor, обязательное решение, reload/IndexedDB,
reconnect/outcome-unknown, admin isolation и session end. Popout проверяется только
как progressive enhancement: отказ popup обязан вернуть панель в in-page workspace.
Playwright WebKit не объявляется доказательством branded Safari; ручной Safari
release smoke остаётся обязательным по решению #3.

Flaky тест не получает бесконечный retry. На PR первый результат определяет gate;
один retry допустим только для сохранения trace и классификации flaky, после чего
тест чинится или помещается в явный quarantine с issue/owner/сроком. Playwright
рекомендует trace на первом retry, потому что он сохраняет timeline, DOM snapshots,
network и assertions без стоимости trace для каждого успешного теста
([Playwright trace viewer](https://playwright.dev/docs/trace-viewer)).

## Definition of done для production vertical slice

Slice готов только если:

- имеет unit/component/browser тест на каждый новый критический переход;
- использует именованный mock scenario или variant, не локальный ad-hoc stub;
- проходит общий adapter contract и не раскрывает transport details компонентам;
- добавляет visual baseline для нового устойчивого состояния;
- проходит axe и явный keyboard/focus сценарий;
- не ухудшает hard budgets и прикладывает измерение для performance-sensitive кода;
- проходит Chromium PR suite и критический Firefox/WebKit main suite;
- не обновляет snapshot, coverage threshold или budget без видимого review причины.

## Связь с текущим репозиторием

Сейчас в репозитории находятся throwaway-прототипы и только `build` script;
Vitest, Testing Library, Playwright, Dockview, TanStack Virtual, Dexie, production
repositories и CI ещё не добавлены. Поэтому результаты ручной проверки прототипов
при `1280×720`/`2560×1440` являются design evidence, но не выполняют эту стратегию.

Первая implementation-задача качества должна создать harness и один tracer-bullet:
production shell + минимальный `FrontendRuntime` + один stateful scenario + unit,
browser component и Chromium journey. После этого добавляются Firefox/WebKit,
visual/axe, IndexedDB recovery и scale profile. Такой порядок проверяет архитектурную
границу раньше, чем каталог тестов разрастётся вокруг throwaway DOM.

В `.out-of-scope/` нет решения, исключающего эти проверки. Стратегия не выбирает
backend transport, deployment topology, real authentication или server-side load
testing; они проходят собственные тесты и подключаются через общий adapter contract.
