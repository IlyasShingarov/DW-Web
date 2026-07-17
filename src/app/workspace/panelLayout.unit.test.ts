import { describe, expect, it } from 'vitest';
import {
  collapseExpandedPanel,
  createInitialPanelLayout,
  expandActivePanel,
  openOrFocusPanel,
  panelShortcutId,
  setPanelPlacement,
  toggleExpandedPanel,
} from './panelLayout';

describe('panel layout seam', () => {
  it('opens a hidden panel and marks it expanded', () => {
    const next = openOrFocusPanel(createInitialPanelLayout(), 'scene');
    expect(next).toEqual({
      openPanels: ['scene'],
      activePanelId: 'scene',
      expanded: true,
      placement: 'docked',
    });
  });

  it('focuses an already open panel without duplicating it', () => {
    const open = openOrFocusPanel(createInitialPanelLayout(), 'scene');
    const collapsed = collapseExpandedPanel(open);
    const focused = openOrFocusPanel(collapsed, 'scene');
    expect(focused.openPanels).toEqual(['scene']);
    expect(focused.activePanelId).toBe('scene');
    expect(focused.expanded).toBe(true);
  });

  it('switches docked, tabbed, and floating placement without changing open set', () => {
    const open = openOrFocusPanel(createInitialPanelLayout(), 'scene');
    const tabbed = setPanelPlacement(open, 'tabbed');
    expect(tabbed.placement).toBe('tabbed');
    expect(tabbed.openPanels).toEqual(['scene']);
    expect(setPanelPlacement(tabbed, 'floating').placement).toBe('floating');
    expect(setPanelPlacement(tabbed, 'docked').placement).toBe('docked');
  });

  it('toggles expanded state and no-ops without an active panel', () => {
    const empty = createInitialPanelLayout();
    expect(toggleExpandedPanel(empty).expanded).toBe(false);
    expect(expandActivePanel(empty).expanded).toBe(false);
    const open = openOrFocusPanel(empty, 'scene');
    const collapsed = toggleExpandedPanel(open);
    expect(collapsed.expanded).toBe(false);
    expect(expandActivePanel(collapsed).expanded).toBe(true);
  });

  it('maps Alt-digit shortcuts to stable panel ids', () => {
    expect(panelShortcutId('3')).toBe('scene');
    expect(panelShortcutId('1')).toBe('character');
    expect(panelShortcutId('8')).toBeNull();
  });
});
