import {
  createInitialPanelLayout,
  openOrFocusPanel,
  setPanelPlacement,
  toggleExpandedPanel,
  type PanelId,
  type PanelLayoutState,
  type PanelPlacement,
} from './panelLayout';

/**
 * In-memory layout adapter for the session workspace.
 * Callers must not treat any serializer output as a product contract.
 */
export class WorkspaceLayoutAdapter {
  #state: PanelLayoutState;
  #listeners = new Set<(state: PanelLayoutState) => void>();

  constructor(initial?: PanelLayoutState) {
    this.#state = initial ?? createInitialPanelLayout();
  }

  getState(): PanelLayoutState {
    return this.#state;
  }

  subscribe(listener: (state: PanelLayoutState) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  openOrFocus(panelId: PanelId): PanelLayoutState {
    return this.#commit(openOrFocusPanel(this.#state, panelId));
  }

  setPlacement(placement: PanelPlacement): PanelLayoutState {
    return this.#commit(setPanelPlacement(this.#state, placement));
  }

  toggleExpanded(): PanelLayoutState {
    return this.#commit(toggleExpandedPanel(this.#state));
  }

  #commit(next: PanelLayoutState): PanelLayoutState {
    this.#state = next;
    for (const listener of this.#listeners) listener(next);
    return next;
  }
}
