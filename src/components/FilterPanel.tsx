import { Button, Select, TextInput } from '@gravity-ui/uikit';
import type { Dict } from '../i18n/ru';
import type { SearchFilters, TriState } from '../types/filters';

export interface FilterPanelProps {
  t: Dict;
  value: SearchFilters;
  onChange: (f: SearchFilters) => void;
  onReset: () => void;
}

export function FilterPanel(props: FilterPanelProps) {
  const { t, value } = props;
  const set = (patch: Partial<SearchFilters>) => props.onChange({ ...value, ...patch });
  const text = (key: keyof SearchFilters, label: string, placeholder = '') => (
    <label className="mbe-filter-field">
      <span>{label}</span>
      <TextInput
        size="m"
        view="clear"
        value={String(value[key] ?? '')}
        onUpdate={(v) => set({ [key]: v } as Partial<SearchFilters>)}
        placeholder={placeholder}
      />
    </label>
  );
  const date = (key: 'dateFrom' | 'dateTo', label: string) => (
    <label className="mbe-filter-field">
      <span>{label}</span>
      <input
        type="date"
        className="mbe-filter-date"
        value={value[key]}
        onChange={(e) => set({ [key]: e.target.value } as Partial<SearchFilters>)}
      />
    </label>
  );
  const tri = (key: 'hasAttachments' | 'read' | 'flagged', label: string, options: [TriState, string][]) => (
    <label className="mbe-filter-field">
      <span>{label}</span>
      <Select size="m" width={140} value={[value[key]]} onUpdate={(v: string[]) => set({ [key]: (v[0] as TriState) ?? 'any' } as Partial<SearchFilters>)}>
        {options.map(([val, label2]) => <Select.Option key={val} value={val}>{label2}</Select.Option>)}
      </Select>
    </label>
  );
  return (
    <div className="mbe-filters">
      {date('dateFrom', t.filters.dateFrom)}
      {date('dateTo', t.filters.dateTo)}
      {text('from', t.filters.from)}
      {text('to', t.filters.to)}
      {text('subject', t.filters.subject)}
      {tri('hasAttachments', t.filters.attach, [['any', t.filters.attachAny], ['yes', t.filters.attachWith], ['no', t.filters.attachWithout]])}
      {text('attachmentType', t.filters.attachType, 'image/')}
      {text('sizeMin', t.filters.sizeMin, '0')}
      {text('sizeMax', t.filters.sizeMax, '10')}
      {tri('read', t.filters.read, [['any', t.filters.readAny], ['yes', t.filters.readYes], ['no', t.filters.readNo]])}
      {tri('flagged', t.filters.flagged, [['any', t.filters.flagAny], ['yes', t.filters.flagYes], ['no', t.filters.flagNo]])}
      {text('folder', t.filters.folder)}
      <Button size="m" view="flat" onClick={props.onReset} className="mbe-filter-reset">{t.filters.reset}</Button>
    </div>
  );
}
