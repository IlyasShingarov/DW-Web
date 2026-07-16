import type { CampaignDraft } from '../model/campaignDraft';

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

export type CampaignSummary = {
  campaignId: string;
  name: string;
  phase: 'preparation';
};

export type CampaignCenter = CampaignSummary & {
  ownerId: string;
  memberIds: string[];
  maxPlayers: number;
  rulesVersion: CampaignDraft['rulesVersion'];
  tone: string;
  contentLimits: string;
  initialSituation: string;
  capabilities: {
    canCreateCharacter: boolean;
    canManageInvitations: boolean;
  };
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
}

export interface CampaignCenterPort {
  getCampaignCenter(campaignId: string): Promise<CampaignCenter>;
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
  navigation: NavigationPort;
};
