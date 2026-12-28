/**
 * Сборка массового экспорта (ZIP с EML или MBOX) из диапазонов писем.
 * Общий код для фонового воркера и резервного пути в главном потоке.
 * ZIP — потоковый fflate Zip: сжатие идёт по ходу, в памяти только выход.
 */
import { Zip, ZipDeflate } from 'fflate';
import { exportEmlName, mboxFromLine, type ExportItem } from './mass';

export type ExportFormat = 'zip' | 'mbox';
export type ReadBytes = (start: number, end: number) => Promise<Uint8Array>;

export interface BuildResult {
  data: Uint8Array;
  mime: string;
  skipped: number;
}

export async function buildExport(
  items: ExportItem[],
  format: ExportFormat,
  readFile: ReadBytes,
  onProgress: (done: number, total: number) => void,
): Promise<BuildResult> {
  const chunks: Uint8Array[] = [];
  const usedNames = new Set<string>();
  let skipped = 0;
  let zip: Zip | null = format === 'zip' ? new Zip((_err, data) => chunks.push(data)) : null;

  let index = 0;
  for (const it of items) {
    try {
      const bytes = await readFile(it.start, it.end);
      if (zip) {
        const stream = new ZipDeflate(exportEmlName(index, it.subject ?? undefined, usedNames), { level: 6 });
        zip.add(stream);
        stream.push(bytes, true);
      }
      else {
        chunks.push(new TextEncoder().encode(mboxFromLine(it.dateMs ?? null, it.from ?? undefined) + '\r\n'));
        chunks.push(bytes);
        if (!(bytes.length >= 2 && bytes[bytes.length - 2] === 13 && bytes[bytes.length - 1] === 10)) {
          chunks.push(new Uint8Array([13, 10]));
        }
        chunks.push(new Uint8Array([13, 10]));
      }
    } catch {
      skipped++;
    }
    index++;
    onProgress(index, items.length);
    // yield, чтобы не блокировать поток (в воркере — протекание очереди сообщений)
    await Promise.resolve();
  }
  zip?.end();
  const out = collect(chunks);
  return { data: out, mime: format === 'zip' ? 'application/zip' : 'application/mbox', skipped };
}

function collect(chunks: Uint8Array[]): Uint8Array {
  const size = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}
