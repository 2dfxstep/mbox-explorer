/**
 * Расшифровка закодированных слов заголовков (RFC 2047) и продолжений строк
 * (RFC 2231 — параметры, обрабатываются postal-mime при полном разборе).
 * Поддерживаются кодировки, доступные TextDecoder браузера (utf-8, windows-1251,
 * koi8-r и другие); неизвестная кодировка возвращается как есть, чтобы не
 * подменять данные искажённым текстом.
 */
const decoderCache = new Map<string, TextDecoder | null>();

function getDecoder(charset: string): TextDecoder | null {
  const key = charset.toLowerCase();
  if (!decoderCache.has(key)) {
    let d: TextDecoder | null = null;
    try {
      d = new TextDecoder(key);
    } catch {
      d = null;
    }
    decoderCache.set(key, d);
  }
  return decoderCache.get(key) ?? null;
}

function decodeBytes(bytes: number[], charset: string): string | null {
  const decoder = getDecoder(charset);
  if (!decoder) return null;
  return decoder.decode(new Uint8Array(bytes));
}

/** Декодирует один RFC 2047 токен. Возвращает null, если токен разобрать нельзя. */
function decodeToken(charsetRaw: string, enc: string, data: string): string | null {
  const charset = charsetRaw.trim();
  let bytes: number[];
  if (enc.toLowerCase() === 'b') {
    try {
      const bin = atob(data);
      bytes = new Array<number>(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } catch {
      return null;
    }
  } else {
    bytes = [];
    const normalized = data.replace(/_/g, ' ');
    for (let i = 0; i < normalized.length; i++) {
      if (normalized[i] === '=' && /^[0-9a-fA-F]{2}$/.test(normalized.slice(i + 1, i + 3))) {
        bytes.push(parseInt(normalized.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        bytes.push(normalized.charCodeAt(i));
      }
    }
  }
  // Убираем языковой суффикс вида utf-8*ru из RFC 2231
  const charsetClean = charset.split('*')[0];
  const text = decodeBytes(bytes, charsetClean || 'utf-8');
  return text;
}

export function decodeHeaderWords(value: string): string {
  if (value.indexOf('=?') === -1) return value;
  const re = /=\?([^?\s]+)\?([bBqQ])\?([^?]*)\?=/g;
  let out = '';
  let lastEnd = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value)) !== null) {
    // Схлопываем пробелы только между двумя соседними закодированными словами
    const between = value.slice(lastEnd, m.index);
    if (out !== '' && between.trim() === '') {
      // смежные слова — склеиваем без пробела
    } else {
      out += between;
    }
    const decoded = decodeToken(m[1] ?? '', m[2] ?? '', m[3] ?? '');
    out += decoded ?? m[0];
    lastEnd = m.index + m[0].length;
  }
  out += value.slice(lastEnd);
  return out;
}
