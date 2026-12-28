// Смоук этапа 6: фейковый showDirectoryPicker — дерево папок, выбор файла, переиндексация.
import puppeteer from 'puppeteer-core';

function mbox(n, y360 = false) {
  let s = '';
  for (let i = 1; i <= n; i++) {
    const y = y360 && i % 3 === 0 ? `\nX-Y360-UID: ${i * 10}\nX-Y360-UIDVALIDITY: 42\nX-Y360-Folder: INBOX\nX-Y360-Internaldate: Mon, 04 Apr 2023 03:0${i}:00 +0300` : '';
    s += `From gen@perf Mon Apr 04 03:0${i}:00 2023\nFrom: P${i} <p${i}@perf.local>\nTo: T${i} <t${i}@perf.local>\nSubject: Отчёт по серверу ${i}\nDate: Mon, 04 Apr 2023 03:0${i}:00 +0300${y}\n\nТело письма ${i}: планёрка в пятницу.\n\n`;
  }
  return s;
}

const fake = `
(() => {
  const mk = (name, text) => ({ kind: 'file', name, getFile: async () => new File([text], name, { type: 'application/mbox' }) });
  window.showDirectoryPicker = async () => ({
    kind: 'directory', name: 'Vault',
    values: async function* () {
      yield { kind: 'file', name: 'notes.txt', getFile: async () => new File(['x'], 'notes.txt') };
      yield { kind: 'directory', name: 'INBOX', values: async function* () { yield mk('INBOX.mbox', ${JSON.stringify(mbox(3, true))}); } };
      yield { kind: 'directory', name: 'Sent', values: async function* () { yield mk('2023.mbox', ${JSON.stringify(mbox(2))}); } };
    },
  });
})();
`;

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--disable-gpu'], protocolTimeout: 600000 });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.setViewport({ width: 1366, height: 768 });
await page.evaluateOnNewDocument(fake);
await page.goto('file:///app/mbox-explorer/dist/mbox-explorer.html');
await new Promise((r) => setTimeout(r, 800));

const checks = [];
const ok = (n, c) => checks.push(`${c ? 'PASS' : 'FAIL'} ${n}`);

await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('title') === 'Открыть папку'); b?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
await new Promise((r) => setTimeout(r, 700));
ok('S1 дерево открылось', await page.evaluate(() => !!document.querySelector('.mbe-folder-pane')));
ok('S2 корень Vault', await page.evaluate(() => (document.querySelector('.mbe-folder-root-name')?.textContent ?? '') === 'Vault'));
ok('S3 счётчик «Архивов: 2»', await page.evaluate(() => (document.querySelector('.mbe-folder-total')?.textContent ?? '').includes('2')));
const dirNames = await page.evaluate(() => [...document.querySelectorAll('.mbe-folder-dir-name')].map((x) => x.textContent));
ok('S4 подпапки INBOX и Sent', JSON.stringify(dirNames) === JSON.stringify(['INBOX', 'Sent']));
const fileNames = await page.evaluate(() => [...document.querySelectorAll('.mbe-folder-file-name')].map((x) => x.textContent));
ok('S5 файлы INBOX.mbox и 2023.mbox (notes.txt отфильтрован)', fileNames.includes('INBOX.mbox') && fileNames.includes('2023.mbox') && !fileNames.includes('notes.txt'));

// клик по INBOX.mbox → индексация 3 писем
await page.evaluate(() => { const b = [...document.querySelectorAll('.mbe-folder-file')].find((x) => (x.querySelector('.mbe-folder-file-name')?.textContent ?? '') === 'INBOX.mbox'); b?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
for (let i = 0; i < 100; i++) {
  const s = await page.evaluate(() => document.querySelector('.mbe-status')?.textContent ?? '');
  if (s.includes('Индексация завершена')) break;
  await new Promise((r) => setTimeout(r, 200));
}
ok('S6 индексация INBOX.mbox: 3 письма', (await page.evaluate(() => document.querySelector('.mbe-status')?.textContent ?? '')).includes('Писем: 3'));
ok('S7 подсветка выбранного файла', await page.evaluate(() => [...document.querySelectorAll('.mbe-folder-file.is-selected')].length === 1));

// открытие письма с Vault-метой (i%3==0 → письмо 3)
await page.evaluate(() => { const rows = [...document.querySelectorAll('.mbe-row')]; rows[0]?.querySelector('.mbe-col-subject')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
await new Promise((r) => setTimeout(r, 900));
ok('S8 Vault-мета из папки', await page.evaluate(() => (document.querySelector('.mbe-view-meta')?.textContent ?? '').includes('Y360 UID:30')));

// переиндексация: Sent/2023.mbox → 2 письма
await page.evaluate(() => { const b = [...document.querySelectorAll('.mbe-folder-file')].find((x) => (x.querySelector('.mbe-folder-file-name')?.textContent ?? '') === '2023.mbox'); b?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
for (let i = 0; i < 100; i++) {
  const s = await page.evaluate(() => document.querySelector('.mbe-status')?.textContent ?? '');
  if (s.includes('Индексация завершена')) break;
  await new Promise((r) => setTimeout(r, 200));
}
ok('S9 переиндексация: 2 письма', (await page.evaluate(() => document.querySelector('.mbe-status')?.textContent ?? '')).includes('Писем: 2'));
ok('S10 выделение сместилось на 2023.mbox', await page.evaluate(() => {
  const sel = document.querySelector('.mbe-folder-file.is-selected .mbe-folder-file-name')?.textContent ?? '';
  return sel === '2023.mbox';
}));
ok('S11 нет pageerror', errors.length === 0);
console.log(checks.join('\n'));
console.log(checks.some((c) => c.startsWith('FAIL')) ? 'SMOKE FAIL' : 'SMOKE ALL PASS');
await browser.close();
