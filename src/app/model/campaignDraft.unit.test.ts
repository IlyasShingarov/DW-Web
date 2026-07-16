import { describe, expect, it } from 'vitest';
import {
  createCampaignDraft,
  validateCampaignDraft,
} from './campaignDraft';

describe('campaign creation input contract', () => {
  it('provides safe defaults for a new campaign draft', () => {
    expect(createCampaignDraft()).toEqual({
      name: '',
      maxPlayers: 5,
      rulesVersion: 'dw-classic',
      tone: 'Героическое фэнтези',
      contentLimits: 'Согласуем границы до первой сессии',
      initialSituation: '',
    });
  });

  it('reports actionable field issues without accepting unsafe values', () => {
    expect(
      validateCampaignDraft({
        ...createCampaignDraft(),
        name: ' ',
        maxPlayers: 12,
        initialSituation: ' ',
      }),
    ).toEqual({
      name: 'Введите название кампании',
      maxPlayers: 'Выберите от 2 до 8 игроков',
      initialSituation: 'Опишите начальную ситуацию',
    });
  });
});
