import { describe, expect, it } from 'vitest';
import { computeStartBlockReasons, buildLobbyView } from './lobbyLogic';
import type { CampaignCenter, CurrentPlayer } from './contracts';

const players: Record<string, CurrentPlayer> = {
  'player-owner': { playerId: 'player-owner', displayName: 'Марта Лис' },
  'player-invitee': { playerId: 'player-invitee', displayName: 'Марина' },
};

function campaign(partial: Partial<CampaignCenter> = {}): CampaignCenter {
  return {
    campaignId: 'campaign-1',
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
    ...partial,
  };
}

describe('lobby start rules', () => {
  it('blocks start when a joined player is not ready, but not for open seats', () => {
    const reasons = computeStartBlockReasons(campaign(), players, {
      'player-owner': true,
      'player-invitee': false,
    });
    expect(reasons).toEqual([
      {
        code: 'not-ready',
        playerId: 'player-invitee',
        displayName: 'Марина',
        message: 'Марина ещё не отметил готовность.',
      },
    ]);
    expect(campaign().maxPlayers - campaign().memberIds.length).toBe(3);
  });

  it('reports when no completed characters exist yet', () => {
    const empty = campaign({
      characterProgress: {
        'player-owner': { hasCharacter: false },
        'player-invitee': { hasCharacter: false },
      },
    });
    expect(computeStartBlockReasons(empty, players, {})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'no-completed-character' }),
        expect.objectContaining({ code: 'character-incomplete', playerId: 'player-owner' }),
      ]),
    );
  });

  it('blocks incomplete characters and ignores offline presence', () => {
    const incomplete = campaign({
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
        'player-invitee': { hasCharacter: false },
      },
    });
    expect(computeStartBlockReasons(incomplete, players, {
      'player-owner': true,
    })).toMatchObject([
      { code: 'character-incomplete', playerId: 'player-invitee' },
    ]);

    const view = buildLobbyView({
      campaign: campaign(),
      players,
      viewer: players['player-owner'],
      readiness: {
        'player-owner': true,
        'player-invitee': true,
      },
      presence: {
        'player-owner': 'online',
        'player-invitee': 'offline',
      },
    });
    expect(view.startBlockReasons).toEqual([]);
    expect(view.members.find((member) => member.playerId === 'player-invitee')).toMatchObject({
      ready: true,
      presence: 'offline',
    });
    expect(view.openSeats).toBe(3);
  });

  it('hides start capability and block reasons from non-owners', () => {
    const view = buildLobbyView({
      campaign: campaign(),
      players,
      viewer: players['player-invitee'],
      readiness: {},
      presence: {},
    });
    expect(view.capabilities.canStartSession).toBe(false);
    expect(view.startBlockReasons).toEqual([]);
  });
});
