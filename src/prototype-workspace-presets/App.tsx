import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from 'react-aria-components';

type Variant = 'A' | 'B' | 'C';
type Preset = 'central' | 'right';
type PanelId = 'character' | 'party' | 'scene' | 'inventory' | 'moves' | 'map' | 'journal';

const variants: Record<Variant, { name: string; note: string }> = {
  A: { name: 'Направляющая рамка', note: 'Явные зоны и спокойная центральная хроника' },
  B: { name: 'Пространственный стол', note: 'Карта и инструменты ощущаются как рабочая поверхность' },
  C: { name: 'Собранный фокус', note: 'Меньше рамок, активная задача важнее структуры панелей' },
};

const panelNames: Record<PanelId, string> = {
  character: 'Персонаж', party: 'Группа', scene: 'Сцена', inventory: 'Инвентарь',
  moves: 'Ходы', map: 'Карта', journal: 'Журнал',
};

const defaults: Record<Preset, PanelId[]> = {
  central: ['character', 'scene', 'party'],
  right: ['map', 'scene', 'character', 'inventory'],
};

function setParams(values: Record<string, string>) {
  const url = new URL(window.location.href);
  Object.entries(values).forEach(([key, value]) => url.searchParams.set(key, value));
  window.history.replaceState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function useRouteState() {
  const read = () => {
    const query = new URLSearchParams(window.location.search);
    return {
      variant: (['A', 'B', 'C'].includes(query.get('variant') ?? '') ? query.get('variant') : 'A') as Variant,
      preset: (query.get('preset') === 'right' ? 'right' : 'central') as Preset,
    };
  };
  const [route, setRoute] = useState(read);
  useEffect(() => { const update = () => setRoute(read()); window.addEventListener('popstate', update); return () => window.removeEventListener('popstate', update); }, []);
  return route;
}

function Story({ compact = false }: { compact?: boolean }) {
  return <section className={`story ${compact ? 'compact' : ''}`} aria-label="Игровая история">
    <header><span className="eyebrow">Сессия 12 · Старый акведук</span><h2>Печать под мостовой</h2></header>
    <article><span className="portrait">✦</span><div><strong>Рассказчик</strong><p>Каменная дверь поддаётся не сразу. Из щели тянет холодом, и пламя фонаря на миг становится синим.</p></div></article>
    <article><span className="portrait">Э</span><div><strong>Эйра · действие</strong><p>Я провожу пальцами вдоль руны и ищу место, где линия была перебита.</p></div></article>
    <aside className="decision"><span>Обязательное решение</span><strong>Кто понесёт древний ключ?</strong><Button className="link-button">Ответить →</Button></aside>
    <form className="composer"><label><span>Намерение Эйры</span><textarea defaultValue="Я осторожно проверяю печать над косяком." /></label><Button className="primary">Отправить</Button></form>
  </section>;
}

function Panel({ id, active, onClose }: { id: PanelId; active: boolean; onClose: () => void }) {
  const content: Record<PanelId, string> = {
    character: 'Эйра · Волшебница · ОЗ 17/19', party: 'Торвен, Мира и Бран рядом', scene: 'Холод · древняя печать · шум за дверью',
    inventory: 'Древний ключ · 2 зелья · 7 монет', moves: 'Изучить обстановку · Распознать чары', map: 'Акведук / северный шлюз / закрытая галерея', journal: '28 подтверждённых игровых событий',
  };
  return <section className={`tool-panel ${active ? 'active' : ''}`} aria-label={panelNames[id]}>
    <header><span className="pixel" aria-hidden="true">◆</span><strong>{panelNames[id]}</strong><Button aria-label={`Скрыть ${panelNames[id]}`} className="icon-button" onPress={onClose}>×</Button></header>
    <p>{content[id]}</p><small>Панель можно объединить во вкладку или переместить командой.</small>
  </section>;
}

function Launcher({ open, onToggle }: { open: PanelId[]; onToggle: (id: PanelId) => void }) {
  return <nav className="launcher" aria-label="Панели рабочего пространства">
    {(Object.keys(panelNames) as PanelId[]).map((id, index) => <Button key={id} className={open.includes(id) ? 'open' : ''} onPress={() => onToggle(id)}><span>{index + 1}</span>{panelNames[id]}</Button>)}
  </nav>;
}

function Workspace({ variant, preset }: { variant: Variant; preset: Preset }) {
  const [open, setOpen] = useState<PanelId[]>(defaults[preset]);
  const [active, setActive] = useState<PanelId>(defaults[preset][0]);
  const [bottom, setBottom] = useState(preset === 'central');
  const [arranging, setArranging] = useState(false);
  const [chatWidth, setChatWidth] = useState(40);

  useEffect(() => { setOpen(defaults[preset]); setActive(defaults[preset][0]); setBottom(preset === 'central'); setChatWidth(40); }, [preset]);
  const toggle = (id: PanelId) => setOpen((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const reset = () => { setOpen(defaults[preset]); setActive(defaults[preset][0]); setBottom(preset === 'central'); setChatWidth(40); setArranging(false); };
  const moveActive = (direction: -1 | 1) => {
    if (!open.length) return;
    const index = Math.max(0, open.indexOf(active));
    setActive(open[(index + direction + open.length) % open.length]);
  };

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.matches('input, textarea, [contenteditable="true"]')) return;
      if (event.altKey && event.key === 'ArrowRight') { event.preventDefault(); moveActive(1); }
      if (event.altKey && event.key === 'ArrowLeft') { event.preventDefault(); moveActive(-1); }
      if (event.altKey && event.key.toLowerCase() === 'r') { event.preventDefault(); reset(); }
      if (event.altKey && /^[1-7]$/.test(event.key)) { event.preventDefault(); toggle((Object.keys(panelNames) as PanelId[])[Number(event.key) - 1]); }
    };
    window.addEventListener('keydown', keyboard); return () => window.removeEventListener('keydown', keyboard);
  });

  const panels = useMemo(() => open.map((id) => <Panel key={id} id={id} active={id === active} onClose={() => toggle(id)} />), [open, active]);
  return <div className={`workspace variant-${variant.toLowerCase()} preset-${preset} ${arranging ? 'arranging' : ''}`} style={{ '--chat-width': `${chatWidth}%` } as React.CSSProperties}>
    <header className="app-header"><div className="brand"><span>◆</span><strong>DWEngine</strong><small>Тени над Вольным портом</small></div><div className="session-state"><i /> Сессия активна · Spotlight: Мира</div><Button className="safety">Пауза</Button><div className="account">Ильяс · Эйра</div></header>
    <div className="workspace-body">
      {preset === 'central' ? <>
        <aside className="dock left-dock" aria-label="Левая зона панелей">{panels.slice(0, 1)}{arranging && <span className="drop-zone">Закрепить слева</span>}</aside>
        <main className="central-stage"><Story />{bottom && <section className="bottom-dock"><Panel id="journal" active={active === 'journal'} onClose={() => setBottom(false)} />{arranging && <span className="drop-zone">Объединить снизу</span>}</section>}</main>
        <aside className="dock right-dock" aria-label="Правая зона панелей">{panels.slice(1)}{arranging && <span className="drop-zone">Закрепить справа</span>}</aside>
      </> : <>
        <main className="tool-canvas"><header><div><span className="eyebrow">Рабочая область</span><h1>Старый акведук</h1></div><Button className="secondary" onPress={() => setArranging(!arranging)}>{arranging ? 'Готово' : 'Настроить'}</Button></header><div className="canvas-grid">{panels}{arranging && <><span className="drop-zone zone-wide">Объединить во вкладки</span><span className="drop-zone">Оставить floating</span></>}</div></main>
        <aside className="fixed-chat"><Story compact /></aside>
      </>}
    </div>
    <footer className="workspace-footer">
      <Launcher open={open} onToggle={toggle} />
      <div className="layout-actions"><Button className={arranging ? 'active' : ''} onPress={() => setArranging(!arranging)}>⌘ Раскладка</Button>{preset === 'central' && <Button onPress={() => setBottom(!bottom)}>{bottom ? 'Скрыть низ' : 'Открыть низ'}</Button>}<Button onPress={reset}>↺ Сбросить</Button></div>
      {preset === 'right' && <label className="width-control">Чат {chatWidth}%<input aria-label="Ширина чата" type="range" min="36" max="42" value={chatWidth} onChange={(event) => setChatWidth(Number(event.target.value))} /></label>}
    </footer>
    <output className="state-readout">{variants[variant].name} · {preset === 'central' ? 'центральная история' : 'чат справа'} · открыто {open.length} · активно: {panelNames[active]} · Alt+←/→, Alt+1…7, Alt+R</output>
  </div>;
}

function Switcher({ variant, preset }: { variant: Variant; preset: Preset }) {
  const keys: Variant[] = ['A', 'B', 'C'];
  const cycle = useCallback((step: number) => setParams({ variant: keys[(keys.indexOf(variant) + step + keys.length) % keys.length] }), [variant]);
  useEffect(() => { const arrows = (event: KeyboardEvent) => { const target = event.target as HTMLElement; if (target.matches('input, textarea, [contenteditable="true"]') || event.altKey) return; if (event.key === 'ArrowLeft') cycle(-1); if (event.key === 'ArrowRight') cycle(1); }; window.addEventListener('keydown', arrows); return () => window.removeEventListener('keydown', arrows); }, [cycle]);
  return <aside className="prototype-switcher" aria-label="Переключатель прототипа"><span className="prototype-label">THROWAWAY #9</span><Button onPress={() => cycle(-1)}>←</Button><div><strong>{variant} — {variants[variant].name}</strong><small>{variants[variant].note}</small></div><Button onPress={() => cycle(1)}>→</Button><span className="divider" /><Button className={preset === 'central' ? 'selected' : ''} onPress={() => setParams({ preset: 'central' })}>Центральная история</Button><Button className={preset === 'right' ? 'selected' : ''} onPress={() => setParams({ preset: 'right' })}>Чат справа</Button></aside>;
}

export function App() {
  const { variant, preset } = useRouteState();
  return <><Workspace key={`${variant}-${preset}`} variant={variant} preset={preset} /><Switcher variant={variant} preset={preset} /></>;
}
