import { describe, expect, it } from 'vitest';
import { openOrFocusPanel, PANEL_ORDER } from './panelLayout';
import {
  activePanelLayout,
  clampHistoryWidthPercent,
  createInitialWorkspaceSessionLayout,
  HISTORY_RIGHT_WIDTH,
  openOrFocusInSession,
  panelHostForPreset,
  resetWorkspacePreset,
  resolveHistoryWidthPx,
  setHistoryWidthPercent,
  switchWorkspacePreset,
  updateActivePanelLayout,
} from './workspacePresets';

describe('workspace presets seam', () => {
  it('keeps the same available panels when switching presets', () => {
    const initial = createInitialWorkspaceSessionLayout('history-center');
    const withParty = openOrFocusInSession(initial, 'party');
    const switched = switchWorkspacePreset(withParty, 'history-right');

    expect(switched.presetId).toBe('history-right');
    expect(PANEL_ORDER).toEqual([
      'character',
      'party',
      'scene',
      'inventory',
      'moves',
      'map',
      'journal',
    ]);
    expect(activePanelLayout(switched).openPanels).toEqual(['scene']);
    expect(activePanelLayout(withParty).openPanels).toContain('party');
  });

  it('preserves each preset layout independently across switches', () => {
    let state = createInitialWorkspaceSessionLayout('history-center');
    state = openOrFocusInSession(state, 'character');
    state = switchWorkspacePreset(state, 'history-right');
    state = openOrFocusInSession(state, 'party');
    state = switchWorkspacePreset(state, 'history-center');

    expect(activePanelLayout(state).openPanels).toEqual(['scene', 'character']);
    expect(state.layoutsByPreset['history-right'].openPanels).toEqual([
      'scene',
      'party',
    ]);
  });

  it('reset restores only the current preset geometry and right-history width', () => {
    let state = createInitialWorkspaceSessionLayout('history-center');
    state = openOrFocusInSession(state, 'party');
    state = switchWorkspacePreset(state, 'history-right');
    state = setHistoryWidthPercent(state, 42);
    state = openOrFocusInSession(state, 'character');
    state = updateActivePanelLayout(
      state,
      openOrFocusPanel(activePanelLayout(state), 'party'),
    );

    const reset = resetWorkspacePreset(state);

    expect(reset.presetId).toBe('history-right');
    expect(reset.historyWidthPercent).toBe(HISTORY_RIGHT_WIDTH.defaultPercent);
    expect(activePanelLayout(reset)).toEqual({
      openPanels: ['scene'],
      activePanelId: 'scene',
      expanded: true,
      placement: 'docked',
    });
    expect(reset.layoutsByPreset['history-center'].openPanels).toEqual([
      'scene',
      'party',
    ]);
  });

  it('clamps right-history width to the accepted percent and pixel bounds', () => {
    expect(clampHistoryWidthPercent(30)).toBe(36);
    expect(clampHistoryWidthPercent(50)).toBe(42);
    expect(clampHistoryWidthPercent(40)).toBe(40);
    expect(resolveHistoryWidthPx(40, 1280)).toBe(512);
    expect(resolveHistoryWidthPx(36, 1280)).toBe(480);
    expect(resolveHistoryWidthPx(42, 2560)).toBe(680);
  });

  it('hosts auxiliary panels only outside the fixed right history', () => {
    expect(panelHostForPreset('history-center')).toBe('shared-workspace');
    expect(panelHostForPreset('history-right')).toBe('left-canvas-only');
  });
});
