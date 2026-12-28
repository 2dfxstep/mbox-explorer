import { describe, it, expect } from 'vitest';
import { parseMessage } from '../src/mime/parse';
import { toParsedMessage } from '../src/mime/convert';
import { sanitizeEmailHtml } from '../src/security/sanitize';
import { utf8 } from './helpers';

describe('разбор MIME', () => {
  it('multipart/alternative с текстом и HTML', async () => {
    const raw = utf8(
      'From: a@b.c\r\nSubject: test\r\nMessage-ID: <t@x>\r\n' +
        'MIME-Version: 1.0\r\n' +
        'Content-Type: multipart/alternative; boundary="B"\r\n\r\n' +
        '--B\r\n' +
        'Content-Type: text/plain; charset=utf-8\r\n\r\n' +
        'Простой текст\r\n' +
        '--B\r\n' +
        'Content-Type: text/html; charset=utf-8\r\n\r\n' +
        '<html><body><p>HTML текст</p></body></html>\r\n' +
        '--B--\r\n',
    );
    const email = await parseMessage(raw);
    expect(email.text).toBe('Простой текст');
    expect(email.html).toContain('HTML текст');
    const m = toParsedMessage(email);
    expect(m.text).toBe('Простой текст');
    expect(m.html).toContain('HTML текст');
  });

  it('вложение с именем и размером', async () => {
    const raw = utf8(
      'From: a@b.c\r\nSubject: with attachment\r\n' +
        'MIME-Version: 1.0\r\n' +
        'Content-Type: multipart/mixed; boundary="X"\r\n\r\n' +
        '--X\r\n' +
        'Content-Type: text/plain\r\n\r\n' +
        'see attachment\r\n' +
        '--X\r\n' +
        'Content-Type: application/pdf; name="report.pdf"\r\n' +
        'Content-Disposition: attachment; filename="report.pdf"\r\n' +
        'Content-Transfer-Encoding: base64\r\n\r\n' +
        Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]).toString('base64') + '\r\n' +
        '--X--\r\n',
    );
    const email = await parseMessage(raw);
    expect(email.attachments).toHaveLength(1);
    expect(email.attachments[0]?.filename).toBe('report.pdf');
    const m = toParsedMessage(email);
    expect(m.attachments).toHaveLength(1);
    expect(m.attachments[0]?.size).toBe(5);
  });

  it('CID-встроенное изображение связано по contentId', async () => {
    const raw = utf8(
      'From: a@b.c\r\nSubject: cid\r\n' +
        'Content-Type: multipart/related; boundary="R"\r\n\r\n' +
        '--R\r\n' +
        'Content-Type: text/html\r\n\r\n' +
        '<html><body><img src="cid:img1@x"/></body></html>\r\n' +
        '--R\r\n' +
        'Content-Type: image/png; name="i.png"\r\n' +
        'Content-ID: <img1@x>\r\n' +
        'Content-Disposition: inline; filename="i.png"\r\n' +
        'Content-Transfer-Encoding: base64\r\n\r\n' +
        Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64') + '\r\n' +
        '--R--\r\n',
    );
    const email = await parseMessage(raw);
    expect(email.html).toContain('cid:img1@x');
    expect(email.attachments).toHaveLength(1);
    expect(email.attachments[0]?.contentId?.replace(/^<|>$/g, '')).toBe('img1@x');
  });

  it('вложенное письмо message/rfc822', async () => {
    const inner = 'From: inner@x\r\nSubject: Внутреннее\r\n\r\nтело внутреннего\r\n';
    const raw = utf8(
      'From: a@b.c\r\nSubject: outer\r\n' +
        'Content-Type: multipart/mixed; boundary="M"\r\n\r\n' +
        '--M\r\n' +
        'Content-Type: text/plain\r\n\r\n' +
        'outer body\r\n' +
        '--M\r\n' +
        'Content-Type: message/rfc822\r\n\r\n' +
        inner +
        '--M--\r\n',
    );
    const email = await parseMessage(raw);
    // Ограничение postal-mime v4: message/rfc822 не приходит как вложение,
    // вместо этого в text попадает сводка с заголовками вложенного письма.
    expect(email.attachments.find((a) => a.mimeType === 'message/rfc822')).toBeUndefined();
    expect(email.text).toContain('Внутреннее');
    expect(email.text).toContain('inner@x');
  });

  it('плохой MIME не роняет весь разбор', async () => {
    const raw = utf8('From: a@b.c\r\nSubject: broken\r\nContent-Type: multipart/alternative; boundary="B"\r\n\r\n--B\r\nunclosed');
    const email = await parseMessage(raw);
    expect(email).toBeTruthy();
  });
});

describe('санитизация HTML', () => {
  const unsafe =
    '<html><head><script>alert(1)</script></head>' +
    '<body onload="boom()"><p onclick="x()">Текст</p>' +
    '<a href="javascript:evil()">ссылка</a>' +
    '<a href="https://ok.example.com">ok</a>' +
    '<img src="cid:img@x"><img src="https://tracker.example.com/pixel.gif">' +
    '<form action="/steal"><input name="q"/></form>' +
    '<iframe src="https://x"></iframe>' +
    '<style>body{background:url(https://evil)}</style>' +
    '</body></html>';

  it('удаляет скрипты, обработчики, формы, iframe', () => {
    const r = sanitizeEmailHtml(unsafe, {});
    expect(r.html).not.toContain('script');
    expect(r.html).not.toContain('onload');
    expect(r.html).not.toContain('onclick');
    expect(r.html).not.toContain('javascript:');
    expect(r.html).not.toContain('<form');
    expect(r.html).not.toContain('<iframe');
    expect(r.html).toContain('Текст');
  });

  it('блокирует внешние изображения по умолчанию и подставляет CID', () => {
    const r = sanitizeEmailHtml(unsafe, {
      allowRemote: false,
      cidMap: new Map([['img@x', 'data:image/png;base64,iVBOR']]),
    });
    expect(r.html).not.toContain('https://tracker.example.com');
    expect(r.blockedRemote).toBe(1);
    expect(r.html).toContain('data:image/png;base64,iVBOR');
    expect(r.html).not.toContain('cid:img@x');
  });

  it('при allowRemote внешние изображения сохраняются', () => {
    const r = sanitizeEmailHtml(unsafe, { allowRemote: true });
    expect(r.html).toContain('https://tracker.example.com');
    expect(r.blockedRemote).toBe(0);
  });

  it('javascript-ссылки обезвреживаются, обычные получают rel/target', () => {
    const r = sanitizeEmailHtml(unsafe, {});
    expect(r.html).toContain('https://ok.example.com');
    expect(r.html).toContain('rel="noopener');
  });
});
