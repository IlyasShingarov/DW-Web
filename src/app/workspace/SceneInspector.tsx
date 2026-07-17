import type { RefObject } from 'react';
import type { SceneView } from '../runtime/contracts';
import { PANEL_LABELS, isInspectorPanelId, type PanelId, type PanelPlacement } from './panelLayout';

export function SceneInspector({
  scene,
  expanded,
  placement,
  openPanels,
  activePanelId,
  panelRef,
  onSelectPanel,
  onPlacementChange,
  onToggleExpanded,
  onGoToHistory,
}: {
  scene: SceneView;
  expanded: boolean;
  placement: PanelPlacement;
  openPanels: PanelId[];
  activePanelId: PanelId;
  panelRef: RefObject<HTMLElement | null>;
  onSelectPanel: (panelId: PanelId) => void;
  onPlacementChange: (placement: PanelPlacement) => void;
  onToggleExpanded: () => void;
  onGoToHistory: () => void;
}) {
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
          className="expanded-panel panel-scene"
          aria-label="Панель «Сцена»"
          tabIndex={-1}
        >
          <header>
            <div>
              <small>Панель</small>
              <h2>Сцена</h2>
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

          <div className="panel-content scene-content">
            <p className="overline">Подтверждённая сцена</p>
            <h3>{scene.title}</h3>
            <p>{scene.description}</p>
            <div className="chips" aria-label="Признаки сцены">
              {scene.threats.map((threat) => (
                <span key={threat.name}>{threat.name}</span>
              ))}
              {scene.objects.map((object) => (
                <span key={object.name}>{object.name}</span>
              ))}
            </div>
            <dl className="scene-facts">
              <div>
                <dt>Участники</dt>
                <dd>
                  <ul>
                    {scene.participants.map((participant) => (
                      <li key={participant.name}>
                        {participant.name}
                        {participant.role ? ` · ${participant.role}` : ''}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
              <div>
                <dt>Угрозы</dt>
                <dd>
                  <ul>
                    {scene.threats.map((threat) => (
                      <li key={threat.name}>
                        {threat.name}
                        <small>{threat.signal}</small>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
              <div>
                <dt>Объекты</dt>
                <dd>
                  <ul>
                    {scene.objects.length === 0 ? (
                      <li>Значимых объектов пока нет</li>
                    ) : (
                      scene.objects.map((object) => (
                        <li key={object.name}>
                          {object.name}
                          {object.detail ? <small>{object.detail}</small> : null}
                        </li>
                      ))
                    )}
                  </ul>
                </dd>
              </div>
              <div>
                <dt>Подтверждённые факты</dt>
                <dd>
                  <ul>
                    {scene.confirmedFacts.map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            </dl>
          </div>

          <footer>
            <span className="compact-signal">{scene.compactSignal}</span>
            <button className="button primary" type="button" onClick={onGoToHistory}>
              К месту в истории
            </button>
          </footer>
        </section>
      ) : (
        <section className="compact-panel panel-scene" aria-label="Сцена · компактно" tabIndex={-1}>
          <strong>Сцена · {scene.title}</strong>
          <p>{scene.compactSignal}</p>
          <dl className="scene-facts compact-facts">
            <div>
              <dt>Участники</dt>
              <dd>{scene.participants.map((participant) => participant.name).join(', ')}</dd>
            </div>
            <div>
              <dt>Угроза</dt>
              <dd>{scene.threats[0]?.name ?? 'Угроза не отмечена'}</dd>
            </div>
            <div>
              <dt>Объекты</dt>
              <dd>
                {scene.objects.length === 0
                  ? 'Значимых объектов пока нет'
                  : scene.objects.map((object) => object.name).join(', ')}
              </dd>
            </div>
            <div>
              <dt>Факты</dt>
              <dd>{scene.confirmedFacts[0] ?? 'Подтверждённых фактов пока нет'}</dd>
            </div>
          </dl>
          <div className="compact-actions">
            <button className="button ghost" type="button" onClick={onToggleExpanded}>
              Раскрыть
            </button>
            <button className="button primary" type="button" onClick={onGoToHistory}>
              К месту в истории
            </button>
          </div>
        </section>
      )}
    </aside>
  );
}
