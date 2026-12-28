/**
 * Сервис полнотекстового поиска: фоновый воркер, а при его недоступности —
 * резервный путь в главном потоке с уступкой цикла.
 */
import SearchWorker from '../workers/searchWorker?worker&inline';
import { parseMessageSafe } from '../mime/parse';
import { searchInMessage, type TextSearchScope } from './textSearch';

export interface SearchRange {
  /** Ключ записи индекса (смещение начала письма). */
  key: number;
  start: number;
  end: number;
}

export interface SearchEvent {
  type: 'match' | 'progress' | 'done';
  key?: number;
  done?: number;
  total?: number;
}

export interface SearchService {
  search(file: File, ranges: SearchRange[], needle: string, scope: TextSearchScope, onEvent: (e: SearchEvent) => void): void;
  terminate(): void;
}

export function createSearchService(): SearchService {
  let worker: Worker | null = null;

  function spawn(): Worker | null {
    try {
      return new SearchWorker();
    } catch {
      return null;
    }
  }

  function fallback(file: File, ranges: SearchRange[], needle: string, scope: TextSearchScope, onEvent: (e: SearchEvent) => void): void {
    void (async () => {
      const total = ranges.length;
      let done = 0;
      for (const r of ranges) {
        try {
          const buf = await file.slice(r.start, r.end).arrayBuffer();
          const { message } = await parseMessageSafe(new Uint8Array(buf));
          if (searchInMessage(message, needle, scope)) onEvent({ type: 'match', key: r.key });
        } catch {
          /* повреждённое письмо пропускаем */
        }
        done++;
        if (done % 4 === 0) await new Promise<void>((res) => setTimeout(res, 0));
        onEvent({ type: 'progress', done, total });
      }
      onEvent({ type: 'done' });
    })();
  }

  return {
    search(file, ranges, needle, scope, onEvent) {
      this.terminate();
      const w = spawn();
      if (!w) {
        fallback(file, ranges, needle, scope, onEvent);
        return;
      }
      worker = w;
      w.onmessage = (e: MessageEvent) => {
        const m = e.data as { type: string; key?: number; done?: number; total?: number };
        if (m.type === 'match') onEvent({ type: 'match', key: m.key });
        else if (m.type === 'progress') onEvent({ type: 'progress', done: m.done, total: m.total });
        else if (m.type === 'done') onEvent({ type: 'done' });
      };
      w.onerror = () => onEvent({ type: 'done' });
      w.postMessage({ type: 'search', file, ranges, needle, scope });
    },
    terminate() {
      if (worker) {
        try {
          worker.terminate();
        } catch {
          /* игнорируем */
        }
        worker = null;
      }
    },
  };
}
