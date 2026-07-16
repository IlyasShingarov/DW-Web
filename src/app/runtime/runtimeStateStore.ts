import type {
  CampaignCenter,
  CreateCampaignCommand,
  CreateCampaignResult,
  CurrentPlayer,
  GameEvent,
  NarrationProgress,
  SubmitSessionIntentCommand,
  SubmitSessionIntentResult,
} from './contracts';
import type { SeededSession } from './scenarios';
import Dexie, { type EntityTable } from 'dexie';

export type RuntimeSession = SeededSession;

export type RuntimeState = {
  currentPlayerId: string | null;
  players: Record<string, CurrentPlayer>;
  campaigns: Record<string, CampaignCenter>;
  sessions: Record<string, RuntimeSession>;
  events: GameEvent[];
  commandResults: Record<string, CreateCampaignResult>;
  sessionCommandResults: Record<string, SubmitSessionIntentResult>;
  pendingCampaignCreations: Record<string, {
    command: CreateCampaignCommand;
    playerId: string;
  }>;
  pendingSessionIntents: Record<string, {
    command: SubmitSessionIntentCommand;
    playerId: string;
  }>;
  narrationProgress: NarrationProgress | null;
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
    sessions: state.sessions ?? {},
    events: state.events ?? [],
    sessionCommandResults: state.sessionCommandResults ?? {},
    pendingCampaignCreations: state.pendingCampaignCreations ?? {},
    pendingSessionIntents: state.pendingSessionIntents ?? {},
    narrationProgress: state.narrationProgress ?? null,
  };
}

export function createEmptyRuntimeState(initial: {
  campaigns?: CampaignCenter[];
  sessions?: RuntimeSession[];
  events?: GameEvent[];
} = {}): RuntimeState {
  const campaigns = initial.campaigns ?? [];
  const sessions = initial.sessions ?? [];
  const events = initial.events ?? [];
  const maxPosition = events.reduce(
    (max, event) => Math.max(max, Number(event.position) || 0),
    0,
  );
  return {
    currentPlayerId: null,
    players: {},
    campaigns: Object.fromEntries(
      campaigns.map((campaign) => [campaign.campaignId, campaign]),
    ),
    sessions: Object.fromEntries(
      sessions.map((session) => [session.sessionId, session]),
    ),
    events: clone(events),
    commandResults: {},
    sessionCommandResults: {},
    pendingCampaignCreations: {},
    pendingSessionIntents: {},
    narrationProgress: null,
    position: maxPosition,
  };
}
