import { describe, expect, it } from 'vitest';
import { aqueductSceneView, sceneViewFromTitle } from './sceneView';

describe('scene view projection', () => {
  it('builds the aqueduct scene with a history anchor', () => {
    expect(aqueductSceneView('event-seed-scene')).toMatchObject({
      title: 'Печать под мостовой',
      historyAnchorEventId: 'event-seed-scene',
      threats: [{ name: 'Печать теряет силу' }],
      objects: expect.arrayContaining([{ name: 'Древняя печать', detail: 'руны гаснут' }]),
    });
  });

  it('projects a lobby-started scene from title and members', () => {
    expect(
      sceneViewFromTitle('Колокол заброшенной башни', 'event-1', [
        { displayName: 'Марта', characterName: 'Мира' },
        { displayName: 'Марина' },
      ]),
    ).toMatchObject({
      title: 'Колокол заброшенной башни',
      historyAnchorEventId: 'event-1',
      participants: [{ name: 'Мира' }, { name: 'Марина' }],
      compactSignal: 'Мира',
    });
  });

  it('keeps a placeholder participant when the roster is empty', () => {
    expect(sceneViewFromTitle('Пустая сцена', 'event-empty', [])).toMatchObject({
      participants: [{ name: 'Участники ещё не отмечены' }],
      compactSignal: 'Пустая сцена',
    });
  });
});
