import { useEffect, useMemo, useState } from 'react';
import { Button, Loader } from '@gravity-ui/uikit';
import { FileArrowDown, Paperclip } from '@gravity-ui/icons';
import type { Dict } from '../i18n/ru';
import type { MsgIndexEntry, ParsedMessage, ParsedAttachment } from '../types';
import PostalMime from 'postal-mime';
import type { Email, Attachment } from 'postal-mime';
import { sanitizeEmailHtml } from '../security/sanitize';
import { mboxrdUnescape, triggerDownload } from '../export/eml';
import { buildAttachmentsZip } from '../export/zip';
import { attachmentBytes, bytesToDataUrl } from '../utils/dataurl';
import { formatDateTimeFull, formatBytes } from '../utils/format';
import { highlightHtmlFragment } from '../search/highlight';
import { Highlight } from './Highlight';

const CID_IMAGE_LIMIT = 3 * 1024 * 1024;
const ZIP_TOTAL_LIMIT = 128 * 1024 * 1024;
const CID_TOTAL_LIMIT = 8 * 1024 * 1024;
const PREVIEW_LIMIT = 5 * 1024 * 1024;
const TEXT_PREVIEW_LIMIT = 64 * 1024;

export interface MessageViewProps {
  t: Dict;
  entry: MsgIndexEntry | null;
  parsed: ParsedMessage | null;
  email: Email | null;
  raw: Uint8Array | null;
  parsing: boolean;
  parseError: string | null;
  allowRemote: boolean;
  dark: boolean;
  /** Запрос для подсветки совпадений в письме. */
  highlight?: string | null;
  onAllowRemoteChange: (v: boolean) => void;
  onDownloadEml: () => void;
  onCopyHeaders: (text: string) => void;
  onCopyText: (text: string) => void;
}

type TabId = 'mail' | 'text' | 'mime';

export function MessageView(props: MessageViewProps) {
  const { t, entry, parsed, email, raw } = props;
  const [tab, setTab] = useState<TabId>('mail');
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);

  const view = useMemo(() => {
    if (!parsed?.html) return null;
    const cidMap = new Map<string, string>();
    let totalCid = 0;
    for (const a of email?.attachments ?? []) {
      if (!a.contentId || totalCid > CID_TOTAL_LIMIT) continue;
      if (!/^image\//i.test(a.mimeType)) continue;
      const bytes = attachmentBytes(a.content, a.encoding);
      if (!bytes || bytes.byteLength > CID_IMAGE_LIMIT) continue;
      try {
        cidMap.set(a.contentId.replace(/^<|>$/g, ''), bytesToDataUrl(bytes, a.mimeType));
        totalCid += bytes.byteLength;
      } catch {
        /* пропускаем изображение */
      }
    }
    const s = sanitizeEmailHtml(parsed.html, { allowRemote: props.allowRemote, cidMap });
    return { html: s.html, blocked: s.blockedRemote };
  }, [parsed, email, props.allowRemote]);

  // Подсветка совпадений запроса в HTML (текстовые узлы), после санитизации.
  const highlightedView = useMemo(() => {
    const needle = props.highlight ?? '';
    if (!view) return null;
    return { ...view, html: needle ? highlightHtmlFragment(view.html, needle) : view.html };
  }, [view, props.highlight]);

  // Состояние вложений привязано к письму: при смене письма панель сворачивается,
  // иначе превью «переезжает» на следующее письмо.
  useEffect(() => {
    setPreviewIndex(null);
    setAttachOpen(false);
  }, [entry?.messageId]);

  // ZIP-элементы: имена уже исправлены fixFilename (parsed), содержимое из raw.
  const zipItems = useMemo(() => {
    if (!parsed || !email) return [];
    return parsed.attachments.map((a) => {
      const raw = email.attachments[a.index];
      if (!raw) return null;
      const bytes = attachmentBytes(raw.content, raw.encoding);
      return bytes ? { name: a.filename ?? 'вложение-' + (a.index + 1), bytes } : null;
    }).filter(Boolean) as { name: string; bytes: Uint8Array }[];
  }, [parsed, email]);

  if (!entry) {
    return (
      <div className="mbe-view-pane mbe-view-empty">
        <p>{t.view.selectMessage}</p>
      </div>
    );
  }

  // Внутри iframe нет переменных Gravity (отдельный документ) — цвета скроллбаров подставляем явно по теме.
  const thumb = props.dark ? 'rgba(255,255,255,.25)' : 'rgba(0,0,0,.22)';
  const thumbHover = props.dark ? 'rgba(255,255,255,.4)' : 'rgba(0,0,0,.35)';
  const doc = highlightedView
    ? '<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><style>' +
      ':::-webkit-scrollbar{width:10px;height:10px}' +
      '::-webkit-scrollbar-track{background:transparent}' +
      '::-webkit-scrollbar-thumb{background:' + thumb + ';border-radius:6px;border:2px solid transparent;background-clip:content-box}' +
      '::-webkit-scrollbar-thumb:hover{background:' + thumbHover + ';background-clip:content-box}' +
      'mark.mbe-hl{background:rgba(255,214,10,.45);color:inherit}' +
      '</style></head>' +
      '<body style="margin:8px;font-family:var(--g-text-body-font-family, sans-serif)">' +
      highlightedView.html +
      '</body></html>'
    : null;

  const headersText = parsed?.headers.map((h) => `${h.key}: ${h.value}`).join('\n') ?? '';

  return (
    <div className="mbe-view-pane">
      <div className="mbe-view-head">
        <div className="mbe-view-subject"><Highlight text={entry.subject ?? t.list.noSubject} needle={props.highlight} /></div>
        <div className="mbe-view-meta">
          <MetaRow label={t.list.from} value={entry.from} highlight={props.highlight} />
          <MetaRow label={t.view.to} value={entry.to} highlight={props.highlight} />
          <MetaRow label={t.view.cc} value={entry.cc} highlight={props.highlight} />
          <MetaRow label={t.list.date} value={formatDateTimeFull(entry.dateMs, entry.rawDate)} />
          <MetaRow label={t.list.size} value={formatBytes(entry.size)} />
          {entry.y360 && (
            <>
              <MetaRow label={t.view.vaultUid} value={entry.y360.uid} />
              <MetaRow label={t.view.vaultUidValidity} value={entry.y360.uidValidity} />
              <MetaRow label={t.view.vaultFolder} value={entry.y360.folder} />
              <MetaRow label={t.view.vaultInternaldate} value={entry.y360.internalDate} />
            </>
          )}
        </div>
        <div className="mbe-view-actions">
          <Button size="s" view="action" onClick={props.onDownloadEml}>
            <FileArrowDown width={14} height={14} />
            {t.view.downloadEml}
          </Button>
          <Button size="s" view="flat" onClick={() => props.onCopyHeaders(headersText)} disabled={!parsed}>
            {t.view.copyHeaders}
          </Button>
          <Button size="s" view="flat" onClick={() => props.onCopyText(parsed?.text ?? '')} disabled={!parsed?.text}>
            {t.view.copyText}
          </Button>
        </div>
      </div>

      <div className="mbe-tabs">
        <button className={'mbe-tab' + (tab === 'mail' ? ' mbe-tab-active' : '')} onClick={() => setTab('mail')}>{t.view.tabMail}</button>
        <button className={'mbe-tab' + (tab === 'text' ? ' mbe-tab-active' : '')} onClick={() => setTab('text')}>{t.view.tabText}</button>
        <button className={'mbe-tab' + (tab === 'mime' ? ' mbe-tab-active' : '')} onClick={() => setTab('mime')}>{t.view.tabMime}</button>
      </div>

      <div className="mbe-view-body">
        {props.parsing && <div className="mbe-center"><Loader size="m" /></div>}
        {!props.parsing && props.parseError && <div className="mbe-error-box">{t.view.parseError}: {props.parseError}</div>}

        {!props.parsing && !props.parseError && (parsed?.parseWarnings?.length ?? 0) > 0 && (
          <div className="mbe-warn-banner">
            {parsed!.parseWarnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        )}

        {!props.parsing && !props.parseError && tab === 'mail' && (
          view
            ? (
              <div className="mbe-mail-wrap">
                {view.blocked > 0 && (
                  <div className="mbe-remote-banner">
                    <span>{t.view.blockedRemote.replace('{n}', String(view.blocked))}</span>
                    <Button size="xs" view="flat" onClick={() => props.onAllowRemoteChange(!props.allowRemote)}>
                      {props.allowRemote ? t.view.hideRemote : t.view.showRemote}
                    </Button>
                  </div>
                )}
                <iframe
                  className="mbe-mail-frame"
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  srcDoc={doc ?? ''}
                  title="mail"
                />
              </div>
            )
            : parsed?.text
              ? <TextBody text={mboxrdUnescape(parsed.text)} needle={props.highlight} />
              : <div className="mbe-view-note">{t.view.noText}</div>
        )}

        {!props.parsing && !props.parseError && tab === 'text' && (
          parsed?.text
            ? <TextBody text={mboxrdUnescape(parsed.text)} needle={props.highlight} />
            : <div className="mbe-view-note">{t.view.noText}</div>
        )}

        {!props.parsing && !props.parseError && tab === 'mime' && (
          raw
            ? <pre className="mbe-pre mbe-pre-raw">{mboxrdUnescape(decodeRaw(raw))}</pre>
            : <div className="mbe-view-note">{t.view.noRaw}</div>
        )}

        {!props.parsing && !props.parseError && (
          <details className="mbe-headers">
            <summary>{t.view.headers}</summary>
            <pre className="mbe-pre mbe-pre-headers">{headersText || '—'}</pre>
          </details>
        )}
      </div>

      {parsed && email && parsed.attachments.length > 0 && (
        <div className="mbe-attachments">
          <div className="mbe-attach-title">
            <button
              type="button"
              className="mbe-attach-toggle"
              onClick={() => setAttachOpen(!attachOpen)}
              title={attachOpen ? t.view.hideAttachments : t.view.showAttachments}
            >
              <Paperclip width={14} height={14} />
              {t.view.attachments} ({parsed.attachments.length})
              <span className="mbe-attach-chevron">{attachOpen ? '▾' : '▸'}</span>
            </button>
            <ZipButton items={zipItems} t={t} />
          </div>
          {attachOpen && parsed.attachments.map((a) => {
            const raw = email.attachments[a.index];
            if (!raw) return null;
            return (
              <AttachmentRow
                key={a.index}
                a={a}
                raw={raw}
                t={t}
                previewOpen={previewIndex === a.index}
                onTogglePreview={() => setPreviewIndex(previewIndex === a.index ? null : a.index)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function decodeRaw(raw: Uint8Array): string {
  try {
    return new TextDecoder('utf-8').decode(raw);
  } catch {
    return '';
  }
}

function AttachmentRow(props: { a: ParsedAttachment; raw: Attachment; t: Dict; previewOpen: boolean; onTogglePreview: () => void }) {
  const { a, raw, t } = props;
  const name = a.filename ?? 'вложение';
  const size = formatBytes(a.size);
  const isEmbedded = Boolean(a.isEmbeddedEmail);
  const isImage = /^image\/(png|jpeg|jpg|gif|webp)$/i.test(a.mimeType);
  const isText = /^text\//i.test(a.mimeType) || /json|xml|csv/i.test(a.mimeType);

  function download() {
    const bytes = attachmentBytes(raw.content, raw.encoding);
    if (!bytes) return;
    triggerDownload(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: a.mimeType || 'application/octet-stream' }), name);
  }

  return (
    <div className="mbe-attach-row">
      <Paperclip width={14} height={14} />
      <span className="mbe-attach-name" title={a.filename ?? undefined}>{a.filename ?? '—'}</span>
      <span className="mbe-attach-mime">{a.mimeType}</span>
      <span className="mbe-attach-size">{size}</span>
      {isEmbedded && (
        <Button size="xs" view="flat" onClick={props.onTogglePreview}>{t.view.showEmbedded}</Button>
      )}
      {(isImage || isText) && !isEmbedded && (
        <Button size="xs" view="flat" onClick={props.onTogglePreview}>{t.view.previewImage}</Button>
      )}
      <Button size="xs" view="outlined" onClick={download}>{t.view.download}</Button>
      {props.previewOpen && isEmbedded && <EmbeddedEmailPane bytes={attachmentBytes(raw.content, raw.encoding)} t={t} />}
      {props.previewOpen && !isEmbedded && <PreviewPane raw={raw} filename={a.filename} isImage={isImage} isText={isText} />}
    </div>
  );
}

function PreviewPane(props: { raw: Attachment; filename: string | null; isImage: boolean; isText: boolean }) {
  const bytes = attachmentBytes(props.raw.content, props.raw.encoding);
  if (!bytes || bytes.byteLength > PREVIEW_LIMIT) {
    return <div className="mbe-attach-preview">Превью недоступно (файл слишком большой)</div>;
  }
  if (props.isImage) {
    return (
      <div className="mbe-attach-preview">
        <img src={bytesToDataUrl(bytes, props.raw.mimeType)} alt={props.filename ?? ''} />
      </div>
    );
  }
  if (props.isText) {
    let text = '';
    try {
      text = new TextDecoder('utf-8').decode(bytes.subarray(0, TEXT_PREVIEW_LIMIT));
    } catch {
      text = 'Не удалось декодировать текст вложения';
    }
    return <pre className="mbe-attach-preview mbe-pre">{text}</pre>;
  }
  return null;
}

function MetaRow(props: { label: string; value: string | undefined; highlight?: string | null }) {
  if (!props.value) return null;
  return (
    <div className="mbe-meta-row">
      <span className="mbe-meta-label">{props.label}:</span>
      <span className="mbe-meta-value"><Highlight text={props.value} needle={props.highlight} /></span>
    </div>
  );
}

/** Раскрывающийся разбор вложенного письма message/rfc822 (ленивый, в главном потоке). */
function EmbeddedEmailPane(props: { bytes: Uint8Array | null | undefined; t: Dict }) {
  const [state, setState] = useState<{ loading: boolean; error: boolean; text: string | null } | null>(null);

  useEffect(() => {
    if (!props.bytes || state !== null) return;
    setState({ loading: true, error: false, text: null });
    PostalMime.parse(props.bytes)
      .then((inner) => {
        const lines: string[] = [];
        if (inner.subject) lines.push('Тема: ' + inner.subject);
        if (inner.from) lines.push('От: ' + [inner.from.name, inner.from.address].filter(Boolean).join(' '));
        if (inner.date) lines.push('Дата: ' + inner.date);
        const to = (inner.to ?? []) as { name?: string; address?: string }[];
        if (to.length > 0) lines.push('Кому: ' + to.map((x) => [x.name, x.address].filter(Boolean).join(' ')).join(', '));
        const body = (inner.text ?? '').trim() || '(текстовой части нет)';
        setState({
          loading: false,
          error: false,
          text: lines.map(escapeHtml).join('\n') + '\n\n' + escapeHtml(body),
        });
      })
      .catch(() => setState({ loading: false, error: true, text: null }));
  }, [props.bytes, state]);

  if (!props.bytes || (state && state.error)) {
    return <div className="mbe-attach-preview">{props.t.view.embeddedError}</div>;
  }
  if (!state || state.loading) {
    return <div className="mbe-attach-preview">{props.t.view.embeddedLoading}</div>;
  }
  return <pre className="mbe-attach-preview mbe-pre">{state.text}</pre>;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c);
}

/** Кнопка скачивания всех вложений письма одним ZIP. */
function ZipButton(props: { items: { name: string; bytes: Uint8Array }[]; t: Dict }) {
  const items = props.items;
  const total = items.reduce((acc, it) => acc + it.bytes.byteLength, 0);
  if (items.length === 0) return null;
  if (total > ZIP_TOTAL_LIMIT) {
    return <span className="mbe-attach-zip-note">{props.t.view.zipTooLarge}</span>;
  }
  function downloadZip() {
    const zip = buildAttachmentsZip(items);
    triggerDownload(new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), 'attachments.zip');
  }
  return (
    <Button size="xs" view="outlined" onClick={downloadZip} className="mbe-attach-zip">
      {props.t.view.downloadZip}
    </Button>
  );
}

/** Текст письма с подсветкой совпадений. */
function TextBody(props: { text: string; needle?: string | null }) {
  return (
    <pre className="mbe-pre">
      <Highlight text={props.text} needle={props.needle} />
    </pre>
  );
}
