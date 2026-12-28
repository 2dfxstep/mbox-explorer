/**
 * Открытие папки с MBOX-архивами (этап 6).
 * Два источника:
 *  - File System Access API (showDirectoryPicker, Chrome/Edge) — рекурсивный обход дескрипторов;
 *  - <input webkitdirectory> (Firefox/Safari) — FileList с webkitRelativePath.
 * Обход только для чтения; в индекс попадают только *.mbox / *.mbx (без учета регистра).
 */

export interface FolderFile {
  /** имя файла */
  name: string;
  /** путь внутри выбранной папки, сегменты через '/', без имени корневой папки */
  path: string;
  size: number;
  getFile(): Promise<File>;
}

export interface FolderNode {
  /** имя узла (последний сегмент пути) */
  name: string;
  /** путь от корня выбранной папки ('' у корня) */
  path: string;
  dirs: FolderNode[];
  files: FolderFile[];
}

export function isMboxName(name: string): boolean {
  const n = name.toLowerCase();
  return n.endsWith('.mbox') || n.endsWith('.mbx');
}

/** Минимальные типы File System Access API (lib.dom их описывает частично). */
export interface FsaEntry {
  kind: 'file' | 'directory';
  name: string;
}
export interface FsaFileHandle extends FsaEntry {
  kind: 'file';
  getFile(): Promise<File>;
}
export interface FsaDirHandle extends FsaEntry {
  kind: 'directory';
  values(): AsyncIterable<FsaFileHandle | FsaDirHandle>;
}

export interface PickResult {
  /** имя выбранной корневой папки */
  rootName: string;
  root: FolderNode;
  total: number;
}

/** Рекурсивный обход FSA-директории. Возвращает дерево с mbox-файлами. */
export async function collectFromDirectoryHandle(
  dir: FsaDirHandle,
  opts?: { maxEntries?: number },
): Promise<PickResult> {
  const limit = opts?.maxEntries ?? 20000;
  let count = 0;
  const walk = async (handle: FsaDirHandle, prefix: string): Promise<FolderNode> => {
    const node: FolderNode = { name: handle.name, path: prefix, dirs: [], files: [] };
    const dirKids: Array<{ name: string; handle: FsaDirHandle }> = [];
    const fileKids: Array<{ name: string; handle: FsaFileHandle }> = [];
    for await (const entry of handle.values()) {
      if (entry.kind === 'directory') {
        dirKids.push({ name: entry.name, handle: entry as FsaDirHandle });
      } else if (isMboxName(entry.name)) {
        fileKids.push({ name: entry.name, handle: entry as FsaFileHandle });
      }
      if (++count > limit) throw new Error('too-many-entries');
    }
    dirKids.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    fileKids.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const childPrefix = prefix === '' ? handle.name : `${prefix}/${handle.name}`;
    for (const d of dirKids) {
      node.dirs.push(await walk(d.handle, childPrefix));
    }
    for (const f of fileKids) {
      node.files.push({
        name: f.name,
        path: (childPrefix === '' ? '' : `${childPrefix}/`) + f.name,
        size: 0,
        getFile: () => f.handle.getFile(),
      });
    }
    return node;
  };
  const root = await walk(dir, '');
  const total = countFiles(root);
  return { rootName: root.name, root: { ...root, name: '', path: '' }, total };
}

/** Обход FileList от <input webkitdirectory> — пути из webkitRelativePath. */
export function collectFromFileList(files: FileList | File[]): PickResult {
  const list = Array.from(files as ArrayLike<File>);
  const mboxes = list.filter((f) => {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const base = rel === '' ? f.name : rel.split('/').pop() ?? f.name;
    return isMboxName(base);
  });
  const rootName = mboxes.length > 0
    ? ((mboxes[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '').split('/')[0] || 'Папка'
    : 'Папка';
  const entries: FolderFile[] = mboxes.map((f) => {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const path = rel.split('/').slice(1).join('/');
    return {
      name: path.split('/').pop() ?? f.name,
      path,
      size: f.size,
      getFile: () => Promise.resolve(f),
    };
  });
  const root = buildTree(rootName, entries);
  return { rootName, root, total: entries.length };
}

/** Дерево из плоского списка файлов с путями. rootName — имя корневой папки. */
export function buildTree(rootName: string, entries: FolderFile[]): FolderNode {
  const root: FolderNode = { name: '', path: '', dirs: [], files: [] };
  for (const e of entries) {
    const segs = e.path === '' ? [] : e.path.split('/');
    segs.pop(); // имя файла не сегмент папки
    let cur = root;
    for (const seg of segs) {
      const nextPath = cur.path === '' ? seg : `${cur.path}/${seg}`;
      let next = cur.dirs.find((d) => d.name === seg);
      if (!next) {
        next = { name: seg, path: nextPath, dirs: [], files: [] };
        cur.dirs.push(next);
        cur.dirs.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      }
      cur = next;
    }
    cur.files.push(e);
    cur.files.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }
  void rootName;
  return root;
}

/** Количество mbox-файлов в поддереве. */
export function countFiles(node: FolderNode): number {
  let n = node.files.length;
  for (const d of node.dirs) n += countFiles(d);
  return n;
}
