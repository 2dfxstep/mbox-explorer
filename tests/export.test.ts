import { describe, expect, it } from 'vitest';
import { buildCsv, csvDate, csvSafe, exportEmlName, exportFileName, mboxFromLine, MAX_EXPORT_BYTES } from '../src/export/mass';
import type { MsgIndexEntry } from '../src/types';

function entry(p: Partial<MsgIndexEntry>): MsgIndexEntry {
  return {
    start: 0, end: 100, from: 'a@b', to: 'c@d', subject: 'Тема', messageId: '<x@y>',
    dateMs: Date.UTC(2023, 0, 2, 9, 0), size: 100, read: false, flagged: false,
    hasAttachments: false, ...p,
  } as MsgIndexEntry;
}

describe('CSV', () => {
  it('BOM, заголовок и поля в кавычках, CRLF', () => {
    const csv = buildCsv([entry({})]);
    expect(csv.charCodeAt(0)).toBe(0xFEFF);
    expect(csv.split('\r\n').length).toBeGreaterThan(2);
    expect(csv).toContain('"Дата"');
    expect(csv).toContain('"Тема";"Message-ID"');
  });
  it('колонки: дата, отправитель, получатели (to; cc), тема, id, размер, вложений, папка', () => {
    const csv = buildCsv([entry({ cc: 'e@f', hasAttachments: true, attachMimes: ['application/pdf'], y360: { folder: 'INBOX' } as never })]);
    const line = csv.split('\r\n')[1];
    expect(line).toContain('"a@b"');
    expect(line).toContain('"c@d; e@f"');
    expect(line).toContain('"100"');
    expect(line).toContain('"1"');
    expect(line).toContain('"INBOX"');
  });
  it('защита от формул: = + @ и минус в начале получают апостроф', () => {
    expect(csvSafe('=1+1')).toBe("'=1+1");
    expect(csvSafe('+380')).toBe("'+380");
    expect(csvSafe('@SUM')).toBe("'@SUM");
    expect(csvSafe('-2 дня')).toBe("'-2 дня");
    expect(csvSafe('обычный текст')).toBe('обычный текст');
  });
  it('переводы строк в полях схлопываются', () => {
    const csv = buildCsv([entry({ subject: 'много\nстрок' })]);
    expect(csv.split('\r\n')).toHaveLength(3); // заголовок + строка + пустой хвост
    expect(csv).toContain('много строк');
  });
  it('письмо без даты — пустая ячейка', () => {
    expect(csvDate(null)).toBe('');
    expect(csvDate(undefined)).toBe('');
  });
});

describe('MBOX From-строка', () => {
  it('адрес без имени и asctime в UTC', () => {
    const line = mboxFromLine(Date.UTC(2023, 0, 2, 9, 0, 5), 'Иван Иванов <ivan@corp.ru>');
    expect(line).toBe('From ivan@corp.ru Mon Jan 02 09:00:05 2023');
  });
  it('без адреса — MAILER-DAEMON', () => {
    expect(mboxFromLine(null, undefined)).toContain('MAILER-DAEMON');
  });
});

describe('Имена экспорта', () => {
  it('нумерация 4 знака + дедуп (2)', () => {
    const used = new Set<string>();
    expect(exportEmlName(0, 'Отчёт', used)).toBe('0001-Отчёт.eml');
    expect(exportEmlName(1, 'Отчёт', used)).toBe('0002-Отчёт (2).eml');
    expect(exportEmlName(2, undefined, used)).toBe('0003-письмо.eml');
  });
  it('опасные символы в теме заменяются', () => {
    const used = new Set<string>();
    const name = exportEmlName(0, 'a/b: c?', used);
    expect(name).not.toMatch(/[/]/);
    expect(name.endsWith('.eml')).toBe(true);
  });
  it('имя файла выгрузки содержит имя архива и расширение', () => {
    const n = exportFileName('backup.mbox', 'csv');
    expect(n.startsWith('backup-export-')).toBe(true);
    expect(n.endsWith('.csv')).toBe(true);
  });
  it('лимит экспорта — 1 ГБ', () => {
    expect(MAX_EXPORT_BYTES).toBe(1024 * 1024 * 1024);
  });
});
