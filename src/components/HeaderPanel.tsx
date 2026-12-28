import { Button, Label, Popover, Progress, Switch } from '@gravity-ui/uikit';
import { Moon, Sun, Gear, CircleInfo, Magnifier, FolderOpen } from '@gravity-ui/icons';
import type { Dict } from '../i18n/ru';
import { formatBytes } from '../utils/format';

export interface HeaderPanelProps {
  t: Dict;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  fileName: string | null;
  fileSize: number | null;
  indexing: boolean;
  progress: { messages: number; bytes: number; totalBytes: number } | null;
  onCancelIndex: () => void;
  theme: 'light' | 'dark';
  onThemeChange: (t: 'light' | 'dark') => void;
  compact: boolean;
  onCompactChange: (v: boolean) => void;
  onAbout: () => void;
  warningCount: number;
  onShowWarnings: () => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  hasActiveSearch: boolean;
}

export function HeaderPanel(props: HeaderPanelProps) {
  const { t } = props;
  const percent = props.progress && props.progress.totalBytes > 0
    ? Math.min(100, Math.round((props.progress.bytes / props.progress.totalBytes) * 100))
    : 0;

  return (
    <header className="mbe-header">
      <div className="mbe-header-brand">
        <span className="mbe-logo" aria-hidden>✉</span>
        <span className="mbe-title">{t.app.name}</span>
      </div>
      <Button view="action" size="m" onClick={props.onOpenFile}>{t.header.open}</Button>
      <Button view="flat" size="m" onClick={props.onOpenFolder} title={t.header.openFolder}>
        <FolderOpen width={16} height={16} />
      </Button>
      <div className="mbe-header-file">
        {props.fileName && (
          <>
            <Label size="s" theme="info">{props.fileName}</Label>
            <Label size="s">{formatBytes(props.fileSize ?? 0)}</Label>
          </>
        )}
      </div>
      {props.indexing && props.progress && (
        <div className="mbe-header-progress">
          <Progress value={percent} size="xs" />
          <span className="mbe-progress-text">
            {t.header.indexing} {props.progress.messages} · {percent}%
          </span>
          <Button size="xs" view="flat-danger" onClick={props.onCancelIndex}>{t.header.cancel}</Button>
        </div>
      )}
      <div className="mbe-header-right">
        {props.warningCount > 0 && (
          <Button size="s" view="outlined-warning" onClick={props.onShowWarnings}>
            {t.header.warnings}: {props.warningCount}
          </Button>
        )}
        <Button
          size="s"
          view="flat"
          onClick={props.onToggleSearch}
          title={props.searchOpen ? t.header.hideSearch : t.header.showSearch}
        >
          <Magnifier width={16} height={16} />
        </Button>
        <Popover content={<div className="mbe-popover-body">
          <div className="mbe-settings-row">
            <Sun width={16} height={16} />
            <span>{t.header.themeLight}</span>
            <Switch checked={props.theme === 'dark'} onUpdate={() => props.onThemeChange(props.theme === 'dark' ? 'light' : 'dark')} />
            <Moon width={16} height={16} />
          </div>
          <div className="mbe-settings-row">
            <span>{t.header.listCompact}</span>
            <Switch checked={props.compact} onUpdate={props.onCompactChange} />
            <span>{t.header.listExtended}</span>
          </div>
        </div>}>
          <Button size="s" view="flat"><Gear width={16} height={16} /></Button>
        </Popover>
        <Button size="s" view="flat" onClick={props.onAbout}><CircleInfo width={16} height={16} /></Button>
      </div>
    </header>
  );
}
