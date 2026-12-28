// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { decodeHeaderWords } from '../src/mbox/rfc2047';
import { tryParseDate } from '../src/mbox/date';

describe('RFC 2047', () => {
  it('B-кодировка UTF-8', () => {
    // "Привет мир"
    expect(decodeHeaderWords('=?UTF-8?B?0J/RgNC40LLQtdGCINC80LjRgA==?=')).toBe('Привет мир');
  });

  it('Q-кодировка UTF-8', () => {
    expect(decodeHeaderWords('=?UTF-8?Q?=D0=9F=D1=80=D0=B8=D0=B2=D0=B5=D1=82_=D0=BC=D0=B8=D1=80?=')).toBe('Привет мир');
  });

  it('B-кодировка windows-1251', () => {
    const bytes = new TextEncoder().encode(''); // заглушка
    void bytes;
    // "Письмо" в windows-1251: 0xCF 0xE8 0xF1 0xFC 0xEC 0xEE
    const cp1251 = [0xCF, 0xE8, 0xF1, 0xFC, 0xEC, 0xEE];
    const bin = String.fromCharCode(...cp1251);
    expect(decodeHeaderWords('=?windows-1251?B?' + btoa(bin) + '?=')).toBe('Письмо');
  });

  it('B-кодировка koi8-r', () => {
    // "Письмо" в KOI8-R: 0xD0 0xC9 0xD3 0xD8 0xCD 0xCF
    const koi8 = [0xF0, 0xC9, 0xD3, 0xD8, 0xCD, 0xCF];
    const bin = String.fromCharCode(...koi8);
    expect(decodeHeaderWords('=?koi8-r?B?' + btoa(bin) + '?=')).toBe('Письмо');
  });

  it('несколько токенов подряд и обычный текст', () => {
    expect(decodeHeaderWords('Рав ' + '=?UTF-8?B?' + btoa(String.fromCharCode(...Buffer.from('ип'))) + '?= бок')).toBe('Рав ип бок');
  });

  it('неизвестная кодировка возвращается как есть', () => {
    const raw = '=?x-nosuch-charset?B?QUJD?=';
    expect(decodeHeaderWords(raw)).toBe(raw);
  });

  it('повреждённый токен не роняет разбор', () => {
    expect(decodeHeaderWords('=?UTF-8?B?not-base64===?=')).toContain('not-base64');
  });
});

describe('разбор дат', () => {
  it('стандартная дата RFC 5322', () => {
    expect(tryParseDate('Mon, 02 Jan 2023 15:04:05 +0300')).toBe(Date.parse('2023-01-02T15:04:05+03:00'));
  });

  it('дата без дня недели', () => {
    expect(tryParseDate('2 Jan 2023 15:04:05 +0300')).toBe(Date.parse('2023-01-02T15:04:05+03:00'));
  });

  it('дата с комментарием в скобках', () => {
    expect(tryParseDate('Mon, 02 Jan 2023 15:04:05 +0300 (MSK)')).toBe(Date.parse('2023-01-02T15:04:05+03:00'));
  });

  it('ctime из Thunderbird-конверта', () => {
    const ms = tryParseDate('Mon Jan 02 15:04:05 2023');
    expect(ms).not.toBeNull();
    const d = new Date(ms as number);
    expect(d.getFullYear()).toBe(2023);
    expect(d.getMonth()).toBe(0);
    expect(d.getDate()).toBe(2);
  });

  it('некорректная дата возвращает null', () => {
    expect(tryParseDate('совсем не дата')).toBeNull();
    expect(tryParseDate('')).toBeNull();
  });
});
