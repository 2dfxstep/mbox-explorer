import { describe, expect, it } from 'vitest';
import { buildTree, collectFromFileList, countFiles, isMboxName } from '../src/lib/folder';
import type { FolderFile } from '../src/lib/folder';

function fakeFile(name: string, relPath: string, size = 100): File {
  const f = new File(['data'], name, { type: 'application/mbox' });
  Object.defineProperty(f, 'size', { value: size });
  Object.defineProperty(f, 'webkitRelativePath', { value: relPath });
  return f as File;
}

describe('folder tree (этап 6)', () => {
  it('isMboxName: .mbox/.mbx/регистр/без расширения', () => {
    expect(isMboxName('INBOX.mbox')).toBe(true);
    expect(isMboxName('Archive.MBOX')).toBe(true);
    expect(isMboxName('x.mbx')).toBe(true);
    expect(isMboxName('README.txt')).toBe(false);
    expect(isMboxName('inbox')).toBe(false);
    expect(isMboxName('x.mbox2')).toBe(false);
  });

  it('collectFromFileList: фильтрация и пути из webkitRelativePath', () => {
    const files: File[] = [
      fakeFile('INBOX.mbox', 'Vault/INBOX.mbox'),
      fakeFile('2023.mbox', 'Vault/INBOX/2023.mbox'),
      fakeFile('Sent.mbox', 'Vault/Sent.mbox'),
      fakeFile('notes.txt', 'Vault/notes.txt'),
      fakeFile('meta.json', 'Vault/meta.json'),
    ];
    const res = collectFromFileList(files as unknown as FileList);
    expect(res.total).toBe(3);
    expect(res.rootName).toBe('Vault');
    const paths = (function collect(n: typeof res.root): string[] {
      const out = n.files.map((f) => f.path);
      for (const d of n.dirs) out.push(...collect(d));
      return out;
    })(res.root);
    expect(paths.sort()).toEqual(['INBOX.mbox', 'INBOX/2023.mbox', 'Sent.mbox'].sort());
  });

  it('buildTree: вложенные подпапки и сортировка', () => {
    const mk = (name: string, path: string): FolderFile => ({
      name, path, size: 1, getFile: () => Promise.reject(new Error('no')),
    });
    const root = buildTree('Vault', [
      mk('z.mbox', 'INBOX/2026/z.mbox'),
      mk('a.mbox', 'INBOX/2026/a.mbox'),
      mk('m.mbox', 'Sent/m.mbox'),
      mk('top.mbox', ''),
    ]);
    expect(root.dirs.map((d) => d.name)).toEqual(['INBOX', 'Sent']);
    const inbox = root.dirs[0]!;
    expect(inbox.dirs.length).toBe(1);
    expect(inbox.dirs[0]!.name).toBe('2026');
    expect(inbox.dirs[0]!.files.map((f) => f.name)).toEqual(['a.mbox', 'z.mbox']);
    expect(root.files.map((f) => f.name)).toEqual(['top.mbox']);
    expect(countFiles(root)).toBe(4);
  });

  it('buildTree: пустой список', () => {
    const root = buildTree('X', []);
    expect(root.dirs.length).toBe(0);
    expect(root.files.length).toBe(0);
    expect(countFiles(root)).toBe(0);
  });

  it('collectFromFileList: файлы без webkitRelativePath (единый файл)', () => {
    const res = collectFromFileList([fakeFile('a.mbox', '')] as unknown as FileList);
    expect(res.total).toBe(1);
    expect(res.rootName).toBe('Папка');
    expect(res.root.files[0]!.path).toBe('');
  });
});
