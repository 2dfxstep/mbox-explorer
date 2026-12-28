/** Разбор даты письма. Возвращает мс-метку или null, если дату распознать нельзя. */
export function tryParseDate(raw: string): number | null {
  if (!raw) return null;
  // Удаляем комментарии в скобках: "Mon, 1 Jan 2024 10:00:00 +0300 (MSK)"
  let s = raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const t1 = Date.parse(s);
  if (!Number.isNaN(t1)) return t1;
  // ctime-формат без зоны: "Sat Feb 17 10:13:24 2024"
  const ctime = /^([A-Za-z]{3})\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\d{4})$/.exec(s);
  if (ctime) {
    const d = new Date(
      Number(ctime[7]),
      monthIndex(ctime[2] ?? ''),
      Number(ctime[3]),
      Number(ctime[4]),
      Number(ctime[5]),
      Number(ctime[6]),
    );
    if (!Number.isNaN(d.getTime())) return d.getTime();
  }
  // Дата без дня недели: "17 Feb 2024 10:13:24 +0300"
  const noDow = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/.exec(s);
  if (noDow) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d.getTime();
  }
  return null;
}

function monthIndex(mon: string): number {
  const names = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const i = names.indexOf(mon.toLowerCase().slice(0, 3));
  return i === -1 ? 0 : i;
}
