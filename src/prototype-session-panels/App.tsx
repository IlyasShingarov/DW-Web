import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from 'react-aria-components';

type Variant = 'A' | 'B' | 'C';
type Size = 'compact' | 'regular' | 'wide';
type Placement = 'tab' | 'docked' | 'floating';
type PanelId = 'character' | 'party' | 'scene' | 'inventory' | 'moves' | 'map' | 'journal';

type PanelData = {
  name: string;
  icon: string;
  summary: string;
  signal: string;
  action: string;
};

const panelOrder: PanelId[] = ['character', 'party', 'scene', 'inventory', 'moves', 'map', 'journal'];
const panels: Record<PanelId, PanelData> = {
  character: { name: 'Персонаж', icon: 'Э', summary: 'Эйра · Волшебница 4', signal: '17 / 19 ОЗ · 6 опыта', action: 'Открыть лист' },
  party: { name: 'Группа', icon: '◈', summary: 'Торвен, Мира и Бран', signal: 'Мира в Spotlight', action: 'Показать связи' },
  scene: { name: 'Сцена', icon: '◆', summary: 'Печать под мостовой', signal: 'Холод · шум · древняя печать', action: 'К участникам' },
  inventory: { name: 'Инвентарь', icon: '▣', summary: 'Вес 7 / 10', signal: 'Древний ключ · 2 зелья', action: 'Показать всё' },
  moves: { name: 'Ходы', icon: '✦', summary: '3 подходящих хода', signal: 'Изучить обстановку', action: 'Подставить ход' },
  map: { name: 'Карта', icon: '⌁', summary: 'Старый акведук', signal: '2 известных выхода', action: 'Открыть метки' },
  journal: { name: 'Журнал', icon: '≡', summary: '28 игровых событий', signal: '3 новых с прошлой сцены', action: 'Перейти к новым' },
};

const variants: Record<Variant, { name: string; note: string }> = {
  A: { name: 'Контекстный инспектор', note: 'Один инструмент подробно, остальные — одним взглядом' },
  B: { name: 'Командный стол', note: 'Несколько равноправных инструментов видны одновременно' },
  C: { name: 'Слой сцены', note: 'Карта — поверхность, панели открываются по краям и поверх' },
};

const sizes: Record<Size, string> = { compact: 'Узкая', regular: 'Обычная', wide: 'Широкая' };
const placements: Record<Placement, string> = { tab: 'Вкладка', docked: 'Закрепить', floating: 'Поверх' };

function readRoute() {
  const query = new URLSearchParams(window.location.search);
  const rawVariant = query.get('variant');
  const rawSize = query.get('size');
  return {
    variant: (rawVariant === 'B' || rawVariant === 'C' ? rawVariant : 'A') as Variant,
    size: (rawSize === 'compact' || rawSize === 'wide' ? rawSize : 'regular') as Size,
  };
}

function setRoute(values: Partial<{ variant: Variant; size: Size }>) {
  const url = new URL(window.location.href);
  Object.entries(values).forEach(([key, value]) => url.searchParams.set(key, value));
  window.history.replaceState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function useRoute() {
  const [route, setCurrent] = useState(readRoute);
  useEffect(() => {
    const update = () => setCurrent(readRoute());
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  return route;
}

function PanelHeader({ id, active, onSelect }: { id: PanelId; active: boolean; onSelect: () => void }) {
  const panel = panels[id];
  return <Button className={`panel-header ${active ? 'active' : ''}`} onPress={onSelect}>
    <span className="panel-icon" aria-hidden="true">{panel.icon}</span>
    <span><strong>{panel.name}</strong><small>{panel.summary}</small></span>
    <span className="chevron" aria-hidden="true">{active ? '−' : '+'}</span>
  </Button>;
}

function CharacterContent() {
  return <div className="panel-content character-content">
    <div className="portrait" aria-label="Портрет Эйры">Э</div>
    <div><span className="overline">Волшебница · уровень 4</span><h3>Эйра из Башни Ветров</h3><div className="meter"><i style={{ width: '89%' }} /><span>ОЗ 17 / 19</span></div></div>
    <dl><div><dt>Сила</dt><dd>8 <b>−1</b></dd></div><div><dt>Ловкость</dt><dd>13 <b>+1</b></dd></div><div><dt>Интеллект</dt><dd>18 <b>+3</b></dd></div></dl>
    <aside><strong>Состояние</strong><span>Подготовлена «Невидимая нить»</span></aside>
  </div>;
}

function PartyContent() {
  return <div className="panel-content party-content">
    {['Мира · Следопыт · Spotlight', 'Торвен · Воин · рядом', 'Бран · Бард · рядом'].map((member, index) => <div className="member" key={member}><span>{['М', 'Т', 'Б'][index]}</span><strong>{member.split(' · ')[0]}</strong><small>{member.split(' · ').slice(1).join(' · ')}</small><i className={index === 0 ? 'online spotlight' : 'online'} /></div>)}
    <div className="bond"><span>Связь с Мирой</span><strong>«Она знает, почему погас маяк»</strong></div>
  </div>;
}

function SceneContent() {
  return <div className="panel-content scene-content"><span className="overline">Сцена 04 · Старый акведук</span><h3>Печать под мостовой</h3><p>Каменная дверь дрожит от ударов с другой стороны. Руны вокруг замка гаснут одна за другой.</p><div className="chips"><span>холод</span><span>древняя печать</span><span>шум за дверью</span></div><div className="scene-facts"><span><b>4</b> участника</span><span><b>1</b> угроза</span><span><b>2</b> объекта</span></div></div>;
}

function InventoryContent() {
  const items = [['⌘', 'Древний ключ', 'сюжетный'], ['✣', 'Зелье лечения', '2'], ['⌁', 'Верёвка', '1 вес'], ['◇', 'Монеты', '7']];
  return <div className="panel-content inventory-content"><div className="load"><span>Нагрузка</span><strong>7 / 10</strong><i><b style={{ width: '70%' }} /></i></div>{items.map(([icon, name, meta]) => <button key={name}><span>{icon}</span><strong>{name}</strong><small>{meta}</small></button>)}</div>;
}

function MovesContent() {
  return <div className="panel-content moves-content"><div className="suggestion"><span className="overline">Подходит к намерению</span><strong>Изучить обстановку</strong><p>Когда внимательно изучаешь опасную ситуацию, брось +ИНТ.</p><Button>Подставить в намерение</Button></div><button><strong>Распознать чары</strong><small>Особый ход Эйры</small></button><button><strong>Бросить вызов опасности</strong><small>Основной ход</small></button></div>;
}

function MapContent() {
  return <div className="panel-content map-content"><div className="map-canvas" role="img" aria-label="Схема Старого акведука"><span className="room room-a">Северный<br />шлюз</span><i className="path path-a" /><span className="room room-b active">Печать</span><i className="path path-b" /><span className="room room-c">Галерея<br />?</span><span className="map-party">◆</span></div><div className="map-legend"><span>◆ Группа</span><span>● Известно</span><span>◇ Не исследовано</span></div></div>;
}

function JournalContent() {
  return <div className="panel-content journal-content"><ol><li><time>21:42</time><span><strong>Эйра изучила печать</strong><small>Причина: намерение игрока</small></span></li><li><time>21:43</time><span><strong>Сработал ход «Изучить обстановку»</strong><small>Результат 9 · частичный успех</small></span></li><li><time>21:44</time><span><strong>Открыт северный шлюз</strong><small>Подтверждённое игровое событие</small></span></li></ol></div>;
}

function PanelBody({ id }: { id: PanelId }) {
  const bodies: Record<PanelId, React.ReactNode> = { character: <CharacterContent />, party: <PartyContent />, scene: <SceneContent />, inventory: <InventoryContent />, moves: <MovesContent />, map: <MapContent />, journal: <JournalContent /> };
  return <>{bodies[id]}</>;
}

function ExpandedPanel({ id, placement, onPlacement }: { id: PanelId; placement: Placement; onPlacement: (value: Placement) => void }) {
  return <section className={`expanded-panel panel-${id}`} aria-label={`Панель «${panels[id].name}»`}>
    <header><div><span className="panel-icon">{panels[id].icon}</span><span><small>Панель</small><h2>{panels[id].name}</h2></span></div><nav aria-label="Размещение панели">{(Object.keys(placements) as Placement[]).map((value) => <Button key={value} className={placement === value ? 'selected' : ''} onPress={() => onPlacement(value)}>{placements[value]}</Button>)}</nav></header>
    <PanelBody id={id} />
    <footer><span>{panels[id].signal}</span><Button>{panels[id].action}</Button></footer>
  </section>;
}

function MiniPanel({ id, active, onSelect }: { id: PanelId; active: boolean; onSelect: () => void }) {
  return <section className={`mini-panel ${active ? 'active' : ''}`}><PanelHeader id={id} active={active} onSelect={onSelect} /><p>{panels[id].signal}</p><Button onPress={onSelect}>{panels[id].action} →</Button></section>;
}

function VariantA(props: WorkspaceProps) {
  const { active, setActive, placement, setPlacement } = props;
  return <div className="layout-a"><aside className="context-rail"><header><span className="overline">Быстрый обзор</span><strong>Инструменты сессии</strong></header>{panelOrder.map((id) => <PanelHeader key={id} id={id} active={id === active} onSelect={() => setActive(id)} />)}</aside><main><div className="context-line"><span>Контекст намерения</span><strong>Эйра изучает древнюю печать</strong><small>Панель меняется только по явному выбору</small></div><ExpandedPanel id={active} placement={placement} onPlacement={setPlacement} /></main><aside className="glance-column"><span className="overline">Не терять из виду</span>{panelOrder.filter((id) => id !== active).slice(0, 3).map((id) => <MiniPanel key={id} id={id} active={false} onSelect={() => setActive(id)} />)}</aside></div>;
}

function VariantB(props: WorkspaceProps) {
  const { active, setActive, placement, setPlacement } = props;
  return <div className="layout-b"><header className="table-toolbar"><div><span className="overline">Командный стол</span><h1>Печать под мостовой</h1></div><div><span>7 панелей · 1 обновление</span><Button>Настроить стол</Button></div></header><main className="panel-grid">{panelOrder.map((id) => id === active ? <ExpandedPanel key={id} id={id} placement={placement} onPlacement={setPlacement} /> : <MiniPanel key={id} id={id} active={false} onSelect={() => setActive(id)} />)}</main></div>;
}

function VariantC(props: WorkspaceProps) {
  const { active, setActive, placement, setPlacement } = props;
  return <div className="layout-c"><main className="scene-surface"><div className="surface-heading"><span className="overline">Рабочая поверхность сцены</span><h1>Старый акведук</h1><p>Карта и подтверждённые факты остаются на месте, инструменты не меняют масштаб поверхности.</p></div><MapContent /><div className="scene-card"><span>Текущая угроза</span><strong>Печать теряет силу</strong><small>Следующее изменение через 2 события</small></div><ExpandedPanel id={active} placement={placement} onPlacement={setPlacement} /></main><nav className="edge-tools" aria-label="Инструменты сцены">{panelOrder.map((id) => <Button key={id} className={id === active ? 'active' : ''} onPress={() => setActive(id)}><span>{panels[id].icon}</span><small>{panels[id].name}</small></Button>)}</nav></div>;
}

type WorkspaceProps = { active: PanelId; setActive: (id: PanelId) => void; placement: Placement; setPlacement: (value: Placement) => void };

function SessionHeader() {
  return <header className="session-header"><div className="brand"><span>◆</span><strong>DWEngine</strong><small>Тени над Вольным портом</small></div><div className="session-status"><i /> Сессия активна <span>Spotlight: Мира</span></div><Button className="safety">Пауза</Button><strong className="account">Ильяс · Эйра</strong></header>;
}

function Workspace({ variant, size }: { variant: Variant; size: Size }) {
  const [active, setActive] = useState<PanelId>('character');
  const [placement, setPlacement] = useState<Placement>('docked');
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.matches('input, textarea, [contenteditable="true"]')) return;
      if (event.altKey && /^[1-7]$/.test(event.key)) {
        event.preventDefault();
        setActive(panelOrder[Number(event.key) - 1]);
      }
      if (event.key === 'Escape') setPlacement('docked');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const props = useMemo(() => ({ active, setActive, placement, setPlacement }), [active, placement]);
  return <div className={`prototype variant-${variant.toLowerCase()} size-${size} placement-${placement}`}><SessionHeader /><div className="workspace-host">{variant === 'A' && <VariantA {...props} />}{variant === 'B' && <VariantB {...props} />}{variant === 'C' && <VariantC {...props} />}</div><footer className="session-footer"><nav><Button className="selected">Панели</Button><Button>История</Button><Button>Намерение</Button></nav><span>Alt+1…7 — открыть панель · Esc — вернуть закрепление</span></footer><output className="state-readout">Вариант {variant} · {sizes[size]} зона · {panels[active].name} раскрыта · {placements[placement]}</output></div>;
}

function PrototypeSwitcher({ variant, size }: { variant: Variant; size: Size }) {
  const keys: Variant[] = ['A', 'B', 'C'];
  const cycle = useCallback((step: number) => setRoute({ variant: keys[(keys.indexOf(variant) + step + keys.length) % keys.length] }), [variant]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.matches('input, textarea, [contenteditable="true"]') || event.altKey) return;
      if (event.key === 'ArrowLeft') cycle(-1);
      if (event.key === 'ArrowRight') cycle(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cycle]);
  if (import.meta.env.PROD) return null;
  return <aside className="prototype-switcher" aria-label="Переключатель прототипа"><span className="throwaway">THROWAWAY #12</span><Button onPress={() => cycle(-1)} aria-label="Предыдущий вариант">←</Button><div><strong>{variant} — {variants[variant].name}</strong><small>{variants[variant].note}</small></div><Button onPress={() => cycle(1)} aria-label="Следующий вариант">→</Button><i /><nav aria-label="Размер зоны панели">{(Object.keys(sizes) as Size[]).map((value) => <Button key={value} className={size === value ? 'selected' : ''} onPress={() => setRoute({ size: value })}>{sizes[value]}</Button>)}</nav></aside>;
}

export function App() {
  const { variant, size } = useRoute();
  return <><Workspace variant={variant} size={size} /><PrototypeSwitcher variant={variant} size={size} /></>;
}
