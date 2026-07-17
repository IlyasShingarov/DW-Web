/** Frontend-owned panel layout state. Not a Dockview/JSON product contract. */

export type PanelId =
  | 'character'
  | 'party'
  | 'scene'
  | 'inventory'
  | 'moves'
  | 'map'
  | 'journal';

export type PanelPlacement = 'docked' | 'tabbed' | 'floating';

export type PanelLayoutState = {
  openPanels: PanelId[];
  activePanelId: PanelId | null;
  expanded: boolean;
  placement: PanelPlacement;
};

export const PANEL_ORDER: PanelId[] = [
  'character',
  'party',
  'scene',
  'inventory',
  'moves',
  'map',
  'journal',
];

export const PANEL_LABELS: Record<PanelId, string> = {
  character: 'Персонаж',
  party: 'Группа',
  scene: 'Сцена',
  inventory: 'Инвентарь',
  moves: 'Ходы',
  map: 'Карта',
  journal: 'Журнал',
};

export function createInitialPanelLayout(
  options: { openPanels?: PanelId[]; activePanelId?: PanelId | null } = {},
): PanelLayoutState {
  const openPanels = options.openPanels ?? [];
  const activePanelId =
    options.activePanelId === undefined
      ? openPanels[0] ?? null
      : options.activePanelId;
  return {
    openPanels,
    activePanelId,
    expanded: activePanelId !== null,
    placement: 'docked',
  };
}

/** Opens a hidden panel or activates an already open one (launcher semantics). */
export function openOrFocusPanel(
  state: PanelLayoutState,
  panelId: PanelId,
): PanelLayoutState {
  if (state.openPanels.includes(panelId)) {
    return {
      ...state,
      activePanelId: panelId,
      expanded: true,
    };
  }
  return {
    ...state,
    openPanels: [...state.openPanels, panelId],
    activePanelId: panelId,
    expanded: true,
  };
}

export function setPanelPlacement(
  state: PanelLayoutState,
  placement: PanelPlacement,
): PanelLayoutState {
  return { ...state, placement };
}

export function collapseExpandedPanel(state: PanelLayoutState): PanelLayoutState {
  return { ...state, expanded: false };
}

export function expandActivePanel(state: PanelLayoutState): PanelLayoutState {
  if (!state.activePanelId) return state;
  return { ...state, expanded: true };
}

export function toggleExpandedPanel(state: PanelLayoutState): PanelLayoutState {
  if (!state.activePanelId) return state;
  return { ...state, expanded: !state.expanded };
}

export function panelShortcutId(key: string): PanelId | null {
  if (!/^[1-7]$/.test(key)) return null;
  return PANEL_ORDER[Number(key) - 1] ?? null;
}

export const INSPECTOR_PANEL_IDS: Array<Extract<PanelId, 'character' | 'party' | 'scene'>> = [
  'character',
  'party',
  'scene',
];

export function isInspectorPanelId(
  panelId: PanelId,
): panelId is Extract<PanelId, 'character' | 'party' | 'scene'> {
  return (INSPECTOR_PANEL_IDS as PanelId[]).includes(panelId);
}
