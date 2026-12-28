import { describe, expect, it } from 'vitest';
import { MboxScanner } from '../src/mbox/scanner';
import type { MsgIndexEntry } from '../src/types';

const B = 'From q@e  Mon Jan 2 12:00:00 2023\r\n';

async function scanMbox(bytes: Uint8Array): Promise<{ entries: MsgIndexEntry[] }> {
  const s = new MboxScanner();
  s.feed(bytes);
  const res = await s.finish();
  return { entries: res.messages };
}

describe('Yandex 360 Vault (ТЗ 10)', () => {
  it('служебные заголовки попадают в метаданные письма', async () => {
    const mbox = B + 'From: a <a@b>\r\nTo: c <c@d>\r\nSubject: Vault letter\r\nMessage-ID: <v1@x>\r\nDate: Mon, 2 Jan 2023 12:00:00 +0300\r\nX-Y360-UID: 12345\r\nX-Y360-UIDVALIDITY: 67890\r\nX-Y360-Folder: INBOX\r\nX-Y360-Internaldate: 02-Jan-2023 09:00:10 +0300\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nbody\r\n\r\n';
    const { entries } = await scanMbox(Buffer.from(mbox, 'utf8'));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.y360).toEqual({
      uid: '12345',
      uidValidity: '67890',
      folder: 'INBOX',
      internalDate: '02-Jan-2023 09:00:10 +0300',
    });
  });
  it('архив без служебных заголовков открывается; поле y360 отсутствует', async () => {
    const mbox = B + 'From: a <a@b>\r\nTo: c <c@d>\r\nSubject: plain\r\nMessage-ID: <p1@x>\r\nDate: Mon, 2 Jan 2023 12:00:00 +0300\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nbody\r\n\r\n';
    const { entries } = await scanMbox(Buffer.from(mbox, 'utf8'));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.y360).toBeUndefined();
  });
  it('смешанный архив: часть писем с Vault-заголовками, часть без', async () => {
    const withVault = B + 'From: a <a@b>\r\nTo: c <c@d>\r\nSubject: v\r\nMessage-ID: <v@x>\r\nDate: Mon, 2 Jan 2023 12:00:00 +0300\r\nX-Y360-UID: 1\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nbody\r\n\r\n';
    const without = B + 'From: b <b@b>\r\nTo: c <c@d>\r\nSubject: n\r\nMessage-ID: <n@x>\r\nDate: Mon, 2 Jan 2023 12:30:00 +0300\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nbody\r\n\r\n';
    const { entries } = await scanMbox(Buffer.from(withVault + without, 'utf8'));
    expect(entries).toHaveLength(2);
    expect(entries[0]?.y360?.uid).toBe('1');
    expect(entries[1]?.y360).toBeUndefined();
  });
});
