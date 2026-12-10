// The friends who are always home: what each one says, a line at a time, in the chat window by their sofa.
import { HOMES_TUNING, type FriendId } from '@byzantine-council/shared/city';
import { t, type PlainKey } from '../i18n/index.js';
import { pickPanel } from '../ui/pickPanel.js';

const LINES: Readonly<Record<FriendId, readonly PlainKey[]>> = {
  teo: ['friend.teo1', 'friend.teo2', 'friend.teo3', 'friend.teo4', 'friend.teo5', 'friend.teo6'],
  ivy: ['friend.ivy1', 'friend.ivy2', 'friend.ivy3', 'friend.ivy4', 'friend.ivy5', 'friend.ivy6'],
};

const COLORS: Readonly<Record<FriendId, string>> = { teo: '#e2a040', ivy: '#5fb3a8' };

// Where each friend got to last time, so a new chat picks up with something new rather than the same greeting.
const said: Record<FriendId, number> = { teo: 0, ivy: 0 };

/** The lines a friend has, as many as their tuning allows. */
export function friendLines(friend: FriendId): readonly PlainKey[] {
  return LINES[friend].slice(0, HOMES_TUNING.friends[friend].chats);
}

/** Opens a chat with a friend: one line at a time, until the guardian says goodbye or closes the window. */
export function openFriendChat(friend: FriendId): void {
  const lines = friendLines(friend);
  const name = HOMES_TUNING.friends[friend].name;
  const bye = (): void => {
    pickPanel().close();
  };
  const show = (): void => {
    const line = lines[said[friend] % lines.length] ?? lines[0];
    said[friend] = (said[friend] + 1) % lines.length;
    pickPanel().choose(
      name,
      line === undefined ? '' : t(line),
      [
        { label: t('friend.more'), color: COLORS[friend], pick: show },
        { label: t('friend.bye'), color: '#8a7a9a', pick: bye },
      ],
      t('friend.atHome'),
    );
  };
  show();
}
