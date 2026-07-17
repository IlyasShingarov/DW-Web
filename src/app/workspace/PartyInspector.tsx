import { useState, type RefObject } from 'react';
import type { PartyMemberView, PartyView } from '../runtime/contracts';
import { presenceLabel } from '../runtime/partyView';
import { PANEL_LABELS, isInspectorPanelId, type PanelId, type PanelPlacement } from './panelLayout';

function PartyMemberRow({
  member,
  selected,
  onSelect,
}: {
  member: PartyMemberView;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`party-member${selected ? ' selected' : ''}${member.isSpotlight ? ' is-spotlight' : ''}`}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span className="party-avatar" aria-hidden="true">
        {member.characterName.slice(0, 1)}
      </span>
      <span className="party-member-copy">
        <strong>{member.characterName}</strong>
        <small>
          {member.classLabel ? `${member.classLabel} · ` : ''}
          {member.displayName}
          {member.isSpotlight ? ' · Spotlight' : ''}
        </small>
        <small>
          {presenceLabel(member.presence)}
          {member.ready ? ' · готов' : ''}
          {member.stateSignal ? ` · ${member.stateSignal}` : ''}
        </small>
      </span>
      <i
        className={`status-dot ${member.presence}${member.isSpotlight ? ' spotlight' : ''}`}
        aria-hidden="true"
      />
    </button>
  );
}

export function PartyInspector({
  party,
  expanded,
  placement,
  openPanels,
  activePanelId,
  panelRef,
  onSelectPanel,
  onPlacementChange,
  onToggleExpanded,
  onGoToMember,
}: {
  party: PartyView;
  expanded: boolean;
  placement: PanelPlacement;
  openPanels: PanelId[];
  activePanelId: PanelId;
  panelRef: RefObject<HTMLElement | null>;
  onSelectPanel: (panelId: PanelId) => void;
  onPlacementChange: (placement: PanelPlacement) => void;
  onToggleExpanded: () => void;
  onGoToMember: (member: PartyMemberView) => void;
}) {
  const [selectedPlayerId, setSelectedPlayerId] = useState(
    () => party.members.find((member) => member.isSpotlight)?.playerId ?? party.members[0]?.playerId,
  );
  const selectedMember =
    party.members.find((member) => member.playerId === selectedPlayerId) ?? party.members[0];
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
          className="expanded-panel panel-party"
          aria-label="Панель «Группа»"
          tabIndex={-1}
        >
          <header>
            <div>
              <small>Панель</small>
              <h2>Группа</h2>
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

          <div className="panel-content party-content">
            <p className="overline">Участники сессии</p>
            <div className="spotlight-banner" role="status">
              <span>Spotlight</span>
              <strong>{party.spotlightCharacterName}</strong>
              <small>{party.spotlightNote}</small>
            </div>
            <div className="party-roster" role="list" aria-label="Участники группы">
              {party.members.map((member) => (
                <div key={member.playerId} role="listitem">
                  <PartyMemberRow
                    member={member}
                    selected={member.playerId === selectedMember?.playerId}
                    onSelect={() => setSelectedPlayerId(member.playerId)}
                  />
                </div>
              ))}
            </div>
            {selectedMember && selectedMember.bonds.length > 0 ? (
              <aside className="party-bond" aria-label="Связи выбранного участника">
                <span>Связь · {selectedMember.characterName}</span>
                <strong>{selectedMember.bonds[0]}</strong>
              </aside>
            ) : null}
          </div>

          <footer>
            <span className="compact-signal">{party.compactSignal}</span>
            <button
              className="button primary"
              type="button"
              disabled={!selectedMember}
              onClick={() => selectedMember && onGoToMember(selectedMember)}
            >
              Перейти к участнику
            </button>
          </footer>
        </section>
      ) : (
        <section className="compact-panel panel-party" aria-label="Группа · компактно" tabIndex={-1}>
          <strong>Группа · Spotlight: {party.spotlightCharacterName}</strong>
          <p>{party.compactSignal}</p>
          <ul className="party-compact-list" aria-label="Участники группы">
            {party.members.map((member) => (
              <li key={member.playerId}>
                {member.characterName}
                {member.isSpotlight ? ' · Spotlight' : ''} · {presenceLabel(member.presence)}
                {member.ready ? ' · готов' : ' · не готов'}
              </li>
            ))}
          </ul>
          <div className="compact-actions">
            <button className="button ghost" type="button" onClick={onToggleExpanded}>
              Раскрыть
            </button>
            <button
              className="button primary"
              type="button"
              disabled={!selectedMember}
              onClick={() => selectedMember && onGoToMember(selectedMember)}
            >
              Перейти к участнику
            </button>
          </div>
        </section>
      )}
    </aside>
  );
}
