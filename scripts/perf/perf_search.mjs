// Корректное измерение полнотекстового поиска: ловим первое появление статуса
// «Поиск по содержимому:» и его исчезновение (+ запас 1.5 с).
import puppeteer from 'puppeteer-core';
import { argv } from 'node:process';
import { writeFileSync } from 'node:fs';

const archive = argv[2];
const label = argv[3] ?? archive;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--disable-gpu'], protocolTimeout: 1800000 });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.setViewport({ width: 1200, height: 900 });
await page.goto('file:///app/mbox-explorer/dist/mbox-explorer.html');
await new Promise((r) => setTimeout(r, 800));
await (await page.$('input[type=file]')).uploadFile(archive);
console.log('uploaded');
for (let i = 0; i < 4000; i++) {
  const s = await page.evaluate(() => document.querySelector('.mbe-status')?.textContent ?? '');
  if (s.includes('Индексация завершена')) break;
  await new Promise((r) => setTimeout(r, 500));
}
const st = await page.evaluate(() => document.querySelector('.mbe-status')?.textContent ?? '');
const messages = Number(st.match(/Писем: (\d+)/)?.[1] ?? 0);
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => ['Показать поиск', 'Скрыть поиск'].includes(b.getAttribute('title')));
  btn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
});
await new Promise((r) => setTimeout(r, 400));
const t0 = Date.now();
await page.type('.mbe-toolbar input', 'ззз-нет-такого-слова');
let firstRunning = null;
let lastRunning = null;
for (let i = 0; i < 20000; i++) {
  const text = await page.evaluate(() => document.querySelector('.mbe-status')?.textContent ?? '');
  const now = Date.now();
  if (text.includes('Поиск по содержимому:')) {
    if (firstRunning === null) firstRunning = now;
    lastRunning = now;
  }
  if (firstRunning !== null && now - lastRunning > 1500) break;
  if (i % 10 === 0) await new Promise((r) => setTimeout(r, 500));
  else await new Promise((r) => setTimeout(r, 20));
}
const ms = (lastRunning ?? Date.now()) - (firstRunning ?? t0);
const out = { archive: label, messages, searchFulltextMs: ms, uncertainty: '~до 1.5 c', pageErrors: errors.slice(0, 3) };
console.log(JSON.stringify(out, null, 1));
const safe = String(label).replace(/[^0-9a-zA-Z._-]/g, '_');
writeFileSync(`perf-results/${safe}-search.json`, JSON.stringify(out, null, 1));
await browser.close();
