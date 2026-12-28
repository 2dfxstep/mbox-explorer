/**
 * Массовая выгрузка: CSV-список писем и служебные функции для ZIP/MBOX.
 * CSV формируется из индекса (без чтения архива), ZIP/MBOX собираются
 * фоновым воркером (см. exportWorker.ts).
 */
import type { MsgIndexEntry } from '../types';
import { safeFileName } from './eml';

/** Предельный суммарный объём писем для одного экспорта (ZIP/MBOX). */
export const MAX_EXPORT_BYTES = 1024 * 1024 * 1024;

/** Минимальный набор полей письма для экспорта. */
export interface ExportItem {
  key: number;
  start: number;
  end: number;
  subject?: string | null;
  from?: string | null;
  dateMs?: number | null;
}

export function exportTargetsTooLarge(items: { start: number; end: number }[]): number {
  let total = 0;
  for (const it of items) total += it.end - it.start;
  return total;
}

function pad2(n: number): string {
  return n < 10 ? '0' + String(n) : String(n);
}

/** Дата для CSV/имени файла: локальное время «гггг-мм-дд чч:мм». */
export function csvDate(dateMs: number | null | undefined): string {
  if (dateMs == null || !Number.isFinite(dateMs)) return '';
  const d = new Date(dateMs);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** mbox-строка «From »: адрес без имени + asctime-дата в UTC. */
export function mboxFromLine(dateMs: number | null | undefined, from: string | undefined): string {
  const m = from ? /[^\s<>"']+@[^\s<>"]+/.exec(from) : null;
  const addr = m ? m[0] : 'MAILER-DAEMON';
  const d = dateMs == null || !Number.isFinite(dateMs) ? new Date(0) : new Date(dateMs);
  const day = pad2(d.getUTCDate());
  return `From ${addr} ${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${day} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} ${d.getUTCFullYear()}`;
}

/** Экранирование поля CSV: всегда в кавычках, кавычки удваиваются, CRLF внутри поля. */
function csvField(value: string): string {
  const v = value.replace(/\r?\n/g, ' ');
  return '"' + v.replace(/"/g, '""') + '"';
}

/**
 * Защита от формул: поле, начинающееся с =,+,−,-,@ или таба, получает
 * префикс-апостроф, чтобы Excel не интерпретировал его как формулу.
 */
export function csvSafe(value: string): string {
  if (/^[=+@]|^-|^\t/.test(value)) return "'" + value;
  return value;
}

const CSV_HEADER = ['Дата', 'Отправитель', 'Получатели', 'Тема', 'Message-ID', 'Размер (байт)', 'Вложений', 'Папка'];

/** CSV со списком писем: BOM + ; + CRLF, совместимо с Microsoft Excel. */
export function buildCsv(entries: MsgIndexEntry[]): string {
  const rows: string[] = [CSV_HEADER.map(csvField).join(';')];
  for (const e of entries) {
    const to = [e.to, e.cc].filter((v) => v && v.trim() !== '').join('; ');
    const row = [
      csvDate(e.dateMs),
      e.from ?? '',
      to,
      e.subject ?? '',
      e.messageId ?? '',
      String(e.size),
      e.hasAttachments ? String((e.attachMimes ?? []).length || 1) : '0',
      e.y360?.folder ?? '',
    ].map(csvSafe).map(csvField);
    rows.push(row.join(';'));
  }
  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}

/** Уникальное имя EML внутри ZIP: «0001-тема.eml», дубликаты — «…(2).eml». */
export function exportEmlName(index: number, subject: string | undefined, used: Set<string>): string {
  const num = String(index + 1).padStart(4, '0');
  let name = safeFileName(((subject ?? '').trim() || 'письмо') + '.eml', 'письмо.eml');
  if (!name.toLowerCase().endsWith('.eml')) name += '.eml';
  const lower = name.toLowerCase();
  if (!used.has(lower)) {
    used.add(lower);
    return `${num}-${name}`;
  }
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  for (let n = 2; ; n++) {
    const cand = `${stem} (${n}).eml`;
    const cl = cand.toLowerCase();
    if (!used.has(cl)) {
      used.add(cl);
      return `${num}-${cand}`;
    }
  }
}

/** Имя файла выгрузки: архив + метка + дата. */
export function exportFileName(sourceName: string | null, ext: 'zip' | 'mbox' | 'csv'): string {
  const base = safeFileName((sourceName ?? 'архив').replace(/\.(mbox|mbx|eml)$/i, ''), 'архив');
  const d = new Date();
  const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
  return `${base}-export-${stamp}.${ext}`;
}
