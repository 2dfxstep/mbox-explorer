// @vitest-environment node
import { describe, expect, it } from 'vitest';
import PostalMime from 'postal-mime';
import { parseMessageSafe } from '../src/mime/parse';
import { fallbackParse } from '../src/mime/fallback';
import { toParsedMessage } from '../src/mime/convert';
import { buildAttachmentsZip } from '../src/export/zip';
import { unzipSync } from 'fflate';
import { nextSort } from '../src/types/sort';

const inner = [
  'From: Внутренний <inner@example.com>',
  'To: Кому <to@example.com>',
  'Subject: Вложенное письмо',
  'Date: Mon, 2 Jan 2023 12:00:00 +0300',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Тело вложенного письма',
  '',
].join('\r\n');

const mixed = (disposition: string) => [
  'From: Внешний <outer@example.com>',
  'Subject: Внешнее письмо',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="B"',
  '',
  '--B',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Основной текст',
  '--B',
  'Content-Type: message/rfc822',
  disposition,
  '',
  inner,
  '--B--',
  '',
].join('\r\n');

describe('message/rfc822 вложенные письма', () => {
  it('вложение с Content-Disposition распознаётся как вложенное письмо с сырьём', async () => {
    const { message } = await parseMessageSafe(Buffer.from(mixed('Content-Disposition: attachment; filename="forward.eml"'), 'utf8'));
    const emb = message.attachments.filter((a) => a.isEmbeddedEmail);
    expect(emb).toHaveLength(1);
    expect(emb[0]!.filename).toBe('forward.eml');
  });

  it('сырьё вложенного письма разбирается рекурсивно postal-mime', async () => {
    const email = await PostalMime.parse(Buffer.from(mixed('Content-Disposition: attachment; filename="forward.eml"'), 'utf8'));
    const emb = email.attachments.find((a) => /^message\/rfc822$/i.test(a.mimeType));
    expect(emb).toBeDefined();
    const bytes = emb!.content as Uint8Array;
    expect(Buffer.from(bytes).toString('utf8')).toContain('Вложенное письмо');
    const innerEmail = await PostalMime.parse(bytes);
    expect(innerEmail.subject).toBe('Вложенное письмо');
    expect(innerEmail.text).toContain('Тело вложенного письма');
    expect(innerEmail.from?.address).toBe('inner@example.com');
  });

  it('inline message/rfc822 без Content-Disposition не попадает в вложения (ограничение postal-mime, сводка в text)', async () => {
    const { message } = await parseMessageSafe(Buffer.from(mixed(''), 'utf8'));
    expect(message.attachments.filter((a) => a.isEmbeddedEmail)).toHaveLength(0);
    expect(message.text).toContain('Вложенное письмо');
  });

  it('toParsedMessage ставит флаг isEmbeddedEmail только у rfc822', () => {
    const email = {
      subject: 's',
      from: { address: 'a@b' },
      headers: [] as { key: string; originalKey: string; value: string }[],
      attachments: [
        { mimeType: 'message/rfc822', filename: 'f.eml', content: new Uint8Array(4), disposition: 'attachment' },
        { mimeType: 'text/plain', filename: 'a.txt', content: 'hi', disposition: 'attachment' },
      ],
      text: 't',
      html: undefined,
      date: undefined,
      messageId: undefined,
      to: [],
      cc: [],
      bcc: [],
      replyTo: [],
      inReplyTo: undefined,
      returnPath: undefined,
      sender: undefined,
      url: undefined,
    } as never;
    const pm = toParsedMessage(email);
    expect(pm.attachments[0]!.isEmbeddedEmail).toBe(true);
    expect(pm.attachments[1]!.isEmbeddedEmail).toBe(false);
  });
});

describe('fallback-разбор повреждённых писем', () => {
  it('письмо без заголовков вообще: текст сохраняется, ошибок не нет', () => {
    const m = fallbackParse(Buffer.from('просто текст без заголовков', 'utf8'));
    expect(m.subject).toBeUndefined();
    expect(m.text).toBe('просто текст без заголовков');
  });

  it('заголовки unfolds и кириллица декодируется', () => {
    const raw = [
      'From: Иван Ивантов <ivan@example.ru>',
      'Subject: =?koi8-r?B?8PLJyi3BwNQ=?=', // «Письмо» в KOI8-R
      ' Многострочный   продолжение',
      'Message-ID: <x@y>',
      'Date: Mon, 2 Jan 2023 15:04:05 +0300',
      '',
      'Тело письма',
      '',
    ].join('\r\n');
    const m = fallbackParse(Buffer.from(raw, 'utf8'));
    expect(m.from).toContain('ivan@example.ru');
    expect(m.messageId).toBe('x@y');
    expect(m.text).toBe('Тело письма');
  });

  it('parseMessageSafe на обычном письме не включает fallback', async () => {
    const raw = ['From: a <a@b>', 'Subject: Тема', '', 'Привет'].join('\r\n');
    const r = await parseMessageSafe(Buffer.from(raw, 'utf8'));
    expect(r.fallback).toBe(false);
    expect(r.email).not.toBeNull();
    expect(r.message.subject).toBe('Тема');
  });
});

describe('кодировки текстовых частей', () => {
  it('koi8-r тело декодируется postal-mime', async () => {
    const koi = Buffer.from([0xF0, 0xD2, 0xC9, 0xD7, 0xC5, 0xD4]); // «Привет» в KOI8-R
    const raw = ['From: a <a@b>', 'Subject: s', 'Content-Type: text/plain; charset=koi8-r', '', ''].join('\r\n')
      + koi.toString('binary');
    const r = await parseMessageSafe(Buffer.from(raw, 'binary'));
    expect(r.message.text?.trim()).toBe('Привет');
  });

  it('windows-1251 тело декодируется', async () => {
    const winBytes = Buffer.from([0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2]); // «Привет» в cp1251
    // проверим напрямую через postal-mime, чтобы не путать конкатенацию
    const e = await PostalMime.parse(Buffer.concat([
      Buffer.from(['From: a <a@b>\r\nSubject: s\r\nContent-Type: text/plain; charset=windows-1251\r\n\r\n'].join(''), 'binary'),
      winBytes,
    ]));
    expect(e.text?.trim()).toBe('Привет');
  });
});

describe('buildAttachmentsZip', () => {
  const bytes = (s: string) => new Uint8Array(Buffer.from(s, 'utf8'));

  it('дедупликация одинаковых имён и roundtrip через unzipSync', () => {
    const zip = buildAttachmentsZip([
      { name: 'a.txt', bytes: bytes('1') },
      { name: 'a.txt', bytes: bytes('2') },
      { name: 'a.txt', bytes: bytes('3') },
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(['a (2).txt', 'a (3).txt', 'a.txt']);
    expect(Buffer.from(files['a (3).txt']!).toString('utf8')).toBe('3');
  });

  it('имена безопасные и содержательные: путь и не-ASCII', () => {
    const zip = buildAttachmentsZip([
      { name: '../../etc/passwd', bytes: bytes('x') },
      { name: 'Отчёт за год.xlsx', bytes: bytes('y') },
      { name: '', bytes: bytes('z') },
    ]);
    const files = unzipSync(zip);
    const names = Object.keys(files);
    expect(names).toContain('___etc_passwd');
    expect(names).toContain('Отчёт за год.xlsx');
    expect(names).toContain('вложение');
  });
});

import { decodeAttachmentFilename, fixFilename } from '../src/mime/filename';
import { looksBinary } from '../src/mime/convert';

describe('decodeAttachmentFilename', () => {
  it('utf-8 имя, декодированное как latin1/cp1252 («ÑÑÐ°ÑÐ¸Ð±Ð¾»), восстанавливается', () => {
    const broken = Buffer.from('спасибо.png', 'utf8').toString('latin1');
    expect(decodeAttachmentFilename(broken)).toBe('спасибо.png');
  });

  it('utf-8 имя, декодированное как windows-1251 (символы «Ѓ», «ї»), восстанавливается', () => {
    const bytes = Buffer.from('спасибо.png', 'utf8');
    const dec = new TextDecoder('windows-1251');
    const broken = dec.decode(bytes);
    expect(decodeAttachmentFilename(broken)).toBe('спасибо.png');
  });

  it('корректное юникод-имя не портится', () => {
    expect(decodeAttachmentFilename('Спасибо.png')).toBe('Спасибо.png');
    expect(decodeAttachmentFilename('Стоимость полиса ДМС.xlsx')).toBe('Стоимость полиса ДМС.xlsx');
    expect(decodeAttachmentFilename('plain-ascii.png')).toBe('plain-ascii.png');
  });
});

describe('looksBinary — детект вложения без заголовков MIME в текстовой части', () => {
  it('текст с бинарными байтами XLSX-подобного мусора распознаётся', () => {
    let s = 'Начало письма ';
    for (let i = 0; i < 1000; i++) s += String.fromCharCode(0xfffd);
    expect(looksBinary(s)).toBe(true);
    const pk = String.fromCharCode(0x8, 0x0).repeat(400) + 'PK\\x03\\x04'.repeat(200);
    expect(looksBinary(pk)).toBe(true);
  });

  it('нормальный русский текст не помечается', () => {
    expect(looksBinary('Привет! Это нормальное письмо с текстом. '.repeat(30))).toBe(false);
    expect(looksBinary('короткое')).toBe(false);
  });

  it('toParsedMessage добавляет предупреждение при бинарном text', () => {
    const email = {
      subject: 's', from: { address: 'a@b' },
      headers: [] as { key: string; originalKey: string; value: string }[],
      attachments: [],
      text: 'PK' + String.fromCharCode(0xfffd).repeat(2000),
      html: undefined, date: undefined, messageId: undefined,
      to: [], cc: [], bcc: [], replyTo: [], inReplyTo: undefined, returnPath: undefined, sender: undefined, url: undefined,
    } as never;
    const pm = toParsedMessage(email);
    expect(pm.parseWarnings.length).toBe(1);
    expect(pm.parseWarnings[0]).toContain('бинарные');
  });
});

describe('fixFilename — защита от мусорных имён', () => {
  it('бинарное содержимое вместо имени заменяется на вложение-N.ext по MIME-типу', () => {
    const garbage = String.fromCharCode(0x50, 0x4b, 3, 4).repeat(50) + String.fromCharCode(0x8).repeat(30);
    expect(fixFilename(garbage, 2, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('вложение-3.xlsx');
    expect(fixFilename(String.fromCharCode(0, 1, 2), 0, 'application/pdf')).toBe('вложение-1.pdf');
  });

  it('mojibake-имя декодируется, пустое имя даёт null', () => {
    const broken = Buffer.from('спасибо.png', 'utf8').toString('latin1');
    expect(fixFilename(broken, 0, 'image/png')).toBe('спасибо.png');
    expect(fixFilename('', 1, 'text/plain')).toBeNull();
    expect(fixFilename(null, 1, 'text/plain')).toBeNull();
  });

  it('аномально длинное имя усекается до fallback', () => {
    expect(fixFilename('а'.repeat(500), 4, 'application/zip')).toBe('вложение-5.zip');
  });
});

describe('fixFilename — cp1252 и cp1251-байтовые имена (v0.2.2)', () => {
  it('имя, прочитанное как windows-1252 (€, Ž, ˆ), восстанавливается', () => {
    // «кирюшин» в UTF-8, прочитанное как windows-1252 (как это делает браузерный декодер)
    const broken = 'svg' + String.fromCharCode(0xD0, 0xBA, 0xD0, 0xB8, 0xD1, 0x20AC, 0xD1, 0x17D, 0xD1, 0x02C6, 0xD0, 0xB8, 0xD0, 0xBD) + '.jpg';
    expect(fixFilename(broken, 0, 'image/jpeg')).toBe('svgкирюшин.jpg');
  });

  it('латиница-байты cp1251-имени декодируются как cp1251', () => {
    // «кирюшин.jpg» в cp1251: EA E8 F0 FE F8 E8 ED
    const broken = String.fromCharCode(0x73, 0x76, 0x67, 0xEA, 0xE8, 0xF0, 0xFE, 0xF8, 0xE8, 0xED) + '.jpg';
    expect(fixFilename(broken, 0, 'image/jpeg')).toBe('svgкирюшин.jpg');
  });

  it('ascii-имена и корректные юникод-имена не трогаются', () => {
    expect(fixFilename('doc_2024.pdf', 0, 'application/pdf')).toBe('doc_2024.pdf');
    expect(fixFilename('Отчёт.xlsx', 0, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('Отчёт.xlsx');
  });
});

describe('nextSort — сортировка кликом по заголовку (v0.2.3)', () => {
  it('повторный клик инвертирует направление', () => {
    expect(nextSort({ key: 'date', dir: -1 }, 'date')).toEqual({ key: 'date', dir: 1 });
    expect(nextSort({ key: 'date', dir: 1 }, 'date')).toEqual({ key: 'date', dir: -1 });
  });
  it('переход на новую колонку даёт направление по умолчанию', () => {
    expect(nextSort({ key: 'date', dir: -1 }, 'from')).toEqual({ key: 'from', dir: 1 });
    expect(nextSort({ key: 'from', dir: 1 }, 'date')).toEqual({ key: 'date', dir: -1 });
    expect(nextSort({ key: 'date', dir: -1 }, 'size')).toEqual({ key: 'size', dir: 1 });
  });
});
