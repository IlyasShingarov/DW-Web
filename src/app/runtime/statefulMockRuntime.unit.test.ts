import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { createCampaignDraft } from '../model/campaignDraft';
import {
  IndexedDbRuntimeStateStore,
  MemoryRuntimeStateStore,
} from './runtimeStateStore';
import { firstConfirmedEventScenario, newOwnerScenario, SEEDED_IDS } from './scenarios';
import { createStatefulMockRuntime } from './statefulMockRuntime';
import type {
  CreateCampaignCommand,
  FrontendRuntime,
  SubmitSessionIntentCommand,
} from './contracts';

async function createCampaign(
  runtime: FrontendRuntime,
  command: CreateCampaignCommand,
) {
  const result = await runtime.campaigns.createCampaign(command);
  return result.kind === 'accepted'
    ? runtime.campaigns.lookupCommand(command.commandId)
    : result;
}

describe('FrontendRuntime adapter contract', () => {
  it('rejects unsupported scenario schemas at the adapter boundary', () => {
    expect(() =>
      createStatefulMockRuntime({
        manifest: { ...newOwnerScenario(), schemaVersion: 2 } as never,
        runId: 'unsupported-schema',
        store: new MemoryRuntimeStateStore(),
      }),
    ).toThrow('Unsupported scenario schema: 2');
  });

  it('rejects nondeterministic or incomplete scenario manifests', () => {
    const createWith = (manifest: ReturnType<typeof newOwnerScenario>) => () =>
      createStatefulMockRuntime({
        manifest,
        runId: 'invalid-manifest',
        store: new MemoryRuntimeStateStore(),
      });
    expect(createWith({ ...newOwnerScenario(), seed: 1.5 } as never)).toThrow(
      'Scenario seed and virtual time must be deterministic',
    );
    expect(createWith({
      ...newOwnerScenario(),
      virtualTime: { startsAt: 'not-a-date' },
    } as never)).toThrow('Scenario seed and virtual time must be deterministic');
    expect(createWith({ ...newOwnerScenario(), expectedCommands: [] } as never)).toThrow(
      'Scenario must declare the createCampaign command',
    );
    expect(() =>
      createStatefulMockRuntime({
        manifest: { ...firstConfirmedEventScenario(), expectedCommands: [] } as never,
        runId: 'missing-submit',
        store: new MemoryRuntimeStateStore(),
      }),
    ).toThrow('Scenario must declare the submitIntent command');
    const identity = newOwnerScenario().identities[0];
    expect(createWith({
      ...newOwnerScenario(),
      identities: [identity, identity],
    } as never)).toThrow('Scenario identity ids must be unique');
  });

  it('enforces identity and authorization independently of the UI', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: newOwnerScenario(),
      runId: 'contract-authorization',
      store: new MemoryRuntimeStateStore(),
    });
    await expect(runtime.access.signInMock({ identityId: 'intruder' })).rejects.toThrow(
      'Unknown mock identity',
    );
    const command = {
      commandId: 'guest-command',
      payload: {
        ...createCampaignDraft(),
        name: 'Гостевая кампания',
        initialSituation: 'Эта команда не должна изменить состояние.',
      },
    };
    await expect(createCampaign(runtime, command)).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'access.sign-in-required' },
    });
    await expect(runtime.campaigns.lookupCommand('missing-command')).resolves.toEqual({
      kind: 'unknown',
    });
    await expect(runtime.campaigns.listCampaigns()).resolves.toEqual([]);
  });

  it('deduplicates an in-flight command before confirmation', async () => {
    const tasks: Array<() => Promise<void>> = [];
    const runtime = createStatefulMockRuntime({
      manifest: newOwnerScenario(),
      runId: 'in-flight-deduplication',
      store: new MemoryRuntimeStateStore(),
    }, {
      schedule: (task) => tasks.push(task),
      record: () => undefined,
    });
    await runtime.access.signInMock({ identityId: 'new-owner' });
    const command = {
      commandId: '---',
      payload: {
        ...createCampaignDraft(),
        name: 'Единичная команда',
        initialSituation: 'Два гонца приносят одно и то же письмо.',
      },
    };

    const first = runtime.campaigns.createCampaign(command);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const repeated = runtime.campaigns.createCampaign(command);
    await tasks.shift()?.();
    await expect(first).resolves.toEqual(await repeated);
    await tasks.shift()?.();
    await expect(runtime.campaigns.lookupCommand(command.commandId)).resolves.toMatchObject({
      kind: 'confirmed',
      campaignId: 'campaign-1901-created',
    });
  });

  it('returns field issues from runtime validation', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: newOwnerScenario(),
      runId: 'contract-validation',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'new-owner' });
    const result = await createCampaign(runtime, {
      commandId: 'invalid-command',
      payload: createCampaignDraft(),
    });
    expect(result).toMatchObject({
      kind: 'rejected',
      problem: {
        code: 'campaign.create.validation',
        fieldIssues: [
          { path: 'name', code: 'campaign.name.invalid' },
          { path: 'initialSituation', code: 'campaign.initialSituation.invalid' },
        ],
      },
    });
    await runtime.access.signOut();
    await expect(runtime.access.getCurrentPlayer()).resolves.toBeNull();
    await expect(runtime.navigation.getCanonicalRoute()).resolves.toBe('/');
    await expect(runtime.campaignCenter.getCampaignCenter('missing')).rejects.toThrow(
      'Campaign not found',
    );
  });

  it('confirms campaign creation with the creator as owner and member', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: newOwnerScenario(),
      runId: 'contract-owner',
      store: new MemoryRuntimeStateStore(),
    });

    const player = await runtime.access.signInMock({ identityId: 'new-owner' });
    const command = {
      commandId: 'command-create-1',
      payload: {
        ...createCampaignDraft(),
        name: 'Тени над Дорвилем',
        initialSituation: 'Колокол заброшенной башни звонит сам по себе.',
      },
    };

    const result = await createCampaign(runtime, command);
    expect(result).toMatchObject({
      kind: 'confirmed',
      commandId: command.commandId,
      position: '1',
    });
    if (result.kind !== 'confirmed') throw new Error('Expected confirmation');

    const center = await runtime.campaignCenter.getCampaignCenter(result.campaignId);
    expect(center).toMatchObject({
      campaignId: result.campaignId,
      name: 'Тени над Дорвилем',
      ownerId: player.playerId,
      memberIds: [player.playerId],
      phase: 'preparation',
    });
    await expect(runtime.navigation.getCanonicalRoute()).resolves.toBe(
      `/campaigns/${result.campaignId}`,
    );
  });

  it('deduplicates a repeated command and restores confirmed state', async () => {
    const store = new MemoryRuntimeStateStore();
    const options = {
      manifest: newOwnerScenario(),
      runId: 'contract-reload',
      store,
    };
    const runtime = createStatefulMockRuntime(options);
    await runtime.access.signInMock({ identityId: 'new-owner' });
    const command = {
      commandId: 'stable-command',
      payload: {
        ...createCampaignDraft(),
        name: 'Медный предел',
        initialSituation: 'Караван пропал у старой заставы.',
      },
    };

    const first = await createCampaign(runtime, command);
    const repeated = await createCampaign(runtime, command);
    expect(repeated).toEqual(first);
    await expect(runtime.campaigns.listCampaigns()).resolves.toHaveLength(1);

    const restored = createStatefulMockRuntime(options);
    await expect(restored.access.getCurrentPlayer()).resolves.toMatchObject({
      playerId: 'player-new-owner',
    });
    await expect(restored.navigation.getCanonicalRoute()).resolves.toMatch(
      /^\/campaigns\/campaign-/,
    );
  });

  it('returns a typed rejection without changing confirmed state', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: newOwnerScenario({ createCampaign: 'rejected' }),
      runId: 'contract-rejected',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'new-owner' });

    const result = await createCampaign(runtime, {
      commandId: 'rejected-command',
      payload: {
        ...createCampaignDraft(),
        name: 'Неподтверждённая кампания',
        initialSituation: 'Этот ввод останется черновиком.',
      },
    });

    expect(result).toEqual({
      kind: 'rejected',
      commandId: 'rejected-command',
      problem: {
        code: 'campaign.create.unavailable',
        category: 'dependency',
        retry: 'manual',
      },
    });
    await expect(runtime.campaigns.listCampaigns()).resolves.toEqual([]);
  });

  it('restores the runtime projection from its IndexedDB adapter', async () => {
    const store = new IndexedDbRuntimeStateStore(`dw-runtime-${crypto.randomUUID()}`);
    const options = {
      manifest: newOwnerScenario(),
      runId: 'indexed-db-reload',
      store,
    };
    const runtime = createStatefulMockRuntime(options);
    await runtime.access.signInMock({ identityId: 'new-owner' });
    const result = await createCampaign(runtime, {
      commandId: 'indexed-db-command',
      payload: {
        ...createCampaignDraft(),
        name: 'Серебряная дорога',
        initialSituation: 'На перевале погасли все сигнальные огни.',
      },
    });
    if (result.kind !== 'confirmed') throw new Error('Expected confirmation');

    const reloaded = createStatefulMockRuntime(options);
    await expect(
      reloaded.campaignCenter.getCampaignCenter(result.campaignId),
    ).resolves.toMatchObject({ name: 'Серебряная дорога' });
    await store.deleteDatabase();
  });

  it('opens a seeded session and confirms the first intent without duplicating events', async () => {
    const store = new MemoryRuntimeStateStore();
    const options = {
      manifest: firstConfirmedEventScenario(),
      runId: 'first-intent',
      store,
    };
    const runtime = createStatefulMockRuntime(options);
    await runtime.access.signInMock({ identityId: 'session-player' });
    await expect(runtime.navigation.getCanonicalRoute()).resolves.toBe(
      `/sessions/${SEEDED_IDS.sessionId}`,
    );

    const before = await runtime.history.getEvents({ sessionId: SEEDED_IDS.sessionId });
    expect(before.events).toHaveLength(2);

    await expect(runtime.session.getWorkspace(SEEDED_IDS.sessionId)).resolves.toMatchObject({
      sceneTitle: 'Печать под мостовой',
      scene: {
        title: 'Печать под мостовой',
        historyAnchorEventId: 'event-seed-scene',
        compactSignal: 'Холод · шум · древняя печать',
        threats: [{ name: 'Печать теряет силу' }],
      },
      character: {
        name: 'Эйра',
        classLabel: 'Волшебница',
        level: 4,
        hitPoints: { current: 17, max: 19 },
        compactSignal: '17 / 19 ОЗ · 6 опыта',
      },
      spotlightName: 'Мира',
      party: {
        spotlightCharacterName: 'Мира',
        members: [
          expect.objectContaining({
            playerId: 'player-session',
            characterName: 'Эйра',
            isSpotlight: false,
            presence: 'online',
          }),
          expect.objectContaining({
            playerId: 'player-companion',
            characterName: 'Мира',
            isSpotlight: true,
            presence: 'online',
          }),
        ],
      },
    });

    const command: SubmitSessionIntentCommand = {
      commandId: 'intent-stable',
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text: 'Я осторожно поворачиваю ключ, удерживая вторую руку на руне.',
    };
    const accepted = await runtime.session.submitIntent(command);
    expect(accepted.kind).toBe('accepted');
    const confirmed = await runtime.session.lookupCommand(command.commandId);
    expect(confirmed).toMatchObject({ kind: 'confirmed', commandId: command.commandId });
    await expect(runtime.session.getNarrationProgress(SEEDED_IDS.sessionId)).resolves.toBeNull();

    const after = await runtime.history.getEvents({ sessionId: SEEDED_IDS.sessionId });
    expect(after.events).toHaveLength(4);
    expect(after.events.filter((event) => event.commandId === command.commandId)).toHaveLength(2);

    const repeated = await runtime.session.submitIntent(command);
    expect(repeated).toEqual(confirmed);
    const afterRepeat = await runtime.history.getEvents({ sessionId: SEEDED_IDS.sessionId });
    expect(afterRepeat.events).toHaveLength(4);

    const restored = createStatefulMockRuntime(options);
    const restoredEvents = await restored.history.getEvents({
      sessionId: SEEDED_IDS.sessionId,
    });
    expect(restoredEvents.events.filter((event) => event.commandId === command.commandId)).toHaveLength(2);
  });

  it('keeps streaming narration out of confirmed history until intent confirms', async () => {
    const tasks: Array<() => Promise<void>> = [];
    const runtime = createStatefulMockRuntime({
      manifest: firstConfirmedEventScenario(),
      runId: 'streaming-separation',
      store: new MemoryRuntimeStateStore(),
    }, {
      schedule: (task) => tasks.push(task),
      record: () => undefined,
    });
    await runtime.access.signInMock({ identityId: 'session-player' });
    const command: SubmitSessionIntentCommand = {
      commandId: 'intent-stream',
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text: 'Я слушаю шум за дверью.',
    };
    const acceptedPromise = runtime.session.submitIntent(command);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(tasks).toHaveLength(1);
    await tasks.shift()?.();
    await expect(acceptedPromise).resolves.toMatchObject({ kind: 'accepted' });
    await expect(runtime.session.getNarrationProgress(SEEDED_IDS.sessionId)).resolves.toMatchObject({
      text: expect.stringContaining('Ключ входит'),
    });
    const pendingHistory = await runtime.history.getEvents({ sessionId: SEEDED_IDS.sessionId });
    expect(pendingHistory.events).toHaveLength(2);
    expect(tasks).toHaveLength(1);
    await tasks.shift()?.();
    await expect(runtime.session.getNarrationProgress(SEEDED_IDS.sessionId)).resolves.toBeNull();
    const confirmedHistory = await runtime.history.getEvents({ sessionId: SEEDED_IDS.sessionId });
    expect(confirmedHistory.events).toHaveLength(4);
  });

  it('rejects invalid, unauthorized and unavailable session intents', async () => {
    const store = new MemoryRuntimeStateStore();
    const runtime = createStatefulMockRuntime({
      manifest: firstConfirmedEventScenario(),
      runId: 'intent-rejects',
      store,
    });

    await expect(runtime.session.getWorkspace(SEEDED_IDS.sessionId)).rejects.toThrow(
      'Session unavailable',
    );
    await expect(runtime.history.getEvents({ sessionId: SEEDED_IDS.sessionId })).rejects.toThrow(
      'Session not found',
    );
    await expect(runtime.session.submitIntent({
      commandId: 'guest-intent',
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text: 'Гость не может действовать.',
    })).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'access.sign-in-required' },
    });

    await runtime.access.signInMock({ identityId: 'session-player' });
    await expect(runtime.session.submitIntent({
      commandId: 'empty-intent',
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text: '   ',
    })).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'session.intent.validation' },
    });
    await expect(runtime.session.submitIntent({
      commandId: 'missing-session',
      sessionId: 'missing',
      mode: 'action',
      text: 'Не туда.',
    })).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'session.not-found' },
    });
    await expect(runtime.session.lookupCommand('never-sent')).resolves.toEqual({ kind: 'unknown' });
    await expect(runtime.session.getNarrationProgress('other-session')).resolves.toBeNull();

    const namespace = 'first-confirmed-event:v1:intent-rejects';
    const state = await store.load(namespace);
    if (!state) throw new Error('Expected seeded state');
    state.sessions[SEEDED_IDS.sessionId] = {
      ...state.sessions[SEEDED_IDS.sessionId],
      capabilities: { canSubmitIntent: false },
    };
    await store.save(namespace, state);
    await expect(runtime.session.submitIntent({
      commandId: 'forbidden-intent',
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text: 'Запрещённое действие.',
    })).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'session.intent.forbidden' },
    });
  });

  it('returns a typed rejection for unavailable intent confirmation', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: firstConfirmedEventScenario({ submitIntent: 'rejected' }),
      runId: 'intent-unavailable',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'session-player' });
    const accepted = await runtime.session.submitIntent({
      commandId: 'rejected-intent',
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text: 'Я пытаюсь повернуть ключ.',
    });
    expect(accepted.kind).toBe('accepted');
    await expect(runtime.session.lookupCommand('rejected-intent')).resolves.toEqual({
      kind: 'rejected',
      commandId: 'rejected-intent',
      problem: {
        code: 'session.intent.unavailable',
        category: 'dependency',
        retry: 'manual',
      },
    });
    await expect(runtime.history.getEvents({ sessionId: SEEDED_IDS.sessionId })).resolves.toMatchObject({
      events: expect.objectContaining({ length: 2 }),
    });
  });

  it('deduplicates an in-flight session intent before confirmation', async () => {
    const tasks: Array<() => Promise<void>> = [];
    const runtime = createStatefulMockRuntime({
      manifest: firstConfirmedEventScenario(),
      runId: 'intent-inflight',
      store: new MemoryRuntimeStateStore(),
    }, {
      schedule: (task) => tasks.push(task),
      record: () => undefined,
    });
    await runtime.access.signInMock({ identityId: 'session-player' });
    const command: SubmitSessionIntentCommand = {
      commandId: 'inflight-intent',
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text: 'Одно намерение дважды.',
    };
    const first = runtime.session.submitIntent(command);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const repeated = runtime.session.submitIntent(command);
    await tasks.shift()?.();
    await expect(first).resolves.toEqual(await repeated);
    await tasks.shift()?.();
    await expect(runtime.session.lookupCommand(command.commandId)).resolves.toMatchObject({
      kind: 'confirmed',
    });
  });

  it('resumes durable accepted intent confirmation after runtime reload', async () => {
    const store = new MemoryRuntimeStateStore();
    const options = {
      manifest: firstConfirmedEventScenario(),
      runId: 'intent-durable-resume',
      store,
    };
    const tasks: Array<() => Promise<void>> = [];
    const runtime = createStatefulMockRuntime(options, {
      schedule: (task) => tasks.push(task),
      record: () => undefined,
    });
    await runtime.access.signInMock({ identityId: 'session-player' });
    const acceptedPromise = runtime.session.submitIntent({
      commandId: 'durable-intent',
      sessionId: SEEDED_IDS.sessionId,
      mode: 'action',
      text: 'Продолжаем после перезагрузки runtime.',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await tasks.shift()?.();
    await expect(acceptedPromise).resolves.toMatchObject({ kind: 'accepted' });

    const restored = createStatefulMockRuntime(options);
    const confirmed = await restored.session.lookupCommand('durable-intent');
    expect(confirmed).toMatchObject({ kind: 'confirmed', commandId: 'durable-intent' });
    const events = await restored.history.getEvents({ sessionId: SEEDED_IDS.sessionId });
    expect(events.events.filter((event) => event.commandId === 'durable-intent')).toHaveLength(2);
  });

  it('normalizes legacy runtime snapshots and unknown current players', async () => {
    const store = new MemoryRuntimeStateStore();
    const runId = 'legacy-state';
    const namespace = `new-owner-campaign:v1:${runId}`;
    await store.save(namespace, {
      currentPlayerId: 'ghost-player',
      players: {},
      campaigns: {},
      commandResults: {},
      pendingCampaignCreations: {},
      position: 0,
    } as never);
    const runtime = createStatefulMockRuntime({
      manifest: newOwnerScenario(),
      runId,
      store,
    });
    await expect(runtime.access.getCurrentPlayer()).resolves.toBeNull();
    await expect(runtime.campaigns.listCampaigns()).resolves.toEqual([]);
  });

  it('exposes test control for presence and Spotlight without product ports', async () => {
    const store = new MemoryRuntimeStateStore();
    const runtime = createStatefulMockRuntime({
      manifest: firstConfirmedEventScenario(),
      runId: 'party-test-control',
      store,
      enableTestControl: true,
    });
    await runtime.access.signInMock({ identityId: 'session-player' });

    expect(runtime.__testControl).toBeDefined();
    await runtime.__testControl!.setPresence({
      campaignId: SEEDED_IDS.campaignId,
      playerId: 'player-companion',
      presence: 'offline',
    });
    await runtime.__testControl!.setSpotlight({
      sessionId: SEEDED_IDS.sessionId,
      characterName: 'Эйра',
    });

    const workspace = await runtime.session.getWorkspace(SEEDED_IDS.sessionId);
    expect(workspace.spotlightName).toBe('Эйра');
    expect(workspace.party.members.find((member) => member.playerId === 'player-companion')).toMatchObject({
      presence: 'offline',
      isSpotlight: false,
    });
    expect(workspace.party.members.find((member) => member.playerId === 'player-session')).toMatchObject({
      isSpotlight: true,
      presence: 'online',
    });

    await expect(
      runtime.__testControl!.setSpotlight({
        sessionId: 'missing-session',
        characterName: 'Мира',
      }),
    ).rejects.toThrow('Session unavailable');
  });

  it('projects party scene fallbacks from title when session scene is absent', async () => {
    const store = new MemoryRuntimeStateStore();
    const runId = 'party-scene-fallback';
    const namespace = `first-confirmed-event:v1:${runId}`;
    const runtimeSeed = createStatefulMockRuntime({
      manifest: firstConfirmedEventScenario(),
      runId,
      store,
      enableTestControl: true,
    });
    await runtimeSeed.access.signInMock({ identityId: 'session-player' });
    await runtimeSeed.session.getWorkspace(SEEDED_IDS.sessionId);

    const state = await store.load(namespace);
    expect(state).toBeTruthy();
    state!.sessions[SEEDED_IDS.sessionId] = {
      ...state!.sessions[SEEDED_IDS.sessionId],
      scene: undefined,
      characterSheet: undefined,
      sceneTitle: 'Ночной караван',
      spotlightCharacterName: undefined,
    };
    state!.presence[SEEDED_IDS.campaignId] = {
      'player-session': 'reconnecting',
    };
    state!.readiness[SEEDED_IDS.campaignId] = {
      'player-session': false,
    };
    await store.save(namespace, state!);

    const runtime = createStatefulMockRuntime({
      manifest: firstConfirmedEventScenario(),
      runId,
      store,
    });
    await runtime.access.signInMock({ identityId: 'session-player' });
    const workspace = await runtime.session.getWorkspace(SEEDED_IDS.sessionId);
    expect(workspace.scene.title).toBe('Ночной караван');
    expect(workspace.spotlightName).toBe('Эйра');
    expect(workspace.character.name).toBe('Эйра');
    expect(workspace.party.members[0]).toMatchObject({
      presence: 'online',
      ready: false,
    });
  });
});
