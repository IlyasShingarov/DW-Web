import type {
  CampaignCenter,
  CompleteCharacterCommand,
  CompleteCharacterResult,
  CreateCampaignCommand,
  CreateCampaignResult,
  CurrentPlayer,
  JoinCampaignCommand,
  JoinCampaignResult,
  MockPresenceConnection,
  SetReadyCommand,
  SetReadyResult,
  StartSessionCommand,
  StartSessionResult,
} from './contracts';
import type { CharacterDraft } from '../model/characterDraft';
import type { InvitationSeed } from './scenarios';
import Dexie, { type EntityTable } from 'dexie';

export type SessionRecord = {
  sessionId: string;
  campaignId: string;
  startedAt: string;
};

export type RuntimeState = {
  currentPlayerId: string | null;
  players: Record<string, CurrentPlayer>;
  campaigns: Record<string, CampaignCenter>;
  invitations: Record<string, InvitationSeed>;
  characterDrafts: Record<string, {
    draft: CharacterDraft;
    revision: number;
  }>;
  readiness: Record<string, Record<string, boolean>>;
  presence: Record<string, Record<string, MockPresenceConnection>>;
  sessions: Record<string, SessionRecord>;
  commandResults: Record<string, CreateCampaignResult>;
  joinCommandResults: Record<string, JoinCampaignResult>;
  completeCharacterResults: Record<string, CompleteCharacterResult>;
  readyCommandResults: Record<string, SetReadyResult>;
  startSessionResults: Record<string, StartSessionResult>;
  pendingCampaignCreations: Record<string, {
    command: CreateCampaignCommand;
    playerId: string;
  }>;
  pendingJoins: Record<string, {
    command: JoinCampaignCommand;
    playerId: string;
  }>;
  pendingCharacterCompletions: Record<string, {
    command: CompleteCharacterCommand;
    playerId: string;
  }>;
  pendingReadyCommands: Record<string, {
    command: SetReadyCommand;
    playerId: string;
  }>;
  pendingStartSessions: Record<string, {
    command: StartSessionCommand;
    playerId: string;
  }>;
  position: number;
};

export interface RuntimeStateStore {
  load(namespace: string): Promise<RuntimeState | null>;
  save(namespace: string, state: RuntimeState): Promise<void>;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class MemoryRuntimeStateStore implements RuntimeStateStore {
  private readonly states = new Map<string, RuntimeState>();

  async load(namespace: string): Promise<RuntimeState | null> {
    const state = this.states.get(namespace);
    return state ? clone(state) : null;
  }

  async save(namespace: string, state: RuntimeState): Promise<void> {
    this.states.set(namespace, clone(state));
  }
}

type RuntimeStateRecord = {
  namespace: string;
  state: RuntimeState;
};

export class IndexedDbRuntimeStateStore implements RuntimeStateStore {
  private readonly database: Dexie & {
    runtimeStates: EntityTable<RuntimeStateRecord, 'namespace'>;
  };

  constructor(databaseName = 'dwengine-mock-runtime-v1') {
    this.database = new Dexie(databaseName) as typeof this.database;
    this.database.version(1).stores({ runtimeStates: '&namespace' });
  }

  async load(namespace: string): Promise<RuntimeState | null> {
    const record = await this.database.runtimeStates.get(namespace);
    return record ? normalizeRuntimeState(record.state) : null;
  }

  async save(namespace: string, state: RuntimeState): Promise<void> {
    await this.database.runtimeStates.put({ namespace, state });
  }

  async deleteDatabase(): Promise<void> {
    await this.database.delete();
  }
}

function normalizeRuntimeState(state: RuntimeState): RuntimeState {
  return {
    ...state,
    invitations: state.invitations ?? {},
    characterDrafts: state.characterDrafts ?? {},
    readiness: state.readiness ?? {},
    presence: state.presence ?? {},
    sessions: state.sessions ?? {},
    joinCommandResults: state.joinCommandResults ?? {},
    completeCharacterResults: state.completeCharacterResults ?? {},
    readyCommandResults: state.readyCommandResults ?? {},
    startSessionResults: state.startSessionResults ?? {},
    pendingCampaignCreations: state.pendingCampaignCreations ?? {},
    pendingJoins: state.pendingJoins ?? {},
    pendingCharacterCompletions: state.pendingCharacterCompletions ?? {},
    pendingReadyCommands: state.pendingReadyCommands ?? {},
    pendingStartSessions: state.pendingStartSessions ?? {},
  };
}

export function createEmptyRuntimeState(initial: {
  campaigns?: CampaignCenter[];
  invitations?: InvitationSeed[];
  readiness?: RuntimeState['readiness'];
  presence?: RuntimeState['presence'];
  sessions?: RuntimeState['sessions'];
} = {}): RuntimeState {
  const campaigns = initial.campaigns ?? [];
  const invitations = initial.invitations ?? [];
  return {
    currentPlayerId: null,
    players: {},
    campaigns: Object.fromEntries(
      campaigns.map((campaign) => [campaign.campaignId, campaign]),
    ),
    invitations: Object.fromEntries(
      invitations.flatMap((invitation) => [
        [normalizeInviteRef(invitation.shortCode), invitation],
        [normalizeInviteRef(invitation.linkToken), invitation],
        [normalizeInviteRef(invitation.inviteRef), invitation],
      ]),
    ),
    characterDrafts: {},
    readiness: initial.readiness ?? {},
    presence: initial.presence ?? {},
    sessions: initial.sessions ?? {},
    commandResults: {},
    joinCommandResults: {},
    completeCharacterResults: {},
    readyCommandResults: {},
    startSessionResults: {},
    pendingCampaignCreations: {},
    pendingJoins: {},
    pendingCharacterCompletions: {},
    pendingReadyCommands: {},
    pendingStartSessions: {},
    position: 0,
  };
}

export function characterDraftKey(campaignId: string, playerId: string): string {
  return `${campaignId}:${playerId}`;
}

export function normalizeInviteRef(inviteRef: string): string {
  return inviteRef.trim().toUpperCase();
}

export function shortCodeFor(seed: number, commandId: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let hash = seed;
  for (const char of commandId) {
    hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  }
  const chars = Array.from({ length: 6 }, (_, index) => {
    hash = (hash * 1664525 + 1013904223 + index) >>> 0;
    return alphabet[hash % alphabet.length];
  });
  return `${chars.slice(0, 3).join('')}-${chars.slice(3).join('')}`;
}
