/**
 * Фильтры списка писем. Применяются поверх быстрого поиска и полнотекстовых
 * результатов, одновременно (логическое И).
 */
import type { MsgIndexEntry } from './index';
import { normalizeSearchText } from '../search/normalize';

export type TriState = 'any' | 'yes' | 'no';

export interface SearchFilters {
  /** Дата «с», yyyy-mm-dd, '' — фильтр не задан. */
  dateFrom: string;
  /** Дата «по», yyyy-mm-dd, включительно. */
  dateTo: string;
  from: string;
  to: string;
  subject: string;
  hasAttachments: TriState;
  /** Подстрока MIME-типа вложения, например «image/» или «pdf». */
  attachmentType: string;
  /** Размер от/до в МБ (строки — чтобы не мучить React пустыми числами). */
  sizeMin: string;
  sizeMax: string;
  /** X-Mozilla-Status: только письма с известным статусом (отсутствие не считается ни тем, ни другим). */
  read: TriState;
  flagged: TriState;
  /** Подстрока исходной папки (X-Y360-Folder). */
  folder: string;
}

export function emptyFilters(): SearchFilters {
  return {
    dateFrom: '',
    dateTo: '',
    from: '',
    to: '',
    subject: '',
    hasAttachments: 'any',
    attachmentType: '',
    sizeMin: '',
    sizeMax: '',
    read: 'any',
    flagged: 'any',
    folder: '',
  };
}

export function filtersActive(f: SearchFilters): boolean {
  return (
    f.dateFrom !== '' || f.dateTo !== '' || f.from !== '' || f.to !== '' || f.subject !== '' ||
    f.hasAttachments !== 'any' || f.attachmentType !== '' || f.sizeMin !== '' || f.sizeMax !== '' ||
    f.read !== 'any' || f.flagged !== 'any' || f.folder !== ''
  );
}

/** Границы календарного дня в локальном поясе пользователя, или null. */
function dayRangeMs(dateStr: string): [number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const start = new Date(y, mo, d).getTime();
  if (!Number.isFinite(start)) return null;
  const end = new Date(y, mo, d + 1).getTime() - 1;
  return [start, end];
}

export function matchesFilters(e: MsgIndexEntry, f: SearchFilters): boolean {
  if (f.dateFrom) {
    const r = dayRangeMs(f.dateFrom);
    if (!r || e.dateMs == null || e.dateMs < r[0]) return false;
  }
  if (f.dateTo) {
    const r = dayRangeMs(f.dateTo);
    if (!r || e.dateMs == null || e.dateMs > r[1]) return false;
  }
  const inc = (s: string | undefined, needle: string): boolean => normalizeSearchText(s ?? '').includes(normalizeSearchText(needle));
  if (f.from && !inc(e.from, f.from)) return false;
  if (f.to && !(inc(e.to, f.to) || inc(e.cc, f.to))) return false;
  if (f.subject && !inc(e.subject, f.subject)) return false;
  if (f.hasAttachments === 'yes' && !e.hasAttachments) return false;
  if (f.hasAttachments === 'no' && e.hasAttachments) return false;
  if (f.attachmentType) {
    const needle = normalizeSearchText(f.attachmentType);
    if (!(e.attachMimes ?? []).some((m) => normalizeSearchText(m).includes(needle))) return false;
  }
  if (f.sizeMin) {
    const v = parseFloat(f.sizeMin);
    if (Number.isFinite(v) && e.size < v * 1024 * 1024) return false;
  }
  if (f.sizeMax) {
    const v = parseFloat(f.sizeMax);
    if (Number.isFinite(v) && e.size > v * 1024 * 1024) return false;
  }
  if (f.read === 'yes' && e.read !== true) return false;
  if (f.read === 'no' && e.read !== false) return false;
  if (f.flagged === 'yes' && e.flagged !== true) return false;
  if (f.flagged === 'no' && e.flagged !== false) return false;
  if (f.folder && !inc(e.y360?.folder, f.folder)) return false;
  return true;
}
