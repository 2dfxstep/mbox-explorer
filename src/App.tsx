import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Label, Modal, ThemeProvider } from '@gravity-ui/uikit';
import { HeaderPanel } from './components/HeaderPanel';
import { SearchToolbar, type SearchScope, type SortSpec } from './components/SearchToolbar';
import { MessageList, matchesQuery, sortEntries } from './components/MessageList';
import { MessageView } from './components/MessageView';
import { StatusBar } from './components/StatusBar';
import { FilterPanel } from './components/FilterPanel';
import { emptyFilters, filtersActive, matchesFilters, type SearchFilters } from './types/filters';
import { createSearchService, type SearchService } from './search/searchService';
import { createExportService, type ExportService } from './export/exportService';
import { buildCsv, exportFileName, MAX_EXPORT_BYTES } from './export/mass';
import { ExportModal } from './components/ExportModal';
import type { TextSearchScope } from './search/textSearch';
import { t as dict } from './i18n/ru';
import type { MsgIndexEntry, ParsedMessage, ScanWarning } from './types';
import type { Email } from 'postal-mime';
import { createMailService, type MailService } from './mbox/mailService';
import { buildEmlBlob, safeFileName, triggerDownload } from './export/eml';
import { copyText } from './utils/clipboard';
import { FolderTree } from './components/FolderTree';
import { collectFromFileList, collectFromDirectoryHandle, type FolderFile, type FsaDirHandle, type FolderNode } from './lib/folder';

type IndexState = 'none' | 'running' | 'done' | 'cancelled';

const THEME_KEY = 'mbe-theme';

function loadTheme(): 'light' | 'dark' {
  try {
    const v = window.localStorage.getItem(THEME_KEY);
    return v === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function storeTheme(v: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(THEME_KEY, v);
  } catch {
    /* file:// без доступа к хранилищу — тема только на сессию */
  }
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(loadTheme);
  const [compact, setCompact] = useState(true);

  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [messages, setMessages] = useState<MsgIndexEntry[]>([]);
  const [warnings, setWarnings] = useState<ScanWarning[]>([]);
  const [progress, setProgress] = useState<{ messages: number; bytes: number; totalBytes: number } | null>(null);
  const [indexState, setIndexState] = useState<IndexState>('none');
  const [appError, setAppError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [sort, setSort] = useState<SortSpec>({ key: 'date', dir: -1 });
  const [toolbarOpen, setToolbarOpen] = useState(false);
  const [filters, setFilters] = useState<SearchFilters>(emptyFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Полнотекстовый поиск по содержимому
  const [searchMatches, setSearchMatches] = useState<Set<number>>(new Set());

  // Массовая выгрузка
  const [exportOpen, setExportOpen] = useState(false);
  const [exportRunning, setExportRunning] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportFinished, setExportFinished] = useState(false);
  const [searchProgress, setSearchProgress] = useState<{ done: number; total: number } | null>(null);
  const [searchRunning, setSearchRunning] = useState(false);
  const searchServiceRef = useRef<SearchService | null>(null);
  const searchTokenRef = useRef('');

  const [selectedEntry, setSelectedEntry] = useState<MsgIndexEntry | null>(null);
  const [parsed, setParsed] = useState<ParsedMessage | null>(null);
  const [email, setEmail] = useState<Email | null>(null);
  const [raw, setRaw] = useState<Uint8Array | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [listWidth, setListWidth] = useState(520);
  const [dragging, setDragging] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [warningsOpen, setWarningsOpen] = useState(false);
  const [allowRemote, setAllowRemote] = useState(false);
  const [folder, setFolder] = useState<{ rootName: string; root: FolderNode; total: number } | null>(null);
  const [folderSelected, setFolderSelected] = useState<string | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const serviceRef = useRef<MailService | null>(null);
  const exportServiceRef = useRef<ExportService | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedRef = useRef<number | null>(null);

  const textScope = scope === 'body' || scope === 'attachments';
  const visible = useMemo(() => {
    const filtered = messages.filter((e) => {
      if (!matchesFilters(e, filters)) return false;
      if (textScope) {
        if (!query) return true;
        return searchMatches.has(e.start);
      }
      if (scope === 'all') {
        if (!query) return true;
        // «Везде»: индексные заголовки ИЛИ полнотекстовое совпадение (тело/вложения)
        return matchesQuery(e, query, scope) || searchMatches.has(e.start);
      }
      return matchesQuery(e, query, scope);
    });
    return sortEntries(filtered, sort.key, sort.dir);
  }, [messages, query, scope, sort, filters, searchMatches, textScope]);

  const exportItems = useMemo(() => (checked.size > 0 ? visible.filter((e) => checked.has(e.start)) : visible), [visible, checked]);
  const exportBytes = useMemo(() => exportItems.reduce((s, e) => s + (e.end - e.start), 0), [exportItems]);
  const exportSourceLabel = useMemo(() => {
    if (checked.size > 0) return dict.export.targetsSelected;
    if (filtersActive(filters) || query.trim() !== '') return dict.export.targetsResult;
    return dict.export.targetsAll;
  }, [checked.size, filters, query]);

  const onExportCancel = useCallback(() => {
    exportServiceRef.current?.terminate();
    setExportRunning(false);
    setExportProgress(null);
  }, []);

  const onExportClose = useCallback(() => {
    setExportOpen(false);
    setExportError(null);
    setExportFinished(false);
  }, []);

  const onExport = useCallback((format: 'zip' | 'mbox' | 'csv') => {
    if (!file) return;
    if (format === 'csv') {
      const csv = buildCsv(exportItems);
      triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), exportFileName(fileName, 'csv'));
      setExportOpen(false);
      setExportFinished(false);
      return;
    }
    if (exportBytes > MAX_EXPORT_BYTES) {
      setExportError(dict.export.tooLarge.replace('{limit}', '1 ГБ'));
      return;
    }
    setExportRunning(true);
    setExportProgress({ done: 0, total: exportItems.length });
    setExportError(null);
    setExportFinished(false);
    if (!exportServiceRef.current) exportServiceRef.current = createExportService();
    exportServiceRef.current.export(
      exportItems.map((e) => ({ key: e.start, start: e.start, end: e.end, subject: e.subject, from: e.from, dateMs: e.dateMs })),
      file,
      format,
      fileName,
      (ev) => {
        if (ev.type === 'progress') {
          setExportProgress({ done: ev.done, total: ev.total });
        } else if (ev.type === 'error') {
          setExportRunning(false);
          setExportProgress(null);
          setExportError(/allocation|memory|out of memory/i.test(ev.message)
            ? dict.export.tooLarge.replace('{limit}', '1 ГБ')
            : dict.export.error);
        } else {
          triggerDownload(ev.blob, ev.fileName);
          setExportRunning(false);
          setExportProgress(null);
          setExportFinished(true);
        }
      },
    );
  }, [file, exportItems, exportBytes, fileName]);

  const openFile = useCallback((f: File) => {
    serviceRef.current?.terminate();
    setFile(f);
    setFileName(f.name);
    setMessages([]);
    setWarnings([]);
    setProgress({ messages: 0, bytes: 0, totalBytes: f.size });
    setIndexState('running');
    setAppError(null);
    setChecked(new Set());
    selectedRef.current = null;
    setSelectedEntry(null);
    setParsed(null);
    setEmail(null);
    setRaw(null);
    setParseError(null);
    setParsing(false);
    setFilters(emptyFilters());
    setFiltersOpen(false);
    setSearchMatches(new Set());
    setSearchProgress(null);
    setSearchRunning(false);
    searchTokenRef.current = '';
    searchServiceRef.current?.terminate();
    exportServiceRef.current?.terminate();
    setExportOpen(false);
    setExportRunning(false);
    setExportProgress(null);
    setExportError(null);
    setExportFinished(false);
    const service = createMailService(f);
    serviceRef.current = service;
    service.index((e) => {
      if (e.type === 'progress') {
        setProgress({ messages: e.messages ?? 0, bytes: e.bytes ?? 0, totalBytes: e.totalBytes ?? 0 });
      } else if (e.type === 'batch') {
        setMessages((prev) => prev.concat(e.entries ?? []));
      } else if (e.type === 'done') {
        setWarnings(e.warnings ?? []);
        setIndexState('done');
        if (e.error) setAppError(e.error);
      }
    });
  }, []);

  const onFolderFile = useCallback((entry: FolderFile) => {
    entry.getFile().then((f) => {
      setFolderSelected(entry.path);
      openFile(f);
    }, () => setAppError(dict.folder.loadError));
  }, [openFile]);

  const applyFolder = useCallback((result: { rootName: string; root: FolderNode; total: number }) => {
    if (result.total === 0) {
      setAppError(dict.folder.loadError);
      return;
    }
    setFolder(result);
    setFolderSelected(null);
  }, []);

  const openFolder = useCallback(() => {
    const picker = (window as unknown as { showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FsaDirHandle> }).showDirectoryPicker;
    if (typeof picker === 'function') {
      picker({ mode: 'read' })
        .then((handle) => collectFromDirectoryHandle(handle))
        .then(applyFolder, () => setAppError(dict.folder.loadError));
    } else {
      folderInputRef.current?.click();
    }
  }, [applyFolder]);

  // Фоновый полнотекстовый скан: запуск с задержкой, отмена при смене запроса/области/файла.
  useEffect(() => {
    if (!searchServiceRef.current) searchServiceRef.current = createSearchService();
    const svc = searchServiceRef.current;
    const isTextScope = scope === 'body' || scope === 'attachments';
    // «Везде» объединяет быстрый поиск по индексу с полнотекстовым сканом тела/вложений.
    const fullScan = isTextScope || scope === 'all';
    if (!file || !fullScan || query.trim() === '' || indexState !== 'done') {
      svc.terminate();
      setSearchRunning(false);
      setSearchProgress(null);
      return;
    }
    const needle = query;
    const token = needle + '|' + scope + '|' + String(file.size);
    const id = setTimeout(() => {
      searchTokenRef.current = token;
      setSearchMatches(new Set());
      setSearchProgress({ done: 0, total: messages.length });
      setSearchRunning(true);
      svc.search(
        file,
        messages.map((e) => ({ key: e.start, start: e.start, end: e.end })),
        needle,
        (isTextScope ? scope : 'all') as TextSearchScope,
        (ev) => {
          if (searchTokenRef.current !== token) return; // устаревшие события
          if (ev.type === 'match' && ev.key != null) {
            setSearchMatches((prev) => {
              const next = new Set(prev);
              next.add(ev.key as number);
              return next;
            });
          } else if (ev.type === 'progress') {
            setSearchProgress({ done: ev.done ?? 0, total: ev.total ?? 0 });
          } else {
            setSearchRunning(false);
          }
        },
      );
    }, 400);
    return () => {
      clearTimeout(id);
      svc.terminate();
      setSearchRunning(false);
    };
    // messages.length достаточно: на момент done индекс стабилен
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, scope, file, indexState, messages.length]);

  const onCancelSearch = useCallback(() => {
    searchServiceRef.current?.terminate();
    searchTokenRef.current = '';
    setSearchRunning(false);
    setSearchProgress(null);
  }, []);

  const onCancelIndex = useCallback(() => {
    serviceRef.current?.cancelIndex();
    setIndexState('cancelled');
  }, []);

  const onSelect = useCallback((e: MsgIndexEntry) => {
    selectedRef.current = e.start;
    setSelectedEntry(e);
    setParsed(null);
    setEmail(null);
    setRaw(null);
    setParseError(null);
    setParsing(true);
    const service = serviceRef.current;
    if (!service) return;
    void service.parse(e.start, e.end).then((res) => {
      if (selectedRef.current !== e.start) return;
      setParsing(false);
      if (res.error) {
        setParseError(res.error);
        return;
      }
      setParsed(res.message);
      setEmail(res.email);
      setRaw(res.raw);
    });
  }, []);

  const onDownloadEml = useCallback(() => {
    const entry = selectedEntry;
    if (!entry) return;
    const write = (bytes: Uint8Array) => {
      triggerDownload(buildEmlBlob(bytes), safeFileName((entry.subject ?? 'письмо')) + '.eml');
    };
    if (raw) {
      write(raw);
      return;
    }
    const f = file;
    if (!f) return;
    void f.slice(entry.start, entry.end).arrayBuffer().then((buf) => write(new Uint8Array(buf)));
  }, [selectedEntry, raw, file]);

  const onToggleCheck = useCallback((key: number, on: boolean) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const onToggleCheckAll = useCallback((on: boolean) => {
    setChecked((prev) => {
      if (!on) return new Set();
      const next = new Set(prev);
      for (const e of visible) next.add(e.start);
      return next;
    });
  }, [visible]);

  const onResetFilters = useCallback(() => {
    setQuery('');
    setScope('all');
    setSort({ key: 'date', dir: -1 });
    setFilters(emptyFilters());
  }, []);

  const onDragOver = useCallback((e: React.DragEvent) => {
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      setDragging(true);
    }
  }, []);
  const onDragLeave = useCallback((e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
  }, []);
  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) openFile(f);
  }, [openFile]);

  const onDividerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = listWidth;
    const move = (ev: PointerEvent) => {
      const w = Math.min(Math.max(280, startW + ev.clientX - startX), window.innerWidth - 420);
      setListWidth(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }, [listWidth]);

  return (
    <div className="mbe-root" onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
    <ThemeProvider theme={theme} scoped rootClassName="mbe-app">
      <HeaderPanel
        t={dict}
        onOpenFile={() => fileInputRef.current?.click()}
        onOpenFolder={openFolder}
        fileName={fileName}
        fileSize={file?.size ?? null}
        indexing={indexState === 'running'}
        progress={progress}
        onCancelIndex={onCancelIndex}
        theme={theme}
        onThemeChange={(v) => { setTheme(v); storeTheme(v); }}
        compact={compact}
        onCompactChange={setCompact}
        onAbout={() => setAboutOpen(true)}
        warningCount={warnings.length}
        onShowWarnings={() => setWarningsOpen(true)}
        searchOpen={toolbarOpen}
            onToggleSearch={() => setToolbarOpen(!toolbarOpen)}
            hasActiveSearch={query !== ''}
          />

      {!file && !folder ? (
        <div className="mbe-empty-state">
          <div className="mbe-empty-card">
            <div className="mbe-empty-title">{dict.empty.title}</div>
            <p>{dict.empty.hint}</p>
            <div className="mbe-empty-actions">
              <Button view="action" size="l" onClick={() => fileInputRef.current?.click()}>{dict.empty.open}</Button>
              <Button view="outlined" size="l" onClick={openFolder}>{dict.header.openFolder}</Button>
            </div>
            <p className="mbe-empty-folder-hint">{dict.folder.emptyCardHint}</p>
          </div>
        </div>
      ) : (
        <>
          {toolbarOpen && (
            <SearchToolbar
              t={dict}
              query={query}
              onQuery={setQuery}
              scope={scope}
              onScope={setScope}
              sort={sort}
              onSort={setSort}
              onReset={onResetFilters}
              foundCount={visible.length}
              totalCount={messages.length}
              filtersOpen={filtersOpen}
              onFiltersOpen={setFiltersOpen}
              filtersActive={filtersActive(filters)}
              dateFrom={filters.dateFrom}
              dateTo={filters.dateTo}
              onDateFrom={(v) => setFilters({ ...filters, dateFrom: v })}
              onDateTo={(v) => setFilters({ ...filters, dateTo: v })}
              onExportOpen={() => {
                setExportError(null);
                setExportFinished(false);
                setExportOpen(true);
              }}
            />
          )}
          {toolbarOpen && filtersOpen && (
            <FilterPanel t={dict} value={filters} onChange={setFilters} onReset={onResetFilters} />
          )}
          <div className="mbe-main">
            {folder && (
              <FolderTree
                t={dict}
                root={folder.root}
                rootName={folder.rootName}
                total={folder.total}
                selectedPath={folderSelected}
                onSelect={onFolderFile}
              />
            )}
            <div className="mbe-list-wrap" style={{ width: listWidth }}>
              {file ? (
                <MessageList
                  t={dict}
                  entries={visible}
                  selectedKey={selectedEntry?.start ?? null}
                  onSelect={onSelect}
                  checked={checked}
                  onToggleCheck={onToggleCheck}
                  onToggleCheckAll={onToggleCheckAll}
                  compact={compact}
                  sort={sort}
                  onSort={setSort}
                  highlight={query}
                />
              ) : (
                <div className="mbe-list-empty">{dict.folder.empty}</div>
              )}
            </div>
            {file && <div className="mbe-divider" onPointerDown={onDividerDown} />}
            {file && (
              <div className="mbe-view-wrap">
              <MessageView
                t={dict}
                entry={selectedEntry}
                parsed={parsed}
                email={email}
                raw={raw}
                parsing={parsing}
                parseError={parseError}
                allowRemote={allowRemote}
                dark={theme === 'dark'}
                highlight={query}
                onAllowRemoteChange={setAllowRemote}
                onDownloadEml={onDownloadEml}
                onCopyHeaders={(text) => void copyText(text)}
                onCopyText={(text) => void copyText(text)}
              />
              </div>
            )}
          </div>
        </>
      )}

      <StatusBar
        t={dict}
        totalCount={messages.length}
        resultCount={visible.length}
        selectedCount={checked.size}
        indexing={indexState === 'running'}
        progress={progress}
        indexingState={indexState}
        warningCount={warnings.length}
        searchProgress={searchProgress}
        searchRunning={searchRunning}
        onCancelSearch={onCancelSearch}
        exportProgress={exportProgress}
        exportRunning={exportRunning}
        onCancelExport={onExportCancel}
      />

      {file && (
        <ExportModal
          t={dict}
          open={exportOpen}
          onOpenChange={(v) => (v ? setExportOpen(true) : onExportClose())}
          count={exportItems.length}
          totalBytes={exportBytes}
          sourceLabel={exportSourceLabel}
          running={exportRunning}
          progress={exportProgress}
          error={exportError}
          finished={exportFinished}
          onFinish={onExport}
          onCancel={onExportCancel}
          onClose={onExportClose}
        />
      )}

      {dragging && <div className="mbe-drop-overlay">{dict.header.drop}</div>}
      {appError && (
        <Modal open onOpenChange={(o) => { if (!o) setAppError(null); }}>
          <div className="mbe-modal-body">
            <Label theme="danger">{dict.errors.title}</Label>
            <p>{appError}</p>
            <Button view="action" onClick={() => setAppError(null)}>{dict.errors.close}</Button>
          </div>
        </Modal>
      )}
      {aboutOpen && (
        <Modal open onOpenChange={(o) => { if (!o) setAboutOpen(false); }}>
          <div className="mbe-modal-body">
            <h2>{dict.about.title}</h2>
            <p>Версия {__APP_VERSION__}. Лицензия MIT. Приложение работает локально: архив читается в браузере, данные не передаются на внешние серверы.</p>
            <p>Поддержка: MBOX (Thunderbird, Yandex 360 Vault и совместимые архивы). Предупреждения о неоднозначных разделителях выводятся в панели предупреждений.</p>
            <p>
              <b>Автор:</b> Алексей Степанов, Major Cargo Service.<br />
              Сайт: <a href="https://mjr.ru" target="_blank" rel="noreferrer">mjr.ru</a><br />
              Исходники и релизы: <a href="https://github.com/2dfxstep" target="_blank" rel="noreferrer">github.com/2dfxstep</a>
            </p>
            <Button view="action" onClick={() => setAboutOpen(false)}>{dict.about.close}</Button>
          </div>
        </Modal>
      )}
      {warningsOpen && (
        <Modal open onOpenChange={(o) => { if (!o) setWarningsOpen(false); }}>
          <div className="mbe-modal-body mbe-modal-wide">
            <h2>{dict.header.warnings}</h2>
            <p>Обнаружено проблем: {warnings.length}. Неоднозначные разделители не скрываются — проверьте архив при необходимости.</p>
            <div className="mbe-warn-list">
              {warnings.slice(0, 100).map((w, i) => (
                <div key={i} className="mbe-warn-item">
                  <code>{w.offset}</code> — {w.message}
                </div>
              ))}
            </div>
            <Button view="action" onClick={() => setWarningsOpen(false)}>{dict.about.close}</Button>
          </div>
        </Modal>
      )}

      <input
        ref={fileInputRef}
        type="file"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) openFile(f);
          e.target.value = '';
        }}
      />
<input ref={folderInputRef} type="file" multiple {...({ webkitdirectory: '' } as Record<string, string>)} style={{ display: 'none' }} onChange={(e) => { const fs = e.target.files; if (fs && fs.length > 0) applyFolder(collectFromFileList(fs)); e.currentTarget.value = ''; }} />
    </ThemeProvider>
    </div>
  );
}
