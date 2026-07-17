import type { CampaignCenter, GameEvent } from './contracts';
import { eiraCharacterSheetView } from './characterSheetView';
import { aqueductSceneView } from './sceneView';

export type InvitationSeed = {
  inviteRef: string;
  shortCode: string;
  linkToken: string;
  campaignId: string;
  status: 'active' | 'revoked' | 'unavailable';
};

export type SeededSession = {
  sessionId: string;
  campaignId: string;
  ownerId: string;
  memberIds: string[];
  startedAt: string;
  sceneTitle: string;
  scene?: import('./contracts').SceneView;
  characterSheet?: import('./contracts').CharacterSheetView;
  spotlightCharacterName?: string;
  capabilities?: {
    canSubmitIntent: boolean;
  };
};

export type NewOwnerScenarioManifest = {
  scenarioId: 'new-owner-campaign';
  schemaVersion: 1;
  seed: 1901;
  initialState: { campaigns: []; invitations: [] };
  identities: Array<{
    identityId: 'new-owner';
    playerId: 'player-new-owner';
    displayName: string;
  }>;
  expectedCommands: Array<'createCampaign'>;
  actorScripts: [];
  virtualTime: { startsAt: '2026-07-16T10:00:00.000Z' };
  faultRules: Array<{
    operation: 'createCampaign' | 'joinCampaign' | 'setReady' | 'startSession' | 'submitIntent';
    outcome: 'rejected';
  }>;
  expectedCheckpoints: Array<'campaign-created'>;
};

export type JoinByInvitationScenarioManifest = {
  scenarioId: 'join-by-invitation';
  schemaVersion: 1;
  seed: 2101;
  initialState: {
    campaigns: CampaignCenter[];
    invitations: InvitationSeed[];
  };
  identities: Array<
    | {
        identityId: 'campaign-owner';
        playerId: 'player-owner';
        displayName: string;
      }
    | {
        identityId: 'invitee';
        playerId: 'player-invitee';
        displayName: string;
      }
  >;
  expectedCommands: Array<'joinCampaign'>;
  actorScripts: [];
  virtualTime: { startsAt: '2026-07-17T12:00:00.000Z' };
  faultRules: Array<{
    operation: 'createCampaign' | 'joinCampaign' | 'setReady' | 'startSession' | 'submitIntent';
    outcome: 'rejected';
  }>;
  expectedCheckpoints: Array<'player-joined'>;
};

export type TwoActorLobbyScenarioManifest = {
  scenarioId: 'two-actor-lobby';
  schemaVersion: 1;
  seed: 2301;
  initialState: {
    campaigns: CampaignCenter[];
    invitations: InvitationSeed[];
    readiness: Record<string, Record<string, boolean>>;
    presence: Record<string, Record<string, 'online' | 'reconnecting' | 'offline'>>;
  };
  identities: Array<
    | {
        identityId: 'campaign-owner';
        playerId: 'player-owner';
        displayName: string;
      }
    | {
        identityId: 'invitee';
        playerId: 'player-invitee';
        displayName: string;
      }
  >;
  expectedCommands: Array<'setReady' | 'startSession'>;
  actorScripts: [];
  virtualTime: { startsAt: '2026-07-17T14:00:00.000Z' };
  faultRules: Array<{
    operation: 'createCampaign' | 'joinCampaign' | 'setReady' | 'startSession' | 'submitIntent';
    outcome: 'rejected';
  }>;
  expectedCheckpoints: Array<'session-started'>;
};

export type FirstConfirmedEventScenarioManifest = {
  scenarioId: 'first-confirmed-event';
  schemaVersion: 1;
  seed: 2001;
  initialState: {
    campaigns: CampaignCenter[];
    sessions: SeededSession[];
    events: GameEvent[];
    presence?: Record<string, Record<string, 'online' | 'reconnecting' | 'offline'>>;
    readiness?: Record<string, Record<string, boolean>>;
  };
  identities: Array<
    | {
        identityId: 'session-player';
        playerId: 'player-session';
        displayName: string;
      }
    | {
        identityId: 'session-companion';
        playerId: 'player-companion';
        displayName: string;
      }
  >;
  expectedCommands: Array<'submitIntent'>;
  actorScripts: [];
  virtualTime: { startsAt: '2026-07-16T21:00:00.000Z' };
  faultRules: Array<{
    operation: 'createCampaign' | 'joinCampaign' | 'setReady' | 'startSession' | 'submitIntent';
    outcome: 'rejected';
  }>;
  expectedCheckpoints: Array<'intent-confirmed'>;
};

export type ScenarioManifest =
  | NewOwnerScenarioManifest
  | JoinByInvitationScenarioManifest
  | TwoActorLobbyScenarioManifest
  | FirstConfirmedEventScenarioManifest;

export const JOIN_INVITE_IDS = {
  campaignId: 'campaign-invite-dorville',
  shortCode: 'Q7K-4M2',
  linkToken: 'invite-dorville-open',
  revokedCode: 'REVOKED',
  unavailableCode: 'NOPE01',
  fullCode: 'FULL99',
  fullCampaignId: 'campaign-invite-full',
} as const;

export const LOBBY_IDS = {
  campaignId: 'campaign-lobby-dorville',
  shortCode: 'L8B-9Y3',
  linkToken: 'invite-lobby-open',
  sessionIdPrefix: 'session-lobby',
} as const;

export function newOwnerScenario(
  options: {
    createCampaign?: 'confirmed' | 'rejected';
  } = {},
): NewOwnerScenarioManifest {
  return {
    scenarioId: 'new-owner-campaign',
    schemaVersion: 1,
    seed: 1901,
    initialState: { campaigns: [], invitations: [] },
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

function baseCapabilities(isOwner: boolean, hasCharacter: boolean) {
  return {
    canCreateCharacter: !hasCharacter,
    canManageInvitations: isOwner,
    canOpenLobby: hasCharacter,
  };
}

function openCampaign(): CampaignCenter {
  return {
    campaignId: JOIN_INVITE_IDS.campaignId,
    name: 'Тени над Дорвилем',
    phase: 'preparation',
    ownerId: 'player-owner',
    ownerDisplayName: 'Марта Лис',
    memberIds: ['player-owner'],
    maxPlayers: 5,
    rulesVersion: 'dw-classic',
    tone: 'Героическое фэнтези',
    contentLimits: 'Согласуем границы до первой сессии',
    initialSituation: 'Колокол заброшенной башни звонит сам по себе.',
    invitations: [
      {
        shortCode: JOIN_INVITE_IDS.shortCode,
        linkPath: `/join/${JOIN_INVITE_IDS.shortCode}`,
      },
    ],
    characterProgress: {
      'player-owner': { hasCharacter: false },
    },
    capabilities: baseCapabilities(true, false),
  };
}

function fullCampaign(): CampaignCenter {
  return {
    campaignId: JOIN_INVITE_IDS.fullCampaignId,
    name: 'Полный караван',
    phase: 'preparation',
    ownerId: 'player-owner',
    ownerDisplayName: 'Марта Лис',
    memberIds: ['player-owner', 'player-a', 'player-b'],
    maxPlayers: 3,
    rulesVersion: 'dw-classic',
    tone: 'Героическое фэнтези',
    contentLimits: 'Согласуем границы до первой сессии',
    initialSituation: 'На перевале погасли все сигнальные огни.',
    invitations: [
      {
        shortCode: JOIN_INVITE_IDS.fullCode,
        linkPath: `/join/${JOIN_INVITE_IDS.fullCode}`,
      },
    ],
    characterProgress: {
      'player-owner': { hasCharacter: false },
      'player-a': { hasCharacter: false },
      'player-b': { hasCharacter: false },
    },
    capabilities: baseCapabilities(true, false),
  };
}

function lobbyCampaign(): CampaignCenter {
  return {
    campaignId: LOBBY_IDS.campaignId,
    name: 'Тени над Дорвилем',
    phase: 'preparation',
    ownerId: 'player-owner',
    ownerDisplayName: 'Марта Лис',
    memberIds: ['player-owner', 'player-invitee'],
    maxPlayers: 5,
    rulesVersion: 'dw-classic',
    tone: 'Героическое фэнтези',
    contentLimits: 'Согласуем границы до первой сессии',
    initialSituation: 'Колокол заброшенной башни звонит сам по себе.',
    invitations: [
      {
        shortCode: LOBBY_IDS.shortCode,
        linkPath: `/join/${LOBBY_IDS.shortCode}`,
      },
    ],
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
          bond: 'Долг перед старым другом',
        },
      },
    },
    capabilities: baseCapabilities(true, true),
  };
}

export function joinByInvitationScenario(
  options: {
    joinCampaign?: 'confirmed' | 'rejected';
  } = {},
): JoinByInvitationScenarioManifest {
  return {
    scenarioId: 'join-by-invitation',
    schemaVersion: 1,
    seed: 2101,
    initialState: {
      campaigns: [openCampaign(), fullCampaign()],
      invitations: [
        {
          inviteRef: JOIN_INVITE_IDS.shortCode,
          shortCode: JOIN_INVITE_IDS.shortCode,
          linkToken: JOIN_INVITE_IDS.linkToken,
          campaignId: JOIN_INVITE_IDS.campaignId,
          status: 'active',
        },
        {
          inviteRef: JOIN_INVITE_IDS.revokedCode,
          shortCode: JOIN_INVITE_IDS.revokedCode,
          linkToken: 'invite-revoked-token',
          campaignId: JOIN_INVITE_IDS.campaignId,
          status: 'revoked',
        },
        {
          inviteRef: JOIN_INVITE_IDS.unavailableCode,
          shortCode: JOIN_INVITE_IDS.unavailableCode,
          linkToken: 'invite-unavailable-token',
          campaignId: JOIN_INVITE_IDS.campaignId,
          status: 'unavailable',
        },
        {
          inviteRef: JOIN_INVITE_IDS.fullCode,
          shortCode: JOIN_INVITE_IDS.fullCode,
          linkToken: 'invite-full-token',
          campaignId: JOIN_INVITE_IDS.fullCampaignId,
          status: 'active',
        },
      ],
    },
    identities: [
      {
        identityId: 'campaign-owner',
        playerId: 'player-owner',
        displayName: 'Марта Лис',
      },
      {
        identityId: 'invitee',
        playerId: 'player-invitee',
        displayName: 'Марина',
      },
    ],
    expectedCommands: ['joinCampaign'],
    actorScripts: [],
    virtualTime: { startsAt: '2026-07-17T12:00:00.000Z' },
    faultRules: options.joinCampaign === 'rejected'
      ? [{ operation: 'joinCampaign', outcome: 'rejected' }]
      : [],
    expectedCheckpoints: ['player-joined'],
  };
}

export function twoActorLobbyScenario(
  options: {
    inviteePresence?: 'online' | 'reconnecting' | 'offline';
  } = {},
): TwoActorLobbyScenarioManifest {
  const campaign = lobbyCampaign();
  return {
    scenarioId: 'two-actor-lobby',
    schemaVersion: 1,
    seed: 2301,
    initialState: {
      campaigns: [campaign],
      invitations: [
        {
          inviteRef: LOBBY_IDS.shortCode,
          shortCode: LOBBY_IDS.shortCode,
          linkToken: LOBBY_IDS.linkToken,
          campaignId: LOBBY_IDS.campaignId,
          status: 'active',
        },
      ],
      readiness: {
        [LOBBY_IDS.campaignId]: {
          'player-owner': false,
          'player-invitee': false,
        },
      },
      presence: {
        [LOBBY_IDS.campaignId]: {
          'player-owner': 'online',
          'player-invitee': options.inviteePresence ?? 'online',
        },
      },
    },
    identities: [
      {
        identityId: 'campaign-owner',
        playerId: 'player-owner',
        displayName: 'Марта Лис',
      },
      {
        identityId: 'invitee',
        playerId: 'player-invitee',
        displayName: 'Марина',
      },
    ],
    expectedCommands: ['setReady', 'startSession'],
    actorScripts: [],
    virtualTime: { startsAt: '2026-07-17T14:00:00.000Z' },
    faultRules: [],
    expectedCheckpoints: ['session-started'],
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
    phase: 'active',
    activeSessionId: SEEDED_SESSION_ID,
    ownerId: 'player-session',
    ownerDisplayName: 'Алексей',
    memberIds: ['player-session', 'player-companion'],
    maxPlayers: 4,
    rulesVersion: 'dw-classic',
    tone: 'Героическое фэнтези',
    contentLimits: 'Согласуем границы до первой сессии',
    initialSituation: 'Колокол заброшенной башни звонит сам по себе.',
    invitations: [],
    characterProgress: {
      'player-session': {
        hasCharacter: true,
        character: {
          name: 'Эйра',
          characterClass: 'wizard',
          look: 'Внимательный взгляд',
          bond: 'Долг перед старым другом',
        },
      },
      'player-companion': {
        hasCharacter: true,
        character: {
          name: 'Мира',
          characterClass: 'ranger',
          look: 'Плащ следопыта',
          bond: 'Она знает, почему погас маяк',
        },
      },
    },
    capabilities: {
      canCreateCharacter: false,
      canManageInvitations: true,
      canOpenLobby: false,
    },
  };

  const session: SeededSession = {
    sessionId: SEEDED_SESSION_ID,
    campaignId: SEEDED_CAMPAIGN_ID,
    ownerId: 'player-session',
    memberIds: ['player-session', 'player-companion'],
    startedAt: '2026-07-16T21:00:00.000Z',
    sceneTitle: 'Печать под мостовой',
    scene: aqueductSceneView('event-seed-scene'),
    characterSheet: eiraCharacterSheetView(),
    spotlightCharacterName: 'Мира',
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
      presence: {
        [SEEDED_CAMPAIGN_ID]: {
          'player-session': 'online',
          'player-companion': 'online',
        },
      },
      readiness: {
        [SEEDED_CAMPAIGN_ID]: {
          'player-session': true,
          'player-companion': true,
        },
      },
    },
    identities: [
      {
        identityId: 'session-player',
        playerId: 'player-session',
        displayName: 'Алексей',
      },
      {
        identityId: 'session-companion',
        playerId: 'player-companion',
        displayName: 'Мира Лис',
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
