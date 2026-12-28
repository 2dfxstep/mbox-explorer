// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { indexFile } from '../src/mbox/indexer';
import type { MsgIndexEntry } from '../src/types';
import { fakeFile, utf8, joinMessages, makeMessage, scanAll } from './helpers';
import { parseMessage } from '../src/mime/parse';
import { buildEmlBlob, mboxrdUnescape } from '../src/export/eml';

describe('индексация MBOX', () => {
  it('находит границы сообщений и корректные смещения', async () => {
    const m1 = makeMessage({ subject: 'Первое', messageId: 'm1@x', body: 'Тело первого письма.\n' });
    const m2 = makeMessage({ subject: 'Второе', messageId: 'm2@x', body: 'Второе тело.\n' });
    const m3 = makeMessage({ subject: 'Третье', messageId: 'm3@x', body: 'Третье тело.\n' });
    const bytes = joinMessages([m1, m2, m3]);
    const result = await scanAll(bytes);
    expect(result.messages).toHaveLength(3);
    expect(result.messages.length).toBe(3);

    for (const [i, e] of result.messages.entries()) {
      expect(e.start).toBeGreaterThanOrEqual(0);
      expect(e.end).toBeLessThanOrEqual(bytes.length);
      expect(e.end).toBeGreaterThan(e.start);
      const slice = bytes.subarray(e.start, e.end);
      const email = await parseMessage(slice);
      expect(email.subject).toBe(['Первое', 'Второе', 'Третье'][i]);
    }
  });

  it('индексатор читает файл и отдаёт тот же индекс', async () => {
    const bytes = joinMessages([
      makeMessage({ subject: 'A', messageId: 'a@x', body: 'aaa\n' }),
      makeMessage({ subject: 'B', messageId: 'b@x', body: 'bbb\n' }),
    ]);
    const outcome = await indexFile(fakeFile(bytes) as unknown as File, {});
    expect(outcome.messages).toHaveLength(2);
    expect(outcome.error).toBeNull();
    expect(outcome.messages[0]?.subject).toBe('A');
    expect(outcome.messages[1]?.subject).toBe('B');
  });

  it('результат одинаков при разной нарезке блоков (границы блоков)', async () => {
    const bytes = joinMessages([
      makeMessage({ subject: 'X', messageId: 'x@x', body: 'тело X\r\n' }),
      makeMessage({ subject: 'Y', messageId: 'y@x', body: '>From escaped\r\n>>From double\r\n' }),
      makeMessage({ subject: 'Z', messageId: 'z@x', body: 'тело Z\n' }),
    ]);
    const base = await scanAll(bytes);
    const baseJson = JSON.stringify(base.messages);
    for (const cs of [1, 2, 3, 7, 13, 64, 100, 1024, 5000]) {
      const s = await scanAll(bytes, cs);
      expect(JSON.stringify(s.messages), `chunk ${cs}`).toBe(baseJson);
    }
  });

  it('индекс собирает MIME-типы вложений для фильтра «тип вложения»', async () => {
    const attach = [
      'From ivan@example.com  Mon Jan 02 15:04:05 2023',
      'From: Иван Тестов <ivan@example.com>', 'To: Мария <maria@example.com>',
      'Subject: С вложениями', 'Message-ID: <att@x>', 'Date: Mon, 2 Jan 2023 15:04:05 +0300',
      'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="BB"',
      '',
      '--BB', 'Content-Type: text/plain', '', 'тело письма', '--BB',
      'Content-Type: application/pdf; name="doc.pdf"', 'Content-Disposition: attachment; filename="doc.pdf"', '', 'PDF', '--BB',
      'Content-Type: image/png; name="pic.png"', 'Content-Disposition: attachment; filename="pic.png"', '', 'PNG', '--BB--',
      '',
    ].join('\r\n');
    const plain = makeMessage({ subject: 'Без вложений', messageId: 'plain@x', body: 'просто текст\n' });
    const result = await scanAll(joinMessages([attach, plain]));
    expect(result.messages).toHaveLength(2);
    const withAtt = result.messages[0] as MsgIndexEntry;
    const without = result.messages[1] as MsgIndexEntry;
    expect(withAtt.hasAttachments).toBe(true);
    expect(withAtt.attachMimes).toEqual(['application/pdf', 'image/png']);
    expect(without.hasAttachments).toBe(false);
    expect(without.attachMimes).toBeUndefined();
  });

  it('экранированные строки From не разбивают сообщение', async () => {
    const bytes = joinMessages([
      makeMessage({ subject: 'esc', messageId: 'e1@x', body: '>From quoted\r\n>>From double\r\nnormal line\r\n' }),
    ]);
    const r = await scanAll(bytes);
    expect(r.messages).toHaveLength(1);
  });

  it('mboxrdUnescape корректно снимает экранирование', () => {
    expect(mboxrdUnescape('>From line')).toBe('From line');
    expect(mboxrdUnescape('>>From line')).toBe('>From line');
    expect(mboxrdUnescape('>>From line')).toBe('>From line');
    expect(mboxrdUnescape('>>>From line')).toBe('>>From line');
    expect(mboxrdUnescape('обычный >From в тексте? нет — только начало строки')).toBe('обычный >From в тексте? нет — только начало строки');
    expect(mboxrdUnescape('no escape here')).toBe('no escape here');
  });

  it('предупреждение о неоднозначном разделителе (нет пустой строки перед From)', async () => {
    const m1 = makeMessage({ subject: 'один', body: 'конец первого без пустой строки' }); // без завершающего \n
    const m2 = makeMessage({ subject: 'два', body: 'второе\n' });
    const bytes = joinMessages([m1, m2]);
    const r = await scanAll(bytes);
    expect(r.messages.length).toBeGreaterThanOrEqual(2);
    expect(r.warnings.some((w) => w.code === 'ambiguous-separator')).toBe(true);
  });

  it('предупреждение о нестандартном конверте', async () => {
    const bytes = utf8(
      'From так себе envelope\n' +
        'From: a@b.c\nSubject: odd\nMessage-ID: <o@x>\n\nbody\n\n' +
        'From normal@example.com  Mon Jan 02 15:04:05 2023\n' +
        'From: d@e.f\nSubject: ok\nMessage-ID: <n@x>\n\nbody2\n\n',
    );
    const r = await scanAll(bytes);
    expect(r.messages).toHaveLength(2);
    expect(r.warnings.some((w) => w.code === 'nonstandard-envelope')).toBe(true);
  });

  it('повреждённое письмо в конце файла не мешает остальным', async () => {
    const m1 = makeMessage({ subject: 'good', body: 'ok\n' });
    const bytes = joinMessages([m1, 'From broken@example.com  Mon Jan 02 15:04:05 2023\nFrom: x@y.z\nSubject: ']);
    const r = await scanAll(bytes);
    expect(r.messages.length).toBeGreaterThanOrEqual(1);
    expect(r.messages[0]?.subject).toBe('good');
  });

  it('пустой файл: error=empty-file', async () => {
    const outcome = await indexFile(fakeFile(new Uint8Array(0)) as unknown as File, {});
    expect(outcome.error).toBe('empty-file');
    expect(outcome.messages).toHaveLength(0);
  });

  it('файл без From: error=invalid-format, noFromLine=true', async () => {
    const outcome = await indexFile(fakeFile(utf8('не mbox вообще, просто текст')) as unknown as File, {});
    expect(outcome.error).toBe('invalid-format');
    expect(outcome.noFromLine).toBe(true);
  });

  it('экспорт EML побайтово совпадает с исходным диапазоном', async () => {
    const bytes = joinMessages([
      makeMessage({ subject: 'EML', body: 'тело письма\n' }),
      makeMessage({ subject: 'второе', body: 'x\n' }),
    ]);
    const r = await scanAll(bytes);
    const e = r.messages[0];
    if (!e) throw new Error('нет письма');
    const blob = buildEmlBlob(bytes.subarray(e.start, e.end));
    const text = await (blob as Blob & { text?: () => Promise<string> }).text?.() ?? Buffer.from(await blob.arrayBuffer()).toString();
    const original = new TextDecoder().decode(bytes.subarray(e.start, e.end));
    expect(text).toBe(original);
  });

  it('CRLF-вариант файла тоже индексируется', async () => {
    const bytes = utf8(
      'From a@b.c  Mon Jan 02 15:04:05 2023\r\n' +
        'From: a@b.c\r\nSubject: crlf\r\nMessage-ID: <c@x>\r\n\r\nbody\r\n\r\n' +
        'From d@e.f  Mon Jan 02 15:04:05 2023\r\n' +
        'From: d@e.f\r\nSubject: crlf2\r\nMessage-ID: <d@x>\r\n\r\nbody2\r\n\r\n',
    );
    const r = await scanAll(bytes);
    expect(r.messages).toHaveLength(2);
    expect(r.messages[0]?.subject).toBe('crlf');
  });
});
