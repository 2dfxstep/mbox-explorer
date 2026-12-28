import { zipSync } from 'fflate';
import type { ZipOptions } from 'fflate';
import { safeFileName } from './eml';

export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
}

/**
 * Собирает ZIP из вложений с безопасными именами и дедупликацией:
 * повторяющееся имя получает суффикс « (2)», « (3)» и т.д.
 */
export function buildAttachmentsZip(items: ZipEntry[]): Uint8Array {
  const used = new Map<string, number>();
  const files: Record<string, [Uint8Array, ZipOptions]> = {};
  for (const item of items) {
    const base = safeFileName(item.name || 'вложение');
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    const name = n === 1 ? base : insertSuffix(base, n);
    files[name] = [item.bytes, { level: 6 }];
  }
  return zipSync(files);
}

function insertSuffix(name: string, n: number): string {
  const dot = name.lastIndexOf('.');
  const suffix = ` (${n})`;
  if (dot <= 0) return name + suffix;
  return name.slice(0, dot) + suffix + name.slice(dot);
}
