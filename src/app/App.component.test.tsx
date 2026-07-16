import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import {
  createCampaignDraftRecord,
  createPendingCampaignCommand,
  MemoryFrontendRepositories,
} from './repositories/localRepositories';
import { createCampaignDraft } from './model/campaignDraft';
import { MemoryRuntimeStateStore } from './runtime/runtimeStateStore';
import { firstConfirmedEventScenario, newOwnerScenario, SEEDED_IDS } from './runtime/scenarios';
import { createStatefulMockRuntime } from './runtime/statefulMockRuntime';
import type { FrontendRuntime } from './runtime/contracts';
import { createScenarioHarness } from '../test/scenarioHarness';

function createRuntime(options: Parameters<typeof newOwnerScenario>[0] = {}) {
  return createStatefulMockRuntime({
    manifest: newOwnerScenario(options),
    runId: crypto.randomUUID(),
    store: new MemoryRuntimeStateStore(),
  });
}

function createHarness(options: Parameters<typeof newOwnerScenario>[0] = {}) {
  return createScenarioHarness({
    manifest: newOwnerScenario(options),
    runId: crypto.randomUUID(),
    store: new MemoryRuntimeStateStore(),
  });
}

async function reachReview(runtime: FrontendRuntime) {
  const user = userEvent.setup();
  render(<App runtime={runtime} repositories={new MemoryFrontendRepositories()} />);

  await user.click(await screen.findByRole('link', { name: 'Создать кампанию' }));
  expect(await screen.findByRole('heading', { name: 'Mock-вход' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Войти как Алексей' }));

  expect(await screen.findByRole('heading', { name: 'Основа кампании' })).toBeVisible();
  expect(screen.getByLabelText('Максимум игроков')).toHaveValue(5);
  expect(screen.getByLabelText('Версия правил')).toHaveValue('dw-classic');
  await user.click(screen.getByRole('button', { name: 'Продолжить' }));
  expect(screen.getByText('Введите название кампании')).toBeVisible();

  await user.type(screen.getByLabelText('Название кампании'), 'Тени над Дорвилем');
  await user.click(screen.getByRole('button', { name: 'Продолжить' }));
  expect(await screen.findByRole('heading', { name: 'Тон и границы' })).toBeVisible();
  expect(screen.getByLabelText('Тон приключения')).toHaveValue('Героическое фэнтези');
  await user.click(screen.getByRole('button', { name: 'Продолжить' }));

  expect(await screen.findByRole('heading', { name: 'Начальная ситуация' })).toBeVisible();
  await user.type(
    screen.getByLabelText('Что происходит в начале?'),
    'Колокол заброшенной башни звонит сам по себе.',
  );
  await user.click(screen.getByRole('button', { name: 'Проверить' }));
  expect(await screen.findByRole('heading', { name: 'Проверьте кампанию' })).toBeVisible();
  return user;
}

describe('campaign creation UI seam', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'));

  it('keeps the protected creation intent through mock sign-in', async () => {
    const runtime = createRuntime();
    const user = userEvent.setup();
    render(<App runtime={runtime} repositories={new MemoryFrontendRepositories()} />);

    expect(await screen.findByRole('heading', { name: 'Истории, которые помнят выбор' })).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Создать кампанию' }));
    expect(window.location.pathname).toBe('/sign-in');
    expect(window.location.search).toContain('returnTo=');
    expect(new URLSearchParams(window.location.search).get('returnTo')).toBe(
      '/campaigns/new?step=basics',
    );

    await user.click(await screen.findByRole('button', { name: 'Войти как Алексей' }));
    expect(window.location.pathname).toBe('/campaigns/new');
    expect(window.location.search).toBe('?step=basics');
  });

  it('shows pending separately and enters the confirmed campaign center', async () => {
    const harness = createHarness();
    const user = await reachReview(harness.runtime);

    await user.click(screen.getByRole('button', { name: 'Создать кампанию' }));
    expect(screen.getByRole('status')).toHaveTextContent('Создаём кампанию');
    expect(screen.getByRole('button', { name: 'Создаём…' })).toBeDisabled();

    await harness.control.runNext();
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Команда принята'),
    );
    await harness.control.runUntilIdle();
    expect(await screen.findByText('Подтверждено')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
    expect(window.location.pathname).toMatch(/^\/campaigns\/campaign-/);
    harness.control.assertSatisfied();
  });

  it('keeps the draft visible after a typed rejection', async () => {
    const runtime = createRuntime({ createCampaign: 'rejected' });
    const user = await reachReview(runtime);
    await user.click(screen.getByRole('button', { name: 'Создать кампанию' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Кампанию сейчас создать не удалось',
    );
    expect(screen.getByText('Тени над Дорвилем')).toBeVisible();
    await waitFor(() => expect(window.location.pathname).toBe('/campaigns/new'));
  });

  it('restores the creation draft for the same player', async () => {
    const runtime = createRuntime();
    const repositories = new MemoryFrontendRepositories();
    await runtime.access.signInMock({ identityId: 'new-owner' });
    window.history.replaceState(null, '', '/campaigns/new?step=basics');
    const firstRender = render(<App runtime={runtime} repositories={repositories} />);
    const name = await screen.findByLabelText('Название кампании');
    await userEvent.setup().type(name, 'Сохранённая хроника');
    await waitFor(async () =>
      expect(await repositories.campaignCreationDrafts.load('player-new-owner')).toMatchObject({
        draft: { name: 'Сохранённая хроника' },
      }),
    );
    firstRender.unmount();

    render(<App runtime={runtime} repositories={repositories} />);
    expect(await screen.findByLabelText('Название кампании')).toHaveValue(
      'Сохранённая хроника',
    );
  });

  it('recovers an accepted command after reload without offering a duplicate submit', async () => {
    const store = new MemoryRuntimeStateStore();
    const manifest = newOwnerScenario();
    const runId = crypto.randomUUID();
    const harness = createScenarioHarness({ manifest, runId, store });
    const repositories = new MemoryFrontendRepositories();
    await harness.runtime.access.signInMock({ identityId: 'new-owner' });
    const draft = {
      ...createCampaignDraft(),
      name: 'Восстановленная хроника',
      initialSituation: 'Сигнальный огонь на перевале погас.',
    };
    const pendingResult = harness.runtime.campaigns.createCampaign({
      commandId: 'pending-reload',
      payload: draft,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await harness.control.runNext();
    await expect(pendingResult).resolves.toMatchObject({ kind: 'accepted' });
    await repositories.campaignCreationDrafts.save(
      createCampaignDraftRecord('player-new-owner', 'pending-reload', draft),
    );
    await repositories.pendingCampaignCommands.save(
      createPendingCampaignCommand('player-new-owner', 'pending-reload', 'accepted'),
    );
    window.history.replaceState(null, '', '/campaigns/new?step=situation');

    const reloadedHarness = createScenarioHarness({ manifest, runId, store });
    render(<App runtime={reloadedHarness.runtime} repositories={repositories} />);

    expect(await screen.findByText(/Команда принята/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Назад' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ожидаем подтверждение…' })).toBeDisabled();
    await reloadedHarness.control.runUntilIdle();
    expect(await screen.findByRole('heading', { name: 'Восстановленная хроника' })).toBeVisible();
    expect(window.location.pathname).toMatch(/^\/campaigns\/campaign-/);
  });

  it('replaces a stale campaign URL with the runtime canonical route', async () => {
    const runtime = createRuntime();
    await runtime.access.signInMock({ identityId: 'new-owner' });
    const commandId = 'canonical-route';
    const accepted = await runtime.campaigns.createCampaign({
      commandId,
      payload: {
        ...createCampaignDraft(),
        name: 'Каноническая хроника',
        initialSituation: 'Карта ведёт к затопленной башне.',
      },
    });
    expect(accepted.kind).toBe('accepted');
    const confirmed = await runtime.campaigns.lookupCommand(commandId);
    if (confirmed.kind !== 'confirmed') throw new Error('Expected confirmation');
    window.history.replaceState(null, '', '/campaigns/stale');

    render(<App runtime={runtime} repositories={new MemoryFrontendRepositories()} />);

    await waitFor(() => expect(window.location.pathname).toBe(`/campaigns/${confirmed.campaignId}`));
    expect(await screen.findByRole('heading', { name: 'Каноническая хроника' })).toBeVisible();
  });
});

describe('seeded session UI seam', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'));

  function createSessionHarness(options: Parameters<typeof firstConfirmedEventScenario>[0] = {}) {
    return createScenarioHarness({
      manifest: firstConfirmedEventScenario(options),
      runId: crypto.randomUUID(),
      store: new MemoryRuntimeStateStore(),
    });
  }

  async function openSession(runtime: FrontendRuntime) {
    const user = userEvent.setup();
    render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        entry={{
          kind: 'seeded-session',
          identityId: 'session-player',
          sessionId: SEEDED_IDS.sessionId,
        }}
      />,
    );
    await user.click(await screen.findByRole('link', { name: 'Открыть игровую сессию' }));
    await user.click(await screen.findByRole('button', { name: 'Войти как Алексей' }));
    expect(await screen.findByRole('heading', { name: 'Печать под мостовой' })).toBeVisible();
    return user;
  }

  it('opens the seeded session shell with history and intent field', async () => {
    const harness = createSessionHarness();
    await openSession(harness.runtime);

    expect(screen.getByRole('banner')).toBeVisible();
    expect(screen.getByRole('contentinfo')).toBeVisible();
    expect(screen.getByLabelText('Игровая история')).toBeVisible();
    expect(screen.getByText(/Каменная дверь поддаётся не сразу/)).toBeVisible();
    expect(screen.getByLabelText(/Что намерена сделать Эйра/)).toBeVisible();
    expect(window.location.pathname).toBe(`/sessions/${SEEDED_IDS.sessionId}`);
  });

  it('keeps draft, accepted and confirmed states distinct and only confirms into history', async () => {
    const harness = createSessionHarness();
    const user = await openSession(harness.runtime);
    const intent = 'Я осторожно поворачиваю ключ, удерживая вторую руку на руне.';

    expect(screen.getByText(/Черновик сохраняется локально/)).toBeVisible();
    await user.type(screen.getByLabelText(/Что намерена сделать Эйра/), intent);
    await user.click(screen.getByRole('button', { name: 'Выразить намерение' }));

    await harness.control.runNext();
    expect(await screen.findByText(/Команда принята/)).toBeVisible();
    expect(screen.getByLabelText('Неподтверждённый текст рассказчика')).toBeVisible();
    expect(screen.queryByText(/Камень тихо отвечает/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Игровая история').textContent).not.toContain(intent);

    await harness.control.runNext();
    expect(await screen.findByText(intent)).toBeVisible();
    expect(screen.getByText(/Камень тихо отвечает/)).toBeVisible();
    expect(screen.queryByLabelText('Неподтверждённый текст рассказчика')).not.toBeInTheDocument();
    expect(screen.getByText(/Черновик сохраняется локально/)).toBeVisible();
    harness.control.assertSatisfied();
  });

  it('deduplicates the same commandId and keeps confirmed history after reload', async () => {
    const store = new MemoryRuntimeStateStore();
    const manifest = firstConfirmedEventScenario();
    const runId = crypto.randomUUID();
    const harness = createScenarioHarness({ manifest, runId, store });
    const repositories = new MemoryFrontendRepositories();
    await harness.runtime.access.signInMock({ identityId: 'session-player' });
    const commandId = 'stable-intent';
    const text = 'Я прислушиваюсь к шуму за дверью.';
    const accepted = harness.runtime.session.submitIntent({
      commandId,
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await harness.control.runNext();
    await expect(accepted).resolves.toMatchObject({ kind: 'accepted' });
    await harness.control.runNext();
    const confirmed = await harness.runtime.session.lookupCommand(commandId);
    expect(confirmed.kind).toBe('confirmed');
    await expect(harness.runtime.session.submitIntent({
      commandId,
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text,
    })).resolves.toEqual(confirmed);

    window.history.replaceState(null, '', `/sessions/${SEEDED_IDS.sessionId}`);
    const restored = createStatefulMockRuntime({ manifest, runId, store });
    render(
      <App
        runtime={restored}
        repositories={repositories}
        entry={{
          kind: 'seeded-session',
          identityId: 'session-player',
          sessionId: SEEDED_IDS.sessionId,
        }}
      />,
    );

    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByText(/Камень тихо отвечает/)).toBeVisible();
    const history = await restored.history.getEvents({ sessionId: SEEDED_IDS.sessionId });
    expect(history.events.filter((event) => event.commandId === commandId)).toHaveLength(2);
  });
});
