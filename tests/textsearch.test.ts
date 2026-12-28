import { describe, expect, it } from 'vitest';
import { htmlToSearchText, searchInMessage } from '../src/search/textSearch';
import { matchesQuery } from '../src/search/indexQuery';
import { splitHighlight } from '../src/search/highlight';
import type { ParsedMessage } from '../src/types';

function msg(patch: Partial<ParsedMessage> = {}): ParsedMessage {
  return {
    subject: 'Тема',
    text: '',
    headers: [],
    attachments: [],
    parseWarnings: [],
    ...patch,
  };
}

describe('Полнотекстовый поиск', () => {
  it('ищет в тексте без учёта регистра', () => {
    expect(searchInMessage(msg({ text: 'Привет, МИР' }), 'мир', 'body')).toBe(true);
    expect(searchInMessage(msg({ text: 'Привет' }), 'мир', 'body')).toBe(false);
  });

  it('ищет в HTML-тексте: теги вырезаются, сущности раскрываются', () => {
    const m = msg({ html: '<p>Договор &amp; счёт</p><p>Итог: 100&#8381;</p>' });
    expect(searchInMessage(m, 'договор & счёт', 'body')).toBe(true);
    expect(searchInMessage(m, '100₽', 'body')).toBe(true);
    expect(searchInMessage(m, '<p>', 'body')).toBe(false);
  });

  it('ищет по именам вложений (fixFilename применяется)', () => {
    const mojibake = Buffer.from('отчёт', 'utf8').toString('latin1') + '.png';
    const m = msg({ attachments: [{ filename: mojibake, mimeType: 'image/png', disposition: 'attachment', size: 10, index: 0 }] });
    expect(searchInMessage(m, 'отч', 'attachments')).toBe(true);
    expect(searchInMessage(m, 'отч', 'body')).toBe(false);
  });

  it('пустой запрос не совпадает ни с чем', () => {
    expect(searchInMessage(msg({ text: 'данные' }), '', 'body')).toBe(false);
  });

  it('htmlToSearchText вырезает script/style', () => {
    expect(htmlToSearchText('<style>.x{}</style><b>текст</b>')).toContain('текст');
    expect(htmlToSearchText('<style>.x{}</style><b>текст</b>')).not.toContain('.x');
  });
});

describe('Подсветка', () => {
  it('splitHighlight выделяет совпадения без учёта регистра', () => {
    const parts = splitHighlight('Отчёт и отчётность', 'ОТЧЁТ');
    expect(parts.some((p) => p.match && p.text === 'Отчёт')).toBe(true);
    expect(parts.some((p) => p.match && p.text === 'отчёт')).toBe(true);
  });
  it('splitHighlight без запроса возвращает текст целиком', () => {
    expect(splitHighlight('abc', '')).toEqual([{ text: 'abc', match: false }]);
  });
});

const NBSP = '\u00A0';
const SOFT = '\u00AD';
const ZWSP = '\u200B';

describe('Нормализация «невидимых» символов', () => {
  it('nbsp в теле находит запрос с обычным пробелом', () => {
    expect(searchInMessage(msg({ text: `итоговая${NBSP}сумма` }), 'итоговая сумма', 'body')).toBe(true);
  });
  it('перевод строки внутри запроса не мешает поиску через строку', () => {
    expect(searchInMessage(msg({ text: 'первая строка\nвторая часть' }), 'строка вторая', 'body')).toBe(true);
  });
  it('мягкий перенос и zero-width игнорируются в тексте', () => {
    expect(searchInMessage(msg({ text: `до${SOFT}кумент${ZWSP}ы` }), 'документы', 'body')).toBe(true);
  });
  it('запрос с неровными пробелами нормализуется', () => {
    expect(searchInMessage(msg({ text: 'квартальный отчёт' }), `квартальный${NBSP}отчёт`, 'body')).toBe(true);
  });
  it('имя вложения с nbsp находит обычный пробел', () => {
    expect(searchInMessage(msg({ attachments: [{ filename: `оплаченный${NBSP}счёт.pdf`, mimeType: 'application/pdf', content: '' } as never] }), 'оплаченный счёт', 'attachments')).toBe(true);
  });
});

describe('matchesQuery с нормализацией', () => {
  it('тема с неразрывным пробелом находит запрос с обычным пробелом', () => {
    expect(matchesQuery({ subject: `план${NBSP}работ` } as never, 'план работ', 'subject')).toBe(true);
  });
  it('запрос с переводом строки находит одну фразу', () => {
    expect(matchesQuery({ subject: 'финальный отчёт' } as never, 'финальный\nотчёт', 'subject')).toBe(true);
  });
});

describe('Вторая ступень: запрос без пробелов', () => {
  it('склеенный запрос (переносы вырезаны браузером) находит фразу с пробелом', () => {
    expect(searchInMessage(msg({ text: 'На встрече обсудим доклад по проекту.' }), 'обсудимдоклад', 'body')).toBe(true);
  });
  it('точное совпадение имеет приоритет: склеенный запрос не поднимает чужие письма', () => {
    expect(searchInMessage(msg({ text: 'разные слова' }), 'разныеслова', 'body')).toBe(true);
    expect(searchInMessage(msg({ text: 'разные всякие слова' }), 'разныеслова', 'body')).toBe(false);
  });
  it('matchesQuery: склеенный запрос находит тему с пробелом', () => {
    expect(matchesQuery({ subject: 'финальный отчёт' } as never, 'финальныйотчёт', 'subject')).toBe(true);
  });
});
