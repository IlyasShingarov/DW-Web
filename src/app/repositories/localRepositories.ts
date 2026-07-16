import Dexie, { type EntityTable } from 'dexie';
import type { CampaignDraft } from '../model/campaignDraft';

export type CampaignCreationDraftRecord = {
  key: string;
  recordVersion: 1;
  playerId: string;
  commandId: string;
  draft: CampaignDraft;
};

export type PendingCampaignCommand = {
  key: string;
  recordVersion: 1;
  playerId: string;
  commandId: string;
  state: 'submitting' | 'accepted';
};

export interface CampaignCreationDraftRepository {
  load(playerId: string): Promise<CampaignCreationDraftRecord | null>;
  save(record: CampaignCreationDraftRecord): Promise<void>;
  remove(playerId: string): Promise<void>;
}

export interface PendingCampaignCommandRepository {
  load(playerId: string): Promise<PendingCampaignCommand | null>;
  save(record: PendingCampaignCommand): Promise<void>;
  remove(playerId: string): Promise<void>;
}

export type FrontendRepositories = {
  campaignCreationDrafts: CampaignCreationDraftRepository;
  pendingCampaignCommands: PendingCampaignCommandRepository;
};

function draftKey(playerId: string): string {
  return `${playerId}:campaign-creation`;
}

function pendingKey(playerId: string): string {
  return `${playerId}:create-campaign`;
}

export class MemoryFrontendRepositories implements FrontendRepositories {
  private readonly drafts = new Map<string, CampaignCreationDraftRecord>();
  private readonly pending = new Map<string, PendingCampaignCommand>();

  readonly campaignCreationDrafts: CampaignCreationDraftRepository = {
    load: async (playerId) => structuredClone(this.drafts.get(draftKey(playerId)) ?? null),
    save: async (record) => {
      this.drafts.set(record.key, structuredClone(record));
    },
    remove: async (playerId) => {
      this.drafts.delete(draftKey(playerId));
    },
  };

  readonly pendingCampaignCommands: PendingCampaignCommandRepository = {
    load: async (playerId) => structuredClone(this.pending.get(pendingKey(playerId)) ?? null),
    save: async (record) => {
      this.pending.set(record.key, structuredClone(record));
    },
    remove: async (playerId) => {
      this.pending.delete(pendingKey(playerId));
    },
  };
}

class FrontendDatabase extends Dexie {
  campaignCreationDrafts!: EntityTable<CampaignCreationDraftRecord, 'key'>;
  pendingCampaignCommands!: EntityTable<PendingCampaignCommand, 'key'>;

  constructor(databaseName: string) {
    super(databaseName);
    this.version(1).stores({
      campaignCreationDrafts: '&key, playerId',
      pendingCampaignCommands: '&key, playerId, commandId',
    });
  }
}

export class IndexedDbFrontendRepositories implements FrontendRepositories {
  private readonly database: FrontendDatabase;

  constructor(databaseName = 'dwengine-frontend-v1') {
    this.database = new FrontendDatabase(databaseName);
  }

  readonly campaignCreationDrafts: CampaignCreationDraftRepository = {
    load: async (playerId) =>
      (await this.database.campaignCreationDrafts.get(draftKey(playerId))) ?? null,
    save: async (record) => {
      await this.database.campaignCreationDrafts.put(record);
    },
    remove: async (playerId) => {
      await this.database.campaignCreationDrafts.delete(draftKey(playerId));
    },
  };

  readonly pendingCampaignCommands: PendingCampaignCommandRepository = {
    load: async (playerId) =>
      (await this.database.pendingCampaignCommands.get(pendingKey(playerId))) ?? null,
    save: async (record) => {
      await this.database.pendingCampaignCommands.put(record);
    },
    remove: async (playerId) => {
      await this.database.pendingCampaignCommands.delete(pendingKey(playerId));
    },
  };

  async deleteDatabase(): Promise<void> {
    await this.database.delete();
  }
}

export function createCampaignDraftRecord(
  playerId: string,
  commandId: string,
  draft: CampaignDraft,
): CampaignCreationDraftRecord {
  return {
    key: draftKey(playerId),
    recordVersion: 1,
    playerId,
    commandId,
    draft,
  };
}

export function createPendingCampaignCommand(
  playerId: string,
  commandId: string,
  state: PendingCampaignCommand['state'],
): PendingCampaignCommand {
  return {
    key: pendingKey(playerId),
    recordVersion: 1,
    playerId,
    commandId,
    state,
  };
}
