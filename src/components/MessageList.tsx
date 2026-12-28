import { useCallback, useEffect, useRef, useState } from 'react';
import { Checkbox } from '@gravity-ui/uikit';
import { Paperclip, StarFill } from '@gravity-ui/icons';
import type { Dict } from '../i18n/ru';
import type { MsgIndexEntry } from '../types';
import type { SortSpec } from '../types/sort';
import { nextSort } from '../types/sort';
import { formatDateTimeShort, formatSizeCompact } from '../utils/format';
import { Highlight } from './Highlight';

const ROW_COMPACT = 36;
const ROW_EXTENDED = 56;
const OVERSCAN = 12;

export interface MessageListProps {
  t: Dict;
  entries: MsgIndexEntry[];
  selectedKey: number | null;
  onSelect: (e: MsgIndexEntry) => void;
  checked: Set<number>;
  onToggleCheck: (key: number, on: boolean) => void;
  onToggleCheckAll: (on: boolean) => void;
  compact: boolean;
  sort: SortSpec;
  onSort: (s: SortSpec) => void;
  /** Запрос для подсветки совпадений в списке. */
  highlight?: string | null;
}



export { matchesQuery } from '../search/indexQuery';

export function sortEntries(entries: MsgIndexEntry[], sortKey: string, dir: 1 | -1): MsgIndexEntry[] {
  const arr = entries.slice();
  arr.sort((a, b) => {
    let r = 0;
    if (sortKey === 'date') {
      const av = a.dateMs ?? Number.NEGATIVE_INFINITY;
      const bv = b.dateMs ?? Number.NEGATIVE_INFINITY;
      r = av === bv ? 0 : av < bv ? -1 : 1;
      if (av === bv) r = (a.start < b.start ? -1 : 1);
    } else if (sortKey === 'size') {
      r = a.size === b.size ? 0 : a.size < b.size ? -1 : 1;
    } else if (sortKey === 'from') {
      r = (a.from ?? '').localeCompare(b.from ?? '', 'ru');
      if (r === 0) r = a.start - b.start;
    } else if (sortKey === 'subject') {
      r = (a.subject ?? '').localeCompare(b.subject ?? '', 'ru');
      if (r === 0) r = a.start - b.start;
    }
    return r * dir;
  });
  return arr;
}

interface VirtualState { start: number; end: number; scrollTop: number; }

export function MessageList(props: MessageListProps) {
  const { t, entries, compact } = props;
  const rowHeight = compact ? ROW_COMPACT : ROW_EXTENDED;
  const containerRef = useRef<HTMLDivElement>(null);
  const [v, setV] = useState<VirtualState>({ start: 0, end: 60, scrollTop: 0 });
  const allChecked = entries.length > 0 && entries.every((e) => props.checked.has(e.start));

  const recompute = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const scrollTop = el.scrollTop;
    const h = el.clientHeight;
    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
    const end = Math.min(entries.length, Math.ceil((scrollTop + h) / rowHeight) + OVERSCAN);
    setV({ start, end, scrollTop });
  }, [rowHeight, entries.length]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    recompute();
    const onResize = () => {
      recompute();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [recompute]);

  const totalHeight = entries.length * rowHeight;
  const padTop = v.start * rowHeight;

  return (
    <div className="mbe-list-pane">
      <div className={'mbe-list-head ' + (compact ? 'mbe-row-compact' : 'mbe-row-extended')}>
        <div className="mbe-col-check">
          <Checkbox
            checked={allChecked}
            onUpdate={(on) => props.onToggleCheckAll(on)}
            disabled={entries.length === 0}
          />
        </div>
        {([['from', 'mbe-col-from'], ['subject', 'mbe-col-subject'], ['date', 'mbe-col-date'], ['size', 'mbe-col-size']] as const).map(([key, cls]) => (
          <div
            key={key}
            className={cls + ' mbe-col-sortable' + (props.sort.key === key ? ' mbe-col-sorted' : '')}
            onClick={() => props.onSort(nextSort(props.sort, key))}
            role="button"
            tabIndex={0}
            onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') props.onSort(nextSort(props.sort, key)); }}
          >
            {t.list[key as 'from' | 'subject' | 'date' | 'size']}
            {props.sort.key === key && (
              <span className="mbe-sort-arrow" aria-hidden>{props.sort.dir === 1 ? '▲' : '▼'}</span>
            )}
          </div>
        ))}
        <div className="mbe-col-attach" />
      </div>
      <div className="mbe-list-scroll" ref={containerRef} onScroll={recompute}>
        <div style={{ height: totalHeight, paddingTop: padTop, boxSizing: 'border-box' }}>
          {entries.slice(v.start, v.end).map((e) => (
            <ListRow
              key={e.start}
              e={e}
              t={t}
              highlight={props.highlight ?? ''}
              compact={compact}
              selected={props.selectedKey === e.start}
              checked={props.checked.has(e.start)}
              onSelect={() => props.onSelect(e)}
              onToggleCheck={(on) => props.onToggleCheck(e.start, on)}
            />
          ))}
        </div>
        {entries.length === 0 && <div className="mbe-list-empty">{t.list.empty}</div>}
      </div>
    </div>
  );
}

function ListRow(props: {
  e: MsgIndexEntry;
  t: Dict;
  highlight: string;
  compact: boolean;
  selected: boolean;
  checked: boolean;
  onSelect: () => void;
  onToggleCheck: (on: boolean) => void;
}) {
  const { e, t, compact } = props;
  const cls = 'mbe-row ' + (compact ? 'mbe-row-compact' : 'mbe-row-extended') + (props.selected ? ' mbe-row-selected' : '') + (e.read === false ? ' mbe-row-unread' : '');
  return (
    <div className={cls} onClick={props.onSelect}>
      <div className="mbe-col-check" onClick={(ev) => ev.stopPropagation()}>
        <Checkbox checked={props.checked} onUpdate={props.onToggleCheck} />
      </div>
      <div className="mbe-col-from" title={e.from ?? t.list.noFrom}><Highlight text={e.from ?? t.list.noFrom} needle={props.highlight} /></div>
      <div className="mbe-col-subject" title={e.subject ?? t.list.noSubject}><Highlight text={e.subject ?? t.list.noSubject} needle={props.highlight} /></div>
      <div className="mbe-col-date">{formatDateTimeShort(e.dateMs, e.rawDate)}</div>
      <div className="mbe-col-size">{formatSizeCompact(e.size)}</div>
      <div className="mbe-col-attach">
        {e.flagged === true && <StarFill width={14} height={14} className="mbe-icon-flag" />}
        {e.hasAttachments && <Paperclip width={14} height={14} className="mbe-icon-attach" />}
      </div>
    </div>
  );
}
