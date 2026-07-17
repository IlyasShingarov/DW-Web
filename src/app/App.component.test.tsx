import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
import {
  JOIN_INVITE_IDS,
  LOBBY_IDS,
  firstConfirmedEventScenario,
  joinByInvitationScenario,
  newOwnerScenario,
  SEEDED_IDS,
  twoActorLobbyScenario,
} from './runtime/scenarios';
import { createStatefulMockRuntime } from './runtime/statefulMockRuntime';
import type { FrontendRuntime } from './runtime/contracts';
import { createScenarioHarness } from '../test/scenarioHarness';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  window.sessionStorage.clear();
});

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

function createJoinRuntime(options: Parameters<typeof joinByInvitationScenario>[0] = {}) {
  return createStatefulMockRuntime({
    manifest: joinByInvitationScenario(options),
    runId: crypto.randomUUID(),
    store: new MemoryRuntimeStateStore(),
  });
}

function createJoinHarness(options: Parameters<typeof joinByInvitationScenario>[0] = {}) {
  return createScenarioHarness({
    manifest: joinByInvitationScenario(options),
    runId: crypto.randomUUID(),
    store: new MemoryRuntimeStateStore(),
  });
}

const joinIdentities = [
  { identityId: 'invitee', displayName: 'Марина', subtitle: 'Приглашённый игрок' },
  { identityId: 'campaign-owner', displayName: 'Марта Лис', subtitle: 'Владелец кампании' },
] as const;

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

describe('invitation join UI seam', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'));

  it('shows invitation preview before sign-in', async () => {
    const runtime = createJoinRuntime();
    window.history.replaceState(null, '', `/join/${JOIN_INVITE_IDS.shortCode}`);
    render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...joinIdentities]}
      />,
    );

    expect(await screen.findByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
    expect(screen.getByText('Марта Лис')).toBeVisible();
    expect(screen.getByText(/4 из 5/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Продолжить со входом' })).toBeVisible();
  });

  it('keeps the invite returnTo through mock sign-in', async () => {
    const runtime = createJoinRuntime();
    const user = userEvent.setup();
    window.history.replaceState(null, '', `/join/${JOIN_INVITE_IDS.shortCode}`);
    render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...joinIdentities]}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Продолжить со входом' }));
    expect(window.location.pathname).toBe('/sign-in');
    expect(window.location.search).toMatch(/returnTo=/);
    expect(new URLSearchParams(window.location.search).get('returnTo')).toBe(
      `/join/${JOIN_INVITE_IDS.shortCode}`,
    );

    await user.click(screen.getByRole('button', { name: 'Войти как Марина' }));
    expect(window.location.pathname).toBe(`/join/${JOIN_INVITE_IDS.shortCode}`);
    expect(await screen.findByRole('button', { name: 'Подтвердить присоединение' })).toBeVisible();
    expect(
      screen.getByText(
        'Приглашение проверено повторно. Присоединение создаст ваше участие, но ещё не персонажа.',
      ),
    ).toBeVisible();
  });

  it('confirms join and opens the participant character entry', async () => {
    const harness = createJoinHarness();
    const user = userEvent.setup();
    window.history.replaceState(null, '', `/join/${JOIN_INVITE_IDS.shortCode}`);
    render(
      <App
        runtime={harness.runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...joinIdentities]}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Продолжить со входом' }));
    await user.click(await screen.findByRole('button', { name: 'Войти как Марина' }));
    await user.click(await screen.findByRole('button', { name: 'Подтвердить присоединение' }));

    await harness.control.runNext();
    await waitFor(() => expect(screen.getByText('Команда принята')).toBeVisible());
    await harness.control.runUntilIdle();

    expect(await screen.findByRole('heading', { name: 'Создание персонажа' })).toBeVisible();
    expect(window.location.pathname).toBe(
      `/campaigns/${JOIN_INVITE_IDS.campaignId}/character`,
    );
    harness.control.assertSatisfied();
  });

  it('shows typed states for invalid revoked full and unavailable invitations', async () => {
    const runtime = createJoinRuntime();
    const cases = [
      {
        code: 'ZZZZZZ',
        message: 'Код не найден',
      },
      {
        code: JOIN_INVITE_IDS.revokedCode,
        message: 'Приглашение отозвано',
      },
      {
        code: JOIN_INVITE_IDS.fullCode,
        message: 'В кампании нет свободных мест',
      },
      {
        code: JOIN_INVITE_IDS.unavailableCode,
        message: 'Приглашение сейчас недоступно',
      },
    ] as const;

    for (const { code, message } of cases) {
      window.history.replaceState(null, '', `/join/${code}`);
      const view = render(
        <App
          runtime={runtime}
          repositories={new MemoryFrontendRepositories()}
          identities={[...joinIdentities]}
        />,
      );

      expect(await screen.findByText(message)).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Подтвердить присоединение' })).toBeNull();
      view.unmount();
    }
  });

  it('canonicalizes an already participating player', async () => {
    const runtime = createJoinRuntime();
    await runtime.access.signInMock({ identityId: 'campaign-owner' });
    const user = userEvent.setup();
    window.history.replaceState(null, '', `/join/${JOIN_INVITE_IDS.shortCode}`);
    render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...joinIdentities]}
      />,
    );

    expect(await screen.findByText('Вы уже участвуете')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Перейти к кампании' }));
    expect(await screen.findByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
  });

  it('keeps player-scoped drafts isolated across mock identities', async () => {
    const runtime = createJoinRuntime();
    const repositories = new MemoryFrontendRepositories();
    const ownerDraft = {
      ...createCampaignDraft(),
      name: 'Черновик владельца',
    };
    await repositories.campaignCreationDrafts.save(
      createCampaignDraftRecord('player-owner', 'owner-draft', ownerDraft),
    );

    const user = userEvent.setup();
    window.history.replaceState(null, '', `/join/${JOIN_INVITE_IDS.shortCode}`);
    render(
      <App
        runtime={runtime}
        repositories={repositories}
        identities={[...joinIdentities]}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Продолжить со входом' }));
    await user.click(await screen.findByRole('button', { name: 'Войти как Марина' }));
    await user.click(await screen.findByRole('button', { name: 'Подтвердить присоединение' }));
    expect(await screen.findByRole('heading', { name: 'Создание персонажа' })).toBeVisible();

    expect(await repositories.campaignCreationDrafts.load('player-invitee')).toBeNull();
    expect(await repositories.campaignCreationDrafts.load('player-owner')).toMatchObject({
      draft: { name: 'Черновик владельца' },
    });
  });
});

describe('character creation UI seam', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'));

  async function reachCharacterEntry(harness = createJoinHarness()) {
    const user = userEvent.setup();
    const repositories = new MemoryFrontendRepositories();
    window.history.replaceState(null, '', `/join/${JOIN_INVITE_IDS.shortCode}`);
    render(
      <App
        runtime={harness.runtime}
        repositories={repositories}
        identities={[...joinIdentities]}
      />,
    );
    await user.click(await screen.findByRole('button', { name: 'Продолжить со входом' }));
    await user.click(await screen.findByRole('button', { name: 'Войти как Марина' }));
    await user.click(await screen.findByRole('button', { name: 'Подтвердить присоединение' }));
    await harness.control.runUntilIdle();
    expect(await screen.findByRole('heading', { name: 'Создание персонажа' })).toBeVisible();
    return { user, harness, repositories };
  }

  it('validates fields, completes a character, and shows confirmed progress', async () => {
    const { user, harness } = await reachCharacterEntry();

    await user.click(screen.getByRole('button', { name: 'Завершить персонажа' }));
    expect(screen.getByText('Введите имя персонажа')).toBeVisible();
    expect(screen.getByText('Опишите облик персонажа')).toBeVisible();
    expect(screen.getByText('Укажите, что привело персонажа в историю')).toBeVisible();

    fireEvent.change(screen.getByLabelText('Имя персонажа'), {
      target: { value: 'Эйра' },
    });
    fireEvent.change(screen.getByLabelText('Класс'), {
      target: { value: 'wizard' },
    });
    fireEvent.change(screen.getByLabelText('Облик'), {
      target: { value: 'Внимательный взгляд' },
    });
    fireEvent.change(screen.getByLabelText('Что привело вас в историю?'), {
      target: { value: 'Долг перед старым другом' },
    });
    expect(screen.getByLabelText('Имя персонажа')).toHaveValue('Эйра');
    await user.click(screen.getByRole('button', { name: 'Завершить персонажа' }));
    await harness.control.runUntilIdle();

    expect(await screen.findByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
    expect(screen.getByText(/Лобби/)).toBeVisible();
    expect(screen.getByText(/Эйра/)).toBeVisible();
    expect(window.location.pathname).toBe(`/campaigns/${JOIN_INVITE_IDS.campaignId}/lobby`);
  });

  it('restores a local character draft after reload', async () => {
    const store = new MemoryRuntimeStateStore();
    const runId = 'character-ui-reload';
    const repositories = new MemoryFrontendRepositories();
    const first = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId,
      store,
    });
    await first.access.signInMock({ identityId: 'invitee' });
    const joinId = 'join-reload';
    await first.campaigns.joinCampaign({
      commandId: joinId,
      inviteRef: JOIN_INVITE_IDS.shortCode,
    });
    await first.campaigns.lookupJoinCommand(joinId);

    window.history.replaceState(
      null,
      '',
      `/campaigns/${JOIN_INVITE_IDS.campaignId}/character`,
    );
    const firstView = render(
      <App
        runtime={first}
        repositories={repositories}
        identities={[...joinIdentities]}
      />,
    );
    expect(await screen.findByRole('heading', { name: 'Создание персонажа' })).toBeVisible();
    fireEvent.change(screen.getByLabelText('Имя персонажа'), {
      target: { value: 'Эйра' },
    });
    fireEvent.change(screen.getByLabelText('Облик'), {
      target: { value: 'Дорожный плащ' },
    });
    firstView.unmount();

    const second = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId,
      store,
    });
    window.history.replaceState(
      null,
      '',
      `/campaigns/${JOIN_INVITE_IDS.campaignId}/character`,
    );
    render(
      <App
        runtime={second}
        repositories={repositories}
        identities={[...joinIdentities]}
      />,
    );

    expect(await screen.findByRole('heading', { name: 'Создание персонажа' })).toBeVisible();
    expect(screen.getByLabelText('Имя персонажа')).toHaveValue('Эйра');
    expect(screen.getByLabelText('Облик')).toHaveValue('Дорожный плащ');
    expect(screen.getByText(/Черновик восстановлен/)).toBeVisible();
  });
});

describe('lobby UI seam', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    window.sessionStorage.clear();
  });

  const lobbyIdentities = [
    { identityId: 'campaign-owner', displayName: 'Марта Лис', subtitle: 'Владелец кампании' },
    { identityId: 'invitee', displayName: 'Марина', subtitle: 'Приглашённый игрок' },
  ] as const;

  it('lets the owner start only after both players are ready', async () => {
    const store = new MemoryRuntimeStateStore();
    const runId = 'lobby-ui-start';
    const ownerHarness = createScenarioHarness({
      manifest: twoActorLobbyScenario(),
      runId,
      store,
    });
    const inviteeRuntime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario(),
      runId,
      store,
    });

    await ownerHarness.runtime.access.signInMock({ identityId: 'campaign-owner' });
    await inviteeRuntime.access.signInMock({ identityId: 'invitee' });
    await inviteeRuntime.lobby.setReady({
      commandId: 'invitee-ready',
      campaignId: LOBBY_IDS.campaignId,
      ready: true,
    });
    await inviteeRuntime.lobby.lookupReadyCommand('invitee-ready');

    // Re-bind this tab to the owner after the invitee runtime touched sessionStorage.
    window.sessionStorage.clear();
    await ownerHarness.runtime.access.signInMock({ identityId: 'campaign-owner' });

    window.history.replaceState(null, '', `/campaigns/${LOBBY_IDS.campaignId}/lobby`);
    const user = userEvent.setup();
    render(
      <App
        runtime={ownerHarness.runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...lobbyIdentities]}
      />,
    );

    expect(await screen.findByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Начать сессию' })).toBeDisabled();
    expect(screen.getByText(/ещё не отметил готовность/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Я готов' }));
    await ownerHarness.control.runUntilIdle();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Начать сессию' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Начать сессию' }));
    await ownerHarness.control.runUntilIdle();

    await waitFor(() => {
      expect(window.location.pathname).toMatch(/^\/sessions\//);
    });
    expect(await screen.findByText(/Сессия активна/)).toBeVisible();
    ownerHarness.control.assertSatisfied();
  });

  it('hides start controls from the invitee', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario(),
      runId: 'lobby-ui-invitee',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'invitee' });
    window.history.replaceState(null, '', `/campaigns/${LOBBY_IDS.campaignId}/lobby`);
    render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...lobbyIdentities]}
      />,
    );
    expect(await screen.findByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
    expect(screen.getByText(/запуск сессии вам недоступен/i)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Начать сессию' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Я готов' })).toBeEnabled();
  });

  it('shows lobby unavailable when the character is missing', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'lobby-ui-missing-character',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'campaign-owner' });
    window.history.replaceState(null, '', `/campaigns/${JOIN_INVITE_IDS.campaignId}/lobby`);
    render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...lobbyIdentities]}
      />,
    );
    expect(await screen.findByRole('heading', { name: 'Лобби недоступно' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'К центру кампании' })).toBeVisible();
  });

  it('shows session unavailable for an unknown session id', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario(),
      runId: 'session-ui-missing',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'campaign-owner' });
    window.history.replaceState(null, '', '/sessions/missing-session');
    render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...lobbyIdentities]}
      />,
    );
    expect(await screen.findByRole('heading', { name: 'Сессия недоступна' })).toBeVisible();
  });

  it('returns to lobby after mock sign-in via returnTo', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario(),
      runId: 'lobby-return-to',
      store: new MemoryRuntimeStateStore(),
    });
    window.history.replaceState(
      null,
      '',
      `/sign-in?returnTo=${encodeURIComponent(`/campaigns/${LOBBY_IDS.campaignId}/lobby`)}`,
    );
    const user = userEvent.setup();
    render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...lobbyIdentities]}
      />,
    );
    await user.click(await screen.findByRole('button', { name: 'Войти как Марта Лис' }));
    expect(await screen.findByText(/Лобби/)).toBeVisible();
    expect(window.location.pathname).toBe(`/campaigns/${LOBBY_IDS.campaignId}/lobby`);
  });

  it('opens campaign center from center returnTo and shows lobby link', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario(),
      runId: 'center-return-to',
      store: new MemoryRuntimeStateStore(),
    });
    window.history.replaceState(
      null,
      '',
      `/sign-in?returnTo=${encodeURIComponent(`/campaigns/${LOBBY_IDS.campaignId}`)}`,
    );
    const user = userEvent.setup();
    render(
      <App
        runtime={runtime}
        repositories={new MemoryFrontendRepositories()}
        identities={[...lobbyIdentities]}
      />,
    );
    await user.click(await screen.findByRole('button', { name: 'Войти как Марта Лис' }));
    expect(await screen.findByRole('heading', { name: 'Тени над Дорвилем' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Перейти в лобби' })).toBeVisible();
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
    expect(await screen.findByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();
    return user;
  }

  it('opens the seeded session shell with history and intent field', async () => {
    const harness = createSessionHarness();
    await openSession(harness.runtime);

    expect(document.querySelector('.session-header')).toBeTruthy();
    expect(document.querySelector('.session-footer')).toBeTruthy();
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

  it('opens Scene from the launcher, switches placement, and jumps to the history anchor', async () => {
    const harness = createSessionHarness();
    const user = await openSession(harness.runtime);

    expect(screen.getByRole('complementary', { name: 'Контекстный инспектор' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Сцена', level: 2 })).toBeVisible();
    expect(screen.getAllByText('Печать теряет силу').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Древняя печать').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Из щели тянет холодом/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Свернуть' }));
    expect(screen.getByLabelText('Сцена · компактно')).toBeVisible();
    expect(screen.getByText(/Холод · шум · древняя печать/)).toBeVisible();
    expect(screen.getByText(/Эйра, Мира/)).toBeVisible();
    expect(screen.getByText(/Началась сцена под мостовой/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Раскрыть' }));
    await user.click(screen.getByRole('button', { name: 'Вкладка' }));
    expect(screen.getByRole('button', { name: 'Вкладка' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Закреплена' }));
    expect(screen.getByRole('button', { name: 'Закреплена' })).toHaveAttribute('aria-pressed', 'true');

    const sceneLauncher = screen.getAllByRole('button', { name: 'Сцена' }).find(
      (button) => (button as HTMLButtonElement).closest('footer') != null,
    );
    expect(sceneLauncher).toBeTruthy();
    await user.click(sceneLauncher!);
    expect(screen.getByLabelText('Панель «Сцена»')).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(sceneLauncher).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'К месту в истории' }));
    const anchor = document.querySelector('[data-event-id="event-seed-scene"]');
    expect(anchor).toHaveFocus();
  });

  it('opens Character from the launcher, shows confirmed sheet, and returns focus from the full sheet', async () => {
    const harness = createSessionHarness();
    const user = await openSession(harness.runtime);

    const characterLauncher = screen.getAllByRole('button', { name: 'Персонаж' }).find(
      (button) => (button as HTMLButtonElement).closest('footer') != null,
    );
    expect(characterLauncher).toBeTruthy();
    await user.click(characterLauncher!);

    expect(screen.getByLabelText('Панель «Персонаж»')).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Персонаж', level: 2 })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Эйра', level: 3 })).toBeVisible();
    expect(screen.getByText(/Волшебница · уровень 4/)).toBeVisible();
    expect(screen.getByLabelText('Очки здоровья')).toHaveAttribute('aria-valuenow', '17');
    expect(screen.getByText(/Подготовлена «Невидимая нить»/)).toBeVisible();
    expect(screen.getByText(/Долг перед старым другом/)).toBeVisible();
    expect(screen.getByText('6')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Свернуть' }));
    expect(screen.getByLabelText('Персонаж · компактно')).toBeVisible();
    expect(screen.getByText(/17 \/ 19 ОЗ · 6 опыта/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Раскрыть' }));
    const intent = screen.getByLabelText(/Что намерена сделать Эйра/);
    await user.type(intent, 'Локальный черновик не должен подменять лист');
    expect(screen.getByRole('heading', { name: 'Эйра', level: 3 })).toBeVisible();
    expect(screen.getByLabelText('Очки здоровья')).toHaveAttribute('aria-valuenow', '17');

    await user.click(screen.getByRole('button', { name: 'Открыть полный лист' }));
    expect(screen.getByRole('dialog', { name: 'Эйра' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Закрыть лист' })).toHaveFocus();
    expect(screen.getByText(/Внимательный взгляд/)).toBeVisible();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Эйра' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Открыть полный лист' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(characterLauncher).toHaveFocus();

    const workspace = await harness.runtime.session.getWorkspace(SEEDED_IDS.sessionId);
    expect(workspace.character.hitPoints).toEqual({ current: 17, max: 19 });
  });

  it('opens Party from the launcher, shows presence and soft Spotlight, and keeps history context', async () => {
    const harness = createSessionHarness();
    const user = await openSession(harness.runtime);

    const partyLauncher = screen.getAllByRole('button', { name: 'Группа' }).find(
      (button) => (button as HTMLButtonElement).closest('footer') != null,
    );
    expect(partyLauncher).toBeTruthy();
    await user.click(partyLauncher!);

    expect(screen.getByLabelText('Панель «Группа»')).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Группа', level: 2 })).toBeVisible();
    expect(screen.getByText(/Мягкий фокус повествования/)).toBeVisible();
    expect(screen.getByLabelText('Участники группы')).toHaveTextContent('Мира');
    expect(screen.getByLabelText('Участники группы')).toHaveTextContent('Эйра');
    expect(screen.getByLabelText('Участники группы')).toHaveTextContent('Spotlight');
    expect(screen.getByLabelText('Участники группы')).toHaveTextContent('в сети');

    await user.click(screen.getByRole('button', { name: 'Свернуть' }));
    expect(screen.getByLabelText('Группа · компактно')).toBeVisible();
    expect(screen.getByLabelText('Группа · компактно')).toHaveTextContent(/Spotlight: Мира/);
    expect(screen.getByLabelText('Группа · компактно')).toHaveTextContent(/готов/);

    await user.click(screen.getByRole('button', { name: 'Раскрыть' }));
    await user.click(screen.getByRole('button', { name: /Мира.*Следопыт/ }));
    await user.click(screen.getByRole('button', { name: 'Перейти к участнику' }));
    expect(screen.getByLabelText('Панель «Группа»')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();
    expect(screen.getByLabelText('Связи выбранного участника')).toHaveTextContent(
      'Она знает, почему погас маяк',
    );

    await user.click(screen.getByRole('button', { name: /Эйра.*Волшебница/ }));
    await user.click(screen.getByRole('button', { name: 'Перейти к участнику' }));
    expect(screen.getByLabelText('Панель «Персонаж»')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Печать под мостовой' })).toBeVisible();

    await user.keyboard('{Escape}');
    expect(partyLauncher).toHaveFocus();

    const workspace = await harness.runtime.session.getWorkspace(SEEDED_IDS.sessionId);
    expect(workspace.party.spotlightCharacterName).toBe('Мира');
    expect(workspace.party.members.map((member) => member.characterName)).toEqual([
      'Эйра',
      'Мира',
    ]);
  });
});
