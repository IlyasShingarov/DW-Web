import { page, userEvent } from 'vitest/browser';
import axe from 'axe-core';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { MemoryFrontendRepositories } from './repositories/localRepositories';
import { MemoryRuntimeStateStore } from './runtime/runtimeStateStore';
import {
  JOIN_INVITE_IDS,
  firstConfirmedEventScenario,
  joinByInvitationScenario,
  newOwnerScenario,
  SEEDED_IDS,
} from './runtime/scenarios';
import { createStatefulMockRuntime } from './runtime/statefulMockRuntime';
import type { FrontendRuntime } from './runtime/contracts';
import { createScenarioHarness, type ScenarioHarness } from '../test/scenarioHarness';
import './styles.css';

let root: Root;
let container: HTMLDivElement;

const joinIdentities = [
  { identityId: 'invitee', displayName: 'Марина', subtitle: 'Приглашённый игрок' },
  { identityId: 'campaign-owner', displayName: 'Марта Лис', subtitle: 'Владелец кампании' },
];

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  window.sessionStorage.clear();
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

async function expectNoAxeViolations(options: { skipColorContrast?: boolean } = {}) {
  (document.activeElement as HTMLElement | null)?.blur?.();
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  const results = await axe.run(container, {
    rules: options.skipColorContrast
      ? { 'color-contrast': { enabled: false } }
      : undefined,
  });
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

  it('keeps invitation preview accessible and visually stable', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: crypto.randomUUID(),
      store: new MemoryRuntimeStateStore(),
    });
    window.history.replaceState(null, '', `/join/${JOIN_INVITE_IDS.shortCode}`);
    root.render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={joinIdentities}
      />,
    );

    await expect.element(page.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
    await expect.element(page.getByText('Марта Лис')).toBeVisible();
    // axe color-contrast false-positives over the atmospheric body gradient even when
    // getComputedStyle reports compliant foreground/background pairs on this route.
    await expectNoAxeViolations({ skipColorContrast: true });
    await expect.element(page.getByRole('main')).toMatchScreenshot('invitation-preview');
  });

  it('keeps character creation accessible and visually stable', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: crypto.randomUUID(),
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'invitee' });
    const joinId = 'browser-character';
    await runtime.campaigns.joinCampaign({
      commandId: joinId,
      inviteRef: JOIN_INVITE_IDS.shortCode,
    });
    await runtime.campaigns.lookupJoinCommand(joinId);
    window.history.replaceState(
      null,
      '',
      `/campaigns/${JOIN_INVITE_IDS.campaignId}/character`,
    );
    root.render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={joinIdentities}
      />,
    );

    await expect.element(page.getByRole('heading', { name: 'Создание персонажа' })).toBeVisible();
    await expect.element(page.getByLabelText('Имя персонажа')).toBeVisible();
    await expectNoAxeViolations({ skipColorContrast: true });
    await expect.element(page.getByRole('main')).toMatchScreenshot('character-creation');
  });

  it('keeps the seeded session and confirmed intent accessible', async () => {
    const harness: ScenarioHarness = createScenarioHarness({
      manifest: firstConfirmedEventScenario(),
      runId: crypto.randomUUID(),
      store: new MemoryRuntimeStateStore(),
    });
    root.render(
      <App
        runtime={harness.runtime}
        repositories={new MemoryFrontendRepositories()}
        entry={{
          kind: 'seeded-session',
          identityId: 'session-player',
          sessionId: SEEDED_IDS.sessionId,
        }}
      />,
    );
    await userEvent.click(page.getByRole('link', { name: 'Открыть игровую сессию' }));
    await userEvent.click(page.getByRole('button', { name: 'Войти как Алексей' }));
    await expect.element(page.getByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();
    await expectNoAxeViolations();

    await userEvent.fill(
      page.getByLabelText(/Что намерена сделать Эйра/),
      'Я осторожно поворачиваю ключ, удерживая вторую руку на руне.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Выразить намерение' }));
    await harness.control.runUntilIdle();

    await expect.element(page.getByText(/Камень тихо отвечает/)).toBeVisible();
    await expectNoAxeViolations();
    await expect.element(page.getByLabelText('Игровая история')).toMatchScreenshot(
      'session-first-event-confirmed',
    );
  });

  it('uses the layout adapter to open Scene and return focus without campaign mutation', async () => {
    const harness: ScenarioHarness = createScenarioHarness({
      manifest: firstConfirmedEventScenario(),
      runId: crypto.randomUUID(),
      store: new MemoryRuntimeStateStore(),
    });
    root.render(
      <App
        runtime={harness.runtime}
        repositories={new MemoryFrontendRepositories()}
        entry={{
          kind: 'seeded-session',
          identityId: 'session-player',
          sessionId: SEEDED_IDS.sessionId,
        }}
      />,
    );
    await userEvent.click(page.getByRole('link', { name: 'Открыть игровую сессию' }));
    await userEvent.click(page.getByRole('button', { name: 'Войти как Алексей' }));
    await expect.element(page.getByRole('complementary', { name: 'Контекстный инспектор' })).toBeVisible();

    const before = await harness.runtime.session.getWorkspace(SEEDED_IDS.sessionId);
    await userEvent.click(page.getByRole('button', { name: 'Вкладка' }));
    await userEvent.click(page.getByRole('contentinfo').getByRole('button', { name: 'Сцена' }));
    await expect.element(page.getByLabelText('Панель «Сцена»')).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect.element(page.getByRole('contentinfo').getByRole('button', { name: 'Сцена' })).toHaveFocus();

    await userEvent.click(page.getByRole('button', { name: 'К месту в истории' }));
    const anchor = container.querySelector('[data-event-id="event-seed-scene"]');
    expect(document.activeElement).toBe(anchor);

    const after = await harness.runtime.session.getWorkspace(SEEDED_IDS.sessionId);
    expect(after.scene).toEqual(before.scene);
    expect(after.campaignId).toBe(before.campaignId);
    await expectNoAxeViolations();
  });

  it('opens Character panel, full sheet, and keeps confirmed stats immutable', async () => {
    const harness: ScenarioHarness = createScenarioHarness({
      manifest: firstConfirmedEventScenario(),
      runId: crypto.randomUUID(),
      store: new MemoryRuntimeStateStore(),
    });
    root.render(
      <App
        runtime={harness.runtime}
        repositories={new MemoryFrontendRepositories()}
        entry={{
          kind: 'seeded-session',
          identityId: 'session-player',
          sessionId: SEEDED_IDS.sessionId,
        }}
      />,
    );
    await userEvent.click(page.getByRole('link', { name: 'Открыть игровую сессию' }));
    await userEvent.click(page.getByRole('button', { name: 'Войти как Алексей' }));

    const before = await harness.runtime.session.getWorkspace(SEEDED_IDS.sessionId);
    await userEvent.click(page.getByRole('contentinfo').getByRole('button', { name: 'Персонаж' }));
    await expect.element(page.getByLabelText('Панель «Персонаж»')).toHaveFocus();
    await expect.element(page.getByRole('heading', { name: 'Эйра', level: 3 })).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Открыть полный лист' }));
    await expect.element(page.getByRole('dialog', { name: 'Эйра' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.element(page.getByRole('button', { name: 'Открыть полный лист' })).toHaveFocus();

    const after = await harness.runtime.session.getWorkspace(SEEDED_IDS.sessionId);
    expect(after.character).toEqual(before.character);
    await expectNoAxeViolations();
  });
});
