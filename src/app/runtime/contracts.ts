import type { CampaignDraft } from '../model/campaignDraft';
import type { CharacterDraft } from '../model/characterDraft';

export type CurrentPlayer = {
  playerId: string;
  displayName: string;
};

export type FrontendProblem = {
  code: string;
  category:
    | 'validation'
    | 'authorization'
    | 'conflict'
    | 'notFound'
    | 'capacity'
    | 'dependency'
    | 'network'
    | 'storage'
    | 'unknown';
  retry: 'never' | 'manual' | 'automatic' | 'afterReconnect';
  fieldIssues?: Array<{ path: string; code: string }>;
};

export type CreateCampaignCommand = {
  commandId: string;
  payload: CampaignDraft;
};

export type CreateCampaignResult =
  | {
      kind: 'accepted';
      commandId: string;
    }
  | {
      kind: 'confirmed';
      commandId: string;
      campaignId: string;
      eventIds: string[];
      position: string;
    }
  | {
      kind: 'rejected';
      commandId: string;
      problem: FrontendProblem;
    };

export type InvitationPreview =
  | {
      status: 'available';
      inviteRef: string;
      campaignId: string;
      campaignName: string;
      ownerDisplayName: string;
      rulesVersion: string;
      memberCount: number;
      maxPlayers: number;
      openSeats: number;
    }
  | {
      status: 'already-member';
      inviteRef: string;
      campaignId: string;
      campaignName: string;
      ownerDisplayName: string;
      rulesVersion: string;
      memberCount: number;
      maxPlayers: number;
      openSeats: number;
    }
  | { status: 'invalid'; inviteRef: string }
  | { status: 'revoked'; inviteRef: string }
  | {
      status: 'full';
      inviteRef: string;
      campaignId: string;
      campaignName: string;
      ownerDisplayName: string;
      rulesVersion: string;
      memberCount: number;
      maxPlayers: number;
      openSeats: 0;
    }
  | { status: 'unavailable'; inviteRef: string };

export type JoinCampaignCommand = {
  commandId: string;
  inviteRef: string;
};

export type JoinCampaignResult =
  | { kind: 'accepted'; commandId: string }
  | {
      kind: 'confirmed';
      commandId: string;
      campaignId: string;
      eventIds: string[];
      position: string;
    }
  | {
      kind: 'rejected';
      commandId: string;
      problem: FrontendProblem;
    };

export type CampaignPhase = 'preparation' | 'active';

export type CampaignSummary = {
  campaignId: string;
  name: string;
  phase: CampaignPhase;
  activeSessionId?: string;
};

export type CampaignCenter = CampaignSummary & {
  ownerId: string;
  ownerDisplayName: string;
  memberIds: string[];
  maxPlayers: number;
  rulesVersion: CampaignDraft['rulesVersion'];
  tone: string;
  contentLimits: string;
  initialSituation: string;
  invitations: Array<{
    shortCode: string;
    linkPath: string;
  }>;
  characterProgress: Record<
    string,
    {
      hasCharacter: boolean;
      character?: ConfirmedCharacter;
    }
  >;
  capabilities: {
    canCreateCharacter: boolean;
    canManageInvitations: boolean;
    canOpenLobby: boolean;
  };
};

export type MockPresenceConnection = 'online' | 'reconnecting' | 'offline';

export type LobbyMember = {
  playerId: string;
  displayName: string;
  isOwner: boolean;
  characterCompleted: boolean;
  character?: ConfirmedCharacter;
  ready: boolean;
  presence: MockPresenceConnection;
};

export type LobbyStartBlockReason =
  | { code: 'no-completed-character'; message: string }
  | { code: 'character-incomplete'; playerId: string; displayName: string; message: string }
  | { code: 'not-ready'; playerId: string; displayName: string; message: string };

export type LobbyView = {
  campaignId: string;
  campaignName: string;
  phase: CampaignPhase;
  activeSessionId?: string;
  openSeats: number;
  members: LobbyMember[];
  self: {
    playerId: string;
    ready: boolean;
    characterCompleted: boolean;
  };
  capabilities: {
    canSetReady: boolean;
    canStartSession: boolean;
  };
  startBlockReasons: LobbyStartBlockReason[];
};

export type SetReadyCommand = {
  commandId: string;
  campaignId: string;
  ready: boolean;
};

export type SetReadyResult =
  | { kind: 'accepted'; commandId: string }
  | {
      kind: 'confirmed';
      commandId: string;
      campaignId: string;
      ready: boolean;
      eventIds: string[];
      position: string;
    }
  | {
      kind: 'rejected';
      commandId: string;
      problem: FrontendProblem;
    };

export type StartSessionCommand = {
  commandId: string;
  campaignId: string;
};

export type StartSessionResult =
  | { kind: 'accepted'; commandId: string }
  | {
      kind: 'confirmed';
      commandId: string;
      campaignId: string;
      sessionId: string;
      eventIds: string[];
      position: string;
    }
  | {
      kind: 'rejected';
      commandId: string;
      problem: FrontendProblem;
    };

export type GameEvent = {
  eventId: string;
  position: string;
  type: 'narration' | 'action' | 'speech' | 'state';
  occurredAt: string;
  campaignId: string;
  sessionId: string;
  commandId?: string;
  actorName?: string;
  text: string;
};

export type NarrationProgress = {
  sessionId: string;
  text: string;
};

export type SceneView = {
  title: string;
  description: string;
  participants: Array<{ name: string; role?: string }>;
  threats: Array<{ name: string; signal: string }>;
  objects: Array<{ name: string; detail?: string }>;
  confirmedFacts: string[];
  compactSignal: string;
  historyAnchorEventId: string;
};

export type CharacterSheetView = {
  name: string;
  characterClass: CharacterDraft['characterClass'];
  classLabel: string;
  level: number;
  hitPoints: { current: number; max: number };
  experience: number;
  importantSignal: string;
  compactSignal: string;
  stats: Array<{ name: string; score: number; modifier: number }>;
  resources: Array<{ name: string; value: string }>;
  states: string[];
  bonds: string[];
  look: string;
};

export type PartyMemberView = {
  playerId: string;
  displayName: string;
  characterName: string;
  classLabel?: string;
  presence: MockPresenceConnection;
  ready: boolean;
  isSpotlight: boolean;
  stateSignal: string;
  bonds: string[];
};

export type PartyView = {
  members: PartyMemberView[];
  spotlightCharacterName: string;
  spotlightNote: string;
  compactSignal: string;
};

export type SessionWorkspace = {
  sessionId: string;
  campaignId: string;
  campaignName: string;
  sceneTitle: string;
  scene: SceneView;
  character: CharacterSheetView;
  party: PartyView;
  characterName: string;
  playerDisplayName: string;
  spotlightName: string;
  phase: 'active';
  presetId: 'history-center' | 'history-right';
  capabilities: {
    canSubmitIntent: boolean;
  };
  members: Array<{
    playerId: string;
    displayName: string;
    characterName?: string;
  }>;
};

export type SubmitSessionIntentCommand = {
  commandId: string;
  sessionId: string;
  mode: 'action';
  text: string;
};

export type SubmitSessionIntentResult =
  | {
      kind: 'accepted';
      commandId: string;
    }
  | {
      kind: 'confirmed';
      commandId: string;
      eventIds: string[];
      position: string;
    }
  | {
      kind: 'rejected';
      commandId: string;
      problem: FrontendProblem;
    };

export type ConfirmedCharacter = {
  name: string;
  characterClass: CharacterDraft['characterClass'];
  look: string;
  bond: string;
};

export type CharacterDraftView = {
  campaignId: string;
  status: 'draft' | 'completed';
  draft: CharacterDraft;
  revision: number;
};

export type SaveCharacterDraftCommand = {
  commandId: string;
  campaignId: string;
  payload: CharacterDraft;
};

export type SaveCharacterDraftResult =
  | { kind: 'accepted'; commandId: string }
  | {
      kind: 'confirmed';
      commandId: string;
      campaignId: string;
      revision: number;
      eventIds: string[];
      position: string;
    }
  | {
      kind: 'rejected';
      commandId: string;
      problem: FrontendProblem;
    };

export type CompleteCharacterCommand = {
  commandId: string;
  campaignId: string;
  payload: CharacterDraft;
};

export type CompleteCharacterResult =
  | { kind: 'accepted'; commandId: string }
  | {
      kind: 'confirmed';
      commandId: string;
      campaignId: string;
      eventIds: string[];
      position: string;
    }
  | {
      kind: 'rejected';
      commandId: string;
      problem: FrontendProblem;
    };
export interface AccessPort {
  getCurrentPlayer(): Promise<CurrentPlayer | null>;
  signInMock(input: { identityId: string }): Promise<CurrentPlayer>;
  signOut(): Promise<void>;
}

export interface CampaignDiscoveryPort {
  listCampaigns(): Promise<CampaignSummary[]>;
  createCampaign(command: CreateCampaignCommand): Promise<CreateCampaignResult>;
  lookupCommand(commandId: string): Promise<CreateCampaignResult | { kind: 'unknown' }>;
  previewInvitation(inviteRef: string): Promise<InvitationPreview>;
  joinCampaign(command: JoinCampaignCommand): Promise<JoinCampaignResult>;
  lookupJoinCommand(commandId: string): Promise<JoinCampaignResult | { kind: 'unknown' }>;
}

export interface CampaignCenterPort {
  getCampaignCenter(campaignId: string): Promise<CampaignCenter>;
}

export interface CharacterPort {
  getDraft(campaignId: string): Promise<CharacterDraftView>;
  saveDraft(command: SaveCharacterDraftCommand): Promise<SaveCharacterDraftResult>;
  complete(command: CompleteCharacterCommand): Promise<CompleteCharacterResult>;
  lookupCompleteCommand(
    commandId: string,
  ): Promise<CompleteCharacterResult | { kind: 'unknown' }>;
}

export interface LobbyPort {
  getLobby(campaignId: string): Promise<LobbyView>;
  setReady(command: SetReadyCommand): Promise<SetReadyResult>;
  lookupReadyCommand(commandId: string): Promise<SetReadyResult | { kind: 'unknown' }>;
  startSession(command: StartSessionCommand): Promise<StartSessionResult>;
  lookupStartCommand(commandId: string): Promise<StartSessionResult | { kind: 'unknown' }>;
}

export interface SessionPort {
  getWorkspace(sessionId: string): Promise<SessionWorkspace>;
  submitIntent(command: SubmitSessionIntentCommand): Promise<SubmitSessionIntentResult>;
  lookupCommand(commandId: string): Promise<SubmitSessionIntentResult | { kind: 'unknown' }>;
  getNarrationProgress(sessionId: string): Promise<NarrationProgress | null>;
}

export interface HistoryPort {
  getEvents(input: { sessionId: string }): Promise<{ events: GameEvent[] }>;
}

export interface NavigationPort {
  getCanonicalRoute(): Promise<string>;
}

export type RuntimeTraceEntry = {
  operation: string;
  commandId?: string;
  outcome: 'requested' | 'accepted' | 'confirmed' | 'rejected';
  occurredAt?: string;
};

export type FrontendRuntime = {
  access: AccessPort;
  campaigns: CampaignDiscoveryPort;
  campaignCenter: CampaignCenterPort;
  character: CharacterPort;
  lobby: LobbyPort;
  session: SessionPort;
  history: HistoryPort;
  navigation: NavigationPort;
};
