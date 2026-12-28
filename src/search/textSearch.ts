/**
 * Полнотекстовый поиск в разобранном письме: тело (текст и HTML), имена вложений.
 * Используется в фоновом воркере поиска и в резервном пути главного потока.
 */
import type { ParsedMessage } from '../types';
import { fixFilename } from '../mime/filename';
import { normalizeSearchText, stripWhitespace } from './normalize';

export type TextSearchScope = 'body' | 'attachments';

const NAMED_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&nbsp;': ' ',
};

/** Приблизительное извлечение текста из HTML: без тегов, с базовыми сущностями. */
export function htmlToSearchText(html: string): string {
  let s = html.replace(/<(script|style)[\s\S]*?<\/\1\s*>/gi, ' ');
  s = s.replace(/<[^>]*>/g, ' ');
  s = s.replace(/&#(\d+);/g, (m, d: string) => {
    const n = Number(d);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  s = s.replace(/&#x([0-9a-f]+);/gi, (m, h: string) => {
    const n = parseInt(h, 16);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  return s.replace(/&amp;|&lt;|&gt;|&quot;|&apos;|&nbsp;/g, (m) => NAMED_ENTITIES[m] ?? m);
}

export function searchInMessage(
  message: ParsedMessage | null,
  needle: string,
  scope: TextSearchScope | 'all',
): boolean {
  if (!needle) return false;
  const n = normalizeSearchText(needle);
  const nFlat = stripWhitespace(needle);
  if (scope === 'attachments' || scope === 'all') {
    const attachments = message?.attachments ?? [];
    for (let i = 0; i < attachments.length; i++) {
      const a = attachments[i];
      const name = normalizeSearchText(fixFilename(a?.filename, i, a?.mimeType ?? 'application/octet-stream') ?? '');
      if (name.includes(n) || (nFlat && name.replace(/[ \t]+/g, '').includes(nFlat))) return true;
    }
  }
  if (scope === 'body' || scope === 'all') {
    const text = normalizeSearchText(message?.text ?? '');
    if (text.includes(n)) return true;
    if (nFlat && text.replace(/[ \t]+/g, '').includes(nFlat)) return true;
    const html = message?.html;
    if (html) {
      const h = normalizeSearchText(htmlToSearchText(html));
      if (h.includes(n) || (nFlat && h.replace(/[ \t]+/g, '').includes(nFlat))) return true;
    }
  }
  return false;
}
