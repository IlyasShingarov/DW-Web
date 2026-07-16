export type CampaignDraft = {
  name: string;
  maxPlayers: number;
  rulesVersion: 'dw-classic' | 'dw-revised';
  tone: string;
  contentLimits: string;
  initialSituation: string;
};

export type CampaignDraftIssues = Partial<Record<keyof CampaignDraft, string>>;

export function createCampaignDraft(): CampaignDraft {
  return {
    name: '',
    maxPlayers: 5,
    rulesVersion: 'dw-classic',
    tone: 'Героическое фэнтези',
    contentLimits: 'Согласуем границы до первой сессии',
    initialSituation: '',
  };
}

export function validateCampaignDraft(draft: CampaignDraft): CampaignDraftIssues {
  const issues: CampaignDraftIssues = {};

  if (!draft.name.trim()) {
    issues.name = 'Введите название кампании';
  }
  if (draft.maxPlayers < 2 || draft.maxPlayers > 8) {
    issues.maxPlayers = 'Выберите от 2 до 8 игроков';
  }
  if (!draft.tone.trim()) {
    issues.tone = 'Опишите желаемый тон';
  }
  if (!draft.contentLimits.trim()) {
    issues.contentLimits = 'Укажите договорённость о границах контента';
  }
  if (!draft.initialSituation.trim()) {
    issues.initialSituation = 'Опишите начальную ситуацию';
  }

  return issues;
}
