import { page, userEvent } from 'vitest/browser';
import axe from 'axe-core';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { MemoryFrontendRepositories } from './repositories/localRepositories';
import { MemoryRuntimeStateStore } from './runtime/runtimeStateStore';
import { newOwnerScenario } from './runtime/scenarios';
import { createStatefulMockRuntime } from './runtime/statefulMockRuntime';
import type { FrontendRuntime } from './runtime/contracts';
import { createScenarioHarness, type ScenarioHarness } from '../test/scenarioHarness';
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

async function renderAtReview(runtime: FrontendRuntime) {
  root.render(<App runtime={runtime} repositories={new MemoryFrontendRepositories()} />);
  await userEvent.click(page.getByRole('link', { name: 'Создать кампанию' }));
  await userEvent.click(page.getByRole('button', { name: 'Войти как Алексей' }));
  await expect.element(page.getByRole('heading', { name: 'Основа кампании' })).toBeVisible();
  await userEvent.fill(page.getByLabelText('Название кампании'), 'Тени над Дорвилем');
  await userEvent.click(page.getByRole('button', { name: 'Продолжить' }));
  await userEvent.click(page.getByRole('button', { name: 'Продолжить' }));
  await userEvent.fill(
    page.getByLabelText('Что происходит в начале?'),
    'Колокол заброшенной башни звонит сам по себе.',
  );
  await userEvent.click(page.getByRole('button', { name: 'Проверить' }));
  await expect.element(page.getByRole('heading', { name: 'Проверьте кампанию' })).toBeVisible();
}

async function expectNoAxeViolations() {
  const results = await axe.run(container);
  expect(results.violations).toEqual([]);
}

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

  it('keeps the accepted command state accessible and visually stable', async () => {
    const harness: ScenarioHarness = createScenarioHarness({
      manifest: newOwnerScenario(),
      runId: crypto.randomUUID(),
      store: new MemoryRuntimeStateStore(),
    });
    await renderAtReview(harness.runtime);
    await userEvent.click(page.getByRole('button', { name: 'Создать кампанию' }));
    await harness.control.runNext();

    await expect.element(page.getByText(/Команда принята/)).toBeVisible();
    await expectNoAxeViolations();
    await expect.element(page.getByRole('main')).toMatchScreenshot('campaign-command-accepted');
  });

  it('keeps the rejected command state accessible and visually stable', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: newOwnerScenario({ createCampaign: 'rejected' }),
      runId: crypto.randomUUID(),
      store: new MemoryRuntimeStateStore(),
    });
    await renderAtReview(runtime);
    await userEvent.click(page.getByRole('button', { name: 'Создать кампанию' }));

    await expect.element(page.getByRole('alert')).toBeVisible();
    await expectNoAxeViolations();
    await expect.element(page.getByRole('main')).toMatchScreenshot('campaign-command-rejected');
  });
});
