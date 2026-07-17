import { describe, expect, it } from 'vitest';
import { WorkspaceSessionAdapter } from './WorkspaceSessionAdapter';

describe('workspace session adapter', () => {
  it('switches presets, resets only the active one, and clamps history width', () => {
    const adapter = new WorkspaceSessionAdapter();
    adapter.openOrFocus('party');
    expect(adapter.getLayout().openPanels).toContain('party');

    adapter.switchPreset('history-right');
    expect(adapter.getState().presetId).toBe('history-right');
    expect(adapter.getLayout().openPanels).toEqual(['scene']);

    adapter.setHistoryWidthPercent(50);
    expect(adapter.getState().historyWidthPercent).toBe(42);
    adapter.openOrFocus('character');
    adapter.reset();

    expect(adapter.getState().presetId).toBe('history-right');
    expect(adapter.getState().historyWidthPercent).toBe(40);
    expect(adapter.getLayout().openPanels).toEqual(['scene']);
    expect(adapter.getState().layoutsByPreset['history-center'].openPanels).toContain(
      'party',
    );
  });

  it('exposes arrange mode for keyboard-equivalent drop zones', () => {
    const adapter = new WorkspaceSessionAdapter();
    adapter.setArranging(true);
    expect(adapter.getState().arranging).toBe(true);
    adapter.switchPreset('history-right');
    expect(adapter.getState().arranging).toBe(false);
  });
});
