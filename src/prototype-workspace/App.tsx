import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DockviewApi,
  DockviewReact,
  DockviewReadyEvent,
  IDockviewPanelProps,
} from 'dockview-react';

type Variant = 'A' | 'B' | 'C';
type PanelId = 'history' | 'character' | 'party' | 'scene' | 'inventory' | 'moves' | 'map' | 'journal';

const panelMeta: Record<PanelId, { title: string; eyebrow: string; copy: string }> = {
  history: { title: 'История', eyebrow: 'Сессия 12', copy: 'Эйра поднимает фонарь. За дверью слышится ровное дыхание.' },
  character: { title: 'Эйра', eyebrow: 'Персонаж', copy: 'HP 18/21 · Броня 1 · Уровень 3' },
  party: { title: 'Группа', eyebrow: '3 игрока', copy: 'Эйра · Торвен · Мира' },
  scene: { title: 'Сцена', eyebrow: 'Старый акведук', copy: 'Тёмный тоннель, запертая дверь и следы когтей.' },
  inventory: { title: 'Инвентарь', eyebrow: 'Вес 6/10', copy: 'Фонарь · Верёвка · Зелье · 23 монеты' },
  moves: { title: 'Ходы', eyebrow: 'Доступно 7', copy: 'Изучить обстановку · Встать на защиту · Рискнуть' },
  map: { title: 'Карта', eyebrow: 'Открыто 4 места', copy: 'Башня — Акведук — Нижний рынок — Врата' },
  journal: { title: 'Журнал', eyebrow: '8 записей', copy: 'Обещание кузнецу · Символ ворона · Пропавший караван' },
};

const variants: Record<Variant, { name: string; note: string }> = {
  A: { name: 'Рамка с нижним launcher', note: 'Header и Footer образуют устойчивую рамку вокруг всей раскладки.' },
  B: { name: 'Командная полоса слева', note: 'Панели открываются из вертикального launcher; footer остаётся только статусным.' },
  C: { name: 'Контекстная консоль', note: 'Launcher и keyboard-команды объединены в широкую нижнюю консоль.' },
};

function Panel({ params }: IDockviewPanelProps<{ panelId: PanelId }>) {
  const meta = panelMeta[params.panelId];
  return (
    <article className={`panel-content panel-${params.panelId}`} tabIndex={0} aria-label={`Панель ${meta.title}`}>
      <span className="panel-eyebrow">{meta.eyebrow}</span>
      <h2>{meta.title}</h2>
      <p>{meta.copy}</p>
      {params.panelId === 'history' && (
        <div className="story-stack">
          <p><strong>Торвен</strong> прижимается к каменной стене и слушает.</p>
          <p className="narration">Свод отзывается глухим ударом. Spotlight переходит к Мире.</p>
          <label>Намерение персонажа<textarea defaultValue="Я проверяю петли двери и ищу ловушку…" /></label>
        </div>
      )}
    </article>
  );
}

const components = { panel: Panel };

function seed(api: DockviewApi, variant: Variant) {
  api.clear();
  if (variant === 'A') {
    api.addPanel({ id: 'history', component: 'panel', title: 'История', params: { panelId: 'history' }, minimumWidth: 360 });
    api.addPanel({ id: 'character', component: 'panel', title: 'Персонаж', params: { panelId: 'character' }, position: { referencePanel: 'history', direction: 'left' }, initialWidth: 260 });
    api.addPanel({ id: 'scene', component: 'panel', title: 'Сцена', params: { panelId: 'scene' }, position: { referencePanel: 'history', direction: 'right' }, initialWidth: 280 });
    api.addPanel({ id: 'map', component: 'panel', title: 'Карта', params: { panelId: 'map' }, position: { referencePanel: 'scene' } });
  } else if (variant === 'B') {
    api.addPanel({ id: 'history', component: 'panel', title: 'История', params: { panelId: 'history' }, minimumWidth: 420 });
    api.addPanel({ id: 'scene', component: 'panel', title: 'Сцена', params: { panelId: 'scene' }, position: { referencePanel: 'history', direction: 'below' }, initialHeight: 190 });
    api.addPanel({ id: 'party', component: 'panel', title: 'Группа', params: { panelId: 'party' }, position: { referencePanel: 'history', direction: 'right' }, initialWidth: 280 });
    api.addPanel({ id: 'character', component: 'panel', title: 'Персонаж', params: { panelId: 'character' }, position: { referencePanel: 'party' } });
  } else {
    api.addPanel({ id: 'history', component: 'panel', title: 'История', params: { panelId: 'history' }, minimumWidth: 440 });
    api.addPanel({ id: 'map', component: 'panel', title: 'Карта', params: { panelId: 'map' }, position: { referencePanel: 'history', direction: 'left' }, initialWidth: 340 });
    api.addPanel({ id: 'journal', component: 'panel', title: 'Журнал', params: { panelId: 'journal' }, position: { referencePanel: 'map' } });
    api.addPanel({ id: 'scene', component: 'panel', title: 'Сцена', params: { panelId: 'scene' }, floating: { position: { right: 32, top: 32 }, width: 320, height: 240 } });
  }
}

function Launcher({ open, compact = false }: { open: (id: PanelId, mode?: 'dock' | 'tab' | 'float') => void; compact?: boolean }) {
  return (
    <nav className={compact ? 'launcher launcher-compact' : 'launcher'} aria-label="Launcher панелей">
      {(Object.keys(panelMeta) as PanelId[]).map((id) => (
        <button key={id} onClick={() => open(id)} title={`Открыть панель «${panelMeta[id].title}»`}>
          <span aria-hidden="true">{panelMeta[id].title.slice(0, 1)}</span>{compact ? null : panelMeta[id].title}
        </button>
      ))}
    </nav>
  );
}

function PrototypeSwitcher({ variant }: { variant: Variant }) {
  const keys: Variant[] = ['A', 'B', 'C'];
  const go = useCallback((step: number) => {
    const next = keys[(keys.indexOf(variant) + step + keys.length) % keys.length];
    const url = new URL(window.location.href);
    url.searchParams.set('variant', next);
    window.location.href = url.toString();
  }, [variant]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable) return;
      if (event.key === 'ArrowLeft') go(-1);
      if (event.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [go]);

  if (import.meta.env.PROD) return null;
  return (
    <div className="prototype-switcher" aria-label="Переключатель вариантов">
      <button onClick={() => go(-1)} aria-label="Предыдущий вариант">←</button>
      <strong>{variant} — {variants[variant].name}</strong>
      <button onClick={() => go(1)} aria-label="Следующий вариант">→</button>
    </div>
  );
}

export function App() {
  const raw = new URLSearchParams(window.location.search).get('variant');
  const variant: Variant = raw === 'B' || raw === 'C' ? raw : 'A';
  const apiRef = useRef<DockviewApi | null>(null);
  const hiddenRef = useRef<PanelId[]>([]);
  const snapshotRef = useRef<ReturnType<DockviewApi['toJSON']> | null>(null);
  const launcherRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState('Инициализация раскладки…');

  const describe = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    const floating = api.groups.filter((group) => group.api.location.type === 'floating').length;
    setState(`${api.panels.length} пан. · ${api.groups.length} групп · floating ${floating} · скрыто ${hiddenRef.current.length}`);
  }, []);

  const open = useCallback((id: PanelId, mode: 'dock' | 'tab' | 'float' = 'dock') => {
    const api = apiRef.current;
    if (!api) return;
    const existing = api.getPanel(id);
    if (existing) {
      if (mode === 'float' && existing.api.location.type !== 'floating') {
        api.addFloatingGroup(existing, { x: 72, y: 56, width: 340, height: 250 });
        describe();
        return;
      }
      existing.api.setActive();
      return;
    }
    const active = api.activePanel;
    api.addPanel({
      id,
      component: 'panel',
      title: panelMeta[id].title,
      params: { panelId: id },
      ...(mode === 'float'
        ? { floating: { position: { left: 72, top: 56 }, width: 340, height: 250 } }
        : active
          ? { position: { referencePanel: active, direction: mode === 'tab' ? 'within' : 'right' } }
          : {}),
    });
    hiddenRef.current = hiddenRef.current.filter((panel) => panel !== id);
    describe();
  }, [describe]);

  const hideActive = () => {
    const api = apiRef.current;
    const panel = api?.activePanel;
    if (!api || !panel) return;
    hiddenRef.current = [...hiddenRef.current.filter((id) => id !== panel.id), panel.id as PanelId];
    api.removePanel(panel);
    describe();
  };

  const restore = () => {
    const id = hiddenRef.current.at(-1);
    if (id) open(id);
  };

  const saveLayout = () => {
    const api = apiRef.current;
    if (!api) return;
    snapshotRef.current = api.toJSON();
    setState((current) => `${current} · снимок сохранён`);
  };

  const loadLayout = () => {
    const api = apiRef.current;
    if (!api || !snapshotRef.current) return;
    api.fromJSON(snapshotRef.current);
    describe();
  };

  const onReady = (event: DockviewReadyEvent) => {
    apiRef.current = event.api;
    seed(event.api, variant);
    event.api.onDidLayoutChange(describe);
    describe();
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.altKey && event.key === '1') {
        event.preventDefault();
        launcherRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
      }
      if (event.altKey && event.key === 'Delete') hideActive();
      if (event.altKey && event.key.toLowerCase() === 'r') restore();
      if (event.altKey && event.key === ']') apiRef.current?.moveToNext({ includePanel: true });
      if (event.altKey && event.key === '[') apiRef.current?.moveToPrevious({ includePanel: true });
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  const controls = (
    <div className="workspace-controls">
      <button onClick={() => open('journal', 'tab')}>+ вкладкой</button>
      <button onClick={() => open('map', 'float')}>+ floating</button>
      <button onClick={hideActive}>Скрыть активную</button>
      <button onClick={restore} disabled={!hiddenRef.current.length}>Вернуть</button>
      <button onClick={saveLayout}>Сохранить layout</button>
      <button onClick={loadLayout} disabled={!snapshotRef.current}>Восстановить layout</button>
      <button onClick={() => apiRef.current && seed(apiRef.current, variant)}>Сбросить</button>
    </div>
  );

  return (
    <main className={`app-shell variant-${variant}`}>
      <header className="app-header">
        <div><span className="prototype-flag">PROTOTYPE · ISSUE #5</span><h1>Тени над Вольным портом</h1></div>
        <div className="session-status"><i /> Сессия активна · Spotlight: Мира</div>
        {variant === 'A' && controls}
      </header>

      {variant === 'B' && <aside className="side-rail" ref={launcherRef}><Launcher open={open} compact />{controls}</aside>}

      <section className="workspace" aria-label="Рабочее пространство игровой сессии">
        <DockviewReact
          className="dockview-theme-light"
          components={components}
          onReady={onReady}
          floatingGroupBounds="boundedWithinViewport"
        />
      </section>

      <footer className="app-footer">
        {variant === 'A' && <div ref={launcherRef}><Launcher open={open} /></div>}
        {variant === 'B' && <span className="footer-note">Alt+1 — launcher · Alt+[ / ] — панели</span>}
        {variant === 'C' && <div className="console" ref={launcherRef}><Launcher open={open} />{controls}</div>}
        <output aria-live="polite">{state}</output>
      </footer>
      <PrototypeSwitcher variant={variant} />
    </main>
  );
}
