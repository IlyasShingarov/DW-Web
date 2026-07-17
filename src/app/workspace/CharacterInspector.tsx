import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import type { CharacterSheetView } from '../runtime/contracts';
import { PANEL_LABELS, isInspectorPanelId, type PanelId, type PanelPlacement } from './panelLayout';

function formatModifier(modifier: number): string {
  return modifier > 0 ? `+${modifier}` : String(modifier);
}

function CharacterSheetBody({
  character,
  density,
}: {
  character: CharacterSheetView;
  density: 'compact' | 'expanded' | 'full';
}) {
  const hpRatio =
    character.hitPoints.max > 0
      ? Math.min(100, Math.round((character.hitPoints.current / character.hitPoints.max) * 100))
      : 0;

  return (
    <div className={`panel-content character-content density-${density}`}>
      <div className="portrait" aria-hidden="true">
        {character.name.slice(0, 1)}
      </div>
      <div>
        <p className="overline">
          {character.classLabel} · уровень {character.level}
        </p>
        <h3>{character.name}</h3>
        <div
          className="meter"
          role="meter"
          aria-label="Очки здоровья"
          aria-valuemin={0}
          aria-valuemax={character.hitPoints.max}
          aria-valuenow={character.hitPoints.current}
        >
          <i style={{ width: `${hpRatio}%` }} />
          <span>
            ОЗ {character.hitPoints.current} / {character.hitPoints.max}
          </span>
        </div>
      </div>

      {density !== 'compact' && character.stats.length > 0 ? (
        <dl className="character-stats" aria-label="Характеристики">
          {character.stats.map((stat) => (
            <div key={stat.name}>
              <dt>{stat.name}</dt>
              <dd>
                {stat.score} <b>{formatModifier(stat.modifier)}</b>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {density !== 'compact' ? (
        <>
          {character.resources.length > 0 ? (
            <dl className="character-resources" aria-label="Ресурсы">
              {character.resources.map((resource) => (
                <div key={resource.name}>
                  <dt>{resource.name}</dt>
                  <dd>{resource.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          <aside className="character-states" aria-label="Состояния">
            <strong>Состояния</strong>
            <ul>
              {character.states.length === 0 ? (
                <li>Особых состояний нет</li>
              ) : (
                character.states.map((state) => <li key={state}>{state}</li>)
              )}
            </ul>
          </aside>

          <dl className="character-bonds" aria-label="Связи и опыт">
            <div>
              <dt>Связи</dt>
              <dd>
                <ul>
                  {character.bonds.length === 0 ? (
                    <li>Связи ещё не отмечены</li>
                  ) : (
                    character.bonds.map((bond) => <li key={bond}>{bond}</li>)
                  )}
                </ul>
              </dd>
            </div>
            <div>
              <dt>Опыт</dt>
              <dd>{character.experience}</dd>
            </div>
          </dl>
        </>
      ) : null}

      {density === 'full' ? (
        <dl className="character-look" aria-label="Облик">
          <div>
            <dt>Облик</dt>
            <dd>{character.look || 'Облик не описан'}</dd>
          </div>
        </dl>
      ) : null}
    </div>
  );
}

export function CharacterInspector({
  character,
  expanded,
  placement,
  openPanels,
  activePanelId,
  panelRef,
  onSelectPanel,
  onPlacementChange,
  onToggleExpanded,
}: {
  character: CharacterSheetView;
  expanded: boolean;
  placement: PanelPlacement;
  openPanels: PanelId[];
  activePanelId: PanelId;
  panelRef: RefObject<HTMLElement | null>;
  onSelectPanel: (panelId: PanelId) => void;
  onPlacementChange: (placement: PanelPlacement) => void;
  onToggleExpanded: () => void;
}) {
  const [fullSheetOpen, setFullSheetOpen] = useState(false);
  const openFullSheetButtonRef = useRef<HTMLButtonElement | null>(null);
  const closeFullSheetButtonRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  function openFullSheet() {
    setFullSheetOpen(true);
  }

  function closeFullSheet() {
    setFullSheetOpen(false);
    queueMicrotask(() => openFullSheetButtonRef.current?.focus());
  }

  useEffect(() => {
    if (!fullSheetOpen) return;
    closeFullSheetButtonRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setFullSheetOpen(false);
        queueMicrotask(() => openFullSheetButtonRef.current?.focus());
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [fullSheetOpen]);

  const inspectorTabs = openPanels.filter(isInspectorPanelId);

  return (
    <aside
      ref={panelRef}
      className={`context-inspector placement-${placement}`}
      aria-label="Контекстный инспектор"
    >
      <div className="inspector-tabs" role="tablist" aria-label="Открытые панели">
        {inspectorTabs.map((panelId) => (
          <button
            key={panelId}
            type="button"
            role="tab"
            aria-selected={panelId === activePanelId}
            className={panelId === activePanelId ? 'active' : undefined}
            onClick={() => onSelectPanel(panelId)}
          >
            {PANEL_LABELS[panelId]}
          </button>
        ))}
      </div>

      {expanded ? (
        <section
          className="expanded-panel panel-character"
          aria-label="Панель «Персонаж»"
          tabIndex={-1}
        >
          <header>
            <div>
              <small>Панель</small>
              <h2>Персонаж</h2>
            </div>
            <nav aria-label="Размещение панели">
              <button
                type="button"
                className={placement === 'docked' ? 'selected' : undefined}
                aria-pressed={placement === 'docked'}
                onClick={() => onPlacementChange('docked')}
              >
                Закреплена
              </button>
              <button
                type="button"
                className={placement === 'tabbed' ? 'selected' : undefined}
                aria-pressed={placement === 'tabbed'}
                onClick={() => onPlacementChange('tabbed')}
              >
                Вкладка
              </button>
              <button
                type="button"
                className={placement === 'floating' ? 'selected' : undefined}
                aria-pressed={placement === 'floating'}
                onClick={() => onPlacementChange('floating')}
              >
                Свободно
              </button>
              <button type="button" onClick={onToggleExpanded}>
                Свернуть
              </button>
            </nav>
          </header>

          <CharacterSheetBody character={character} density="expanded" />

          <footer>
            <span className="compact-signal">{character.compactSignal}</span>
            <button
              ref={openFullSheetButtonRef}
              className="button primary"
              type="button"
              onClick={openFullSheet}
            >
              Открыть полный лист
            </button>
          </footer>
        </section>
      ) : (
        <section
          className="compact-panel panel-character"
          aria-label="Персонаж · компактно"
          tabIndex={-1}
        >
          <strong>
            {character.name} · {character.classLabel} {character.level}
          </strong>
          <p>{character.compactSignal}</p>
          <p>{character.importantSignal}</p>
          <div className="compact-actions">
            <button className="button ghost" type="button" onClick={onToggleExpanded}>
              Раскрыть
            </button>
            <button
              ref={openFullSheetButtonRef}
              className="button primary"
              type="button"
              onClick={openFullSheet}
            >
              Открыть полный лист
            </button>
          </div>
        </section>
      )}

      {fullSheetOpen ? (
        <div
          className="character-full-sheet-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <div className="character-full-sheet">
            <header>
              <div>
                <small>Полный лист</small>
                <h2 id={titleId}>{character.name}</h2>
              </div>
              <button
                ref={closeFullSheetButtonRef}
                className="button ghost"
                type="button"
                onClick={closeFullSheet}
              >
                Закрыть лист
              </button>
            </header>
            <CharacterSheetBody character={character} density="full" />
          </div>
        </div>
      ) : null}
    </aside>
  );
}
