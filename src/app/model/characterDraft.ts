export type CharacterClass = 'wizard' | 'fighter' | 'ranger' | 'bard';

export type CharacterDraft = {
  name: string;
  characterClass: CharacterClass;
  look: string;
  bond: string;
};

export type CharacterDraftIssues = Partial<Record<keyof CharacterDraft, string>>;

export const CHARACTER_CLASS_OPTIONS: Array<{
  value: CharacterClass;
  label: string;
}> = [
  { value: 'wizard', label: 'Волшебница' },
  { value: 'fighter', label: 'Воин' },
  { value: 'ranger', label: 'Следопыт' },
  { value: 'bard', label: 'Бард' },
];

export function createCharacterDraft(): CharacterDraft {
  return {
    name: '',
    characterClass: 'wizard',
    look: '',
    bond: '',
  };
}

export function validateCharacterDraft(draft: CharacterDraft): CharacterDraftIssues {
  const issues: CharacterDraftIssues = {};

  if (!draft.name.trim()) {
    issues.name = 'Введите имя персонажа';
  }
  if (!draft.look.trim()) {
    issues.look = 'Опишите облик персонажа';
  }
  if (!draft.bond.trim()) {
    issues.bond = 'Укажите, что привело персонажа в историю';
  }

  return issues;
}

export function characterClassLabel(characterClass: CharacterClass): string {
  return (
    CHARACTER_CLASS_OPTIONS.find((option) => option.value === characterClass)?.label ??
    characterClass
  );
}
