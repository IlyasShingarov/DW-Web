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

export type SessionIntentDraftRecord = {
  key: string;
  recordVersion: 1;
  playerId: string;
  sessionId: string;
  commandId: string;
  text: string;
  mode: 'action';
};

export type PendingSessionCommand = {
  key: string;
  recordVersion: 1;
  playerId: string;
  sessionId: string;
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

export interface SessionIntentDraftRepository {
  load(playerId: string, sessionId: string): Promise<SessionIntentDraftRecord | null>;
  save(record: SessionIntentDraftRecord): Promise<void>;
  remove(playerId: string, sessionId: string): Promise<void>;
}

export interface PendingSessionCommandRepository {
  load(playerId: string, sessionId: string): Promise<PendingSessionCommand | null>;
  save(record: PendingSessionCommand): Promise<void>;
  remove(playerId: string, sessionId: string): Promise<void>;
}

export type FrontendRepositories = {
  campaignCreationDrafts: CampaignCreationDraftRepository;
  pendingCampaignCommands: PendingCampaignCommandRepository;
  characterDrafts: CharacterDraftRepository;
  pendingCharacterCommands: PendingCharacterCommandRepository;
  sessionIntentDrafts: SessionIntentDraftRepository;
  pendingSessionCommands: PendingSessionCommandRepository;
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

function sessionIntentDraftKey(playerId: string, sessionId: string): string {
  return `${playerId}:session-intent:${sessionId}`;
}

function sessionIntentPendingKey(playerId: string, sessionId: string): string {
  return `${playerId}:session-intent-pending:${sessionId}`;
}

export class MemoryFrontendRepositories implements FrontendRepositories {
  private readonly drafts = new Map<string, CampaignCreationDraftRecord>();
  private readonly pending = new Map<string, PendingCampaignCommand>();
  private readonly characters = new Map<string, CharacterDraftRecord>();
  private readonly pendingCharacters = new Map<string, PendingCharacterCommand>();
  private readonly sessionIntentDraftsMap = new Map<string, SessionIntentDraftRecord>();
  private readonly pendingSessionCommandsMap = new Map<string, PendingSessionCommand>();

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

  readonly sessionIntentDrafts: SessionIntentDraftRepository = {
    load: async (playerId, sessionId) =>
      structuredClone(this.sessionIntentDraftsMap.get(sessionIntentDraftKey(playerId, sessionId)) ?? null),
    save: async (record) => {
      this.sessionIntentDraftsMap.set(record.key, structuredClone(record));
    },
    remove: async (playerId, sessionId) => {
      this.sessionIntentDraftsMap.delete(sessionIntentDraftKey(playerId, sessionId));
    },
  };

  readonly pendingSessionCommands: PendingSessionCommandRepository = {
    load: async (playerId, sessionId) =>
      structuredClone(
        this.pendingSessionCommandsMap.get(sessionIntentPendingKey(playerId, sessionId)) ?? null,
      ),
    save: async (record) => {
      this.pendingSessionCommandsMap.set(record.key, structuredClone(record));
    },
    remove: async (playerId, sessionId) => {
      this.pendingSessionCommandsMap.delete(sessionIntentPendingKey(playerId, sessionId));
    },
  };
}

class FrontendDatabase extends Dexie {
  campaignCreationDrafts!: EntityTable<CampaignCreationDraftRecord, 'key'>;
  pendingCampaignCommands!: EntityTable<PendingCampaignCommand, 'key'>;
  characterDrafts!: EntityTable<CharacterDraftRecord, 'key'>;
  pendingCharacterCommands!: EntityTable<PendingCharacterCommand, 'key'>;
  sessionIntentDrafts!: EntityTable<SessionIntentDraftRecord, 'key'>;
  pendingSessionCommands!: EntityTable<PendingSessionCommand, 'key'>;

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
    this.version(3).stores({
      campaignCreationDrafts: '&key, playerId',
      pendingCampaignCommands: '&key, playerId, commandId',
      characterDrafts: '&key, playerId, campaignId',
      pendingCharacterCommands: '&key, playerId, campaignId, commandId',
      sessionIntentDrafts: '&key, playerId, sessionId',
      pendingSessionCommands: '&key, playerId, sessionId, commandId',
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

  readonly sessionIntentDrafts: SessionIntentDraftRepository = {
    load: async (playerId, sessionId) =>
      (await this.database.sessionIntentDrafts.get(sessionIntentDraftKey(playerId, sessionId))) ??
      null,
    save: async (record) => {
      await this.database.sessionIntentDrafts.put(record);
    },
    remove: async (playerId, sessionId) => {
      await this.database.sessionIntentDrafts.delete(sessionIntentDraftKey(playerId, sessionId));
    },
  };

  readonly pendingSessionCommands: PendingSessionCommandRepository = {
    load: async (playerId, sessionId) =>
      (await this.database.pendingSessionCommands.get(
        sessionIntentPendingKey(playerId, sessionId),
      )) ?? null,
    save: async (record) => {
      await this.database.pendingSessionCommands.put(record);
    },
    remove: async (playerId, sessionId) => {
      await this.database.pendingSessionCommands.delete(
        sessionIntentPendingKey(playerId, sessionId),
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

export function createSessionIntentDraftRecord(
  playerId: string,
  sessionId: string,
  commandId: string,
  text: string,
): SessionIntentDraftRecord {
  return {
    key: sessionIntentDraftKey(playerId, sessionId),
    recordVersion: 1,
    playerId,
    sessionId,
    commandId,
    text,
    mode: 'action',
  };
}

export function createPendingSessionCommand(
  playerId: string,
  sessionId: string,
  commandId: string,
  state: PendingSessionCommand['state'],
): PendingSessionCommand {
  return {
    key: sessionIntentPendingKey(playerId, sessionId),
    recordVersion: 1,
    playerId,
    sessionId,
    commandId,
    state,
  };
}
