# Frontend-модель и порты интеграции

Дата исследования: 2026-07-15. Контекст: [issue #4](https://github.com/IlyasShingarov/DW-Web/issues/4), обязательный путь и сбои из [решения #2](https://github.com/IlyasShingarov/DW-Web/issues/2#issuecomment-4980111448), технологический фундамент из `docs/research-issue-3-desktop-stack.md`.

## Решение

Frontend должен владеть не копией backend-модели и не клиентами конкретных сервисов, а стабильной **application model** для пользовательских сценариев:

1. подтверждённые read-модели кампании и сессии;
2. локальные черновики и настройки рабочего пространства;
3. команды-намерения с уникальным `commandId`;
4. поток подтверждённых событий с монотонной позицией;
5. явные состояния запроса, команды, realtime-соединения и восстановления;
6. небольшие capability-порты, названные по потребностям экранов.

Mock runtime и будущие адаптеры backend/движка/LLM/realtime реализуют эти порты. Компоненты не должны знать URL, HTTP-методы, WebSocket/SSE, названия внутренних сервисов, prompt/tool calls или формат хранения движка.

Главный инвариант: **только подтверждённая read-модель и подтверждённые игровые события показывают, что мир изменился**. Черновик и pending-команда могут отображаться отдельно, но не меняют HP, сцену, инвентарь, Spotlight или историю до подтверждения. Это прямо следует из продуктового решения #2 о неподтверждённых действиях и недоступности рассказчика.

## Что принадлежит frontend-модели

### Подтверждённые сущности и проекции

Это UI-ориентированные DTO, а не универсальные доменные агрегаты:

| Проекция | Минимальное содержимое | Основные потребители |
| --- | --- | --- |
| `CurrentPlayer` | `playerId`, отображаемое имя, mock-auth состояние | Header, вход |
| `CampaignSummary` | `campaignId`, название, последняя активность, фаза, роль текущего участника | главная, список/возврат |
| `CampaignCenter` | владелец, участники, персонажи, последняя сессия, текущая сцена, открытые нити, приглашения, подготовка | центр кампании |
| `InvitationPreview` | найденная кампания, владелец, правила, свободные места, статус приглашения | присоединение |
| `CharacterDraft` | редактируемые поля, шаг, validation issues, локальная/серверная ревизия | создание персонажа |
| `LobbyView` | участники, персонажи, readiness/connectivity, `canStart`, причины запрета | лобби |
| `SessionWorkspace` | `sessionId`, фаза, текущая сцена, Spotlight, обязательное решение, права/capabilities, последняя позиция события | игровое рабочее пространство |
| `SceneView` | описание, участники, угрозы, значимые объекты | панель сцены |
| `CharacterSheetView` | характеристики, HP, состояния, опыт, инвентарь | персонаж, режим администратора |
| `PartyView` | краткие состояния персонажей группы и connectivity | группа |
| `GameEvent` | стабильный id, позиция, тип, время, actor/subject refs, типизированные данные | чат, ходы, журнал, история |
| `RequiredDecision` | id, ответственный игрок/персонаж, варианты/форма ответа, status | блокирующее решение |
| `SessionEndView` | общая стадия, личные ответы, опыт, связи, заметки, резюме | завершение сессии |
| `AdminWorkspace` | редактируемые подтверждённые проекции, допустимые коррекции, приватный журнал | режим администратора |

Связанные данные следует хранить нормализованно (`byId` + ordered ids), а экранам отдавать селекторы/собранные view objects. Официальный Redux Style Guide рекомендует нормализацию сложного вложенного/реляционного состояния, чтобы один объект не имел дублирующихся редактируемых копий ([Redux Style Guide](https://redux.js.org/style-guide/#normalize-complex-nestedrelational-state)). Это особенно важно здесь для одного персонажа, одновременно видимого в группе, сцене и панели персонажа.

Каждая подтверждённая проекция несёт `revision` или `asOfPosition`. Это позволяет атомарно заменить snapshot после reconnect и не смешать его с более новыми событиями. Конкретный номер ревизии выдаёт runtime; frontend не вычисляет подтверждённую ревизию сам.

### Локальные сущности

Frontend полностью владеет:

- `ActionDraft` по ключу `campaignId/sessionId/playerId/mode` для режимов «Действие», «Речь», «Вне игры»;
- `CharacterDraftLocalState` до синхронизации и сведения конфликтов;
- `WorkspaceLayout` собственной версии: preset, панели, группы, размеры, floating state;
- `PanelState`: выбранные вкладки, фильтры, раскрытие, scroll anchors;
- `DismissedNotice`, accessibility preferences и reduced-motion preference;
- `SyncCheckpoint`: последняя применённая позиция подтверждённого события;
- `PendingCommand`: локальная запись об отправленном намерении до результата.

Эти объекты не должны попадать в публичную историю. Раскладка и черновики сохраняются независимо от runtime, как требует решение #2.

## Запросы, команды и события

### Запросы

Запрос возвращает snapshot/page и не выражает изменение. Минимальный каталог:

- `getCurrentPlayer`, `listCampaigns`, `getCampaignCenter`;
- `previewInvitation`;
- `getCharacterDraft`, `getLobby`;
- `getSessionWorkspace`, `getAdminWorkspace`, `getSessionEnd`;
- `getGameEvents({ after?, before?, limit })`;
- `getEventsAfter({ position })` для catch-up после reconnect.

Для каждого запроса UI различает первоначальное отсутствие данных (`pending`), фоновое обновление при сохранённых данных (`refreshing`), success/empty и error. TanStack Query официально разделяет `status`, `isFetching`, `isFetchingNextPage` и хранит последние успешно полученные данные, поэтому «нет данных» нельзя кодировать одним общим `loading` boolean ([queries](https://tanstack.com/query/latest/docs/framework/react/guides/queries), [infinite queries](https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries)).

### Команды

Все изменяющие операции принимают общий envelope:

```ts
type Command<TType extends string, TPayload> = {
  commandId: string;
  type: TType;
  campaignId: string;
  sessionId?: string;
  expectedRevision?: string;
  payload: TPayload;
};
```

Минимальные семейства команд:

- доступ: `signInMock`, `createCampaign`, `joinCampaign`;
- персонаж: `saveCharacterDraft`, `completeCharacter`, `setReady`;
- жизненный цикл: `startSession`, `beginSessionEnd`, `submitSessionEnd`, `startNextSession`;
- игра: `submitAction`, `submitSpeech`, `submitOutOfGameMessage`, `answerRequiredDecision`;
- кампания: `createInvitation`, `revokeInvitation`, `updateCampaignSettings`, `transferCampaignOwnership`;
- администрация: `applyAdministrativeCorrection`, `reverseAdministrativeCorrection`, `cancelRequiredDecision`.

Результат команды — discriminated union, а не обновлённая frontend-модель «на доверии»:

```ts
type CommandResult =
  | { kind: "accepted"; commandId: string }
  | { kind: "confirmed"; commandId: string; eventIds: string[]; position: string }
  | { kind: "rejected"; commandId: string; problem: FrontendProblem };
```

`accepted` означает лишь принятие в обработку. Подтверждение приходит результатом команды и/или событием; повтор одной команды с тем же `commandId` обязан возвращать тот же логический результат и не создавать второе игровое событие. HTTP сам гарантирует идемпотентность только safe methods, PUT и DELETE; автоматический повтор неидемпотентной операции допустим лишь когда клиент знает, что её семантика идемпотентна ([RFC 9110 §9.2.2](https://datatracker.ietf.org/doc/html/rfc9110#section-9.2.2)). Поэтому deduplication по `commandId` — часть порта runtime, а не надежда на транспорт.

Автоповтор разрешён только для запросов и команды с уже выданным `commandId`, чей контракт явно гарантирует deduplication. `submitAction` при недоступности рассказчика остаётся черновиком и требует явного повторного действия игрока, как решено в #2.

### Подтверждённые события

Frontend-поток использует свой envelope:

```ts
type FrontendEvent<TType extends string, TData> = {
  eventId: string;
  position: string;
  type: TType;
  occurredAt: string;
  campaignId: string;
  sessionId?: string;
  commandId?: string;
  actor?: { kind: "player" | "narrator" | "system"; id?: string };
  subject?: { kind: string; id: string };
  data: TData;
};
```

`eventId` нужен для дедупликации, `position` — для порядка/catch-up, `commandId` — для сведения pending-команды с подтверждением. CloudEvents задаёт полезный транспорт-независимый прецедент: `source + id` уникально идентифицируют событие и позволяют распознавать повторную доставку, а metadata отделена от `data` ([CloudEvents 1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/spec.md#required-attributes)). Внутренний frontend envelope не обязан быть CloudEvent и не должен раскрывать `source` конкретного сервиса.

Типы событий следует называть произошедшими фактами, например: `CampaignCreated`, `PlayerJoinedCampaign`, `CharacterCompleted`, `PlayerReadinessChanged`, `SessionStarted`, `ActionResolved`, `SpeechPublished`, `RequiredDecisionRequested`, `RequiredDecisionAnswered`, `SceneChanged`, `CharacterStateChanged`, `SessionEndingStarted`, `SessionEnded`.

`AdministrativeCorrectionApplied` существует только в приватном admin-потоке. Обычный player-поток получает итоговые факты (`CharacterStateChanged`, `SceneChanged`) без причины; публичная история не получает уведомление о коррекции. Это продуктовая граница из решения #2, а не задача фильтрации в компоненте.

## Состояния ожидания и ошибки

Не использовать один глобальный `isLoading`/`error`. Frontend владеет четырьмя независимыми автоматами:

### Query state

`idle | pending | ready | empty | refreshing | failed-without-data | stale-with-error`.

Последний вариант показывает подтверждённые данные read-only и отдельно сообщает, что обновление не удалось. Отмена устаревшего запроса должна проходить через `AbortSignal`; TanStack Query передаёт его query function и позволяет отменить работу, когда запрос стал неактуален ([Query Cancellation](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation)).

### Command state

`draft | submitting | accepted | confirmed | rejected | outcome-unknown`.

`outcome-unknown` обязателен при разрыве после отправки: frontend не утверждает ни успех, ни провал, а выполняет `lookupCommand(commandId)` или catch-up событий. Только затем предлагает безопасный повтор.

### Realtime state

`offline | connecting | live | catching-up | degraded | reconnecting | fatal` плюс `lastConfirmedPosition`.

При reconnect сначала `getEventsAfter(position)`, затем применение событий строго по позиции, дедупликация по `eventId`, и только после устранения разрыва переход в `live`. HTML EventSource демонстрирует стандартный resume-механизм через last event ID при восстановлении соединения ([WHATWG HTML, Server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html#the-last-event-id-header)); frontend-порт обобщает его в opaque `position`, не выбирая SSE вместо WebSocket.

### Runtime capability state

```ts
type RuntimeAvailability = {
  game: "available" | "readOnly" | "unavailable";
  narrator: "available" | "unavailable";
  realtime: "live" | "degraded" | "offline";
};
```

Права и доступность выражаются через capabilities (`canStartSession`, `canSubmitGameAction`, `canSpeak`, `canAnswerDecision`, `canEnterAdminMode`), а не повторением role checks в компонентах. При недоступном игровом сервисе queries к последнему подтверждённому состоянию остаются доступны, а изменяющие команды блокируются; при недоступном рассказчике блокируется отправка игрового действия, но не локальный черновик и не общение вне игры.

### Ошибки

```ts
type FrontendProblem = {
  code: string;
  category: "validation" | "authorization" | "conflict" |
    "notFound" | "capacity" | "dependency" | "network" |
    "storage" | "unknown";
  retry: "never" | "manual" | "automatic" | "afterReconnect";
  fieldIssues?: Array<{ path: string; code: string }>;
  correlationId?: string;
};
```

UI локализует текст по `code`; `detail` внешней системы не парсится и не показывается как доверенный пользовательский текст. RFC 9457 определяет машинно-читаемый Problem Details (`type`, `title`, `status`, `detail`, `instance`), рекомендует типизированные extensions для данных и прямо говорит, что consumer не должен парсить `detail` ([RFC 9457 §3.1](https://datatracker.ietf.org/doc/html/rfc9457#section-3.1)). HTTP-адаптер может отображать Problem Details в `FrontendProblem`, но frontend-порт не зависит от HTTP.

Обязательные стабильные `code`: неверный/отозванный invite, кампания заполнена/недоступна, игрок уже участвует, validation персонажа, readiness prerequisites, forbidden role, stale revision/conflict, required decision blocks action, narrator unavailable, game runtime unavailable, unknown command outcome, reconnect gap, local storage/quota/migration failure.

## Порты экранов

Порты группируются по пользовательской capability, а не по внешнему сервису:

```ts
interface AccessPort {
  getCurrentPlayer(): Promise<CurrentPlayer | null>;
  signInMock(input: MockIdentity): Promise<CurrentPlayer>;
}

interface CampaignDiscoveryPort {
  listCampaigns(): Promise<CampaignSummary[]>;
  previewInvitation(ref: InvitationRef): Promise<InvitationPreview>;
  createCampaign(command: CreateCampaign): Promise<CommandResult>;
  joinCampaign(command: JoinCampaign): Promise<CommandResult>;
}

interface CampaignCenterPort {
  getCampaignCenter(campaignId: string): Promise<CampaignCenter>;
  createInvitation(command: CreateInvitation): Promise<CommandResult>;
  revokeInvitation(command: RevokeInvitation): Promise<CommandResult>;
  updateSettings(command: UpdateCampaignSettings): Promise<CommandResult>;
  transferOwnership(command: TransferOwnership): Promise<CommandResult>;
}

interface CharacterPort {
  getDraft(campaignId: string): Promise<CharacterDraft>;
  saveDraft(command: SaveCharacterDraft): Promise<CommandResult>;
  complete(command: CompleteCharacter): Promise<CommandResult>;
}

interface LobbyPort {
  getLobby(campaignId: string): Promise<LobbyView>;
  setReady(command: SetReady): Promise<CommandResult>;
  startSession(command: StartSession): Promise<CommandResult>;
}

interface SessionPort {
  getWorkspace(sessionId: string): Promise<SessionWorkspace>;
  submit(command: SubmitSessionIntent): Promise<CommandResult>;
  answerDecision(command: AnswerRequiredDecision): Promise<CommandResult>;
  lookupCommand(commandId: string): Promise<CommandResult | { kind: "unknown" }>;
}

interface HistoryPort {
  getEvents(input: EventPageQuery): Promise<EventPage>;
  getEventsAfter(input: EventsAfterQuery): Promise<EventBatch>;
}

interface RealtimePort {
  subscribe(input: { campaignId: string; after: string },
    observer: RuntimeObserver): Unsubscribe;
}

interface SessionEndPort {
  getSessionEnd(sessionId: string): Promise<SessionEndView>;
  begin(command: BeginSessionEnd): Promise<CommandResult>;
  submit(command: SubmitSessionEnd): Promise<CommandResult>;
}

interface AdministrationPort {
  getWorkspace(campaignId: string): Promise<AdminWorkspace>;
  apply(command: ApplyAdministrativeCorrection): Promise<CommandResult>;
  reverse(command: ReverseAdministrativeCorrection): Promise<CommandResult>;
  cancelDecision(command: CancelRequiredDecision): Promise<CommandResult>;
}

interface DraftRepository { /* local async CRUD, versioned */ }
interface WorkspaceRepository { /* local async layout CRUD/migrations */ }
interface CheckpointRepository { /* last applied event position */ }
```

Главная использует `AccessPort + CampaignDiscoveryPort`; присоединение — `CampaignDiscoveryPort`; персонаж — `CharacterPort`; лобби — `LobbyPort`; игровое рабочее пространство — `SessionPort + HistoryPort + RealtimePort` и локальные repositories; завершение — `SessionEndPort`; центр — `CampaignCenterPort`; режим администратора — только `AdministrationPort` плюс отдельное локальное состояние раскладки.

Порты могут быть собраны одним `FrontendRuntime`, но тестовые fixtures и adapters должны реализовывать отдельные интерфейсы. Это позволяет mock runtime независимо задавать задержку/ошибку каждому capability и не превращать один giant client в нестабильную границу.

## Стабильные границы внешних систем

| Внешняя сторона | Что проходит через адаптер | Чего frontend не знает |
| --- | --- | --- |
| Backend | auth identity, snapshots, команды, command status, typed problems | REST/GraphQL endpoints, DB schema, агрегаты и транзакции |
| Игровой движок | подтверждённые изменения сцены/персонажей, обязательные решения, capabilities | правила разрешения, RNG, внутреннее состояние и патчи |
| LLM/рассказчик | `submitAction` как намерение; подтверждённые narrative/game events; availability | prompt, provider/model, streaming tokens, tool calls, retries |
| Realtime | ordered event batches, connection state, resume position | WebSocket/SSE/protocol frames, heartbeat, channel topology |

Backend/runtime adapter является anti-corruption layer: валидирует внешний payload, преобразует ids/enums/errors в frontend DTO и отбрасывает неизвестное безопасно. Несовместимое изменение DTO требует новой версии adapter schema/fixture; изменение HTTP endpoint или WebSocket frame — нет.

LLM не является frontend-портом. UI отправляет намерение в `SessionPort`; оркестрация движка и рассказчика находится за runtime. Streaming tokens, если появятся позже, могут быть отдельной эфемерной `NarrationProgress` capability, но не `GameEvent`: частичный текст не подтверждает изменение кампании и после reconnect может исчезнуть.

Realtime также не источник истины. Он сигнализирует и доставляет события с возможными повторами; gap закрывает `HistoryPort`. Смена SSE на WebSocket не меняет компоненты и reducers.

Для внешнего mutable store React требует синхронный `getSnapshot`, стабильный snapshot до изменения и `subscribe`, который уведомляет об изменении ([React `useSyncExternalStore`](https://react.dev/reference/react/useSyncExternalStore)). Поэтому realtime-adapter не должен напрямую мутировать React state: он передаёт события application store, который атомарно публикует новый snapshot.

## Правила применения событий

1. Проверить envelope/schema и scope кампании/сессии.
2. Если `eventId` уже применён — игнорировать повтор.
3. Если позиция следующая — применить reducer, записать checkpoint, свести `commandId`.
4. Если обнаружен gap — перейти в `catching-up`, запросить события после checkpoint, не показывать `live`.
5. Если событие/версия неизвестны — не угадывать; перейти в degraded и запросить свежий snapshot.
6. Snapshot заменяет подтверждённые проекции атомарно; локальные drafts/layout не заменяет.

Порядок определяется `position`, не `occurredAt`: часы разных producers и отображаемое время не являются cursor. Mock runtime обязан воспроизводить duplicate, gap, out-of-order arrival, disconnect after command send, snapshot refresh и private admin flow.

## Acceptance contract для mock runtime

Одна и та же browser-проверка запускается против mock adapter, а позднее — против real adapter contract suite. Обязательные fixtures:

- happy path всего вертикального сценария;
- каждый invitation problem code;
- персонаж/лобби с незавершёнными и отключёнными игроками;
- pending → accepted → confirmed и pending → rejected;
- disconnect после отправки с `outcome-unknown`, lookup и дедупликацией;
- narrator unavailable без автоповтора действия;
- game unavailable с доступным подтверждённым read-only snapshot;
- duplicate/gap/reconnect/catch-up от сохранённой позиции;
- активное обязательное решение и ограничения только ответственного игрока;
- скрытая административная коррекция: разные player/admin event feeds;
- reload с восстановлением черновика, раскладки и checkpoint;
- stale revision conflict и storage/quota/migration errors.

Контракт считается стабильным, если для этих fixtures компоненты не различают mock и real adapter, а transport-specific данные не появляются в application model.

## Что сознательно не фиксируется сейчас

- REST против GraphQL, SSE против WebSocket;
- точные backend routes, authentication tokens и deployment topology;
- внутренние команды/события движка;
- LLM provider, streaming protocol, prompts и tool schema;
- серверный event-store формат.

Эти решения могут меняться без изменения экранов. До появления контрактов параллельных проектов достаточно зафиксировать TypeScript DTO/union, JSON fixtures и adapter contract tests для описанных портов.
