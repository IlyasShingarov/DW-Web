export type NewOwnerScenarioManifest = {
  scenarioId: 'new-owner-campaign';
  schemaVersion: 1;
  seed: 1901;
  identities: Array<{
    identityId: 'new-owner';
    playerId: 'player-new-owner';
    displayName: string;
  }>;
  expectedCommands: Array<'createCampaign'>;
  createCampaign: 'confirmed' | 'rejected';
  autoRunCommands: boolean;
};

export function newOwnerScenario(
  options: {
    createCampaign?: 'confirmed' | 'rejected';
    autoRunCommands?: boolean;
  } = {},
): NewOwnerScenarioManifest {
  return {
    scenarioId: 'new-owner-campaign',
    schemaVersion: 1,
    seed: 1901,
    identities: [
      {
        identityId: 'new-owner',
        playerId: 'player-new-owner',
        displayName: 'Алексей',
      },
    ],
    expectedCommands: ['createCampaign'],
    createCampaign: options.createCampaign ?? 'confirmed',
    autoRunCommands: options.autoRunCommands ?? true,
  };
}
