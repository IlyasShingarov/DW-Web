import { describe, expect, it } from 'vitest';
import { buildPartyView, presenceLabel, SPOTLIGHT_NOTE } from './partyView';

describe('party projection', () => {
  it('builds members with presence, readiness and soft Spotlight', () => {
    const party = buildPartyView({
      spotlightCharacterName: 'Мира',
      members: [
        {
          playerId: 'player-owner',
          displayName: 'Марта Лис',
          character: {
            name: 'Мира',
            characterClass: 'ranger',
            look: 'Плащ следопыта',
            bond: 'Она знает, почему погас маяк',
          },
          presence: 'online',
          ready: true,
        },
        {
          playerId: 'player-invitee',
          displayName: 'Марина',
          character: {
            name: 'Эйра',
            characterClass: 'wizard',
            look: 'Внимательный взгляд',
            bond: 'Долг перед старым другом',
          },
          presence: 'reconnecting',
          ready: true,
        },
      ],
    });

    expect(party.spotlightCharacterName).toBe('Мира');
    expect(party.spotlightNote).toBe(SPOTLIGHT_NOTE);
    expect(party.compactSignal).toContain('Spotlight: Мира');
    expect(party.compactSignal).toContain('1 в сети');
    expect(party.members).toEqual([
      expect.objectContaining({
        playerId: 'player-owner',
        characterName: 'Мира',
        classLabel: 'Следопыт',
        presence: 'online',
        ready: true,
        isSpotlight: true,
        stateSignal: 'Плащ следопыта',
        bonds: ['Она знает, почему погас маяк'],
      }),
      expect.objectContaining({
        playerId: 'player-invitee',
        characterName: 'Эйра',
        classLabel: 'Волшебница',
        presence: 'reconnecting',
        isSpotlight: false,
        bonds: ['Долг перед старым другом'],
      }),
    ]);
  });

  it('keeps presence separate from readiness and does not invent private fields', () => {
    const party = buildPartyView({
      spotlightCharacterName: 'Эйра',
      members: [
        {
          playerId: 'player-session',
          displayName: 'Алексей',
          character: {
            name: 'Эйра',
            characterClass: 'wizard',
            look: '',
            bond: '  ',
          },
          presence: 'offline',
          ready: false,
        },
      ],
    });

    expect(party.members[0]).toMatchObject({
      presence: 'offline',
      ready: false,
      isSpotlight: true,
      stateSignal: 'В группе',
      bonds: [],
    });
    expect(party.members[0]).not.toHaveProperty('draft');
    expect(party.members[0]).not.toHaveProperty('adminReason');
  });

  it('labels presence for the session UI', () => {
    expect(presenceLabel('online')).toBe('в сети');
    expect(presenceLabel('reconnecting')).toBe('переподключается');
    expect(presenceLabel('offline')).toBe('не в сети');
  });

  it('falls back to readiness copy when character details are absent', () => {
    const party = buildPartyView({
      spotlightCharacterName: 'Группа',
      members: [
        {
          playerId: 'player-a',
          displayName: 'Гость',
          presence: 'online',
          ready: true,
        },
      ],
    });

    expect(party.members[0]).toMatchObject({
      characterName: 'Без персонажа',
      classLabel: undefined,
      stateSignal: 'Готов к сцене',
      isSpotlight: false,
      bonds: [],
    });
  });
});
