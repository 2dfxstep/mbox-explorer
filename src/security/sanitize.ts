import DOMPurify from 'dompurify';

export interface SanitizeOptions {
  /** Разрешить загрузку внешних изображений (по умолчанию заблокированы). */
  allowRemote?: boolean;
  /** Замена cid: → data: URL для встроенных изображений. */
  cidMap?: Map<string, string>;
}

export interface SanitizeResult {
  html: string;
  blockedRemote: number;
}

/**
 * Очистка HTML письма. Содержимое архива считается недоверенным:
 * скрипты, формы, активное содержимое и внешние ресурсы удаляются или
 * блокируются. Дополнительный уровень защиты — CSP родительского документа
 * и песочница iframe без сценариев.
 */
export function sanitizeEmailHtml(html: string, options: SanitizeOptions = {}): SanitizeResult {
  let blockedRemote = 0;
  let clean = DOMPurify.sanitize(html, {
    FORBID_TAGS: [
      'script', 'style', 'form', 'iframe', 'frame', 'frameset', 'object', 'embed',
      'base', 'meta', 'link', 'video', 'audio', 'button', 'input', 'select', 'textarea', 'keygen', 'dialog',
    ],
    FORBID_ATTR: ['is', 'srcdoc'],
    ALLOW_DATA_ATTR: false,
  });
  const doc = new DOMParser().parseFromString(clean, 'text/html');
  const images = doc.querySelectorAll('img');
  for (const img of Array.from(images)) {
    const src = (img.getAttribute('src') ?? '').trim();
    if (!src) continue;
    if (/^cid:/i.test(src)) {
      const cid = src.slice(4).replace(/^<|>$/g, '');
      const replacement = options.cidMap?.get(cid) ?? options.cidMap?.get(cid.replace(/^<|>$/g, ''));
      if (replacement) img.setAttribute('src', replacement);
      else img.removeAttribute('src');
    } else if (/^https?:\/\//i.test(src)) {
      if (options.allowRemote) continue;
      img.removeAttribute('src');
      img.setAttribute('data-mbe-blocked', 'remote');
      blockedRemote++;
    } else if (/^(data|blob):/i.test(src)) {
      continue;
    } else {
      // Протокольно-неопределённые и потенциально опасные значения
      img.removeAttribute('src');
      blockedRemote++;
    }
  }
  const links = doc.querySelectorAll('a[href]');
  for (const a of Array.from(links)) {
    const href = (a.getAttribute('href') ?? '').trim();
    if (/^(javascript|vbscript|data|blob|file):/i.test(href)) {
      a.removeAttribute('href');
    } else {
      a.setAttribute('rel', 'noopener noreferrer');
      a.setAttribute('target', '_blank');
    }
  }
  clean = doc.body.innerHTML;
  return { html: clean, blockedRemote };
}
