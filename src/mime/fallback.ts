import type { ParsedMessage } from '../types';
import { decodeHeaderWords } from '../mbox/rfc2047';
import { decodeCharsetFallback } from '../mbox/scanner';
import { tryParseDate } from '../mbox/date';

/**
 * Резервный разбор повреждённого письма, который postal-mime не смог прочитать:
 * выделяет заголовки до первой пустой строки и показывает остаток как текст.
 * Цель — не потерять письмо целиком из-за ошибки в структуре MIME.
 */
export function fallbackParse(bytes: Uint8Array): ParsedMessage {
  const text = latin1(bytes);
  const sep = findBodyStart(text);
  // Если пустой строки нет и первая строка не похожа на заголовок — считаем весь текст телом.
  const noHeaders = sep === -1 && !/^[\w-]+:/.test(text.split(/\r?\n/, 1)[0] ?? '');
  const headerBlock = noHeaders ? '' : sep === -1 ? text : text.slice(0, sep);
  const body = sep === -1 ? (noHeaders ? text : '') : text.slice(sep).replace(/\r?\n\r?\n$/, '');
  const headers = unfoldHeaders(headerBlock);
  const headersMap = new Map(headers.map((h) => [h.key.toLowerCase(), h.value]));

  const subject = readHeader(headersMap.get('subject'));
  const from = readHeader(headersMap.get('from'));
  const to = readHeader(headersMap.get('to'));
  const cc = readHeader(headersMap.get('cc'));
  const messageId = readHeader(headersMap.get('message-id'))?.replace(/^<+/, '').replace(/>+$/, '');
  const dateRaw = readHeader(headersMap.get('date'));

  const contentType = (headersMap.get('content-type') ?? '').toLowerCase();
  const mimeOk = contentType === '' || /^text\/plain/i.test(contentType);
  let bodyText = '';
  let parseWarnings: string[] = [];
  if (!mimeOk) {
    parseWarnings = [
      'Структура MIME повреждена: резервный разбор показывает только заголовки и текстовые данные.',
    ];
  } else {
    bodyText = decodeCharsetFallback(body.trim()).replace(/^From \S+/, '');
  }

  return {
    subject,
    from,
    to,
    cc,
    date: dateRaw,
    messageId,
    text: bodyText || undefined,
    headers,
    attachments: [],
    parseWarnings,
  };
}

function readHeader(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const decoded = decodeHeaderWords(decodeCharsetFallback(value)).trim();
  return decoded || undefined;
}

/** Позиция начала тела: первая пустая строка (\r\n\r\n или \n\n). */
function findBodyStart(text: string): number {
  const i = text.search(/\r?\n\r?\n/);
  if (i === -1) return -1;
  return text[i] === '\r' ? i + 4 : i + 2;
}

function unfoldHeaders(block: string): { key: string; value: string }[] {
  const out: { key: string; value: string }[] = [];
  const lines = block.split(/\r?\n/);
  for (const line of lines) {
    if (/^[ \t]/.test(line) && out.length > 0) {
      const last = out[out.length - 1];
      if (last) last.value = (last.value + ' ' + line.trim()).trim();
      continue;
    }
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    out.push({ key: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() });
  }
  return out;
}

function latin1(bytes: Uint8Array): string {
  let s = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step)) as number[]);
  }
  return s;
}

export function isLikelyEmailDate(raw: string | undefined): boolean {
  return !!raw && tryParseDate(raw) !== null;
}
