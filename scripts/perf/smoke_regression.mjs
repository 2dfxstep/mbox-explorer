// Регрессный смоук сборки 0.6.0 (синтетика, 3 письма, третье — с Y360 Vault-заголовками).
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { existsSync, statSync, writeFileSync } from 'node:fs';

if (!existsSync('/tmp/perf-tiny3.mbox') || statSync('/tmp/perf-tiny3.mbox').size < 4000) {
  execFileSync('node', ['scripts/perf/generate_mbox.mjs', '1', '/tmp/perf-tiny.mbox'], { cwd: process.cwd(), stdio: 'ignore' });
  const data = execFileSync('node', ['-e', "const d=require('fs').readFileSync('/tmp/perf-tiny.mbox','utf8');const p=d.split('From gen@perf');process.stdout.write('From gen@perf'+p.slice(1,4).join('From gen@perf'))"], { maxBuffer: 64 * 1024 * 1024 });
  writeFileSync('/tmp/perf-tiny3.mbox', data);
}
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--disable-gpu'], protocolTimeout: 600000 });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.setViewport({ width: 1366, height: 768 });
await page.goto('file:///app/mbox-explorer/dist/mbox-explorer.html');
await new Promise((r) => setTimeout(r, 800));
const checks = [];
const ok = (n, c) => checks.push(`${c ? 'PASS' : 'FAIL'} ${n}`);
await (await page.$('input[type=file]')).uploadFile('/tmp/perf-tiny3.mbox');
for (let i = 0; i < 200; i++) {
  const s = await page.evaluate(() => document.querySelector('.mbe-status')?.textContent ?? '');
  if (s.includes('Индексация завершена')) break;
  await new Promise((r) => setTimeout(r, 200));
}
ok('S1 индексация завершена', (await page.evaluate(() => (document.querySelector('.mbe-status')?.textContent ?? '').includes('Индексация завершена'))));
ok('S2 счётчик 3 письма', (await page.evaluate(() => /Писем: 3/.test(document.querySelector('.mbe-status')?.textContent ?? ''))));
await page.evaluate(() => { const rows = [...document.querySelectorAll('.mbe-row')]; rows[0]?.querySelector('.mbe-col-subject')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
await new Promise((r) => setTimeout(r, 1000));
ok('S3 открытие письма', await page.evaluate(() => !!document.querySelector('.mbe-view-pane')));
ok('S4 Vault-метаданные', await page.evaluate(() => {
  const m = document.querySelector('.mbe-view-meta')?.textContent ?? '';
  return m.includes('Y360 UID:3') && m.includes('Y360 UIDVALIDITY:42') && m.includes('Y360 папка:INBOX') && m.includes('Y360 internaldate:');
}));
// поиск + подсветка (сервер в темах и телах)
await page.evaluate(() => document.querySelector('.mbe-view-pane')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
await new Promise((r) => setTimeout(r, 400));
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => ['Показать поиск', 'Скрыть поиск'].includes(x.getAttribute('title'))); b?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
await new Promise((r) => setTimeout(r, 300));
await page.type('.mbe-toolbar input', 'сервер');
await new Promise((r) => setTimeout(r, 4000));
ok('S5 поиск выдаёт результат', await page.evaluate(() => (document.querySelector('.mbe-status')?.textContent ?? '').includes('выдаче:')));
// открыть письмо с «сервер» в теме для подсветки
await page.evaluate(() => {
  const row = [...document.querySelectorAll('.mbe-row')].find((r) => (r.querySelector('.mbe-col-subject')?.textContent ?? '').includes('сервер'));
  row?.querySelector('.mbe-col-subject')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
});
await new Promise((r) => setTimeout(r, 1200));
ok('S6 подсветка mark', await page.evaluate(() => document.querySelectorAll('mark').length > 0));
await page.evaluate(() => document.querySelector('.mbe-view-pane')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
await new Promise((r) => setTimeout(r, 400));
// экспорт-модал
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('title') === 'Экспорт'); b?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
await new Promise((r) => setTimeout(r, 600));
ok('S7 экспорт-модал', await page.evaluate(() => document.body.innerText.includes('ZIP с отдельными EML')));
ok('S8 CSV-подсказка', await page.evaluate(() => document.body.innerText.includes('CSV')));
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 300));
// фильтры
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('title') === 'Фильтры'); b?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
await new Promise((r) => setTimeout(r, 500));
ok('S9 фильтры', await page.evaluate(() => document.querySelectorAll('.mbe-filter-field').length > 5));
// About
await page.evaluate(() => {
  const btns = [...(document.querySelector('.mbe-header')?.querySelectorAll('button') ?? [])];
  btns[btns.length - 1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
});
await new Promise((r) => setTimeout(r, 600));
ok('S10 About', await page.evaluate(() => document.body.innerText.includes('О приложении MBOX Explorer') && document.body.innerText.includes('Алексей Степанов')));
await page.keyboard.press('Escape');
ok('S11 нет pageerror', errors.length === 0);
console.log(checks.join('\n'));
console.log(checks.some((c) => c.startsWith('FAIL')) ? 'SMOKE FAIL' : 'SMOKE ALL PASS');
await browser.close();
