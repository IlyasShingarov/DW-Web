import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from 'react-aria-components';

// Three variants of the game history, switchable via ?variant=, inside the accepted workspace shell.
type Variant = 'A' | 'B' | 'C';
type Scenario = 'live' | 'streaming' | 'decision';
type ComposerMode = 'action' | 'speech' | 'ooc';
type EventKind = 'narration' | 'action' | 'speech' | 'ooc' | 'move' | 'roll' | 'state';

type HistoryEvent = {
  id: string;
  kind: EventKind;
  actor?: string;
  time: string;
  text: string;
  meta?: string;
};

const variantMeta: Record<Variant, { name: string; note: string }> = {
  A: { name: 'Живая хроника', note: 'Один поток, механика встроена в причинный порядок' },
  B: { name: 'Сцена и реестр', note: 'Художественный текст отделён от механики текущей сцены' },
  C: { name: 'Spotlight-главы', note: 'История собрана в завершённые смысловые эпизоды' },
};

const events: HistoryEvent[] = [
  { id: 'e1', kind: 'state', time: '21:08', text: 'Началась сцена «Печать под мостовой»', meta: 'Старый акведук · северный шлюз' },
  { id: 'e2', kind: 'narration', time: '21:09', actor: 'Рассказчик', text: 'Каменная дверь поддаётся не сразу. Из щели тянет холодом, и пламя фонаря на миг становится синим.' },
  { id: 'e3', kind: 'action', time: '21:10', actor: 'Эйра', text: 'Я провожу пальцами вдоль руны и ищу место, где линия была перебита.', meta: 'Намерение персонажа' },
  { id: 'e4', kind: 'move', time: '21:10', actor: 'Эйра', text: 'Изучить обстановку', meta: 'Бросок +ИНТ' },
  { id: 'e5', kind: 'roll', time: '21:10', actor: 'Эйра', text: '8 + 2 = 10', meta: 'Полный успех · выберите 3 вопроса' },
  { id: 'e6', kind: 'speech', time: '21:11', actor: 'Мира', text: '«Не трогай центр. Здесь что-то держит дверь закрытой изнутри».', meta: 'Речь персонажа' },
  { id: 'e7', kind: 'state', time: '21:11', text: 'Spotlight перешёл к Мире', meta: 'Мягкий фокус, не очередь хода' },
  { id: 'e8', kind: 'ooc', time: '21:12', actor: 'Торвен', text: 'Я на минуту отойду, но Торвен остаётся у лестницы.', meta: 'Вне игры' },
  { id: 'e9', kind: 'action', time: '21:13', actor: 'Мира', text: 'Поднимаю щит перед Эйрой и прислушиваюсь к шуму за дверью.', meta: 'Намерение персонажа' },
  { id: 'e10', kind: 'narration', time: '21:14', actor: 'Рассказчик', text: 'Шорох по ту сторону стихает. На месте разорванной руны проступает углубление точно по форме древнего ключа.' },
];

const kindLabel: Record<EventKind, string> = {
  narration: 'Повествование', action: 'Действие', speech: 'Речь', ooc: 'Вне игры', move: 'Ход', roll: 'Бросок', state: 'Изменение состояния',
};

function setSearch(values: Record<string, string>) {
  const url = new URL(window.location.href);
  Object.entries(values).forEach(([key, value]) => url.searchParams.set(key, value));
  window.history.replaceState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function useRouteState() {
  const read = () => {
    const search = new URLSearchParams(window.location.search);
    const rawVariant = search.get('variant');
    const rawScenario = search.get('scenario');
    return {
      variant: (rawVariant === 'B' || rawVariant === 'C' ? rawVariant : 'A') as Variant,
      scenario: (rawScenario === 'streaming' || rawScenario === 'decision' ? rawScenario : 'live') as Scenario,
    };
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => setRoute(read());
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  return route;
}

function EventCard({ event, compact = false }: { event: HistoryEvent; compact?: boolean }) {
  return <article className={`event event-${event.kind} ${compact ? 'event-compact' : ''}`}>
    <div className="event-rail"><span className="event-mark" aria-hidden="true" /><time>{event.time}</time></div>
    <div className="event-body">
      <header><span>{event.actor ?? kindLabel[event.kind]}</span><small>{event.meta ?? kindLabel[event.kind]}</small></header>
      <p>{event.text}</p>
      {event.kind === 'move' && <div className="move-actions"><span>Сработал ход</span><Button>Открыть описание</Button></div>}
      {event.kind === 'roll' && <div className="roll-detail"><strong>10+</strong><span>Результат подтверждён</span></div>}
      {event.kind === 'state' && <details><summary>Что изменилось</summary><p>Подтверждённое состояние обновлено игровым событием.</p></details>}
    </div>
  </article>;
}

function StreamingEvent() {
  return <article className="streaming-event" aria-live="polite">
    <div className="streaming-head"><span className="spark" aria-hidden="true">✦</span><strong>Рассказчик продолжает…</strong><span className="streaming-status">Получаем текст</span></div>
    <p>Ключ входит в углубление, но прежде чем Эйра успевает повернуть его…<span className="caret" aria-hidden="true" /></p>
    <small>Черновой текст ещё не является игровым событием и может измениться.</small>
  </article>;
}

function Decision({ resolved, onResolve }: { resolved: boolean; onResolve: (choice: string) => void }) {
  if (resolved) return <section className="decision decision-resolved" aria-label="Обязательное решение принято"><span>✓ Решение принято</span><strong>Ключ понесёт Эйра</strong><small>Ожидаем подтверждённое продолжение истории</small></section>;
  return <section className="decision" aria-label="Обязательное решение">
    <div><span className="decision-label">Обязательное решение · отвечает Эйра</span><h3>Кто понесёт древний ключ?</h3><p>Без ответа подтверждённое разрешение ситуации не продолжится. Общение вне игры доступно.</p></div>
    <div className="decision-actions"><Button onPress={() => onResolve('Эйра')}>Эйра</Button><Button onPress={() => onResolve('Мира')}>Мира</Button><Button onPress={() => onResolve('Торвен')}>Торвен</Button></div>
  </section>;
}

function Composer({ mode, onMode, pending, onSend }: { mode: ComposerMode; onMode: (mode: ComposerMode) => void; pending: boolean; onSend: () => void }) {
  const labels: Record<ComposerMode, string> = { action: 'Действие', speech: 'Речь', ooc: 'Вне игры' };
  const placeholders: Record<ComposerMode, string> = { action: 'Что намерена сделать Эйра?', speech: 'Что говорит Эйра?', ooc: 'Сообщение другим игрокам' };
  return <form className="composer" onSubmit={(event) => { event.preventDefault(); onSend(); }}>
    <div className="composer-modes" aria-label="Режим сообщения">{(Object.keys(labels) as ComposerMode[]).map((key) => <Button key={key} className={mode === key ? 'selected' : ''} onPress={() => onMode(key)}>{labels[key]}</Button>)}</div>
    <label><span>{placeholders[mode]}</span><textarea defaultValue={mode === 'action' ? 'Я осторожно поворачиваю ключ, удерживая вторую руку на руне.' : ''} /></label>
    <Button className="primary" type="submit" isDisabled={pending}>{pending ? 'Отправлено…' : 'Выразить намерение'}</Button>
    <small className="composer-status">{pending ? 'Команда принята · ожидаем подтверждение' : 'Enter — новая строка · Ctrl+Enter — отправить'}</small>
  </form>;
}

function SharedHistoryTail({ scenario, resolved, onResolve }: { scenario: Scenario; resolved: boolean; onResolve: (choice: string) => void }) {
  return <>{scenario === 'streaming' && <StreamingEvent />}{scenario === 'decision' && <Decision resolved={resolved} onResolve={onResolve} />}</>;
}

function VariantA({ scenario, resolved, onResolve }: { scenario: Scenario; resolved: boolean; onResolve: (choice: string) => void }) {
  return <section className="history history-a" aria-label="Вариант A — Живая хроника">
    <header className="history-title"><div><span className="eyebrow">Сессия 12 · текущая сцена</span><h1>Печать под мостовой</h1><p>Непрерывная хронология сохраняет причинный порядок художественных и механических событий.</p></div><Button className="jump">↓ К последнему · 3 новых</Button></header>
    <nav className="chapter-nav" aria-label="Главы истории"><Button>Прибытие</Button><Button className="current">Печать под мостовой</Button><Button>Дальше — неизвестно</Button></nav>
    <div className="chronicle">{events.map((event) => <EventCard event={event} key={event.id} />)}<SharedHistoryTail scenario={scenario} resolved={resolved} onResolve={onResolve} /></div>
  </section>;
}

function VariantB({ scenario, resolved, onResolve }: { scenario: Scenario; resolved: boolean; onResolve: (choice: string) => void }) {
  const prose = events.filter((event) => ['narration', 'action', 'speech', 'ooc'].includes(event.kind));
  const mechanics = events.filter((event) => ['move', 'roll', 'state'].includes(event.kind));
  return <section className="history history-b" aria-label="Вариант B — Сцена и реестр">
    <header className="scene-header"><div><span className="eyebrow">Активная сцена · 21:08–сейчас</span><h1>Печать под мостовой</h1></div><div className="scene-facts"><span>Место <strong>Старый акведук</strong></span><span>Угроза <strong>Шум за дверью</strong></span></div></header>
    {scenario === 'decision' && <Decision resolved={resolved} onResolve={onResolve} />}
    <div className="split-history">
      <main className="prose-column"><header><h2>Рассказ сцены</h2><Button>Режим чтения</Button></header>{prose.map((event) => <EventCard event={event} key={event.id} />)}{scenario === 'streaming' && <StreamingEvent />}</main>
      <aside className="mechanics-column"><header><span className="eyebrow">Подтверждённый реестр</span><strong>5 изменений</strong></header>{mechanics.map((event) => <EventCard compact event={event} key={event.id} />)}<section className="spotlight-card"><span>Spotlight</span><strong>Мира</strong><small>Ожидается действие, но это не очередь хода</small></section></aside>
    </div>
  </section>;
}

function VariantC({ scenario, resolved, onResolve }: { scenario: Scenario; resolved: boolean; onResolve: (choice: string) => void }) {
  const beats = [
    { title: 'Дверь поддаётся', range: events.slice(0, 3), state: 'complete' },
    { title: 'Руна отвечает', range: events.slice(3, 7), state: 'complete' },
    { title: 'Ход Миры', range: events.slice(7), state: 'active' },
  ];
  return <section className="history history-c" aria-label="Вариант C — Spotlight-главы">
    <header className="focus-header"><div><span className="eyebrow">Spotlight · Мира</span><h1>Что скрывается за дверью?</h1><p>Текущий смысловой эпизод развёрнут; завершённые эпизоды сохраняют контекст в компактных главах.</p></div><div className="focus-avatar" aria-hidden="true">М</div></header>
    <div className="beat-layout"><nav className="beat-index" aria-label="Эпизоды сцены">{beats.map((beat, index) => <Button className={beat.state === 'active' ? 'current' : ''} key={beat.title}><span>0{index + 1}</span><strong>{beat.title}</strong><small>{beat.range.length} событий · {beat.state === 'active' ? 'сейчас' : 'завершено'}</small></Button>)}</nav>
      <main className="beat-content">
        {beats.slice(0, 2).map((beat) => <details className="past-beat" key={beat.title}><summary><span>✓</span><strong>{beat.title}</strong><small>{beat.range.length} событий</small></summary><div>{beat.range.map((event) => <EventCard compact event={event} key={event.id} />)}</div></details>)}
        <section className="active-beat"><header><span>Текущий эпизод</span><h2>Ход Миры</h2></header>{beats[2].range.map((event) => <EventCard event={event} key={event.id} />)}<SharedHistoryTail scenario={scenario} resolved={resolved} onResolve={onResolve} /></section>
      </main>
    </div>
  </section>;
}

function SessionShell({ children, composer }: { children: React.ReactNode; composer: React.ReactNode }) {
  return <div className="app-shell">
    <header className="app-header"><div className="brand"><span aria-hidden="true">◆</span><strong>DWEngine</strong><small>Тени над Вольным портом</small></div><div className="session-state"><i /> Сессия активна · 4 игрока</div><Button className="safety">Пауза</Button><div className="account">Ильяс · Эйра</div></header>
    <div className="workspace">
      <aside className="side-panel left-panel"><span className="eyebrow">Персонаж</span><div className="character"><span>Э</span><div><strong>Эйра</strong><small>Волшебница · уровень 3</small></div></div><dl><div><dt>ОЗ</dt><dd>17 / 19</dd></div><div><dt>Доспех</dt><dd>1</dd></div><div><dt>Опыт</dt><dd>3 / 10</dd></div></dl><Button>Открыть персонажа</Button></aside>
      <main className="history-host">{children}<div className="composer-dock">{composer}</div></main>
      <aside className="side-panel right-panel"><span className="eyebrow">Сцена</span><h2>Старый акведук</h2><ul><li><span>◆</span>Древняя печать</li><li><span>◆</span>Шум за дверью</li><li><span>◆</span>Холодный воздух</li></ul><hr /><span className="eyebrow">Группа</span><div className="party"><span>М</span><span>Т</span><span>Б</span><small>Все на связи</small></div></aside>
    </div>
    <footer className="app-footer"><nav aria-label="Панели"><Button>Персонаж</Button><Button>Группа</Button><Button className="active">Сцена</Button><Button>Инвентарь</Button><Button>Ходы</Button><Button>Карта</Button><Button>Журнал</Button></nav><span>Раскладка · Направляющая рамка</span></footer>
  </div>;
}

function PrototypeSwitcher({ variant, scenario }: { variant: Variant; scenario: Scenario }) {
  const keys: Variant[] = ['A', 'B', 'C'];
  const cycle = useCallback((step: number) => setSearch({ variant: keys[(keys.indexOf(variant) + step + keys.length) % keys.length] }), [variant]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.matches('input, textarea, [contenteditable="true"]')) return;
      if (event.key === 'ArrowLeft') cycle(-1);
      if (event.key === 'ArrowRight') cycle(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cycle]);
  return <aside className="prototype-switcher" aria-label="Переключатель прототипа">
    <span className="prototype-label">THROWAWAY #10</span><Button aria-label="Предыдущий вариант" onPress={() => cycle(-1)}>←</Button><div className="variant-copy"><strong>{variant} — {variantMeta[variant].name}</strong><small>{variantMeta[variant].note}</small></div><Button aria-label="Следующий вариант" onPress={() => cycle(1)}>→</Button><span className="divider" />
    <div className="scenario-controls" aria-label="Состояние истории"><Button className={scenario === 'live' ? 'selected' : ''} onPress={() => setSearch({ scenario: 'live' })}>История</Button><Button className={scenario === 'streaming' ? 'selected' : ''} onPress={() => setSearch({ scenario: 'streaming' })}>Streaming</Button><Button className={scenario === 'decision' ? 'selected' : ''} onPress={() => setSearch({ scenario: 'decision' })}>Решение</Button></div>
  </aside>;
}

export function App() {
  const { variant, scenario } = useRouteState();
  const [mode, setMode] = useState<ComposerMode>('action');
  const [pending, setPending] = useState(false);
  const [resolved, setResolved] = useState(false);
  useEffect(() => { setResolved(false); }, [scenario]);
  const onSend = () => { setPending(true); window.setTimeout(() => setPending(false), 1600); };
  const history = useMemo(() => {
    const props = { scenario, resolved, onResolve: () => setResolved(true) };
    if (variant === 'B') return <VariantB {...props} />;
    if (variant === 'C') return <VariantC {...props} />;
    return <VariantA {...props} />;
  }, [variant, scenario, resolved]);
  return <><SessionShell composer={<Composer mode={mode} onMode={setMode} pending={pending} onSend={onSend} />}>{history}</SessionShell>{!import.meta.env.PROD && <PrototypeSwitcher variant={variant} scenario={scenario} />}<output className="state-readout">variant={variant} · scenario={scenario} · composer={mode} · command={pending ? 'accepted' : 'idle'} · decision={resolved ? 'answered' : 'open'}</output></>;
}
