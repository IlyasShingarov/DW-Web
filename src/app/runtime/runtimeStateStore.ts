import type {
  CampaignCenter,
  CreateCampaignCommand,
  CreateCampaignResult,
  CurrentPlayer,
} from './contracts';
import Dexie, { type EntityTable } from 'dexie';

export type RuntimeState = {
  currentPlayerId: string | null;
  players: Record<string, CurrentPlayer>;
  campaigns: Record<string, CampaignCenter>;
  commandResults: Record<string, CreateCampaignResult>;
  pendingCampaignCreations: Record<string, {
    command: CreateCampaignCommand;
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
    return record ? record.state : null;
  }

  async save(namespace: string, state: RuntimeState): Promise<void> {
    await this.database.runtimeStates.put({ namespace, state });
  }

  async deleteDatabase(): Promise<void> {
    await this.database.delete();
  }
}

export function createEmptyRuntimeState(
  initialCampaigns: CampaignCenter[] = [],
): RuntimeState {
  return {
    currentPlayerId: null,
    players: {},
    campaigns: Object.fromEntries(
      initialCampaigns.map((campaign) => [campaign.campaignId, campaign]),
    ),
    commandResults: {},
    pendingCampaignCreations: {},
    position: 0,
  };
}
