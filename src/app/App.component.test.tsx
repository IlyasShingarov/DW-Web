import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { MemoryRuntimeStateStore } from './runtime/runtimeStateStore';
import { newOwnerScenario } from './runtime/scenarios';
import { createStatefulMockRuntime } from './runtime/statefulMockRuntime';

function createRuntime(options: Parameters<typeof newOwnerScenario>[0] = {}) {
  return createStatefulMockRuntime({
    manifest: newOwnerScenario(options),
    runId: crypto.randomUUID(),
    store: new MemoryRuntimeStateStore(),
  });
}

async function reachReview(runtime: ReturnType<typeof createRuntime>) {
  const user = userEvent.setup();
  render(<App runtime={runtime} />);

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
    render(<App runtime={runtime} />);

    expect(await screen.findByRole('heading', { name: 'Истории, которые помнят выбор' })).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Создать кампанию' }));
    expect(window.location.pathname).toBe('/sign-in');
    expect(window.location.search).toContain('returnTo=');

    await user.click(await screen.findByRole('button', { name: 'Войти как Алексей' }));
    expect(window.location.pathname).toBe('/campaigns/new');
    expect(window.location.search).toBe('?step=basics');
  });

  it('shows pending separately and enters the confirmed campaign center', async () => {
    const runtime = createRuntime({ autoRunCommands: false });
    const user = await reachReview(runtime);

    await user.click(screen.getByRole('button', { name: 'Создать кампанию' }));
    expect(screen.getByRole('status')).toHaveTextContent('Создаём кампанию');
    expect(screen.getByRole('button', { name: 'Создаём…' })).toBeDisabled();

    await runtime.scenario.runUntilIdle();
    expect(await screen.findByText('Подтверждено')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
    expect(window.location.pathname).toMatch(/^\/campaigns\/campaign-/);
    runtime.scenario.assertSatisfied();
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
});
