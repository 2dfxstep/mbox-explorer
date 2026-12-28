/**
 * Фоновый полнотекстовый поиск: последовательно читает диапазоны писем из
 * архива, разбирает их и сообщает о совпадениях. Отмена — terminate() воркера.
 */
import { parseMessageSafe } from '../mime/parse';
import { searchInMessage, type TextSearchScope } from '../search/textSearch';

type WorkerInput = {
  type: 'search';
  file: File;
  ranges: { key: number; start: number; end: number }[];
  needle: string;
  scope: TextSearchScope;
};

type WorkerOutput =
  | { type: 'match'; key: number }
  | { type: 'progress'; done: number; total: number }
  | { type: 'done' };

const ctx = self as unknown as {
  postMessage(m: WorkerOutput): void;
  onmessage: ((e: MessageEvent<WorkerInput>) => void) | null;
};

ctx.onmessage = async (event) => {
  const msg = event.data;
  if (msg.type !== 'search') return;
  const { file, ranges, needle, scope } = msg;
  const total = ranges.length;
  let done = 0;
  let lastProgress = 0;
  for (const r of ranges) {
    try {
      const buf = await file.slice(r.start, r.end).arrayBuffer();
      const { message } = await parseMessageSafe(new Uint8Array(buf));
      if (searchInMessage(message, needle, scope)) ctx.postMessage({ type: 'match', key: r.key });
    } catch {
      // Повреждённое письмо пропускаем — не останавливаем поиск по остальным.
    }
    done++;
    const now = Date.now();
    if (now - lastProgress > 120 || done === total) {
      lastProgress = now;
      ctx.postMessage({ type: 'progress', done, total });
    }
  }
  ctx.postMessage({ type: 'done' });
};
