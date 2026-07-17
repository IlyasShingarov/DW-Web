import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createCampaignDraft } from '../model/campaignDraft';
import { createCharacterDraft } from '../model/characterDraft';
import {
  createCampaignDraftRecord,
  createCharacterDraftRecord,
  createPendingCampaignCommand,
  createPendingCharacterCommand,
  IndexedDbFrontendRepositories,
} from './localRepositories';

describe('campaign creation repositories', () => {
  it('restores a versioned draft and keeps pending commands in a separate table', async () => {
    const repositories = new IndexedDbFrontendRepositories(
      `dw-frontend-${crypto.randomUUID()}`,
    );
    const draft = createCampaignDraftRecord(
      'player-1',
      'command-1',
      { ...createCampaignDraft(), name: 'Серебряная дорога' },
    );

    await repositories.campaignCreationDrafts.save(draft);
    await repositories.pendingCampaignCommands.save(
      createPendingCampaignCommand('player-1', 'command-1', 'submitting'),
    );

    await expect(repositories.campaignCreationDrafts.load('player-1')).resolves.toEqual(draft);
    await expect(repositories.pendingCampaignCommands.load('player-1')).resolves.toMatchObject({
      commandId: 'command-1',
      state: 'submitting',
    });
    await repositories.pendingCampaignCommands.remove('player-1');
    await expect(repositories.pendingCampaignCommands.load('player-1')).resolves.toBeNull();
    await expect(repositories.campaignCreationDrafts.load('player-1')).resolves.toEqual(draft);
    await repositories.deleteDatabase();
  });
});

describe('character draft repositories', () => {
  it('stores character drafts and pending completions per campaign', async () => {
    const repositories = new IndexedDbFrontendRepositories(
      `dw-frontend-character-${crypto.randomUUID()}`,
    );
    const draft = createCharacterDraftRecord(
      'player-invitee',
      'campaign-1',
      'command-character',
      { ...createCharacterDraft(), name: 'Эйра', look: 'Взгляд', bond: 'Долг' },
    );

    await repositories.characterDrafts.save(draft);
    await repositories.pendingCharacterCommands.save(
      createPendingCharacterCommand(
        'player-invitee',
        'campaign-1',
        'command-character',
        'accepted',
      ),
    );

    await expect(
      repositories.characterDrafts.load('player-invitee', 'campaign-1'),
    ).resolves.toEqual(draft);
    await expect(
      repositories.pendingCharacterCommands.load('player-invitee', 'campaign-1'),
    ).resolves.toMatchObject({
      commandId: 'command-character',
      state: 'accepted',
    });
    await repositories.pendingCharacterCommands.remove('player-invitee', 'campaign-1');
    await repositories.characterDrafts.remove('player-invitee', 'campaign-1');
    await expect(
      repositories.characterDrafts.load('player-invitee', 'campaign-1'),
    ).resolves.toBeNull();
    await expect(
      repositories.pendingCharacterCommands.load('player-invitee', 'campaign-1'),
    ).resolves.toBeNull();
    await repositories.deleteDatabase();
  });
});
