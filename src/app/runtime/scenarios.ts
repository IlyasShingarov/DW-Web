export type NewOwnerScenarioManifest = {
  scenarioId: 'new-owner-campaign';
  schemaVersion: 1;
  seed: 1901;
  initialState: { campaigns: [] };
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

export function newOwnerScenario(
  options: {
    createCampaign?: 'confirmed' | 'rejected';
  } = {},
): NewOwnerScenarioManifest {
  return {
    scenarioId: 'new-owner-campaign',
    schemaVersion: 1,
    seed: 1901,
    initialState: { campaigns: [] },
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
