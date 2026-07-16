import type { CampaignCenter, GameEvent, SessionWorkspace } from './contracts';

export type NewOwnerScenarioManifest = {
  scenarioId: 'new-owner-campaign';
  schemaVersion: 1;
  seed: 1901;
  initialState: { campaigns: []; sessions: []; events: [] };
  identities: Array<{
    identityId: 'new-owner';
    playerId: 'player-new-owner';
    displayName: string;
  }>;
  expectedCommands: Array<'createCampaign'>;
  actorScripts: [];
  virtualTime: { startsAt: '2026-07-16T10:00:00.000Z' };
  faultRules: Array<{
    operation: 'createCampaign';
    outcome: 'rejected';
  }>;
  expectedCheckpoints: Array<'campaign-created'>;
};

export type SeededSession = SessionWorkspace & {
  ownerId: string;
  memberIds: string[];
};

export type FirstConfirmedEventScenarioManifest = {
  scenarioId: 'first-confirmed-event';
  schemaVersion: 1;
  seed: 2001;
  initialState: {
    campaigns: CampaignCenter[];
    sessions: SeededSession[];
    events: GameEvent[];
  };
  identities: Array<{
    identityId: 'session-player';
    playerId: 'player-session';
    displayName: string;
  }>;
  expectedCommands: Array<'submitIntent'>;
  actorScripts: [];
  virtualTime: { startsAt: '2026-07-16T21:00:00.000Z' };
  faultRules: Array<{
    operation: 'submitIntent';
    outcome: 'rejected';
  }>;
  expectedCheckpoints: Array<'intent-confirmed'>;
};

export type ScenarioManifest =
  | NewOwnerScenarioManifest
  | FirstConfirmedEventScenarioManifest;

export function newOwnerScenario(
  options: {
    createCampaign?: 'confirmed' | 'rejected';
  } = {},
): NewOwnerScenarioManifest {
  return {
    scenarioId: 'new-owner-campaign',
    schemaVersion: 1,
    seed: 1901,
    initialState: { campaigns: [], sessions: [], events: [] },
    identities: [
      {
        identityId: 'new-owner',
        playerId: 'player-new-owner',
        displayName: 'Алексей',
      },
    ],
    expectedCommands: ['createCampaign'],
    actorScripts: [],
    virtualTime: { startsAt: '2026-07-16T10:00:00.000Z' },
    faultRules: options.createCampaign === 'rejected'
      ? [{ operation: 'createCampaign', outcome: 'rejected' }]
      : [],
    expectedCheckpoints: ['campaign-created'],
  };
}

const SEEDED_CAMPAIGN_ID = 'campaign-seed-dorville';
const SEEDED_SESSION_ID = 'session-seed-aqueduct';

export function firstConfirmedEventScenario(
  options: {
    submitIntent?: 'confirmed' | 'rejected';
  } = {},
): FirstConfirmedEventScenarioManifest {
  const campaign: CampaignCenter = {
    campaignId: SEEDED_CAMPAIGN_ID,
    name: 'Тени над Дорвилем',
    phase: 'preparation',
    ownerId: 'player-session',
    memberIds: ['player-session'],
    maxPlayers: 4,
    rulesVersion: 'dw-classic',
    tone: 'Героическое фэнтези',
    contentLimits: 'Согласуем границы до первой сессии',
    initialSituation: 'Колокол заброшенной башни звонит сам по себе.',
    capabilities: {
      canCreateCharacter: true,
      canManageInvitations: true,
    },
  };

  const session: SeededSession = {
    sessionId: SEEDED_SESSION_ID,
    campaignId: SEEDED_CAMPAIGN_ID,
    campaignName: campaign.name,
    sceneTitle: 'Печать под мостовой',
    characterName: 'Эйра',
    playerDisplayName: 'Алексей',
    spotlightName: 'Эйра',
    phase: 'active',
    presetId: 'history-center',
    capabilities: { canSubmitIntent: true },
    ownerId: 'player-session',
    memberIds: ['player-session'],
  };

  const events: GameEvent[] = [
    {
      eventId: 'event-seed-scene',
      position: '1',
      type: 'state',
      occurredAt: '2026-07-16T21:08:00.000Z',
      campaignId: SEEDED_CAMPAIGN_ID,
      sessionId: SEEDED_SESSION_ID,
      text: 'Началась сцена «Печать под мостовой»',
    },
    {
      eventId: 'event-seed-narration',
      position: '2',
      type: 'narration',
      occurredAt: '2026-07-16T21:09:00.000Z',
      campaignId: SEEDED_CAMPAIGN_ID,
      sessionId: SEEDED_SESSION_ID,
      actorName: 'Рассказчик',
      text: 'Каменная дверь поддаётся не сразу. Из щели тянет холодом, и пламя фонаря на миг становится синим.',
    },
  ];

  return {
    scenarioId: 'first-confirmed-event',
    schemaVersion: 1,
    seed: 2001,
    initialState: {
      campaigns: [campaign],
      sessions: [session],
      events,
    },
    identities: [
      {
        identityId: 'session-player',
        playerId: 'player-session',
        displayName: 'Алексей',
      },
    ],
    expectedCommands: ['submitIntent'],
    actorScripts: [],
    virtualTime: { startsAt: '2026-07-16T21:00:00.000Z' },
    faultRules: options.submitIntent === 'rejected'
      ? [{ operation: 'submitIntent', outcome: 'rejected' }]
      : [],
    expectedCheckpoints: ['intent-confirmed'],
  };
}

export const SEEDED_IDS = {
  campaignId: SEEDED_CAMPAIGN_ID,
  sessionId: SEEDED_SESSION_ID,
} as const;
