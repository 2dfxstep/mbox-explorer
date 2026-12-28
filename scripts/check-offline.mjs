#!/usr/bin/env node
/**
 * Проверка автономности итогового файла:
 *  - не должно быть внешних сетевых вызовов (fetch, XMLHttpRequest, WebSocket, sendBeacon);
 *  - не должно быть внешних URL-ресурсов (src=/href=http(s)://, url(http…), @import) кроме CSP-совместимых data:.
 * Скрипт закрывается с ошибкой, если найдены запрещённые ссылки.
 */
import { readFileSync } from 'node:fs';

const FILE = process.argv[2] ?? 'dist/mbox-explorer.html';
let html;
try {
  html = readFileSync(FILE, 'utf8');
} catch (e) {
  console.error(`Не удалось прочитать ${FILE}: ${e.message}`);
  process.exit(2);
}

const errors = [];

// 1. Запрещённые API-вызовы в коде сборки
const badApiPatterns = [
  [/\bfetch\s*\(/g, 'fetch('],
  [/new\s+XMLHttpRequest/g, 'new XMLHttpRequest'],
  [/new\s+WebSocket/g, 'new WebSocket'],
  [/\.sendBeacon\s*\(/g, 'sendBeacon('],
];
for (const [re, label] of badApiPatterns) {
  const matches = html.match(re);
  if (matches) errors.push(`Запрещённый сетевой вызов: ${label} (найдено ${matches.length} вхожд.)`);
}

// 2. Внешние ресурсы в HTML/JS/CSS
const externalRes = [
  [/(?:src|href)\s*=\s*["']https?:\/\/[^"']+/gi, 'внешний src/href'],
  [/url\(\s*["']?https?:\/\/[^)]*\)/gi, 'внешний url()'],
  [/@import\s+url\(\s*["']?https?:/gi, '@import внешнего стиля'],
];
for (const [re, label] of externalRes) {
  const m = html.match(re);
  if (m) errors.push(`${label}: ${m.length} вхожд. (первое: ${m[0]})`);
}

// 3. CDN-скрипты
if (/<script[^>]+src=/i.test(html) && !/<script[^>]+src=\s*["']data:/i.test(html)) {
  const m = html.match(/<script[^>]+src=/gi);
  for (const tag of m ?? []) {
    errors.push(`Внешний <script src>: ${tag}`);
  }
}

if (errors.length > 0) {
  console.error('Сборка НЕ автономна:\n  ' + errors.join('\n  '));
  process.exit(1);
}
console.log(`OK: ${FILE} автономен — внешних сетевых зависимостей не обнаружено.`);
