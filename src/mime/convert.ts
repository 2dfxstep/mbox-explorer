import type { Email } from 'postal-mime';
import type { ParsedMessage, ParsedAttachment } from '../types';
import { fixFilename } from './filename';

export function toParsedMessage(email: Email): ParsedMessage {
  const attachments: ParsedAttachment[] = email.attachments.map((a, i) => {
    let size = 0;
    if (a.content instanceof ArrayBuffer || a.content instanceof Uint8Array) {
      size = (a.content as ArrayBuffer | Uint8Array).byteLength;
    } else if (typeof a.content === 'string') {
      size = a.encoding === 'base64' ? Math.floor((a.content.length * 3) / 4) : a.content.length;
    }
    return {
      filename: fixFilename(a.filename ?? null, i, a.mimeType),
      mimeType: a.mimeType || 'application/octet-stream',
      disposition: a.disposition ?? null,
      contentId: a.contentId,
      related: a.related,
      size,
      index: i,
      isEmbeddedEmail: /^message\/rfc822$/i.test(a.mimeType),
    };
  });
  const text = email.text ?? '';
  const warnings: string[] = [];
  if (looksBinary(text)) {
    warnings.push('В текстовой части обнаружены бинарные данные (возможно, вложение без заголовков MIME — например, документ Office). Часть письма могла отображаться некорректно.');
  }
  return {
    subject: email.subject,
    from: addressToString(email.from),
    to: (email.to ?? []).map(addressToString).filter(Boolean).join(', ') || undefined,
    cc: (email.cc ?? []).map(addressToString).filter(Boolean).join(', ') || undefined,
    date: email.date,
    messageId: email.messageId,
    html: email.html,
    text: email.text,
    headers: email.headers.map((h) => ({ key: h.originalKey, value: h.value })),
    attachments,
    parseWarnings: warnings,
  };
}

/** Признак бинарного мусора в текстовой части (вложение без MIME-заголовков и т.п.). */
export function looksBinary(s: string): boolean {
  const sample = s.slice(0, 1024);
  if (sample.length === 0) return false;
  let bad = 0;
  for (const ch of sample) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 9 || (code > 13 && code < 32) || code === 0xfffd) bad++;
  }
  return bad / sample.length > 0.05;
}

function addressToString(a: unknown): string {
  if (!a) return '';
  const addr = a as { name?: string; address?: string; group?: { name: string }[] };
  if (addr.group) return addr.group.map((m) => m.name).join(', ');
  if (addr.name && addr.address) return `${addr.name} <${addr.address}>`;
  return addr.address || addr.name || '';
}

/** Приведение содержимого вложения к Blob для скачивания или превью. */
export function attachmentToBlob(content: ArrayBuffer | Uint8Array | string, encoding: string | undefined, mime: string): Blob {
  if (typeof content === 'string') {
    if (encoding === 'base64') {
      const bin = atob(content);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([content], { type: mime });
  }
  const view = content instanceof Uint8Array ? content : new Uint8Array(content);
  return new Blob([view as Uint8Array<ArrayBuffer>], { type: mime });
}
