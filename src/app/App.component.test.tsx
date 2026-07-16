import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { MemoryFrontendRepositories } from './repositories/localRepositories';
import { MemoryRuntimeStateStore } from './runtime/runtimeStateStore';
import { newOwnerScenario } from './runtime/scenarios';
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
});
