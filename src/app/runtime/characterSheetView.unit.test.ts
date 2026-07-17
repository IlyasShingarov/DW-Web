import { describe, expect, it } from 'vitest';
import {
  characterSheetFromConfirmed,
  eiraCharacterSheetView,
} from './characterSheetView';

describe('character sheet projection', () => {
  it('builds the seeded aqueduct character sheet', () => {
    expect(eiraCharacterSheetView()).toMatchObject({
      name: 'Эйра',
      characterClass: 'wizard',
      classLabel: 'Волшебница',
      level: 4,
      hitPoints: { current: 17, max: 19 },
      experience: 6,
      importantSignal: 'Подготовлена «Невидимая нить»',
      compactSignal: '17 / 19 ОЗ · 6 опыта',
      stats: expect.arrayContaining([
        { name: 'Сила', score: 8, modifier: -1 },
        { name: 'Ловкость', score: 13, modifier: 1 },
        { name: 'Интеллект', score: 18, modifier: 3 },
      ]),
      bonds: ['Долг перед старым другом'],
    });
  });

  it('projects a confirmed character without inventing session resources', () => {
    expect(
      characterSheetFromConfirmed({
        name: 'Мира',
        characterClass: 'ranger',
        look: 'Плащ следопыта',
        bond: 'Она знает, почему погас маяк',
      }),
    ).toMatchObject({
      name: 'Мира',
      characterClass: 'ranger',
      classLabel: 'Следопыт',
      level: 1,
      hitPoints: { current: 10, max: 10 },
      experience: 0,
      importantSignal: 'Плащ следопыта',
      compactSignal: '10 / 10 ОЗ · 0 опыта',
      stats: [],
      resources: [],
      states: [],
      bonds: ['Она знает, почему погас маяк'],
      look: 'Плащ следопыта',
    });
  });

  it('falls back to bond or name when look is empty', () => {
    expect(
      characterSheetFromConfirmed({
        name: 'Торвен',
        characterClass: 'fighter',
        look: '   ',
        bond: 'Долг перед отрядом',
      }),
    ).toMatchObject({
      importantSignal: 'Долг перед отрядом',
      bonds: ['Долг перед отрядом'],
    });

    expect(
      characterSheetFromConfirmed({
        name: 'Бран',
        characterClass: 'bard',
        look: '',
        bond: '  ',
      }),
    ).toMatchObject({
      importantSignal: 'Бран',
      bonds: [],
    });
  });
});
