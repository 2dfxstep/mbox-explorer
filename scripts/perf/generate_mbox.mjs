// Генератор синтетического MBOX заданного целевого объёма (ТЗ 14: только синтетика).
import { createWriteStream } from 'node:fs';
import { argv } from 'node:process';

const targetMB = Number(argv[2] ?? 10);
const out = argv[3] ?? `/tmp/perf-${targetMB}MB.mbox`;
const target = targetMB * 1024 * 1024;
const s = createWriteStream(out);
const B = 'From gen@perf  Mon Jan 2 12:00:00 2023\r\n';
let total = 0;
let i = 0;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const WORDS = 'отчёт встреча план проект аудит договор склад сеть сервер релиз бюджет график доставка маршрут транспорт накладная акт счёт'.split(' ');
function letter() {
  i++;
  const day = (i % 28) + 1;
  const hour = i % 24;
  const min = i % 60;
  const date = `Mon, ${String(day).padStart(2, '0')} ${MONTHS[i % 12]} 2023 ${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00 +0300`;
  const subj = `${WORDS[i % WORDS.length]} ${WORDS[(i * 7) % WORDS.length]} #${i}`;
  const from = `P${i % 40} <p${i % 40}@perf.local>`;
  const to = `T${i % 10} <t${i % 10}@perf.local>`;
  const withAttach = i % 5 === 0;
  const nLines = withAttach ? 6 : 18;
  let body = '';
  for (let l = 0; l < nLines; l++) body += `Строка ${l} письма ${i}: ${WORDS[(i + l) % WORDS.length]} ${WORDS[(i + 2 * l) % WORDS.length]} тестовых данных для индексации и поиска.\r\n`;
  let att = '';
  if (withAttach) {
    att = `--BB\r\nContent-Type: application/octet-stream; name="f${i}.bin"\r\nContent-Disposition: attachment; filename="f${i}.bin"\r\n\r\n${'X'.repeat(800)}\r\n--BB--\r\n`;
  }
  const ct = withAttach ? 'Content-Type: multipart/mixed; boundary="BB"\r\n' : 'Content-Type: text/plain; charset=utf-8\r\n';
  const vault = i % 3 === 0 ? `X-Y360-UID: ${i}\r\nX-Y360-UIDVALIDITY: 42\r\nX-Y360-Folder: INBOX\r\nX-Y360-Internaldate: ${date}\r\n` : '';
  return B + `From: ${from}\r\nTo: ${to}\r\nSubject: ${subj}\r\nMessage-ID: <m${i}@perf.local>\r\nDate: ${date}\r\n${vault}${ct}${att}\r\n${body}\r\n`;
}
function step() {
  let ok = true;
  const CHUNK_BYTES = 64 * 1024 * 1024;
  let acc = [];
  let accLen = 0;
  while (ok && total < target) {
    const chunk = Buffer.from(letter(), 'utf8');
    acc.push(chunk);
    accLen += chunk.length;
    total += chunk.length;
    if (accLen >= CHUNK_BYTES) {
      const merged = Buffer.concat(acc);
      acc = [];
      accLen = 0;
      ok = s.write(merged);
    }
  }
  if (accLen) s.write(Buffer.concat(acc));
  if (total >= target) { s.end(); return; }
  s.once('drain', step);
}
step();
s.on('finish', () => console.log(JSON.stringify({ out, bytes: total, letters: i })));
