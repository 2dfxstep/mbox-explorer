/**
 * Панель массовой выгрузки: выбранные письма или текущий результат поиска.
 * ZIP с отдельными EML и MBOX собираются фоновым воркером, CSV — мгновенно из индекса.
 */
import { Button, Modal, Progress, Text } from '@gravity-ui/uikit';
import { FileZipper, FileArrowDown, FileText } from '@gravity-ui/icons';
import type { Dict } from '../i18n/ru';
import { formatBytes } from '../utils/format';
import { MAX_EXPORT_BYTES } from '../export/mass';

export type ExportFormat = 'zip' | 'mbox' | 'csv';

export interface ExportModalProps {
  t: Dict;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  count: number;
  totalBytes: number;
  sourceLabel: string;
  running: boolean;
  progress: { done: number; total: number } | null;
  error: string | null;
  finished: boolean;
  onFinish: (format: ExportFormat) => void;
  onCancel: () => void;
  onClose: () => void;
}

export function ExportModal(props: ExportModalProps) {
  const { t } = props;
  const tooLarge = props.totalBytes > MAX_EXPORT_BYTES;
  return (
    <Modal open={props.open} onOpenChange={() => (props.running ? undefined : props.onClose())}>
      <div className="mbe-export">
        <Text variant="subheader-1">{t.export.title}</Text>
        <Text variant="body-2" className="mbe-export-target">
          {props.sourceLabel} — {formatBytes(props.totalBytes)}
        </Text>
        {!props.running && !props.error && !props.finished && (
          <>
            <div className="mbe-export-btn">
              <Button size="l" view="action" disabled={props.count === 0 || tooLarge} onClick={() => props.onFinish('zip')}>
                <FileZipper width={16} height={16} />
                {t.export.zip}
              </Button>
              <Text variant="caption-2">{t.export.zipHint}</Text>
            </div>
            <div className="mbe-export-btn">
              <Button size="l" view="flat" disabled={props.count === 0 || tooLarge} onClick={() => props.onFinish('mbox')}>
                <FileArrowDown width={16} height={16} />
                {t.export.mbox}
              </Button>
              <Text variant="caption-2">{t.export.mboxHint}</Text>
            </div>
            <div className="mbe-export-btn">
              <Button size="l" view="flat" disabled={props.count === 0} onClick={() => props.onFinish('csv')}>
                <FileText width={16} height={16} />
                {t.export.csv}
              </Button>
              <Text variant="caption-2">{t.export.csvHint}</Text>
            </div>
            {tooLarge && (
              <Text variant="body-1" className="mbe-export-warn">
                {t.export.tooLarge.replace('{limit}', '1 ГБ')}
              </Text>
            )}
            {props.count === 0 && (
              <Text variant="body-1" className="mbe-export-warn">{t.export.nothing}</Text>
            )}
          </>
        )}
        {props.running && props.progress && (
          <div className="mbe-export-progress">
            <Progress value={props.progress.total ? Math.round((props.progress.done / props.progress.total) * 100) : 0} size="s" />
            <Text variant="body-1">
              {t.export.progress.replace('{done}', String(props.progress.done)).replace('{total}', String(props.progress.total))}
            </Text>
            <Button size="m" view="flat" onClick={props.onCancel}>{t.status.cancelSearch}</Button>
          </div>
        )}
        {props.error && (
          <Text variant="body-1" className="mbe-export-warn">{props.error}</Text>
        )}
        {props.finished && !props.error && (
          <Text variant="body-1">{t.export.finished}</Text>
        )}
        <Button size="s" view="flat" onClick={props.onClose}>{t.about.close}</Button>
      </div>
    </Modal>
  );
}
