import { describe, expect, it } from 'vitest';
import { MemoryRuntimeStateStore } from './runtimeStateStore';
import {
  JOIN_INVITE_IDS,
  joinByInvitationScenario,
  newOwnerScenario,
} from './scenarios';
import { createStatefulMockRuntime } from './statefulMockRuntime';
import type { FrontendRuntime, JoinCampaignCommand } from './contracts';
import { createCampaignDraft } from '../model/campaignDraft';

async function joinCampaign(runtime: FrontendRuntime, command: JoinCampaignCommand) {
  const result = await runtime.campaigns.joinCampaign(command);
  return result.kind === 'accepted'
    ? runtime.campaigns.lookupJoinCommand(command.commandId)
    : result;
}

describe('invitation adapter contract', () => {
  it('rejects join scenarios that omit joinCampaign', () => {
    expect(() =>
      createStatefulMockRuntime({
        manifest: { ...joinByInvitationScenario(), expectedCommands: [] } as never,
        runId: 'missing-join',
        store: new MemoryRuntimeStateStore(),
      }),
    ).toThrow('Scenario must declare the joinCampaign command');
  });

  it('previews an available invitation without creating membership', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'preview-available',
      store: new MemoryRuntimeStateStore(),
    });

    await expect(
      runtime.campaigns.previewInvitation(JOIN_INVITE_IDS.shortCode),
    ).resolves.toMatchObject({
      status: 'available',
      campaignName: 'Тени над Дорвилем',
      ownerDisplayName: 'Марта Лис',
      rulesVersion: 'dw-classic',
      openSeats: 4,
      maxPlayers: 5,
    });
    await expect(
      runtime.campaigns.previewInvitation(JOIN_INVITE_IDS.linkToken),
    ).resolves.toMatchObject({ status: 'available' });
    await expect(runtime.campaigns.listCampaigns()).resolves.toEqual([]);
  });

  it('returns typed invitation states for invalid revoked full and unavailable refs', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'preview-states',
      store: new MemoryRuntimeStateStore(),
    });

    await expect(runtime.campaigns.previewInvitation('ZZZZZZ')).resolves.toEqual({
      status: 'invalid',
      inviteRef: 'ZZZZZZ',
    });
    await expect(
      runtime.campaigns.previewInvitation(JOIN_INVITE_IDS.revokedCode),
    ).resolves.toMatchObject({ status: 'revoked' });
    await expect(
      runtime.campaigns.previewInvitation(JOIN_INVITE_IDS.unavailableCode),
    ).resolves.toMatchObject({ status: 'unavailable' });
    await expect(
      runtime.campaigns.previewInvitation(JOIN_INVITE_IDS.fullCode),
    ).resolves.toMatchObject({ status: 'full', openSeats: 0 });
  });

  it('canonicalizes an already participating player on preview', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'already-member',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'campaign-owner' });

    await expect(
      runtime.campaigns.previewInvitation(JOIN_INVITE_IDS.shortCode),
    ).resolves.toMatchObject({
      status: 'already-member',
      campaignId: JOIN_INVITE_IDS.campaignId,
    });
    await expect(runtime.navigation.getCanonicalRoute()).resolves.toBe(
      `/campaigns/${JOIN_INVITE_IDS.campaignId}`,
    );
  });

  it('confirms join as a separate participant viewpoint toward character creation', async () => {
    const store = new MemoryRuntimeStateStore();
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'join-confirmed',
      store,
    });
    const invitee = await runtime.access.signInMock({ identityId: 'invitee' });
    const result = await joinCampaign(runtime, {
      commandId: 'join-1',
      inviteRef: JOIN_INVITE_IDS.shortCode,
    });

    expect(result).toMatchObject({
      kind: 'confirmed',
      campaignId: JOIN_INVITE_IDS.campaignId,
    });
    await expect(runtime.navigation.getCanonicalRoute()).resolves.toBe(
      `/campaigns/${JOIN_INVITE_IDS.campaignId}/character`,
    );

    const inviteeCenter = await runtime.campaignCenter.getCampaignCenter(
      JOIN_INVITE_IDS.campaignId,
    );
    expect(inviteeCenter.memberIds).toContain(invitee.playerId);
    expect(inviteeCenter.capabilities.canManageInvitations).toBe(false);
    expect(inviteeCenter.characterProgress[invitee.playerId]).toEqual({
      hasCharacter: false,
    });

    await runtime.access.signOut();
    const ownerRuntime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'join-confirmed',
      store,
    });
    await ownerRuntime.access.signInMock({ identityId: 'campaign-owner' });
    const ownerCenter = await ownerRuntime.campaignCenter.getCampaignCenter(
      JOIN_INVITE_IDS.campaignId,
    );
    expect(ownerCenter.memberIds).toContain('player-invitee');
    expect(ownerCenter.capabilities.canManageInvitations).toBe(true);
  });

  it('rejects join without sign-in and keeps typed invitation failures', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'join-auth',
      store: new MemoryRuntimeStateStore(),
    });

    await expect(
      joinCampaign(runtime, { commandId: 'guest-join', inviteRef: JOIN_INVITE_IDS.shortCode }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'access.sign-in-required' },
    });

    await runtime.access.signInMock({ identityId: 'invitee' });
    await expect(
      joinCampaign(runtime, {
        commandId: 'bad-join',
        inviteRef: JOIN_INVITE_IDS.revokedCode,
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'invitation.revoked' },
    });
  });

  it('creates an invitation when a campaign is confirmed', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: newOwnerScenario(),
      runId: 'create-with-invite',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'new-owner' });
    const accepted = await runtime.campaigns.createCampaign({
      commandId: 'with-invite',
      payload: {
        ...createCampaignDraft(),
        name: 'Новая хроника',
        initialSituation: 'На рассвете город просыпается без колоколов.',
      },
    });
    expect(accepted.kind).toBe('accepted');
    const confirmed = await runtime.campaigns.lookupCommand('with-invite');
    expect(confirmed.kind).toBe('confirmed');
    if (confirmed.kind !== 'confirmed') throw new Error('Expected confirmation');
    const center = await runtime.campaignCenter.getCampaignCenter(confirmed.campaignId);
    expect(center.invitations).toHaveLength(1);
    expect(center.ownerDisplayName).toBe('Алексей');
    await expect(
      runtime.campaigns.previewInvitation(center.invitations[0].shortCode),
    ).resolves.toMatchObject({ status: 'already-member' });
  });

  it('rejects unavailable joins and unknown lookup results', async () => {
    const unavailable = createStatefulMockRuntime({
      manifest: joinByInvitationScenario({ joinCampaign: 'rejected' }),
      runId: 'join-unavailable',
      store: new MemoryRuntimeStateStore(),
    });
    await unavailable.access.signInMock({ identityId: 'invitee' });
    await expect(
      joinCampaign(unavailable, {
        commandId: 'join-fail',
        inviteRef: JOIN_INVITE_IDS.shortCode,
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'invitation.join.unavailable' },
    });
    await expect(unavailable.campaigns.lookupJoinCommand('missing-join')).resolves.toEqual({
      kind: 'unknown',
    });
  });

  it('rejects a full campaign join and keeps completed-character canonical route', async () => {
    const store = new MemoryRuntimeStateStore();
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'join-capacity',
      store,
    });
    await runtime.access.signInMock({ identityId: 'invitee' });
    await expect(
      joinCampaign(runtime, {
        commandId: 'full-join',
        inviteRef: JOIN_INVITE_IDS.fullCode,
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'invitation.full', category: 'capacity' },
    });

    await joinCampaign(runtime, {
      commandId: 'join-then-character',
      inviteRef: JOIN_INVITE_IDS.shortCode,
    });
    const namespace = 'join-by-invitation:v1:join-capacity';
    const state = await store.load(namespace);
    if (!state) throw new Error('Expected runtime state');
    state.campaigns[JOIN_INVITE_IDS.campaignId].characterProgress['player-invitee'] = {
      hasCharacter: true,
    };
    await store.save(namespace, state);
    await expect(runtime.navigation.getCanonicalRoute()).resolves.toBe(
      `/campaigns/${JOIN_INVITE_IDS.campaignId}/lobby`,
    );
  });

  it('resumes a pending join confirmation from durable runtime state', async () => {
    const store = new MemoryRuntimeStateStore();
    const manifest = joinByInvitationScenario();
    const runId = 'join-durable';
    const harnessTasks: Array<() => Promise<void>> = [];
    const runtime = createStatefulMockRuntime({
      manifest,
      runId,
      store,
    }, {
      schedule: (task) => harnessTasks.push(task),
      record: () => undefined,
    });
    await runtime.access.signInMock({ identityId: 'invitee' });
    const acceptedPromise = runtime.campaigns.joinCampaign({
      commandId: 'durable-join',
      inviteRef: JOIN_INVITE_IDS.shortCode,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(harnessTasks).toHaveLength(1);
    await harnessTasks.shift()?.();
    await expect(acceptedPromise).resolves.toMatchObject({ kind: 'accepted' });
    expect(harnessTasks).toHaveLength(1);

    const restoredTasks: Array<() => Promise<void>> = [];
    const restored = createStatefulMockRuntime({
      manifest,
      runId,
      store,
    }, {
      schedule: (task) => restoredTasks.push(task),
      record: () => undefined,
    });
    const resumed = restored.campaigns.lookupJoinCommand('durable-join');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(restoredTasks).toHaveLength(1);
    await restoredTasks.shift()?.();
    await expect(resumed).resolves.toMatchObject({
      kind: 'confirmed',
      campaignId: JOIN_INVITE_IDS.campaignId,
    });
  });

  it('rejects join for an already participating player and missing campaign invites', async () => {
    const store = new MemoryRuntimeStateStore();
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'join-edges',
      store,
    });
    await runtime.access.signInMock({ identityId: 'campaign-owner' });
    await expect(
      joinCampaign(runtime, {
        commandId: 'owner-rejoin',
        inviteRef: JOIN_INVITE_IDS.shortCode,
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'invitation.already-member', category: 'conflict' },
    });

    const namespace = 'join-by-invitation:v1:join-edges';
    const state = await store.load(namespace);
    if (!state) throw new Error('Expected runtime state');
    delete state.campaigns[JOIN_INVITE_IDS.campaignId];
    await store.save(namespace, state);
    await expect(
      runtime.campaigns.previewInvitation(JOIN_INVITE_IDS.shortCode),
    ).resolves.toMatchObject({ status: 'unavailable' });
  });

  it('returns a previously confirmed join without re-running the command', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'join-repeat',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'invitee' });
    const first = await joinCampaign(runtime, {
      commandId: 'stable-join',
      inviteRef: JOIN_INVITE_IDS.shortCode,
    });
    const repeated = await runtime.campaigns.joinCampaign({
      commandId: 'stable-join',
      inviteRef: JOIN_INVITE_IDS.shortCode,
    });
    expect(repeated).toEqual(first);
  });

  it('rejects a join during confirmation when the invitation is no longer available', async () => {
    const store = new MemoryRuntimeStateStore();
    const manifest = joinByInvitationScenario();
    const runId = 'join-stale';
    const tasks: Array<() => Promise<void>> = [];
    const runtime = createStatefulMockRuntime({
      manifest,
      runId,
      store,
    }, {
      schedule: (task) => tasks.push(task),
      record: () => undefined,
    });
    await runtime.access.signInMock({ identityId: 'invitee' });
    const acceptedPromise = runtime.campaigns.joinCampaign({
      commandId: 'stale-join',
      inviteRef: JOIN_INVITE_IDS.shortCode,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await tasks.shift()?.();
    await expect(acceptedPromise).resolves.toMatchObject({ kind: 'accepted' });

    const namespace = `${manifest.scenarioId}:v${manifest.schemaVersion}:${runId}`;
    const state = await store.load(namespace);
    if (!state) throw new Error('Expected runtime state');
    state.campaigns[JOIN_INVITE_IDS.campaignId].memberIds = [
      'player-owner',
      'player-a',
      'player-b',
      'player-c',
      'player-d',
    ];
    await store.save(namespace, state);

    await tasks.shift()?.();
    await expect(runtime.campaigns.lookupJoinCommand('stale-join')).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'invitation.full', category: 'capacity' },
    });
  });

  it('returns the in-flight join promise for a repeated command id', async () => {
    const tasks: Array<() => Promise<void>> = [];
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'join-inflight',
      store: new MemoryRuntimeStateStore(),
    }, {
      schedule: (task) => tasks.push(task),
      record: () => undefined,
    });
    await runtime.access.signInMock({ identityId: 'invitee' });
    const command = {
      commandId: 'inflight-join',
      inviteRef: JOIN_INVITE_IDS.shortCode,
    };
    const first = runtime.campaigns.joinCampaign(command);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const repeated = runtime.campaigns.joinCampaign(command);
    await tasks.shift()?.();
    await expect(first).resolves.toEqual(await repeated);
    await tasks.shift()?.();
    await expect(runtime.campaigns.lookupJoinCommand(command.commandId)).resolves.toMatchObject({
      kind: 'confirmed',
    });
  });
});
