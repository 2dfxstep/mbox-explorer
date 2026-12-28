import { describe, expect, it } from 'vitest';
import { emptyFilters, filtersActive, matchesFilters } from '../src/types/filters';
import { matchesQuery } from '../src/search/indexQuery';
import type { MsgIndexEntry } from '../src/types';

function entry(patch: Partial<MsgIndexEntry> = {}): MsgIndexEntry {
  return {
    start: 0,
    end: 100,
    size: 1024,
    envelope: 'Ivan <ivan@b> Mon Jan 2 12:00:00 2023',
    subject: 'Отчёт за квартал',
    from: 'Иван Иванов <ivan@b>',
    to: 'Мария <maria@b>',
    cc: undefined,
    messageId: '<a@x>',
    dateMs: new Date(2023, 0, 2, 12, 0, 0).getTime(),
    hasAttachments: false,
    read: true,
    flagged: null,
    ...patch,
  };
}

describe('Фильтры', () => {
  it('пустые фильтры пропускают всё и считаются неактивными', () => {
    const f = emptyFilters();
    expect(filtersActive(f)).toBe(false);
    expect(matchesFilters(entry(), f)).toBe(true);
  });

  it('диапазон дат: включительно, локальный день', () => {
    const f = { ...emptyFilters(), dateFrom: '2023-01-02', dateTo: '2023-01-02' };
    expect(matchesFilters(entry(), f)).toBe(true);
    expect(matchesFilters(entry({ dateMs: new Date(2023, 0, 3).getTime() }), f)).toBe(false);
    // Письмо без даты при активном фильтре дат не попадает.
    expect(matchesFilters(entry({ dateMs: null }), f)).toBe(false);
  });

  it('отправитель/получатель/тема — подстрока без учёта регистра', () => {
    expect(matchesFilters(entry(), { ...emptyFilters(), from: 'иван' })).toBe(true);
    expect(matchesFilters(entry(), { ...emptyFilters(), from: 'петров' })).toBe(false);
    expect(matchesFilters(entry(), { ...emptyFilters(), to: 'MARIA' })).toBe(true);
    expect(matchesFilters(entry({ cc: 'cop@b' }), { ...emptyFilters(), to: 'cop@' })).toBe(true);
    expect(matchesFilters(entry(), { ...emptyFilters(), subject: 'квартал' })).toBe(true);
  });

  it('вложения: есть/нет и тип вложения по индексу', () => {
    expect(matchesFilters(entry({ hasAttachments: true }), { ...emptyFilters(), hasAttachments: 'yes' })).toBe(true);
    expect(matchesFilters(entry(), { ...emptyFilters(), hasAttachments: 'yes' })).toBe(false);
    expect(matchesFilters(entry(), { ...emptyFilters(), hasAttachments: 'no' })).toBe(true);
    const e = entry({ hasAttachments: true, attachMimes: ['image/png', 'application/pdf'] });
    expect(matchesFilters(e, { ...emptyFilters(), attachmentType: 'PNG' })).toBe(true);
    expect(matchesFilters(e, { ...emptyFilters(), attachmentType: 'word' })).toBe(false);
    expect(matchesFilters(entry({ hasAttachments: true }), { ...emptyFilters(), attachmentType: 'pdf' })).toBe(false);
  });

  it('размер в МБ: границы', () => {
    const e = entry({ size: 3 * 1024 * 1024 });
    expect(matchesFilters(e, { ...emptyFilters(), sizeMin: '2', sizeMax: '5' })).toBe(true);
    expect(matchesFilters(e, { ...emptyFilters(), sizeMin: '3.5' })).toBe(false);
    expect(matchesFilters(e, { ...emptyFilters(), sizeMax: '2' })).toBe(false);
  });

  it('статусы: отсутствие флага не считается отрицательным значением', () => {
    expect(matchesFilters(entry({ read: true }), { ...emptyFilters(), read: 'yes' })).toBe(true);
    expect(matchesFilters(entry({ read: false }), { ...emptyFilters(), read: 'no' })).toBe(true);
    expect(matchesFilters(entry({ read: null }), { ...emptyFilters(), read: 'no' })).toBe(false);
    expect(matchesFilters(entry({ read: null }), { ...emptyFilters(), read: 'yes' })).toBe(false);
    expect(matchesFilters(entry({ read: null }), { ...emptyFilters(), read: 'any' })).toBe(true);
    expect(matchesFilters(entry({ flagged: null }), { ...emptyFilters(), flagged: 'no' })).toBe(false);
    expect(matchesFilters(entry({ flagged: true }), { ...emptyFilters(), flagged: 'yes' })).toBe(true);
  });

  it('папка X-Y360', () => {
    expect(matchesFilters(entry({ y360: { folder: 'INBOX/Отчёты' } }), { ...emptyFilters(), folder: 'отчёты' })).toBe(true);
    expect(matchesFilters(entry(), { ...emptyFilters(), folder: 'INBOX' })).toBe(false);
  });

  it('несколько фильтров одновременно (И)', () => {
    const f = { ...emptyFilters(), from: 'иван', hasAttachments: 'yes' as const, dateFrom: '2023-01-01' };
    expect(matchesFilters(entry({ hasAttachments: true }), f)).toBe(true);
    expect(matchesFilters(entry(), f)).toBe(false);
    expect(filtersActive(f)).toBe(true);
  });
});

describe('Период в тулбаре (совмещение с поиском)', () => {
  it('поиск и период применяются одновременно (И)', () => {
    const f = { ...emptyFilters(), dateFrom: '2023-01-02', dateTo: '2023-01-03' };
    const inPeriod = entry();
    const outPeriod = entry({ dateMs: new Date(2023, 0, 20, 12, 0, 0).getTime() });
    expect(matchesFilters(inPeriod, f) && matchesQuery(inPeriod, 'отчёт', 'subject')).toBe(true);
    expect(matchesFilters(outPeriod, f)).toBe(false);
    // совпадение по тексту, но вне периода — письмо отфильтровано
    expect(matchesQuery(outPeriod, 'отчёт', 'subject')).toBe(true);
    expect(matchesFilters(outPeriod, f)).toBe(false);
  });
  it('граница «по» включается целиком (конец дня)', () => {
    const f = { ...emptyFilters(), dateTo: '2023-01-02' };
    expect(matchesFilters(entry({ dateMs: new Date(2023, 0, 2, 23, 59, 59).getTime() }), f)).toBe(true);
    expect(matchesFilters(entry({ dateMs: new Date(2023, 0, 3, 0, 0, 1).getTime() }), f)).toBe(false);
  });
  it('только «с» или только «по» работают как открытый интервал', () => {
    const e = entry();
    expect(matchesFilters(e, { ...emptyFilters(), dateFrom: '2023-01-01' })).toBe(true);
    expect(matchesFilters(e, { ...emptyFilters(), dateTo: '2023-01-05' })).toBe(true);
    expect(matchesFilters(e, { ...emptyFilters(), dateFrom: '2023-02-01' })).toBe(false);
  });
});
