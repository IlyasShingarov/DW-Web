import type { CampaignCenter } from './contracts';

export type InvitationSeed = {
  inviteRef: string;
  shortCode: string;
  linkToken: string;
  campaignId: string;
  status: 'active' | 'revoked' | 'unavailable';
};

export type NewOwnerScenarioManifest = {
  scenarioId: 'new-owner-campaign';
  schemaVersion: 1;
  seed: 1901;
  initialState: { campaigns: []; invitations: []; };
  identities: Array<{
    identityId: 'new-owner';
    playerId: 'player-new-owner';
    displayName: string;
  }>;
  expectedCommands: Array<'createCampaign'>;
  actorScripts: [];
  virtualTime: { startsAt: '2026-07-16T10:00:00.000Z' };
  faultRules: Array<{
    operation: 'createCampaign' | 'joinCampaign';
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
    operation: 'createCampaign' | 'joinCampaign';
    outcome: 'rejected';
  }>;
  expectedCheckpoints: Array<'player-joined'>;
};

export type ScenarioManifest =
  | NewOwnerScenarioManifest
  | JoinByInvitationScenarioManifest;

export const JOIN_INVITE_IDS = {
  campaignId: 'campaign-invite-dorville',
  shortCode: 'Q7K-4M2',
  linkToken: 'invite-dorville-open',
  revokedCode: 'REVOKED',
  unavailableCode: 'NOPE01',
  fullCode: 'FULL99',
  fullCampaignId: 'campaign-invite-full',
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
    capabilities: {
      canCreateCharacter: true,
      canManageInvitations: true,
    },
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
    capabilities: {
      canCreateCharacter: true,
      canManageInvitations: true,
    },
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
