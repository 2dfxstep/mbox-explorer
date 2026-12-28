/**
 * Быстрый поиск по индексу заголовков (тема/от/кому/Message-ID).
 * Отдельный модуль без импортов UI — используется и в vitest, и в воркерах.
 */
import type { MsgIndexEntry } from '../types';
import { normalizeSearchText, stripWhitespace } from './normalize';

export function matchesQuery(e: MsgIndexEntry, q: string, scope: string): boolean {
  if (!q) return true;
  const needle = normalizeSearchText(q);
  const flat = stripWhitespace(q);
  const check = (s: string | undefined): boolean => {
    const v = normalizeSearchText(s ?? '');
    if (v.includes(needle)) return true;
    return flat !== '' && v.replace(/[ \t]+/g, '').includes(flat);
  };
  switch (scope) {
    case 'subject': return check(e.subject);
    case 'from': return check(e.from);
    case 'to': return check(e.to) || check(e.cc);
    case 'messageId': return check(e.messageId);
    default: return check(e.subject) || check(e.from) || check(e.to) || check(e.cc) || check(e.messageId);
  }
}
