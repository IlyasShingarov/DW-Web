import Dexie, { type EntityTable } from 'dexie';
import type { CampaignDraft } from '../model/campaignDraft';
import type { CharacterDraft } from '../model/characterDraft';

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

export type CharacterDraftRecord = {
  key: string;
  recordVersion: 1;
  playerId: string;
  campaignId: string;
  commandId: string;
  draft: CharacterDraft;
};

export type PendingCharacterCommand = {
  key: string;
  recordVersion: 1;
  playerId: string;
  campaignId: string;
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

export interface CharacterDraftRepository {
  load(playerId: string, campaignId: string): Promise<CharacterDraftRecord | null>;
  save(record: CharacterDraftRecord): Promise<void>;
  remove(playerId: string, campaignId: string): Promise<void>;
}

export interface PendingCharacterCommandRepository {
  load(playerId: string, campaignId: string): Promise<PendingCharacterCommand | null>;
  save(record: PendingCharacterCommand): Promise<void>;
  remove(playerId: string, campaignId: string): Promise<void>;
}

export type FrontendRepositories = {
  campaignCreationDrafts: CampaignCreationDraftRepository;
  pendingCampaignCommands: PendingCampaignCommandRepository;
  characterDrafts: CharacterDraftRepository;
  pendingCharacterCommands: PendingCharacterCommandRepository;
};

function draftKey(playerId: string): string {
  return `${playerId}:campaign-creation`;
}

function pendingKey(playerId: string): string {
  return `${playerId}:create-campaign`;
}

function characterKey(playerId: string, campaignId: string): string {
  return `${playerId}:character:${campaignId}`;
}

function pendingCharacterKey(playerId: string, campaignId: string): string {
  return `${playerId}:complete-character:${campaignId}`;
}

export class MemoryFrontendRepositories implements FrontendRepositories {
  private readonly drafts = new Map<string, CampaignCreationDraftRecord>();
  private readonly pending = new Map<string, PendingCampaignCommand>();
  private readonly characters = new Map<string, CharacterDraftRecord>();
  private readonly pendingCharacters = new Map<string, PendingCharacterCommand>();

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

  readonly characterDrafts: CharacterDraftRepository = {
    load: async (playerId, campaignId) =>
      structuredClone(this.characters.get(characterKey(playerId, campaignId)) ?? null),
    save: async (record) => {
      this.characters.set(record.key, structuredClone(record));
    },
    remove: async (playerId, campaignId) => {
      this.characters.delete(characterKey(playerId, campaignId));
    },
  };

  readonly pendingCharacterCommands: PendingCharacterCommandRepository = {
    load: async (playerId, campaignId) =>
      structuredClone(
        this.pendingCharacters.get(pendingCharacterKey(playerId, campaignId)) ?? null,
      ),
    save: async (record) => {
      this.pendingCharacters.set(record.key, structuredClone(record));
    },
    remove: async (playerId, campaignId) => {
      this.pendingCharacters.delete(pendingCharacterKey(playerId, campaignId));
    },
  };
}

class FrontendDatabase extends Dexie {
  campaignCreationDrafts!: EntityTable<CampaignCreationDraftRecord, 'key'>;
  pendingCampaignCommands!: EntityTable<PendingCampaignCommand, 'key'>;
  characterDrafts!: EntityTable<CharacterDraftRecord, 'key'>;
  pendingCharacterCommands!: EntityTable<PendingCharacterCommand, 'key'>;

  constructor(databaseName: string) {
    super(databaseName);
    this.version(1).stores({
      campaignCreationDrafts: '&key, playerId',
      pendingCampaignCommands: '&key, playerId, commandId',
    });
    this.version(2).stores({
      campaignCreationDrafts: '&key, playerId',
      pendingCampaignCommands: '&key, playerId, commandId',
      characterDrafts: '&key, playerId, campaignId',
      pendingCharacterCommands: '&key, playerId, campaignId, commandId',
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

  readonly characterDrafts: CharacterDraftRepository = {
    load: async (playerId, campaignId) =>
      (await this.database.characterDrafts.get(characterKey(playerId, campaignId))) ?? null,
    save: async (record) => {
      await this.database.characterDrafts.put(record);
    },
    remove: async (playerId, campaignId) => {
      await this.database.characterDrafts.delete(characterKey(playerId, campaignId));
    },
  };

  readonly pendingCharacterCommands: PendingCharacterCommandRepository = {
    load: async (playerId, campaignId) =>
      (await this.database.pendingCharacterCommands.get(
        pendingCharacterKey(playerId, campaignId),
      )) ?? null,
    save: async (record) => {
      await this.database.pendingCharacterCommands.put(record);
    },
    remove: async (playerId, campaignId) => {
      await this.database.pendingCharacterCommands.delete(
        pendingCharacterKey(playerId, campaignId),
      );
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

export function createCharacterDraftRecord(
  playerId: string,
  campaignId: string,
  commandId: string,
  draft: CharacterDraft,
): CharacterDraftRecord {
  return {
    key: characterKey(playerId, campaignId),
    recordVersion: 1,
    playerId,
    campaignId,
    commandId,
    draft,
  };
}

export function createPendingCharacterCommand(
  playerId: string,
  campaignId: string,
  commandId: string,
  state: PendingCharacterCommand['state'],
): PendingCharacterCommand {
  return {
    key: pendingCharacterKey(playerId, campaignId),
    recordVersion: 1,
    playerId,
    campaignId,
    commandId,
    state,
  };
}
