/** Утилиты экспорта: безопасные имена файлов и скачивание Blob. */

const WINDOWS_RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL', 'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

/** Безопасное имя файла: без путей, управляющих символов и зарезервированных имён Windows. */
export function safeFileName(name: string, fallback = 'message'): string {
  let s = name.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ');
  s = s.replace(/[\\/:*?"<>|]/g, '_');
  s = s.replace(/\s+/g, ' ').trim();
  const base = (s.replace(/^\.+/, '').replace(/\.\.+/g, '_').trim() || fallback);
  const truncated = base.length > 180 ? base.slice(0, 180).trim() : base;
  const stem = truncated.replace(/\.[^.]*$/, '') || fallback;
  if (WINDOWS_RESERVED.has(stem.toUpperCase())) return '_' + truncated;
  return truncated;
}

export function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Отложенный revoke: сразу после click() загрузка может ещё не начаться
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** EML = сырые байты письма из архива (без строк-разделителей mbox). */
export function buildEmlBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'message/rfc822' });
}

/**
 * mboxrd-анэскейп: «>From » в начале строки возвращается к исходному «From ».
 * Применяется при показе текста письма; экспорт EML остаётся побайтово точным.
 */
export function mboxrdUnescape(text: string): string {
  return text.replace(/^(>+)(From )/gm, (_all, gt: string, from: string) => gt.slice(1) + from);
}
