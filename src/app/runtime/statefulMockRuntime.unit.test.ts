import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { createCampaignDraft } from '../model/campaignDraft';
import {
  IndexedDbRuntimeStateStore,
  MemoryRuntimeStateStore,
} from './runtimeStateStore';
import { newOwnerScenario } from './scenarios';
import { createStatefulMockRuntime } from './statefulMockRuntime';
import type { CreateCampaignCommand, FrontendRuntime } from './contracts';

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
});
