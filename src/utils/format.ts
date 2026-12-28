export function formatBytes(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (n < 1024) return `${n} Б`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} КБ`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} МБ`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
}

const dtf = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
export function formatDateTime(ms: number | null | undefined, raw?: string): string {
  if (ms != null) {
    try {
      return dtf.format(new Date(ms));
    } catch {
      /* ignore */
    }
  }
  return raw ?? '—';
}

export function formatDateOnly(ms: number | null | undefined): string {
  if (ms == null) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${d.getFullYear()}`;
}

/** Компактный размер для списка писем: только МБ (ГБ для крупных), 1 знак после запятой. */
export function formatSizeCompact(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const mb = n / (1024 * 1024);
  const fmt = (v: number) => v.toFixed(1).replace('.', ',');
  if (mb < 0.1) return '<0,1 МБ';
  if (mb < 1024) return `${fmt(mb)} МБ`;
  return `${fmt(mb / 1024)} ГБ`;
}

/** Короткая дата для списка писем: гг-мм-дд чч:мм. */
export function formatDateTimeShort(ms: number | null | undefined, raw?: string): string {
  if (ms == null) return raw ?? '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return raw ?? '—';
  const yy = String(d.getFullYear() % 100).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yy}-${mm}-${dd} ${hh}:${mi}`;
}

/** Дата открытого письма: гггг-мм-дд, чч:мм и смещение часового пояса пользователя, напр. «2026-11-23, 11:13 +3». */
export function formatDateTimeFull(ms: number | null | undefined, raw?: string): string {
  if (ms == null) return raw ?? '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return raw ?? '—';
  const yyyy = String(d.getFullYear()).padStart(4, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const tzMin = -d.getTimezoneOffset();
  const sign = tzMin >= 0 ? '+' : '-';
  const abs = Math.abs(tzMin);
  const hhTz = String(Math.floor(abs / 60));
  const miTz = abs % 60;
  const tz = miTz ? `${sign}${hhTz}:${String(miTz).padStart(2, '0')}` : `${sign}${hhTz}`;
  return `${yyyy}-${mm}-${dd}, ${hh}:${mi} ${tz}`;
}
