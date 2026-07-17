import type { SceneView } from '../runtime/contracts';

export function aqueductSceneView(historyAnchorEventId: string): SceneView {
  return {
    title: 'Печать под мостовой',
    description:
      'Каменная дверь дрожит от ударов с другой стороны. Руны вокруг замка гаснут одна за другой.',
    participants: [
      { name: 'Эйра', role: 'волшебница' },
      { name: 'Мира', role: 'следопыт' },
      { name: 'Каменный страж', role: 'неигровой персонаж' },
      { name: 'Эхо за дверью', role: 'неизвестно' },
    ],
    threats: [{ name: 'Печать теряет силу', signal: 'главная угроза' }],
    objects: [
      { name: 'Древняя печать', detail: 'руны гаснут' },
      { name: 'Синий фонарь', detail: 'пламя меняет цвет' },
    ],
    confirmedFacts: [
      'Началась сцена под мостовой Старого акведука',
      'Из щели тянет холодом',
      'Пламя фонаря на миг стало синим',
    ],
    compactSignal: 'Холод · шум · древняя печать',
    historyAnchorEventId,
  };
}

export function sceneViewFromTitle(
  title: string,
  historyAnchorEventId: string,
  members: Array<{ characterName?: string; displayName: string }>,
): SceneView {
  const participants = members.map((member) => ({
    name: member.characterName ?? member.displayName,
  }));
  return {
    title,
    description: title,
    participants:
      participants.length > 0
        ? participants
        : [{ name: 'Участники ещё не отмечены' }],
    threats: [{ name: 'Угроза пока не уточнена', signal: 'ожидает подтверждения' }],
    objects: [],
    confirmedFacts: [`Началась сцена «${title}»`],
    compactSignal: participants[0]?.name ?? title,
    historyAnchorEventId,
  };
}
