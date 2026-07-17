import { describe, expect, it } from 'vitest';
import { MemoryRuntimeStateStore } from './runtimeStateStore';
import {
  JOIN_INVITE_IDS,
  LOBBY_IDS,
  joinByInvitationScenario,
  twoActorLobbyScenario,
} from './scenarios';
import { createStatefulMockRuntime } from './statefulMockRuntime';

async function confirmReady(
  runtime: ReturnType<typeof createStatefulMockRuntime>,
  commandId: string,
  ready: boolean,
  campaignId = LOBBY_IDS.campaignId,
) {
  const accepted = await runtime.lobby.setReady({
    commandId,
    campaignId,
    ready,
  });
  expect(accepted.kind).toBe('accepted');
  return runtime.lobby.lookupReadyCommand(commandId);
}

async function confirmStart(
  runtime: ReturnType<typeof createStatefulMockRuntime>,
  commandId: string,
) {
  const accepted = await runtime.lobby.startSession({
    commandId,
    campaignId: LOBBY_IDS.campaignId,
  });
  expect(accepted.kind).toBe('accepted');
  return runtime.lobby.lookupStartCommand(commandId);
}

describe('LobbyPort adapter contract', () => {
  it('shows readiness, presence and owner-only start blocks', async () => {
    const store = new MemoryRuntimeStateStore();
    const ownerRuntime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario({ inviteePresence: 'offline' }),
      runId: 'lobby-owner-view',
      store,
    });
    await ownerRuntime.access.signInMock({ identityId: 'campaign-owner' });
    const lobby = await ownerRuntime.lobby.getLobby(LOBBY_IDS.campaignId);
    expect(lobby.members).toEqual(expect.arrayContaining([
      expect.objectContaining({
        playerId: 'player-owner',
        characterCompleted: true,
        ready: false,
        presence: 'online',
      }),
      expect.objectContaining({
        playerId: 'player-invitee',
        characterCompleted: true,
        ready: false,
        presence: 'offline',
        character: expect.objectContaining({ name: 'Эйра' }),
      }),
    ]));
    expect(lobby.openSeats).toBe(3);
    expect(lobby.capabilities.canStartSession).toBe(true);
    expect(lobby.startBlockReasons.map((reason) => reason.code)).toEqual([
      'not-ready',
      'not-ready',
    ]);

    const inviteeRuntime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario({ inviteePresence: 'offline' }),
      runId: 'lobby-owner-view',
      store,
    });
    await inviteeRuntime.access.signInMock({ identityId: 'invitee' });
    const inviteeLobby = await inviteeRuntime.lobby.getLobby(LOBBY_IDS.campaignId);
    expect(inviteeLobby.capabilities.canStartSession).toBe(false);
    expect(inviteeLobby.startBlockReasons).toEqual([]);
  });

  it('starts one shared session after both players are ready, including offline ready player', async () => {
    const store = new MemoryRuntimeStateStore();
    const ownerRuntime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario({ inviteePresence: 'offline' }),
      runId: 'lobby-start',
      store,
    });
    const inviteeRuntime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario({ inviteePresence: 'offline' }),
      runId: 'lobby-start',
      store,
    });

    await ownerRuntime.access.signInMock({ identityId: 'campaign-owner' });
    await inviteeRuntime.access.signInMock({ identityId: 'invitee' });

    await expect(confirmReady(ownerRuntime, 'ready-owner', true)).resolves.toMatchObject({
      kind: 'confirmed',
      ready: true,
    });
    await expect(confirmReady(inviteeRuntime, 'ready-invitee', true)).resolves.toMatchObject({
      kind: 'confirmed',
      ready: true,
    });

    const blocked = await confirmStart(inviteeRuntime, 'start-forbidden');
    expect(blocked).toMatchObject({
      kind: 'rejected',
      problem: { code: 'lobby.start.forbidden' },
    });

    const started = await confirmStart(ownerRuntime, 'start-ok');
    expect(started).toMatchObject({
      kind: 'confirmed',
      campaignId: LOBBY_IDS.campaignId,
    });
    if (started.kind !== 'confirmed') throw new Error('expected confirmed start');

    await expect(ownerRuntime.navigation.getCanonicalRoute()).resolves.toBe(
      `/sessions/${started.sessionId}`,
    );
    await expect(inviteeRuntime.navigation.getCanonicalRoute()).resolves.toBe(
      `/sessions/${started.sessionId}`,
    );

    const workspace = await inviteeRuntime.session.getWorkspace(started.sessionId);
    expect(workspace).toMatchObject({
      sessionId: started.sessionId,
      campaignId: LOBBY_IDS.campaignId,
      phase: 'active',
    });
    expect(workspace.members.map((member) => member.characterName).sort()).toEqual([
      'Мира',
      'Эйра',
    ]);

    await expect(confirmReady(ownerRuntime, 'ready-after-start', false)).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'lobby.session-already-active' },
    });
    await expect(ownerRuntime.lobby.lookupReadyCommand('missing-ready')).resolves.toEqual({
      kind: 'unknown',
    });
    await expect(ownerRuntime.lobby.lookupStartCommand('missing-start')).resolves.toEqual({
      kind: 'unknown',
    });
    await expect(confirmStart(ownerRuntime, 'start-again')).resolves.toMatchObject({
      kind: 'confirmed',
      sessionId: started.sessionId,
    });
  });

  it('normalizes legacy runtime state without lobby fields', async () => {
    const store = new MemoryRuntimeStateStore();
    const namespace = 'two-actor-lobby:v1:legacy-lobby';
    await store.save(namespace, {
      currentPlayerId: 'player-owner',
      players: {
        'player-owner': { playerId: 'player-owner', displayName: 'Марта Лис' },
        'player-invitee': { playerId: 'player-invitee', displayName: 'Марина' },
      },
      campaigns: {
        [LOBBY_IDS.campaignId]: {
          campaignId: LOBBY_IDS.campaignId,
          name: 'Тени над Дорвилем',
          phase: 'preparation',
          ownerId: 'player-owner',
          ownerDisplayName: 'Марта Лис',
          memberIds: ['player-owner', 'player-invitee'],
          maxPlayers: 5,
          rulesVersion: 'dw-classic',
          tone: 'Героическое фэнтези',
          contentLimits: 'Границы',
          initialSituation: 'Колокол',
          invitations: [],
          characterProgress: {
            'player-owner': {
              hasCharacter: true,
              character: {
                name: 'Мира',
                characterClass: 'fighter',
                look: 'Стальной взгляд',
                bond: 'Охраняет караван',
              },
            },
            'player-invitee': {
              hasCharacter: true,
              character: {
                name: 'Эйра',
                characterClass: 'wizard',
                look: 'Внимательный взгляд',
                bond: 'Долг',
              },
            },
          },
          capabilities: {
            canCreateCharacter: false,
            canManageInvitations: true,
            canOpenLobby: true,
          },
        },
      },
      invitations: {},
      characterDrafts: {},
      commandResults: {},
      joinCommandResults: {},
      completeCharacterResults: {},
      pendingCampaignCreations: {},
      pendingJoins: {},
      pendingCharacterCompletions: {},
      position: 3,
    } as never);

    const runtime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario(),
      runId: 'legacy-lobby',
      store,
    });
    await runtime.access.signInMock({ identityId: 'campaign-owner' });
    const lobby = await runtime.lobby.getLobby(LOBBY_IDS.campaignId);
    expect(lobby.members).toHaveLength(2);
    expect(lobby.self.ready).toBe(false);
  });

  it('rejects unsupported lobby manifests and unavailable lobby access', async () => {
    expect(() =>
      createStatefulMockRuntime({
        manifest: {
          ...twoActorLobbyScenario(),
          expectedCommands: ['setReady'],
        } as never,
        runId: 'bad-lobby-manifest',
        store: new MemoryRuntimeStateStore(),
      }),
    ).toThrow('Scenario must declare the startSession command');

    const runtime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario(),
      runId: 'lobby-unavailable',
      store: new MemoryRuntimeStateStore(),
    });
    await runtime.access.signInMock({ identityId: 'campaign-owner' });
    await expect(runtime.lobby.getLobby('missing-campaign')).rejects.toThrow('Lobby unavailable');
    await expect(runtime.session.getWorkspace('missing-session')).rejects.toThrow(
      'Session unavailable',
    );
  });

  it('rejects readiness without a character and start while blocked', async () => {
    const joinRuntime = createStatefulMockRuntime({
      manifest: joinByInvitationScenario(),
      runId: 'lobby-guards',
      store: new MemoryRuntimeStateStore(),
    });
    await joinRuntime.access.signInMock({ identityId: 'campaign-owner' });
    await expect(joinRuntime.lobby.getLobby(JOIN_INVITE_IDS.campaignId)).rejects.toThrow(
      'Lobby requires a completed character',
    );

    const accepted = await joinRuntime.lobby.setReady({
      commandId: 'ready-no-character',
      campaignId: JOIN_INVITE_IDS.campaignId,
      ready: true,
    });
    expect(accepted.kind).toBe('accepted');
    await expect(joinRuntime.lobby.lookupReadyCommand('ready-no-character')).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'lobby.character-required' },
    });

    const ownerLobbyRuntime = createStatefulMockRuntime({
      manifest: twoActorLobbyScenario(),
      runId: 'lobby-blocked-start',
      store: new MemoryRuntimeStateStore(),
    });
    await ownerLobbyRuntime.access.signInMock({ identityId: 'campaign-owner' });
    await expect(confirmStart(ownerLobbyRuntime, 'start-blocked')).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'lobby.start.blocked' },
    });

    await ownerLobbyRuntime.access.signOut();
    await expect(
      ownerLobbyRuntime.lobby.setReady({
        commandId: 'ready-signed-out',
        campaignId: LOBBY_IDS.campaignId,
        ready: true,
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'access.sign-in-required' },
    });
    await expect(
      ownerLobbyRuntime.lobby.startSession({
        commandId: 'start-signed-out',
        campaignId: LOBBY_IDS.campaignId,
      }),
    ).resolves.toMatchObject({
      kind: 'rejected',
      problem: { code: 'access.sign-in-required' },
    });
  });
});
