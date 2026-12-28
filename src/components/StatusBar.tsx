import { Button, Label } from '@gravity-ui/uikit';
import type { Dict } from '../i18n/ru';
import { formatBytes } from '../utils/format';

export interface StatusBarProps {
  t: Dict;
  totalCount: number;
  resultCount: number;
  selectedCount: number;
  indexing: boolean;
  progress: { messages: number; bytes: number; totalBytes: number } | null;
  indexingState: 'none' | 'running' | 'done' | 'cancelled';
  warningCount: number;
  searchProgress: { done: number; total: number } | null;
  searchRunning: boolean;
  onCancelSearch: () => void;
  exportProgress: { done: number; total: number } | null;
  exportRunning: boolean;
  onCancelExport: () => void;
}

export function StatusBar(props: StatusBarProps) {
  const { t } = props;
  let indexLabel: string = t.status.done;
  if (props.indexingState === 'running' && props.progress) {
    indexLabel = t.status.indexing
      .replace('{msg}', String(props.progress.messages))
      .replace('{bytes}', formatBytes(props.progress.bytes));
  } else if (props.indexingState === 'cancelled') {
    indexLabel = t.status.cancelled;
  } else if (props.indexingState === 'none') {
    indexLabel = '';
  }
  return (
    <footer className="mbe-status">
      <span>{t.status.messages.replace('{n}', String(props.totalCount))}</span>
      <span>{t.status.results.replace('{n}', String(props.resultCount))}</span>
      <span>{t.status.selected.replace('{n}', String(props.selectedCount))}</span>
      {indexLabel && <span>{indexLabel}</span>}
      {props.searchProgress && props.searchRunning && (
        <span className="mbe-status-search">
          {t.status.searchProgress.replace('{done}', String(props.searchProgress.done)).replace('{total}', String(props.searchProgress.total))}
          <Button size="xs" view="flat" onClick={props.onCancelSearch}>{t.status.cancelSearch}</Button>
        </span>
      )}
      {props.exportProgress && props.exportRunning && (
        <span className="mbe-status-search">
          {t.export.progress.replace('{done}', String(props.exportProgress.done)).replace('{total}', String(props.exportProgress.total))}
          <Button size="xs" view="flat" onClick={props.onCancelExport}>{t.status.cancelSearch}</Button>
        </span>
      )}
      {props.warningCount > 0 && <Label size="s" theme="warning">{t.status.warnings.replace('{n}', String(props.warningCount))}</Label>}
      <span className="mbe-status-local">{t.status.local}</span>
    </footer>
  );
}
