export type SortKey = 'date' | 'from' | 'subject' | 'size';
export interface SortSpec { key: SortKey; dir: 1 | -1; }

/** Клик по заголовку колонки: повторный клик меняет направление, первый — направление по умолчанию. */
export function nextSort(current: SortSpec, key: SortKey): SortSpec {
  if (current.key === key) return { key, dir: (current.dir === 1 ? -1 : 1) };
  return { key, dir: key === 'date' ? -1 : 1 };
}
