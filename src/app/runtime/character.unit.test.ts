import { describe, expect, it } from 'vitest';
import { createCharacterDraft } from '../model/characterDraft';
import type { CompleteCharacterCommand, FrontendRuntime } from './contracts';
import { MemoryRuntimeStateStore } from './runtimeStateStore';
import { JOIN_INVITE_IDS, joinByInvitationScenario } from './scenarios';
import { createStatefulMockRuntime } from './statefulMockRuntime';

async function joinAsInvitee(runtime: FrontendRuntime) {
  await runtime.access.signInMock({ identityId: 'invitee' });
  const commandId = 'join-for-character';
  const accepted = await runtime.campaigns.joinCampaign({
    commandId,
    inviteRef: JOIN_INVITE_IDS.shortCode,
  });
  expect(accepted.kind).toBe('accepted');
  const confirmed = await runtime.campaigns.lookupJoinCommand(commandId);
  expect(confirmed.kind).toBe('confirmed');
}

async function completeCharacter(
  runtime: FrontendRuntime,
  command: CompleteCharacterCommand,
) {
  const result = await runtime.character.complete(command);
  return result.kind === 'accepted'
    ? runtime.character.lookupCompleteCommand(command.commandId)
    : result;
}

describe('character adapter contract', () => {
  it('saves a private draft through CharacterPort and restores it after reload', async () => {
    const store = new MemoryRuntimeStateStore();
    const runId = 'character-draft-reload';
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId,
      store,
    });
    await joinAsInvitee(runtime);

    const draft = {
      ...createCharacterDraft(),
      name: 'Эйра',
      characterClass: 'wizard' as const,
      look: 'Внимательный взгляд',
      bond: 'Долг перед старым другом',
    };
    const saved = await runtime.character.saveDraft({
      commandId: 'save-draft-1',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: draft,
    });
    expect(saved).toMatchObject({
      kind: 'confirmed',
      campaignId: JOIN_INVITE_IDS.campaignId,
      revision: 1,
    });

    const reloaded = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId,
      store,
    });
    await reloaded.access.signInMock({ identityId: 'invitee' });
    await expect(
      reloaded.character.getDraft(JOIN_INVITE_IDS.campaignId),
    ).resolves.toEqual({
      campaignId: JOIN_INVITE_IDS.campaignId,
      status: 'draft',
      draft,
      revision: 1,
    });
  });

  it('allows the same class as another player and blocks a second character', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'character-one-per-player',
      store: new MemoryRuntimeStateStore(),
    });
    await joinAsInvitee(runtime);

    const payload = {
      ...createCharacterDraft(),
      name: 'Эйра',
      characterClass: 'fighter' as const,
      look: 'Дорожный плащ',
      bond: 'Поиск пропавшей карты',
    };
    const first = await completeCharacter(runtime, {
      commandId: 'complete-1',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload,
    });
    expect(first.kind).toBe('confirmed');

    const second = await completeCharacter(runtime, {
      commandId: 'complete-2',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: { ...payload, name: 'Другая' },
    });
    expect(second).toMatchObject({
      kind: 'rejected',
      problem: { code: 'character.already-exists' },
    });

    await runtime.access.signInMock({ identityId: 'campaign-owner' });
    const ownerComplete = await completeCharacter(runtime, {
      commandId: 'complete-owner',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: {
        ...payload,
        name: 'Торвен',
        characterClass: 'fighter',
      },
    });
    expect(ownerComplete.kind).toBe('confirmed');
  });

  it('keeps unconfirmed drafts out of other participants projections', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'character-draft-isolation',
      store: new MemoryRuntimeStateStore(),
    });
    await joinAsInvitee(runtime);
    await runtime.character.saveDraft({
      commandId: 'private-draft',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: {
        ...createCharacterDraft(),
        name: 'Секретная Эйра',
        look: 'Скрытый облик',
        bond: 'Личная причина',
      },
    });

    await runtime.access.signInMock({ identityId: 'campaign-owner' });
    const ownerCenter = await runtime.campaignCenter.getCampaignCenter(
      JOIN_INVITE_IDS.campaignId,
    );
    expect(ownerCenter.characterProgress['player-invitee']).toEqual({
      hasCharacter: false,
    });
    expect(JSON.stringify(ownerCenter)).not.toContain('Секретная Эйра');
  });

  it('completes a character with field validation and confirmed progress', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'character-complete',
      store: new MemoryRuntimeStateStore(),
    });
    await joinAsInvitee(runtime);

    const rejected = await completeCharacter(runtime, {
      commandId: 'complete-invalid',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: createCharacterDraft(),
    });
    expect(rejected).toMatchObject({
      kind: 'rejected',
      problem: {
        code: 'character.validation',
        category: 'validation',
      },
    });
    if (rejected.kind === 'rejected') {
      expect(rejected.problem.fieldIssues).toEqual(
        expect.arrayContaining([
          { path: 'name', code: 'required' },
          { path: 'look', code: 'required' },
          { path: 'bond', code: 'required' },
        ]),
      );
    }

    const confirmed = await completeCharacter(runtime, {
      commandId: 'complete-valid',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: {
        ...createCharacterDraft(),
        name: 'Эйра',
        characterClass: 'wizard',
        look: 'Внимательный взгляд',
        bond: 'Долг перед старым другом',
      },
    });
    expect(confirmed.kind).toBe('confirmed');

    const draft = await runtime.character.getDraft(JOIN_INVITE_IDS.campaignId);
    expect(draft.status).toBe('completed');
    expect(draft.draft.name).toBe('Эйра');

    const center = await runtime.campaignCenter.getCampaignCenter(
      JOIN_INVITE_IDS.campaignId,
    );
    expect(center.characterProgress['player-invitee']).toEqual({
      hasCharacter: true,
      character: {
        name: 'Эйра',
        characterClass: 'wizard',
        look: 'Внимательный взгляд',
        bond: 'Долг перед старым другом',
      },
    });
    await expect(runtime.navigation.getCanonicalRoute()).resolves.toBe(
      `/campaigns/${JOIN_INVITE_IDS.campaignId}/lobby`,
    );
  });

  it('rejects draft and complete when membership or auth is missing', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'character-auth-edges',
      store: new MemoryRuntimeStateStore(),
    });

    await expect(
      runtime.character.getDraft(JOIN_INVITE_IDS.campaignId),
    ).rejects.toThrow('Character draft unavailable');

    await expect(
      runtime.character.saveDraft({
        commandId: 'save-no-player',
        campaignId: JOIN_INVITE_IDS.campaignId,
        payload: createCharacterDraft(),
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'character.campaign-unavailable' },
    });

    const unsigned = await runtime.character.complete({
      commandId: 'complete-no-player',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: {
        ...createCharacterDraft(),
        name: 'Эйра',
        look: 'Взгляд',
        bond: 'Долг',
      },
    });
    expect(unsigned).toMatchObject({
      kind: 'rejected',
      problem: { code: 'access.sign-in-required' },
    });

    await joinAsInvitee(runtime);
    await expect(
      runtime.character.saveDraft({
        commandId: 'save-wrong-campaign',
        campaignId: 'missing-campaign',
        payload: createCharacterDraft(),
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'character.campaign-unavailable' },
    });

    const completed = await completeCharacter(runtime, {
      commandId: 'complete-once',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: {
        ...createCharacterDraft(),
        name: 'Эйра',
        look: 'Взгляд',
        bond: 'Долг',
      },
    });
    expect(completed.kind).toBe('confirmed');

    await expect(
      runtime.character.saveDraft({
        commandId: 'save-after-complete',
        campaignId: JOIN_INVITE_IDS.campaignId,
        payload: {
          ...createCharacterDraft(),
          name: 'Другая',
          look: 'Иной',
          bond: 'Иное',
        },
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'character.already-exists' },
    });
  });

  it('resumes an accepted complete command through lookup after reload', async () => {
    const store = new MemoryRuntimeStateStore();
    const manifest = joinByInvitationScenario();
    const runId = 'character-lookup-resume';
    const runtime = createStatefulMockRuntime({
      manifest,
      runId,
      store,
    });
    await joinAsInvitee(runtime);

    const harnessTasks: Array<() => Promise<void>> = [];
    const controlled = createStatefulMockRuntime(
      {
        manifest,
        runId,
        store,
      },
      {
        schedule: (task) => harnessTasks.push(task),
        record: () => undefined,
      },
    );
    await controlled.access.signInMock({ identityId: 'invitee' });
    const acceptedPromise = controlled.character.complete({
      commandId: 'complete-resume',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: {
        ...createCharacterDraft(),
        name: 'Эйра',
        look: 'Взгляд',
        bond: 'Долг',
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(harnessTasks).toHaveLength(1);
    await harnessTasks.shift()?.();
    await expect(acceptedPromise).resolves.toMatchObject({ kind: 'accepted' });
    expect(harnessTasks).toHaveLength(1);
    harnessTasks.length = 0;

    const restoredTasks: Array<() => Promise<void>> = [];
    const restored = createStatefulMockRuntime(
      {
        manifest,
        runId,
        store,
      },
      {
        schedule: (task) => restoredTasks.push(task),
        record: () => undefined,
      },
    );
    const resumed = restored.character.lookupCompleteCommand('complete-resume');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(restoredTasks).toHaveLength(1);
    await restoredTasks.shift()?.();
    await expect(resumed).resolves.toMatchObject({ kind: 'confirmed' });
    await expect(
      restored.character.lookupCompleteCommand('missing-command'),
    ).resolves.toEqual({ kind: 'unknown' });
  });

  it('returns the same complete result for a repeated commandId', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'character-idempotent',
      store: new MemoryRuntimeStateStore(),
    });
    await joinAsInvitee(runtime);
    const command = {
      commandId: 'complete-idempotent',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: {
        ...createCharacterDraft(),
        name: 'Эйра',
        look: 'Взгляд',
        bond: 'Долг',
      },
    };
    const first = await completeCharacter(runtime, command);
    const second = await runtime.character.complete(command);
    expect(first).toEqual(second);
  });

  it('rejects completion when the player is not a campaign member', async () => {
    const runtime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'character-not-member',
      store: new MemoryRuntimeStateStore(),
    });
    await joinAsInvitee(runtime);
    await expect(
      completeCharacter(runtime, {
        commandId: 'complete-other-campaign',
        campaignId: JOIN_INVITE_IDS.fullCampaignId,
        payload: {
          ...createCharacterDraft(),
          name: 'Эйра',
          look: 'Взгляд',
          bond: 'Долг',
        },
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'character.campaign-unavailable' },
    });
  });

  it('shares an in-flight complete promise for the same commandId', async () => {
    const tasks: Array<() => Promise<void>> = [];
    const runtime = createStatefulMockRuntime(
      {
        manifest: joinByInvitationScenario(),
        runId: 'character-inflight',
        store: new MemoryRuntimeStateStore(),
      },
      {
        schedule: (task) => tasks.push(task),
        record: () => undefined,
      },
    );
    await runtime.access.signInMock({ identityId: 'invitee' });
    const joinPromise = runtime.campaigns.joinCampaign({
      commandId: 'join-inflight',
      inviteRef: JOIN_INVITE_IDS.shortCode,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await tasks.shift()?.();
    await joinPromise;
    await new Promise((resolve) => setTimeout(resolve, 0));
    await tasks.shift()?.();

    const command = {
      commandId: 'complete-inflight',
      campaignId: JOIN_INVITE_IDS.campaignId,
      payload: {
        ...createCharacterDraft(),
        name: 'Эйра',
        look: 'Взгляд',
        bond: 'Долг',
      },
    };
    const first = runtime.character.complete(command);
    const second = runtime.character.complete(command);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await tasks.shift()?.();
    await expect(first).resolves.toMatchObject({ kind: 'accepted' });
    await expect(second).resolves.toMatchObject({ kind: 'accepted' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await tasks.shift()?.();
  });
});
