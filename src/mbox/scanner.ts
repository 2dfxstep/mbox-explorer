/**
 * Потоковый сканер MBOX. Принимает блоки байтов в произвольной нарезке
 * (границы блоков обрабатываются корректно) и строит индекс сообщений:
 * смещения, основные заголовки, эвристику вложений, служебные флаги.
 * Тела писем в память не сохраняются.
 */
import type { MsgIndexEntry, ScanWarning, WarningCode, Y360Meta } from '../types';
import { decodeHeaderWords } from './rfc2047';
import { tryParseDate } from './date';

const CR = 13;
const LF = 10;

interface CurrentMsg {
  headerStart: number;
  inHeader: boolean;
  headers: Map<string, string>;
  lastKey: string;
  attachmentHint: boolean;
  envelope: string;
  attachMimes: string[];
  partType: string;
}

export interface ScanResult {
  messages: MsgIndexEntry[];
  warnings: ScanWarning[];
  /** В файле не найдено ни одной строки-разделителя «From …». */
  noFromLine: boolean;
}

const ENVELOPE_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export class MboxScanner {
  readonly messages: MsgIndexEntry[] = [];
  readonly warnings: ScanWarning[] = [];
  sawFromLine = false;

  private pending: Uint8Array = new Uint8Array(0);
  private pendingStart = 0;
  private consumed = 0;
  private prevLineEmpty = true;
  private prevEmptyTermLen = 1;
  private cur: CurrentMsg | null = null;
  private finished = false;

  get processedBytes(): number {
    return this.pendingStart + this.consumed;
  }

  /** Добавить блок байтов. Блоки могут быть любого размера и нарезки. */
  feed(chunk: Uint8Array): void {
    if (this.finished) throw new Error('Сканер уже завершён (finish вызван)');
    const rest = this.pending.subarray(this.consumed);
    const merged = new Uint8Array(rest.length + chunk.length);
    merged.set(rest, 0);
    merged.set(chunk, rest.length);
    this.pending = merged;
    this.pendingStart += this.consumed;
    this.consumed = 0;

    let i = 0;
    for (;;) {
      const r = this.findLineEnd(i, merged.length, false);
      if (!r) break;
      const line = merged.subarray(i, r.lineEnd);
      this.handleLine(line, this.pendingStart + i, r.termLen);
      this.prevLineEmpty = line.length === 0;
      if (this.prevLineEmpty) this.prevEmptyTermLen = r.termLen;
      i = r.lineEnd + r.termLen;
    }
    this.consumed = i;
  }

  /** Завершить разбор (конец файла). Закрывает последнее сообщение и хвост без перевода строки. */
  finish(): ScanResult {
    const remaining = this.pending.subarray(this.consumed);
    let i = 0;
    for (;;) {
      const r = this.findLineEnd(i, remaining.length, true);
      if (!r) break;
      const line = remaining.subarray(i, r.lineEnd);
      this.handleLine(line, this.pendingStart + i, r.termLen);
      this.prevLineEmpty = line.length === 0;
      if (this.prevLineEmpty) this.prevEmptyTermLen = r.termLen;
      i = r.lineEnd + r.termLen;
    }
    if (i < remaining.length) {
      const line = remaining.subarray(i);
      this.handleLine(line, this.pendingStart + i, 0);
      this.prevLineEmpty = false;
    }
    const totalEnd = this.pendingStart + this.pending.length;
    if (this.cur) {
      const end = this.prevLineEmpty ? totalEnd - this.prevEmptyTermLen : totalEnd;
      this.closeCurrent(end);
      this.cur = null;
    }
    this.finished = true;
    return {
      messages: this.messages,
      warnings: this.warnings,
      noFromLine: !this.sawFromLine,
    };
  }

  private findLineEnd(from: number, to: number, isFinal: boolean): { lineEnd: number; termLen: number } | null {
    for (let j = from; j < to; j++) {
      const b = this.pending[j] as number;
      if (b === LF) return { lineEnd: j, termLen: 1 };
      if (b === CR) {
        if (j + 1 < to) {
          if ((this.pending[j + 1] as number) === LF) return { lineEnd: j, termLen: 2 };
          return { lineEnd: j, termLen: 1 };
        }
        if (isFinal) return { lineEnd: j, termLen: 1 };
        return null; // CR на границе блока — ждём следующий байт
      }
    }
    return null;
  }

  private handleLine(line: Uint8Array, absOffset: number, termLen: number): void {
    const startsWithFrom =
      line.length >= 5 &&
      line[0] === 0x46 && line[1] === 0x72 && line[2] === 0x6f && line[3] === 0x6d && line[4] === 0x20;

    if (startsWithFrom) {
      const looksEnvelope = isEnvelopeLike(line);
      if (!this.cur) {
        this.sawFromLine = true;
        if (!looksEnvelope) {
          this.warn('nonstandard-envelope', absOffset, 'Строка «From …» не похожа на стандартный конверт, но принята как разделитель');
        }
        this.startMessage(line, absOffset, termLen);
        return;
      }
      if (looksEnvelope || this.prevLineEmpty) {
        if (!this.prevLineEmpty) {
          this.warn('ambiguous-separator', absOffset, 'Строка «From …» похожа на разделитель, но перед ней нет пустой строки');
        }
        if (!looksEnvelope) {
          this.warn('nonstandard-envelope', absOffset, 'Строка-разделитель «From …» не содержит распознаваемой даты конверта');
        }
        this.closeCurrent(absOffset - (this.prevLineEmpty ? this.prevEmptyTermLen : 0));
        this.sawFromLine = true;
        this.startMessage(line, absOffset, termLen);
        return;
      }
      // Не похоже на конверт и нет пустой строки перед ней — это строка тела письма.
    }

    if (!this.cur) {
      this.cur = {
        headerStart: absOffset,
        inHeader: true,
        headers: new Map(),
        lastKey: '',
        attachmentHint: false,
        envelope: '',
        attachMimes: [],
        partType: '',
      };
      this.warn('missing-from-line', absOffset, 'Файл не начинается со строки-разделителя «From …»');
    }

    if (this.cur.inHeader) {
      if (line.length === 0) {
        this.cur.inHeader = false;
        this.finalizeHeaderHints();
        return;
      }
      if (line[0] === 0x20 || line[0] === 0x09) {
        const key = this.cur.lastKey;
        if (key) {
          this.cur.headers.set(key, (this.cur.headers.get(key) ?? '') + ' ' + trimAscii(latin1(line)));
        }
        return;
      }
      const colon = indexOfByte(line, 0x3a);
      if (colon === -1) {
        // Некорректный заголовок: считаем, что секция заголовков закончилась
        this.cur.inHeader = false;
        return;
      }
      const key = latin1(line.subarray(0, colon)).trim().toLowerCase();
      const value = trimAscii(latin1(line.subarray(colon + 1)));
      if (key && !this.cur.headers.has(key)) this.cur.headers.set(key, value);
      this.cur.lastKey = key;
      return;
    }

    this.scanAttachmentHint(line);
  }

  private startMessage(line: Uint8Array, absOffset: number, termLen: number): void {
    this.cur = {
      headerStart: absOffset + line.length + termLen,
      inHeader: true,
      headers: new Map(),
      lastKey: '',
      attachmentHint: false,
      envelope: trimAscii(latin1(line.subarray(5))),
      attachMimes: [],
      partType: '',
    };
  }

  private closeCurrent(end: number): void {
    const cur = this.cur;
    if (!cur) return;
    const start = cur.headerStart;
    if (end > start) {
      const e: MsgIndexEntry = {
        start,
        end,
        size: end - start,
        envelope: cur.envelope,
        hasAttachments: cur.attachmentHint,
        attachMimes: cur.attachMimes.length ? cur.attachMimes : undefined,
        read: null,
        flagged: null,
      };
      this.applyIndexedHeaders(e, cur.headers);
      this.messages.push(e);
    }
  }

  private finalizeHeaderHints(): void {
    const cur = this.cur;
    if (!cur) return;
    const ct = cur.headers.get('content-type') ?? '';
    if (/multipart\s*\/\s*(mixed|related|report)/i.test(ct)) cur.attachmentHint = true;
    const cd = cur.headers.get('content-disposition') ?? '';
    if (/^\s*attachment/i.test(cd)) {
      cur.attachmentHint = true;
      const base = extractMimeBase(ct);
      if (base && !cur.attachMimes.includes(base)) cur.attachMimes.push(base);
    }
  }

  /**
   * Строки заголовков MIME-частей (после закрытия заголовков письма) и верхнего
   * уровня используются для эвристики вложений и сбора их MIME-типов.
   */
  private scanAttachmentHint(line: Uint8Array): void {
    const cur = this.cur;
    if (!cur) return;
    const lowerPrefix = (name: string): boolean => {
      if (line.length < name.length + 1) return false;
      for (let i = 0; i < name.length; i++) {
        const c = line[i] as number;
        if (c !== name.charCodeAt(i) && c + 32 !== name.charCodeAt(i)) return false;
      }
      return true;
    };
    if (lowerPrefix('content-type:')) {
      const text = latin1(line);
      const base = extractMimeBase(text);
      if (base) cur.partType = base;
      // Часть с параметром name= — вложение (attachment/inline с файлом).
      if (base && !/multipart\//.test(base) && /\bname\s*=/i.test(text) && !cur.attachMimes.includes(base)) {
        cur.attachMimes.push(base);
      }
    }
    if (lowerPrefix('content-disposition:')) {
      const text = latin1(line);
      if (/attachment|\bfilename/i.test(text)) {
        cur.attachmentHint = true;
        if (cur.partType && !/multipart\//.test(cur.partType) && !cur.attachMimes.includes(cur.partType)) {
          cur.attachMimes.push(cur.partType);
        }
        return;
      }
    }
    if (cur.attachmentHint) return;
    if (lowerPrefix('content-disposition:') && indexOfAscii(line, 'attachment') !== -1) {
      cur.attachmentHint = true;
      return;
    }
    if (lowerPrefix('content-type:')) {
      for (const kind of ['multipart/mixed', 'multipart/related', 'multipart/report']) {
        if (indexOfAscii(line, kind) !== -1) {
          cur.attachmentHint = true;
          return;
        }
      }
    }
  }

  private applyIndexedHeaders(e: MsgIndexEntry, headers: Map<string, string>): void {
    const subjectRaw = headers.get('subject');
    if (subjectRaw !== undefined) e.subject = decodeHeaderWords(decodeCharsetFallback(subjectRaw)).trim() || undefined;
    const fromRaw = headers.get('from');
    if (fromRaw !== undefined) e.from = decodeHeaderWords(decodeCharsetFallback(fromRaw)).trim() || undefined;
    const toRaw = headers.get('to');
    if (toRaw !== undefined) e.to = decodeHeaderWords(decodeCharsetFallback(toRaw)).trim() || undefined;
    const ccRaw = headers.get('cc');
    if (ccRaw !== undefined) e.cc = decodeHeaderWords(decodeCharsetFallback(ccRaw)).trim() || undefined;
    const mid = headers.get('message-id');
    if (mid !== undefined) e.messageId = trimAscii(decodeCharsetFallback(mid).replace(/^<+/, '').replace(/>+$/, '')) || undefined;
    const dateRaw = headers.get('date');
    if (dateRaw !== undefined) {
      e.rawDate = dateRaw;
      e.dateMs = tryParseDate(dateRaw);
    }
    const moz = headers.get('x-mozilla-status');
    if (moz !== undefined) {
      const flags = parseHexOrDec(moz);
      if (flags !== null) {
        e.read = (flags & 0x0001) !== 0;
        e.flagged = (flags & 0x0004) !== 0;
      }
    }
    const y360: Y360Meta = {};
    const uid = headers.get('x-y360-uid');
    if (uid !== undefined) y360.uid = trimAscii(decodeCharsetFallback(uid)) || undefined;
    const uidValidity = headers.get('x-y360-uidvalidity');
    if (uidValidity !== undefined) y360.uidValidity = trimAscii(decodeCharsetFallback(uidValidity)) || undefined;
    const folder = headers.get('x-y360-folder');
    if (folder !== undefined) y360.folder = decodeHeaderWords(decodeCharsetFallback(folder)).trim() || undefined;
    const internalDate = headers.get('x-y360-internaldate');
    if (internalDate !== undefined) y360.internalDate = trimAscii(internalDate) || undefined;
    if (y360.uid || y360.folder || y360.uidValidity || y360.internalDate) e.y360 = y360;
  }

  private warn(code: WarningCode, offset: number, message: string): void {
    if (this.warnings.length < 1000) this.warnings.push({ offset, code, message });
    else if (this.warnings.length === 1000) {
      this.warnings.push({ offset, code: 'ambiguous-separator', message: 'Дальнейшие предупреждения не фиксируются (превышен лимит 1000)' });
    }
  }
}

/** Строка-конверт вида «From <адрес> <дата>»: содержит время и год или месяц. */
export function isEnvelopeLike(line: Uint8Array): boolean {
  const text = latin1(line.subarray(5, Math.min(line.length, 300)));
  const hasTime = /\d{1,2}:\d{2}(:\d{2})?/.test(text);
  if (!hasTime) return false;
  if (/\d{4}/.test(text)) return true;
  for (const m of ENVELOPE_MONTHS) {
    if (new RegExp('\\b' + m, 'i').test(text)) return true;
  }
  return false;
}

export function latin1(bytes: Uint8Array): string {
  let s = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step)) as number[]);
  }
  return s;
}

function indexOfByte(line: Uint8Array, byte: number): number {
  for (let i = 0; i < line.length; i++) if (line[i] === byte) return i;
  return -1;
}

function indexOfAscii(line: Uint8Array, text: string): number {
  const needle = Array.from(text, (c) => c.charCodeAt(0));
  outer: for (let i = 0; i + needle.length <= line.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      const c = line[i + j] as number;
      if (c !== (needle[j] as number) && c !== (needle[j] as number) + 32) continue outer;
    }
    return i;
  }
  return -1;
}

function trimAscii(s: string): string {
  return s.replace(/^[ \t]+/, '').replace(/[ \t\r]+$/, '');
}

function parseHexOrDec(s: string): number | null {
  const m = /^\s*([0-9a-fA-F]+)\s*$/.exec(s);
  if (!m) return null;
  const v = parseInt(m[1] as string, 16);
  return Number.isNaN(v) ? null : v;
}

/**
 * Значение заголовка, где текст записан без кодирования RFC 2047 (частая
 * практика некоторых почтовых систем). Порядок: utf-8 (строгий) → windows-1251 → как есть.
 */
export function decodeCharsetFallback(latin1Value: string): string {
  if (!/[^\x00-\x7f]/.test(latin1Value)) return latin1Value;
  const bytes = new Uint8Array(latin1Value.length);
  for (let i = 0; i < latin1Value.length; i++) bytes[i] = latin1Value.charCodeAt(i) & 0xff;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    /* не utf-8 */
  }
  try {
    const win = new TextDecoder('windows-1251').decode(bytes);
    if (/[\u0400-\u04FF]/.test(win)) return win;
  } catch {
    /* нет такой кодировки */
  }
  return latin1Value;
}

/** Из строки «Type/SubType; параметр...» извлечь приведённый к нижнему регистру «type/subtype». */
function extractMimeBase(header: string): string {
  const m = /:\s*([a-z0-9.+_-]+\/[a-z0-9.+_-]+)/i.exec(header);
  return m?.[1]?.toLowerCase() ?? '';
}
