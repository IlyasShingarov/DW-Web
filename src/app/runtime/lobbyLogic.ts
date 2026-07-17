import type {
  CampaignCenter,
  CurrentPlayer,
  LobbyStartBlockReason,
  LobbyView,
  MockPresenceConnection,
} from './contracts';

export function computeStartBlockReasons(
  campaign: CampaignCenter,
  players: Record<string, CurrentPlayer>,
  readiness: Record<string, boolean>,
): LobbyStartBlockReason[] {
  const reasons: LobbyStartBlockReason[] = [];
  const completedCount = campaign.memberIds.filter(
    (playerId) => campaign.characterProgress[playerId]?.hasCharacter,
  ).length;

  if (completedCount === 0) {
    reasons.push({
      code: 'no-completed-character',
      message: 'Нужен хотя бы один завершённый персонаж.',
    });
  }

  for (const playerId of campaign.memberIds) {
    const progress = campaign.characterProgress[playerId];
    const displayName = players[playerId]?.displayName ?? 'Игрок';
    if (!progress?.hasCharacter) {
      reasons.push({
        code: 'character-incomplete',
        playerId,
        displayName,
        message: `${displayName} ещё не завершил персонажа.`,
      });
      continue;
    }
    if (!readiness[playerId]) {
      reasons.push({
        code: 'not-ready',
        playerId,
        displayName,
        message: `${displayName} ещё не отметил готовность.`,
      });
    }
  }

  return reasons;
}

export function buildLobbyView(input: {
  campaign: CampaignCenter;
  players: Record<string, CurrentPlayer>;
  viewer: CurrentPlayer;
  readiness: Record<string, boolean>;
  presence: Record<string, MockPresenceConnection>;
}): LobbyView {
  const { campaign, players, viewer, readiness, presence } = input;
  const startBlockReasons = computeStartBlockReasons(campaign, players, readiness);
  const isOwner = campaign.ownerId === viewer.playerId;
  const selfProgress = campaign.characterProgress[viewer.playerId];
  const selfReady = Boolean(readiness[viewer.playerId]);
  const characterCompleted = Boolean(selfProgress?.hasCharacter);

  return {
    campaignId: campaign.campaignId,
    campaignName: campaign.name,
    phase: campaign.phase,
    activeSessionId: campaign.activeSessionId,
    openSeats: Math.max(0, campaign.maxPlayers - campaign.memberIds.length),
    members: campaign.memberIds.map((playerId) => {
      const progress = campaign.characterProgress[playerId];
      return {
        playerId,
        displayName: players[playerId]?.displayName ?? 'Игрок',
        isOwner: campaign.ownerId === playerId,
        characterCompleted: Boolean(progress?.hasCharacter),
        character: progress?.character,
        ready: Boolean(readiness[playerId]),
        presence: presence[playerId] ?? 'offline',
      };
    }),
    self: {
      playerId: viewer.playerId,
      ready: selfReady,
      characterCompleted,
    },
    capabilities: {
      canSetReady: characterCompleted && campaign.phase === 'preparation',
      canStartSession: isOwner && campaign.phase === 'preparation',
    },
    startBlockReasons: isOwner ? startBlockReasons : [],
  };
}
