import { characterClassLabel } from '../model/characterDraft';
import type {
  ConfirmedCharacter,
  MockPresenceConnection,
  PartyMemberView,
  PartyView,
} from './contracts';

export const SPOTLIGHT_NOTE =
  'Мягкий фокус повествования: ожидается действие, но это не очередь хода';

export function presenceLabel(presence: MockPresenceConnection): string {
  if (presence === 'online') return 'в сети';
  if (presence === 'reconnecting') return 'переподключается';
  return 'не в сети';
}

export function buildPartyView(input: {
  members: Array<{
    playerId: string;
    displayName: string;
    character?: ConfirmedCharacter;
    presence: MockPresenceConnection;
    ready: boolean;
  }>;
  spotlightCharacterName: string;
}): PartyView {
  const partyMembers: PartyMemberView[] = input.members.map((member) => {
    const characterName = member.character?.name ?? 'Без персонажа';
    const bonds = member.character?.bond.trim()
      ? [member.character.bond.trim()]
      : [];
    const stateSignal =
      member.character?.look.trim() ||
      bonds[0] ||
      (member.ready ? 'Готов к сцене' : 'В группе');
    return {
      playerId: member.playerId,
      displayName: member.displayName,
      characterName,
      classLabel: member.character
        ? characterClassLabel(member.character.characterClass)
        : undefined,
      presence: member.presence,
      ready: member.ready,
      isSpotlight: characterName === input.spotlightCharacterName,
      stateSignal,
      bonds,
    };
  });

  const names = partyMembers.map((member) => member.characterName).join(', ');
  const onlineCount = partyMembers.filter((member) => member.presence === 'online').length;

  return {
    members: partyMembers,
    spotlightCharacterName: input.spotlightCharacterName,
    spotlightNote: SPOTLIGHT_NOTE,
    compactSignal: `${names} · Spotlight: ${input.spotlightCharacterName} · ${onlineCount} в сети`,
  };
}
