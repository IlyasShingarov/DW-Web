import { useCallback, useEffect, useMemo, useState } from 'react';

// Three variants of the owner-only administration workspace, switchable via ?variant=, on /prototype/admin-mode.
type Variant = 'A' | 'B' | 'C';
type TargetId = 'mira' | 'hound' | 'scene' | 'decision';
type Mode = 'admin' | 'player';
type ReviewStep = 'draft' | 'review' | 'confirmed';

type Target = {
  id: TargetId;
  group: string;
  name: string;
  field: string;
  unit?: string;
  initial: string;
  summary: string;
  preview: string;
  icon: string;
};

type Correction = {
  id: number;
  target: TargetId;
  field: string;
  before: string;
  after: string;
  reason: string;
  time: string;
  reverses?: number;
};

const targets: Target[] = [
  { id: 'mira', group: 'Персонажи', name: 'Мира Тихая', field: 'HP', unit: 'из 18', initial: '6', summary: 'Игрок: Ильяс · Вор · 3 уровень', preview: 'Мира Тихая: HP изменится без записи о причине в публичной истории.', icon: 'М' },
  { id: 'hound', group: 'NPC и враги', name: 'Пепельный гончий', field: 'HP', unit: 'из 16', initial: '12', summary: 'Угроза сцены · ранен', preview: 'Состояние угрозы обновится у игроков как подтверждённый факт.', icon: 'Г' },
  { id: 'scene', group: 'Сцена', name: 'Колокольня в буре', field: 'Описание угрозы', initial: 'Колокол раскачивается над площадью', summary: 'Текущая сцена · 4 участника', preview: 'Описание текущей сцены будет заменено для всех игроков.', icon: 'С' },
  { id: 'decision', group: 'Обязательные решения', name: 'Цена спасения', field: 'Состояние', initial: 'Ожидает ответа Миры', summary: 'Блокирует продолжение разрешения', preview: 'Новое состояние обязательного решения определит, можно ли продолжить.', icon: '!' },
];

const variantInfo: Record<Variant, { name: string; note: string }> = {
  A: { name: 'Шлюз коррекции', note: 'Сначала объект, затем изменение, затем отдельная проверка последствий.' },
  B: { name: 'Двойная перспектива', note: 'Рабочее пространство игрока остаётся ориентиром, admin-слой открывается рядом.' },
  C: { name: 'Приватная летопись', note: 'Журнал и обратимость — главный способ навигации и контроля.' },
};

function readVariant(): Variant {
  const value = new URLSearchParams(location.search).get('variant');
  return value === 'B' || value === 'C' ? value : 'A';
}

function setVariant(variant: Variant) {
  const params = new URLSearchParams(location.search);
  params.set('variant', variant);
  history.replaceState(null, '', `${location.pathname}?${params}`);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function Button(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} />;
}

function SessionHeader({ mode, onToggleMode }: { mode: Mode; onToggleMode: () => void }) {
  return <header className="session-header">
    <a className="brand" href="#main"><span>◆</span><strong>DWEngine</strong></a>
    <div className="campaign"><small>Кампания</small><b>Пепел над Рифтоном</b></div>
    <div className="live"><i /> Сессия 7 · в эфире</div>
    {mode === 'admin'
      ? <div className="private-badge"><span>◈</span><div><b>Режим администратора</b><small>Приватно для владельца</small></div></div>
      : <div className="player-badge"><span>М</span><div><b>Мира Тихая</b><small>Роль игрока</small></div></div>}
    <Button className={mode === 'admin' ? 'exit-mode' : 'enter-mode'} onClick={onToggleMode}>{mode === 'admin' ? 'Вернуться к игре' : 'Режим администратора'}</Button>
    <Button className="avatar" aria-label="Меню игрока">ИШ</Button>
  </header>;
}

function PlayerWorkspace({ onReturn, playerDraft, setPlayerDraft }: { onReturn: () => void; playerDraft: string; setPlayerDraft: (value: string) => void }) {
  return <main id="main" className="player-workspace">
    <section className="story-panel">
      <div className="scene-kicker">КОЛОКОЛЬНЯ В БУРЕ · ХОД МИРЫ</div>
      <article><small>21:43 · Рассказчик</small><h1>Каменная кладка отвечает на гром сухим треском.</h1><p>Над площадью качается колокол. Пепельный гончий прижимается к ступеням, готовясь к прыжку.</p></article>
      <article className="player-event"><small>21:44 · Лада</small><p>«Я удержу дверь. Мира, наверх!»</p></article>
      <div className="decision-card"><b>Обязательное решение</b><span>Какую цену Мира готова заплатить за спасение колокола?</span></div>
    </section>
    <aside className="chat-panel"><header><b>Чат сессии</b><small>Закреплён справа · 34%</small></header><div className="chat-lines"><p><b>Олег</b> Я рядом с лестницей?</p><p><b>Ильяс</b> Да, но между нами гончий.</p></div><label>Черновик намерения<textarea value={playerDraft} onChange={(event) => setPlayerDraft(event.target.value)} /></label><Button>Отправить намерение</Button></aside>
    <div className="return-toast"><span>✓</span><div><b>Роль игрока восстановлена</b><small>Раскладка «Чат справа» и черновик сохранены. Приватные admin-данные выгружены.</small></div><Button onClick={onReturn}>Снова открыть режим</Button></div>
  </main>;
}

function TargetList({ selected, onSelect, values }: { selected: TargetId; onSelect: (id: TargetId) => void; values: Record<TargetId, string> }) {
  return <nav className="target-list" aria-label="Объекты коррекции">
    {targets.map((target, index) => <Button key={target.id} className={selected === target.id ? 'selected' : ''} onClick={() => onSelect(target.id)}>
      <span className="target-icon">{target.icon}</span><span><small>{target.group}</small><b>{target.name}</b><em>{target.field}: {values[target.id]} {target.unit}</em></span><kbd>{index + 1}</kbd>
    </Button>)}
  </nav>;
}

type VariantProps = {
  selected: TargetId;
  select: (id: TargetId) => void;
  target: Target;
  values: Record<TargetId, string>;
  draft: string;
  setDraft: (value: string) => void;
  reason: string;
  setReason: (value: string) => void;
  step: ReviewStep;
  setStep: (step: ReviewStep) => void;
  corrections: Correction[];
  apply: () => void;
  reverse: (correction: Correction) => void;
};

function CorrectionForm({ target, values, draft, setDraft, reason, setReason, step, setStep, apply }: VariantProps) {
  const changed = draft.trim() !== values[target.id].trim();
  return <section className="correction-form">
    <header><div><small>ИЗМЕНЕНИЕ ПОДТВЕРЖДЁННОГО СОСТОЯНИЯ</small><h2>{target.name}</h2><p>{target.summary}</p></div><span className={`step step-${step}`}>{step === 'draft' ? '1 · Черновик' : step === 'review' ? '2 · Проверка' : '✓ Применено'}</span></header>
    <div className="field-comparison">
      <label><span>Подтверждено сейчас</span><input value={values[target.id]} readOnly /></label><span className="arrow">→</span><label><span>После коррекции</span><input value={draft} onChange={(event) => { setDraft(event.target.value); setStep('draft'); }} autoFocus /></label>{target.unit && <small>{target.unit}</small>}
    </div>
    <label className="reason-field"><span>Приватная причина <i>только для владельца</i></span><textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Почему подтверждённое состояние нужно скорректировать?" /></label>
    <div className="public-preview"><span>◉</span><div><small>ЧТО УВИДЯТ ИГРОКИ</small><p>{target.preview}</p><b>Причина и сам факт административной коррекции скрыты.</b></div></div>
    <footer><span>{changed ? 'Есть 1 неподтверждённое изменение' : 'Изменений нет'}</span>{step === 'review' && <Button className="secondary" onClick={() => setStep('draft')}>Назад</Button>}<Button className="primary" disabled={!changed || !reason.trim()} onClick={step === 'review' ? apply : () => setStep('review')}>{step === 'review' ? 'Подтвердить коррекцию' : 'Проверить последствия'}</Button></footer>
  </section>;
}

function Journal({ corrections, reverse, compact = false }: { corrections: Correction[]; reverse: (correction: Correction) => void; compact?: boolean }) {
  return <section className={`journal ${compact ? 'compact' : ''}`}><header><div><small>ТОЛЬКО ВЛАДЕЛЕЦ</small><h2>Приватный журнал</h2></div><span>{corrections.length}</span></header><ol>{corrections.map((entry) => {
    const target = targets.find((item) => item.id === entry.target)!;
    const reversed = corrections.some((item) => item.reverses === entry.id);
    return <li key={entry.id} className={entry.reverses ? 'reversal' : ''}><time>{entry.time}</time><div><b>{entry.reverses ? 'Встречная коррекция' : target.name}</b><p>{entry.field}: <del>{entry.before}</del> → <ins>{entry.after}</ins></p><small>{entry.reason}</small></div>{!entry.reverses && !reversed && <Button onClick={() => reverse(entry)}>Отменить встречной</Button>}{reversed && <span className="reversed-mark">Отменено</span>}</li>;
  })}</ol></section>;
}

function VariantA(props: VariantProps) {
  return <main id="main" className="admin-shell variant-a"><aside className="entity-rail"><div className="rail-title"><small>КОРРЕКТИРОВАТЬ</small><h1>Подтверждённое состояние</h1></div><TargetList selected={props.selected} onSelect={props.select} values={props.values} /><div className="safety-note"><span>◇</span><p><b>Изменения не публикуются как сообщения.</b> Игроки получают только новый подтверждённый факт.</p></div></aside><CorrectionForm {...props} /><Journal corrections={props.corrections} reverse={props.reverse} compact /></main>;
}

function VariantB(props: VariantProps) {
  return <main id="main" className="admin-shell variant-b">
    <section className="context-stage"><div className="admin-ribbon"><span>◈ Приватная перспектива владельца</span><b>Игроки всё ещё видят обычную сессию</b></div><div className="scene-board"><div className="scene-heading"><small>СЦЕНА</small><h1>Колокольня в буре</h1><p>Выберите объект прямо в контексте сцены.</p></div><Button className={`scene-object mira ${props.selected === 'mira' ? 'selected' : ''}`} onClick={() => props.select('mira')}><span>М</span><b>Мира Тихая</b><small>HP {props.values.mira}/18</small></Button><Button className={`scene-object hound ${props.selected === 'hound' ? 'selected' : ''}`} onClick={() => props.select('hound')}><span>Г</span><b>Пепельный гончий</b><small>HP {props.values.hound}/16</small></Button><Button className={`scene-object place ${props.selected === 'scene' ? 'selected' : ''}`} onClick={() => props.select('scene')}><span>С</span><b>Описание сцены</b><small>{props.values.scene}</small></Button><Button className={`scene-object choice ${props.selected === 'decision' ? 'selected' : ''}`} onClick={() => props.select('decision')}><span>!</span><b>Цена спасения</b><small>{props.values.decision}</small></Button></div><div className="player-glimpse"><span>ПЕРСПЕКТИВА ИГРОКОВ</span><p>В истории нет записей об административных коррекциях.</p></div></section>
    <aside className="context-inspector"><div className="inspector-tabs"><Button className="selected">Коррекция</Button><Button>Журнал · {props.corrections.length}</Button></div><CorrectionForm {...props} /></aside>
    <div className="change-tray"><span>Локальный admin-черновик</span><b>{props.target.name} · {props.target.field}</b><small>{props.values[props.target.id]} → {props.draft || '—'}</small></div>
  </main>;
}

function VariantC(props: VariantProps) {
  return <main id="main" className="admin-shell variant-c"><section className="ledger"><header><div><small>ПРИВАТНАЯ ЛЕТОПИСЬ ВЛАДЕЛЬЦА</small><h1>Коррекции кампании</h1><p>Каждое изменение остаётся видимым владельцу и отменяется новой встречной коррекцией.</p></div><Button className="new-correction">＋ Новая коррекция</Button></header><div className="ledger-summary"><div><small>За сессию</small><b>{props.corrections.length}</b></div><div><small>Активных</small><b>{props.corrections.filter((item) => !props.corrections.some((other) => other.reverses === item.id)).length}</b></div><div><small>Встречных</small><b>{props.corrections.filter((item) => item.reverses).length}</b></div><div><small>Последняя позиция</small><b>#1842</b></div></div><Journal corrections={props.corrections} reverse={props.reverse} /></section><aside className="ledger-editor"><div className="target-strip"><small>ОБЪЕКТ КОРРЕКЦИИ</small><TargetList selected={props.selected} onSelect={props.select} values={props.values} /></div><CorrectionForm {...props} /></aside></main>;
}

function PrototypeSwitcher({ variant }: { variant: Variant }) {
  const variants: Variant[] = ['A', 'B', 'C'];
  const cycle = useCallback((offset: number) => setVariant(variants[(variants.indexOf(variant) + offset + variants.length) % variants.length]), [variant]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.matches('input, textarea, [contenteditable="true"]')) return;
      if (event.key === 'ArrowLeft') cycle(-1);
      if (event.key === 'ArrowRight') cycle(1);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [cycle]);
  if (import.meta.env.PROD) return null;
  return <aside className="prototype-switcher" aria-label="Переключатель вариантов"><span>THROWAWAY #17</span><Button onClick={() => cycle(-1)} aria-label="Предыдущий вариант">←</Button><div><b>{variant} — {variantInfo[variant].name}</b><small>{variantInfo[variant].note}</small></div><Button onClick={() => cycle(1)} aria-label="Следующий вариант">→</Button></aside>;
}

export function App() {
  const [variant, setLocalVariant] = useState(readVariant);
  const [mode, setMode] = useState<Mode>('admin');
  const [selected, setSelected] = useState<TargetId>('mira');
  const [values, setValues] = useState<Record<TargetId, string>>({ mira: '6', hound: '12', scene: targets[2].initial, decision: targets[3].initial });
  const [draft, setDraft] = useState('8');
  const [reason, setReason] = useState('Исправляю ошибочно применённый урон от обвала.');
  const [step, setStep] = useState<ReviewStep>('draft');
  const [playerDraft, setPlayerDraft] = useState('Проскальзываю под лапами гончего и бегу к лестнице…');
  const [corrections, setCorrections] = useState<Correction[]>([
    { id: 1, target: 'scene', field: 'Описание угрозы', before: 'Площадь пуста', after: 'Колокол раскачивается над площадью', reason: 'Сцена была подтверждена без угрозы колокола.', time: '21:31' },
    { id: 2, target: 'hound', field: 'HP', before: '16', after: '12', reason: 'Урон Лады не попал в подтверждённое состояние.', time: '21:38' },
  ]);
  useEffect(() => { const listener = () => setLocalVariant(readVariant()); window.addEventListener('popstate', listener); return () => window.removeEventListener('popstate', listener); }, []);
  const target = useMemo(() => targets.find((item) => item.id === selected)!, [selected]);
  const select = (id: TargetId) => { setSelected(id); setDraft(values[id]); setReason(''); setStep('draft'); };
  const apply = () => {
    const before = values[selected];
    const entry: Correction = { id: Date.now(), target: selected, field: target.field, before, after: draft, reason, time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) };
    setValues((current) => ({ ...current, [selected]: draft })); setCorrections((current) => [entry, ...current]); setStep('confirmed');
  };
  const reverse = (entry: Correction) => {
    const reversal: Correction = { id: Date.now(), target: entry.target, field: entry.field, before: values[entry.target], after: entry.before, reason: `Встречная коррекция для записи #${entry.id}.`, time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }), reverses: entry.id };
    setValues((current) => ({ ...current, [entry.target]: entry.before })); setCorrections((current) => [reversal, ...current]);
    if (selected === entry.target) { setDraft(entry.before); setStep('confirmed'); }
  };
  const shared: VariantProps = { selected, select, target, values, draft, setDraft, reason, setReason, step, setStep, corrections, apply, reverse };
  return <div className={`app mode-${mode}`}><SessionHeader mode={mode} onToggleMode={() => setMode(mode === 'admin' ? 'player' : 'admin')} />{mode === 'player' ? <PlayerWorkspace onReturn={() => setMode('admin')} playerDraft={playerDraft} setPlayerDraft={setPlayerDraft} /> : <>{variant === 'A' && <VariantA {...shared} />}{variant === 'B' && <VariantB {...shared} />}{variant === 'C' && <VariantC {...shared} />}</>}<footer className="session-footer"><span>Пепел над Рифтоном</span><nav><Button>История</Button><Button>Персонаж</Button><Button className="selected">Сцена</Button><Button>Карта</Button><Button>Журнал</Button></nav><small>Раскладка: Чат справа · сохранено локально</small></footer>{mode === 'admin' && <output className="state-readout">{variant} · admin/private · {target.name} · {target.field}: {values[selected]} → {draft || '—'} · {step} · записей: {corrections.length}</output>}<PrototypeSwitcher variant={variant} /></div>;
}
