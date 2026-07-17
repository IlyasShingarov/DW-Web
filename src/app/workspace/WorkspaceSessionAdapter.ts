import type { PanelId, PanelLayoutState, PanelPlacement } from './panelLayout';
import {
  activePanelLayout,
  createInitialWorkspaceSessionLayout,
  openOrFocusInSession,
  resetWorkspacePreset,
  setArranging,
  setHistoryWidthPercent,
  setPlacementInSession,
  switchWorkspacePreset,
  toggleExpandedInSession,
  type WorkspacePresetId,
  type WorkspaceSessionLayout,
} from './workspacePresets';

/**
 * Frontend-owned session workspace controller: presets + panel layout.
 * Serializer output is not a product contract.
 */
export class WorkspaceSessionAdapter {
  #state: WorkspaceSessionLayout;
  #listeners = new Set<(state: WorkspaceSessionLayout) => void>();

  constructor(initial?: WorkspaceSessionLayout) {
    this.#state = initial ?? createInitialWorkspaceSessionLayout();
  }

  getState(): WorkspaceSessionLayout {
    return this.#state;
  }

  getLayout(): PanelLayoutState {
    return activePanelLayout(this.#state);
  }

  subscribe(listener: (state: WorkspaceSessionLayout) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  switchPreset(presetId: WorkspacePresetId): WorkspaceSessionLayout {
    return this.#commit(switchWorkspacePreset(this.#state, presetId));
  }

  reset(): WorkspaceSessionLayout {
    return this.#commit(resetWorkspacePreset(this.#state));
  }

  setHistoryWidthPercent(percent: number): WorkspaceSessionLayout {
    return this.#commit(setHistoryWidthPercent(this.#state, percent));
  }

  setArranging(arranging: boolean): WorkspaceSessionLayout {
    return this.#commit(setArranging(this.#state, arranging));
  }

  openOrFocus(panelId: PanelId): WorkspaceSessionLayout {
    return this.#commit(openOrFocusInSession(this.#state, panelId));
  }

  setPlacement(placement: PanelPlacement): WorkspaceSessionLayout {
    return this.#commit(setPlacementInSession(this.#state, placement));
  }

  toggleExpanded(): WorkspaceSessionLayout {
    return this.#commit(toggleExpandedInSession(this.#state));
  }

  #commit(next: WorkspaceSessionLayout): WorkspaceSessionLayout {
    this.#state = next;
    for (const listener of this.#listeners) listener(next);
    return next;
  }
}
