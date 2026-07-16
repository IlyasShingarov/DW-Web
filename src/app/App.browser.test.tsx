import { page, userEvent } from 'vitest/browser';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { MemoryFrontendRepositories } from './repositories/localRepositories';
import { MemoryRuntimeStateStore } from './runtime/runtimeStateStore';
import { newOwnerScenario } from './runtime/scenarios';
import { createStatefulMockRuntime } from './runtime/statefulMockRuntime';
import './styles.css';

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  root.unmount();
  container.remove();
});

describe('production shell browser component', () => {
  it('exposes the protected creation action to keyboard navigation', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: newOwnerScenario(),
      runId: crypto.randomUUID(),
      store: new MemoryRuntimeStateStore(),
    });
    root.render(<App runtime={runtime} repositories={new MemoryFrontendRepositories()} />);

    const heading = page.getByRole('heading', { name: 'Истории, которые помнят выбор' });
    await expect.element(heading).toHaveFocus();
    await userEvent.keyboard('{Tab}');
    const createLink = page.getByRole('link', { name: 'Создать кампанию' });
    await expect.element(createLink).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    await expect.element(page.getByRole('heading', { name: 'Mock-вход' })).toBeVisible();
    expect(window.location.pathname).toBe('/sign-in');
  });
});
