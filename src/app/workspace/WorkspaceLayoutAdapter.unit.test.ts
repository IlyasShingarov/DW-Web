import { describe, expect, it } from 'vitest';
import { WorkspaceLayoutAdapter } from './WorkspaceLayoutAdapter';

describe('workspace layout adapter', () => {
  it('starts empty and opens Scene through the public API', () => {
    const adapter = new WorkspaceLayoutAdapter();
    expect(adapter.getState().openPanels).toEqual([]);
    const open = adapter.openOrFocus('scene');
    expect(open.activePanelId).toBe('scene');
    expect(adapter.setPlacement('tabbed').placement).toBe('tabbed');
    expect(adapter.toggleExpanded().expanded).toBe(false);
  });
});
