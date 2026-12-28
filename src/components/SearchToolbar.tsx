import { Button, Select, TextInput } from '@gravity-ui/uikit';
import { ArrowRotateLeft, Funnel, FileZipper } from '@gravity-ui/icons';
import type { Dict } from '../i18n/ru';

export type SearchScope = 'all' | 'subject' | 'from' | 'to' | 'messageId' | 'body' | 'attachments';
import type { SortSpec, SortKey } from '../types/sort';
export type { SortSpec, SortKey } from '../types/sort';

export interface SearchToolbarProps {
  t: Dict;
  query: string;
  onQuery: (v: string) => void;
  scope: SearchScope;
  onScope: (v: SearchScope) => void;
  sort: SortSpec;
  onSort: (s: SortSpec) => void;
  onReset: () => void;
  foundCount: number;
  totalCount: number;
  filtersOpen: boolean;
  onFiltersOpen: (v: boolean) => void;
  filtersActive: boolean;
  onExportOpen: () => void;
  dateFrom: string;
  dateTo: string;
  onDateFrom: (v: string) => void;
  onDateTo: (v: string) => void;
}

export function SearchToolbar(props: SearchToolbarProps) {
  const { t } = props;
  return (
    <div className="mbe-toolbar">
      <TextInput
        size="m"
        view="clear"
        type="search"
        placeholder={t.toolbar.searchPlaceholder}
        value={props.query}
        onUpdate={props.onQuery}
        className="mbe-search-input"
      />
      <Select size="m" width={140} value={[props.scope]} onUpdate={(v: string[]) => props.onScope((v[0] as SearchScope) ?? 'all')}>
        <Select.Option value="all">{t.toolbar.scopeAll}</Select.Option>
        <Select.Option value="subject">{t.toolbar.scopeSubject}</Select.Option>
        <Select.Option value="from">{t.toolbar.scopeFrom}</Select.Option>
        <Select.Option value="to">{t.toolbar.scopeTo}</Select.Option>
        <Select.Option value="messageId">{t.toolbar.scopeMessageId}</Select.Option>
        <Select.Option value="body">{t.toolbar.scopeBody}</Select.Option>
        <Select.Option value="attachments">{t.toolbar.scopeAttachments}</Select.Option>
      </Select>
      <label className="mbe-toolbar-date">
        <span>{t.toolbar.dateFrom}</span>
        <input
          type="date"
          value={props.dateFrom}
          onChange={(e) => props.onDateFrom(e.target.value)}
          title={t.filters.dateFrom}
        />
        <span>{t.toolbar.dateTo}</span>
        <input
          type="date"
          value={props.dateTo}
          onChange={(e) => props.onDateTo(e.target.value)}
          title={t.filters.dateTo}
        />
      </label>
      <Button
        size="m"
        view={props.filtersOpen ? 'action' : 'flat'}
        onClick={() => props.onFiltersOpen(!props.filtersOpen)}
        title={t.toolbar.filters}
      >
        <Funnel width={16} height={16} />
        {t.toolbar.filters}
      </Button>
      <Button size="m" view="flat" onClick={props.onExportOpen} title={t.toolbar.export}>
        <FileZipper width={16} height={16} />
        {t.toolbar.export}
      </Button>
      <Select
        size="m"
        width={200}
        value={[props.sort.key + ':' + props.sort.dir]}
        onUpdate={(v: string[]) => {
          const raw = v[0] ?? 'date:-1';
          const [key, dir] = raw.split(':');
          props.onSort({ key: (key as SortKey) || 'date', dir: dir === '1' ? 1 : -1 });
        }}
      >
        <Select.Option value="date:-1">{t.toolbar.sortDateDesc}</Select.Option>
        <Select.Option value="date:1">{t.toolbar.sortDateAsc}</Select.Option>
        <Select.Option value="from:1">{t.toolbar.sortFrom}</Select.Option>
        <Select.Option value="subject:1">{t.toolbar.sortSubject}</Select.Option>
        <Select.Option value="size:-1">{t.toolbar.sortSizeDesc}</Select.Option>
        <Select.Option value="size:1">{t.toolbar.sortSizeAsc}</Select.Option>
      </Select>
      <Button size="m" view="flat" onClick={props.onReset}>
        <ArrowRotateLeft width={16} height={16} />
        {t.toolbar.reset}
      </Button>
      <span className="mbe-found-count">
        {t.toolbar.found.replace('{n}', String(props.foundCount)).replace('{total}', String(props.totalCount))}
      </span>
    </div>
  );
}
