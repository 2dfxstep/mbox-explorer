/** Подсветка совпадений: фрагменты строки и обёртка совпадений в HTML-фрагменте. */

export interface HighlightPart {
  text: string;
  match: boolean;
}

/** Разбить текст на фрагменты: совпадение (регистронезависимо) и остальное. */
export function splitHighlight(text: string, needle: string): HighlightPart[] {
  if (!needle || !text) return [{ text, match: false }];
  const lower = text.toLowerCase();
  const n = needle.toLowerCase();
  if (n.length === 0) return [{ text, match: false }];
  const parts: HighlightPart[] = [];
  let i = 0;
  while (i < text.length) {
    const idx = lower.indexOf(n, i);
    if (idx === -1) {
      parts.push({ text: text.slice(i), match: false });
      break;
    }
    if (idx > i) parts.push({ text: text.slice(i, idx), match: false });
    parts.push({ text: text.slice(idx, idx + n.length), match: true });
    i = idx + n.length;
  }
  return parts;
}

/**
 * Обернуть совпадения в HTML-фрагменте (после санитизации) в <mark>.
 * Совпадения ищутся в пределах одного текстового узла — совпадение,
 * разбитое тегом, не подсвечивается (стандартная практика).
 */
export function highlightHtmlFragment(html: string, needle: string): string {
  if (!needle || !html || typeof DOMParser === 'undefined') return html;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const targets: Text[] = [];
    let node: Node | null;
    while ((node = walker.nextNode())) targets.push(node as Text);
    const n = needle.toLowerCase();
    for (const t of targets) {
      const text = t.data;
      if (!text) continue;
      const lower = text.toLowerCase();
      if (!lower.includes(n)) continue;
      const frag = doc.createDocumentFragment();
      let i = 0;
      while (i < text.length) {
        const idx = lower.indexOf(n, i);
        if (idx === -1) {
          frag.appendChild(doc.createTextNode(text.slice(i)));
          break;
        }
        if (idx > i) frag.appendChild(doc.createTextNode(text.slice(i, idx)));
        const mark = doc.createElement('mark');
        mark.className = 'mbe-hl';
        mark.textContent = text.slice(idx, idx + n.length);
        frag.appendChild(mark);
        i = idx + n.length;
      }
      t.parentNode?.replaceChild(frag, t);
    }
    return doc.body.innerHTML;
  } catch {
    return html;
  }
}
