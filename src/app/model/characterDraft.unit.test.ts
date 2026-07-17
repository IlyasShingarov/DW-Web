import { describe, expect, it } from 'vitest';
import {
  CHARACTER_CLASS_OPTIONS,
  characterClassLabel,
  createCharacterDraft,
  validateCharacterDraft,
} from './characterDraft';

describe('character creation input contract', () => {
  it('provides empty editable fields for a new character draft', () => {
    expect(createCharacterDraft()).toEqual({
      name: '',
      characterClass: 'wizard',
      look: '',
      bond: '',
    });
  });

  it('exposes the playable classes without blocking duplicates', () => {
    expect(CHARACTER_CLASS_OPTIONS).toEqual([
      { value: 'wizard', label: 'Волшебница' },
      { value: 'fighter', label: 'Воин' },
      { value: 'ranger', label: 'Следопыт' },
      { value: 'bard', label: 'Бард' },
    ]);
    expect(characterClassLabel('wizard')).toBe('Волшебница');
    expect(characterClassLabel('unknown' as never)).toBe('unknown');
  });

  it('reports actionable field issues without accepting blank values', () => {
    expect(
      validateCharacterDraft({
        ...createCharacterDraft(),
        name: ' ',
        look: ' ',
        bond: ' ',
      }),
    ).toEqual({
      name: 'Введите имя персонажа',
      look: 'Опишите облик персонажа',
      bond: 'Укажите, что привело персонажа в историю',
    });
  });
});
