import { indexFile } from '../src/mbox/indexer';
import { MboxScanner, type ScanResult } from '../src/mbox/scanner';
import type { MsgIndexEntry } from '../src/types';

export interface FakeFile {
  size: number;
  name: string;
  slice(a: number, b: number): Blob;
}

export function fakeFile(bytes: Uint8Array, name = 'archive.mbox'): FakeFile {
  return {
    size: bytes.length,
    name,
    // В vitest-среде jsdom Blob может не иметь arrayBuffer() — даём свой минимальный объект.
    slice(a: number, b: number) {
      const part = bytes.subarray(a, b);
      return {
        arrayBuffer: async () => part.slice().buffer,
      } as unknown as Blob;
    },
  };
}

export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function joinMessages(messages: string[]): Uint8Array {
  return utf8(messages.join(''));
}

/** Синтетическое сообщение-конверт для тестов. */
export function makeMessage(opts: {
  from?: string;
  to?: string;
  cc?: string;
  subject?: string;
  messageId?: string;
  date?: string;
  body?: string;
  extraHeaders?: string[];
  bodyFromEscaped?: boolean;
}): string {
  const lines: string[] = [];
  lines.push(`From test@example.com  ${opts.date ?? 'Mon Jan 02 15:04:05 2023'}`);
  lines.push(`From: ${opts.from ?? 'Иван Тестов <ivan@example.com>'}`);
  lines.push(`To: ${opts.to ?? 'Мария <maria@example.com>'}`);
  if (opts.cc) lines.push(`Cc: ${opts.cc}`);
  lines.push(`Subject: ${opts.subject ?? 'Тестовое письмо'}`);
  lines.push(`Message-ID: <${opts.messageId ?? 'test-1@example.com'}>`);
  if (opts.date) lines.push(`Date: ${opts.date === 'Mon Jan 02 15:04:05 2023' ? 'Mon, 2 Jan 2023 15:04:05 +0300' : opts.date}`);
  for (const h of opts.extraHeaders ?? []) lines.push(h);
  lines.push('');
  if (opts.body !== undefined) lines.push(opts.body);
  if (!opts.body || !opts.body.endsWith('\n')) lines.push('');
  return lines.join('\r\n');
}

export async function scanAll(bytes: Uint8Array, chunkSize?: number): Promise<ScanResult> {
  const s = new MboxScanner();
  if (chunkSize === undefined) {
    s.feed(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += chunkSize) s.feed(bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return s.finish();
}

export async function indexAll(bytes: Uint8Array, chunkSizes: number[] = [1024 * 1024]): Promise<MsgIndexEntry[]> {
  let out: MsgIndexEntry[] = [];
  for (const cs of chunkSizes) {
    const r = await indexFile(fakeFile(bytes) as unknown as File, { yieldEveryChunk: false });
    void cs;
    out = r.messages;
  }
  return out;
}
