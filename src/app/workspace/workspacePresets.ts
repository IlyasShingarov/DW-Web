import {
  createInitialPanelLayout,
  openOrFocusPanel,
  setPanelPlacement,
  toggleExpandedPanel,
  type PanelId,
  type PanelLayoutState,
  type PanelPlacement,
} from './panelLayout';

/** Canonical workspace presets from decision #9. */
export type WorkspacePresetId = 'history-center' | 'history-right';

export const WORKSPACE_PRESET_IDS: WorkspacePresetId[] = [
  'history-center',
  'history-right',
];

export const PRESET_LABELS: Record<WorkspacePresetId, string> = {
  'history-center': 'Центральная история',
  'history-right': 'История справа',
};

/** Right-history geometry from decision #9. */
export const HISTORY_RIGHT_WIDTH = {
  defaultPercent: 40,
  minPercent: 36,
  maxPercent: 42,
  minPx: 480,
  maxPx: 680,
} as const;

export type WorkspaceSessionLayout = {
  presetId: WorkspacePresetId;
  layoutsByPreset: Record<WorkspacePresetId, PanelLayoutState>;
  historyWidthPercent: number;
  arranging: boolean;
};

export function createCanonicalPanelLayout(
  _presetId: WorkspacePresetId,
): PanelLayoutState {
  return createInitialPanelLayout({
    openPanels: ['scene'],
    activePanelId: 'scene',
  });
}

export function createInitialWorkspaceSessionLayout(
  presetId: WorkspacePresetId = 'history-center',
): WorkspaceSessionLayout {
  return {
    presetId,
    layoutsByPreset: {
      'history-center': createCanonicalPanelLayout('history-center'),
      'history-right': createCanonicalPanelLayout('history-right'),
    },
    historyWidthPercent: HISTORY_RIGHT_WIDTH.defaultPercent,
    arranging: false,
  };
}

export function activePanelLayout(state: WorkspaceSessionLayout): PanelLayoutState {
  return state.layoutsByPreset[state.presetId];
}

export function updateActivePanelLayout(
  state: WorkspaceSessionLayout,
  layout: PanelLayoutState,
): WorkspaceSessionLayout {
  return {
    ...state,
    layoutsByPreset: {
      ...state.layoutsByPreset,
      [state.presetId]: layout,
    },
  };
}

/** Switching presets changes the active geometry, not the available panel set. */
export function switchWorkspacePreset(
  state: WorkspaceSessionLayout,
  nextPresetId: WorkspacePresetId,
): WorkspaceSessionLayout {
  if (state.presetId === nextPresetId) return state;
  return {
    ...state,
    presetId: nextPresetId,
    arranging: false,
  };
}

/**
 * Reset restores only the current preset's canonical geometry and history width.
 * It does not mutate campaign or other presets' layouts.
 */
export function resetWorkspacePreset(
  state: WorkspaceSessionLayout,
): WorkspaceSessionLayout {
  return {
    ...state,
    arranging: false,
    historyWidthPercent:
      state.presetId === 'history-right'
        ? HISTORY_RIGHT_WIDTH.defaultPercent
        : state.historyWidthPercent,
    layoutsByPreset: {
      ...state.layoutsByPreset,
      [state.presetId]: createCanonicalPanelLayout(state.presetId),
    },
  };
}

export function clampHistoryWidthPercent(percent: number): number {
  return Math.min(
    HISTORY_RIGHT_WIDTH.maxPercent,
    Math.max(HISTORY_RIGHT_WIDTH.minPercent, Math.round(percent)),
  );
}

export function setHistoryWidthPercent(
  state: WorkspaceSessionLayout,
  percent: number,
): WorkspaceSessionLayout {
  return {
    ...state,
    historyWidthPercent: clampHistoryWidthPercent(percent),
  };
}

export function setArranging(
  state: WorkspaceSessionLayout,
  arranging: boolean,
): WorkspaceSessionLayout {
  return { ...state, arranging };
}

/** Resolve CSS pixel width for the fixed right history within accepted bounds. */
export function resolveHistoryWidthPx(
  percent: number,
  viewportWidth: number,
): number {
  const clamped = clampHistoryWidthPercent(percent);
  const raw = (viewportWidth * clamped) / 100;
  return Math.min(
    HISTORY_RIGHT_WIDTH.maxPx,
    Math.max(HISTORY_RIGHT_WIDTH.minPx, Math.round(raw)),
  );
}

/** Fixed right history never hosts auxiliary panels. */
export function panelHostForPreset(
  presetId: WorkspacePresetId,
): 'shared-workspace' | 'left-canvas-only' {
  return presetId === 'history-right' ? 'left-canvas-only' : 'shared-workspace';
}

export function openOrFocusInSession(
  state: WorkspaceSessionLayout,
  panelId: PanelId,
): WorkspaceSessionLayout {
  return updateActivePanelLayout(
    state,
    openOrFocusPanel(activePanelLayout(state), panelId),
  );
}

export function setPlacementInSession(
  state: WorkspaceSessionLayout,
  placement: PanelPlacement,
): WorkspaceSessionLayout {
  return updateActivePanelLayout(
    state,
    setPanelPlacement(activePanelLayout(state), placement),
  );
}

export function toggleExpandedInSession(
  state: WorkspaceSessionLayout,
): WorkspaceSessionLayout {
  return updateActivePanelLayout(
    state,
    toggleExpandedPanel(activePanelLayout(state)),
  );
}
