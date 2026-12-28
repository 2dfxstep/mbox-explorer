// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { safeFileName } from '../src/export/eml';
import { formatBytes, formatDateTime, formatDateOnly } from '../src/utils/format';
import { makeMessage, utf8, scanAll } from './helpers';

describe('безопасные имена файлов', () => {
  it('убирает пути и недопустимые символы', () => {
    expect(safeFileName('C:\\Users\\evil\\..\\file.txt')).not.toContain('\\');
    expect(safeFileName('C:\\Users\\evil\\..\\file.txt')).not.toContain('..');
    expect(safeFileName('../../etc/passwd')).toBe('___etc_passwd');
    expect(safeFileName('bad/name:with*chars?.txt')).toBe('bad_name_with_chars_.txt');
  });

  it('зарезервированные имена Windows получают префикс', () => {
    expect(safeFileName('CON')).not.toBe('CON');
    expect(safeFileName('con.txt')).not.toBe('con.txt');
    expect(safeFileName('NUL')).toMatch(/^_/);
  });

  it('ограничивает длину и не пустое имя', () => {
    const long = 'ф'.repeat(400);
    const name = safeFileName(long);
    expect(name.length).toBeLessThanOrEqual(180);
    expect(name.length).toBeGreaterThan(0);
    expect(safeFileName('')).toBe('message');
    expect(safeFileName('   ')).toBe('message');
  });

  it('не позволяет прикрепить расширение .exe к скрытому имени', () => {
    expect(safeFileName('invoice.pdf\u0000.exe')).not.toContain('\u0000');
  });
});

describe('форматирование', () => {
  it('формат байтов', () => {
    expect(formatBytes(0)).toBe('0 Б');
    expect(formatBytes(1024)).toBe('1.0 КБ');
    expect(formatBytes(1536)).toBe('1.5 КБ');
    expect(formatBytes(1024 * 1024)).toBe('1.0 МБ');
    expect(formatBytes(1024 * 1024 * 1024)).toBe('1.00 ГБ');
  });

  it('формат даты', () => {
    const ms = Date.parse('2023-01-02T15:04:05+03:00');
    expect(formatDateOnly(ms)).toBe('02.01.2023');
    expect(formatDateTime(ms)).toContain('2023');
    expect(formatDateTime(null, 'raw')).toBe('raw');
    expect(formatDateTime(null)).toBe('—');
  });
});

describe('метаданные Y360 и Mozilla', () => {
  it('X-Y360-* заголовки попадают в индекс', async () => {
    const bytes = utf8(
      'From a@b.c  Mon Jan 02 15:04:05 2023\n' +
        'From: a@b.c\nSubject: y360\nMessage-ID: <y@x>\n' +
        'X-Y360-UID: 123\nX-Y360-UIDVALIDITY: 456\nX-Y360-Folder: Входящие\nX-Y360-Internaldate: 2023-01-02T12:00:00Z\n\nbody\n\n',
    );
    const r = await scanAll(bytes);
    const e = r.messages[0];
    expect(e?.y360).toBeTruthy();
    expect(e?.y360?.uid).toBe('123');
    expect(e?.y360?.uidValidity).toBe('456');
    expect(e?.y360?.folder).toBe('Входящие');
    expect(e?.y360?.internalDate).toBe('2023-01-02T12:00:00Z');
  });

  it('X-Mozilla-Status: read=0x0001, flagged=0x0004', async () => {
    const bytes = utf8(
      makeMessage({ subject: 'flags', extraHeaders: ['X-Mozilla-Status: 0005'] }) + '\n',
    );
    const r = await scanAll(bytes);
    expect(r.messages[0]?.read).toBe(true);
    expect(r.messages[0]?.flagged).toBe(true);

    const bytes2 = utf8(makeMessage({ subject: 'flags2', extraHeaders: ['X-Mozilla-Status: 0000'] }) + '\n');
    const r2 = await scanAll(bytes2);
    expect(r2.messages[0]?.read).toBe(false);
    expect(r2.messages[0]?.flagged).toBe(false);
  });

  it('нет заголовка — read/flagged остаются null (не достоверное значение)', async () => {
    const bytes = utf8(makeMessage({ subject: 'noflags' }) + '\n');
    const r = await scanAll(bytes);
    expect(r.messages[0]?.read).toBeNull();
    expect(r.messages[0]?.flagged).toBeNull();
  });
});
