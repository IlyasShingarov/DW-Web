import { characterClassLabel } from '../model/characterDraft';
import type { CharacterSheetView, ConfirmedCharacter } from './contracts';

export function eiraCharacterSheetView(): CharacterSheetView {
  return {
    name: 'Эйра',
    characterClass: 'wizard',
    classLabel: 'Волшебница',
    level: 4,
    hitPoints: { current: 17, max: 19 },
    experience: 6,
    importantSignal: 'Подготовлена «Невидимая нить»',
    compactSignal: '17 / 19 ОЗ · 6 опыта',
    stats: [
      { name: 'Сила', score: 8, modifier: -1 },
      { name: 'Ловкость', score: 13, modifier: 1 },
      { name: 'Интеллект', score: 18, modifier: 3 },
    ],
    resources: [{ name: 'Броня', value: '0' }],
    states: ['Подготовлена «Невидимая нить»'],
    bonds: ['Долг перед старым другом'],
    look: 'Внимательный взгляд',
  };
}

export function characterSheetFromConfirmed(
  character: ConfirmedCharacter,
): CharacterSheetView {
  const hitPoints = { current: 10, max: 10 };
  return {
    name: character.name,
    characterClass: character.characterClass,
    classLabel: characterClassLabel(character.characterClass),
    level: 1,
    hitPoints,
    experience: 0,
    importantSignal: character.look.trim() || character.bond.trim() || character.name,
    compactSignal: `${hitPoints.current} / ${hitPoints.max} ОЗ · 0 опыта`,
    stats: [],
    resources: [],
    states: [],
    bonds: character.bond.trim() ? [character.bond.trim()] : [],
    look: character.look,
  };
}
