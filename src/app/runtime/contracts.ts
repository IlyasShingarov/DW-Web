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

export type CampaignSummary = {
  campaignId: string;
  name: string;
  phase: 'preparation';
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
  };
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
  navigation: NavigationPort;
};
