import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen, Envelope } from '@gravity-ui/icons';
import type { Dict } from '../i18n/ru';
import type { FolderFile, FolderNode } from '../lib/folder';
import { countFiles } from '../lib/folder';

export interface FolderTreeProps {
  t: Dict;
  root: FolderNode;
  rootName: string;
  total: number;
  selectedPath: string | null;
  onSelect: (file: FolderFile) => void;
}

function NodeView(props: {
  node: FolderNode;
  depth: number;
  selectedPath: string | null;
  onSelect: (file: FolderFile) => void;
}) {
  const { node, depth, selectedPath, onSelect } = props;
  const [open, setOpen] = useState(depth === 0);
  const hasKids = node.dirs.length > 0 || node.files.length > 0;
  const dirCount = countFiles(node);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className="mbe-folder-node">
      {(
        <button
          type="button"
          className={'mbe-folder-dir' + (open ? ' is-open' : '')}
          style={{ paddingLeft: 8 + depth * 14 }}
          onClick={() => setOpen(!open)}
          disabled={!hasKids}
          title={node.path}
        >
          <Chevron width={14} height={14} />
          {open ? <FolderOpen width={16} height={16} /> : <Folder width={16} height={16} />}
          <span className="mbe-folder-dir-name">{node.name}</span>
          {dirCount > 0 && <span className="mbe-folder-dir-count">{dirCount}</span>}
        </button>
      )}
      {open && (node.dirs.length > 0 || node.files.length > 0) && (
        <div>
          {node.dirs.map((d) => (
            <NodeView key={d.path} node={d} depth={depth + 1} selectedPath={selectedPath} onSelect={onSelect} />
          ))}
          {node.files.map((f) => (
            <button
              type="button"
              key={f.path}
              className={'mbe-folder-file' + (selectedPath === f.path ? ' is-selected' : '')}
              style={{ paddingLeft: 30 + depth * 14 }}
              onClick={() => onSelect(f)}
              title={f.path}
            >
              <Envelope width={14} height={14} />
              <span className="mbe-folder-file-name">{f.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function FolderTree(props: FolderTreeProps) {
  const { t, root, rootName, total, selectedPath, onSelect } = props;
  const inner = useMemo(() => root, [root]);
  return (
    <aside className="mbe-folder-pane" aria-label={t.folder.title}>
      <div className="mbe-folder-head">
        <FolderOpen width={16} height={16} />
        <span className="mbe-folder-root-name" title={rootName}>{rootName}</span>
        <span className="mbe-folder-total">{t.folder.files.replace('{n}', String(total))}</span>
      </div>
      {inner.dirs.length > 0 && (
        inner.dirs.map((d) => (
          <NodeView key={d.path} node={d} depth={0} selectedPath={selectedPath} onSelect={onSelect} />
        ))
      )}
      {inner.files.length > 0 && (
        inner.files.map((f) => (
          <button
            type="button"
            key={f.path}
            className={'mbe-folder-file' + (selectedPath === f.path ? ' is-selected' : '')}
            style={{ paddingLeft: 8 }}
            onClick={() => onSelect(f)}
            title={f.path}
          >
            <Envelope width={14} height={14} />
            <span className="mbe-folder-file-name">{f.name}</span>
          </button>
        ))
      )}
    </aside>
  );
}
