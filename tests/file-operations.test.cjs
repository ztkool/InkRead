const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  copyEntry,
  createFolder,
  createMarkdownFile,
  deleteEntry,
  moveEntry,
  normalizeBaseName,
  normalizeFileName,
  renameEntry,
} = require('../electron/file-operations.cjs');

test('entry name validation enforces safe supported names', () => {
  assert.equal(normalizeBaseName('  新文件夹  '), '新文件夹');
  assert.equal(normalizeFileName('note'), 'note.md');
  assert.equal(normalizeFileName('note.txt'), 'note.txt');

  assert.throws(() => normalizeBaseName('   '), /名称不能为空/);
  assert.throws(() => normalizeBaseName('.'), /名称无效/);
  assert.throws(() => normalizeBaseName('..'), /名称无效/);
  assert.throws(() => normalizeBaseName('.hidden'), /名称不能以 \. 开头/);
  assert.throws(() => normalizeBaseName('a/b'), /名称不能包含/);
  assert.throws(() => normalizeBaseName('name.'), /名称不能以 \. 结尾/);
  assert.throws(() => normalizeBaseName('con'), /部分系统上不可用/);
  assert.throws(() => normalizeFileName('note.json'), /扩展名仅支持/);
});

test('create, rename and delete operations update the filesystem', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'md-reader-file-operations-'));
  try {
    const file = await createMarkdownFile({ parentDirectory: root, name: 'note' });
    assert.equal(file.name, 'note.md');
    assert.equal(fs.readFileSync(file.path, 'utf8'), '');

    const folder = await createFolder({ parentDirectory: root, name: '资料' });
    assert.equal(fs.statSync(folder.path).isDirectory(), true);
    await assert.rejects(
      createFolder({ parentDirectory: root, name: '资料' }),
      /已存在同名文件或文件夹/,
    );
    await assert.rejects(
      createMarkdownFile({ parentDirectory: root, name: 'note' }),
      /已存在同名文件或文件夹/,
    );
    await assert.rejects(
      createMarkdownFile({ parentDirectory: root, name: 'bad.json' }),
      /扩展名仅支持/,
    );

    const draft = await renameEntry({
      sourcePath: file.path,
      isDirectory: false,
      newName: 'draft',
    });
    assert.equal(draft.name, 'draft.md');
    assert.equal(fs.existsSync(file.path), false);
    assert.equal(fs.existsSync(draft.path), true);
    await assert.rejects(
      renameEntry({ sourcePath: draft.path, isDirectory: false, newName: 'draft.md' }),
      /新名称与当前名称相同/,
    );

    const textFile = await renameEntry({
      sourcePath: draft.path,
      isDirectory: false,
      newName: 'draft.txt',
    });
    assert.equal(textFile.name, 'draft.txt');
    assert.equal(fs.existsSync(textFile.path), true);

    fs.writeFileSync(path.join(root, 'other.md'), '# other\n', 'utf8');
    await assert.rejects(
      renameEntry({
        sourcePath: textFile.path,
        isDirectory: false,
        newName: 'other.md',
      }),
      /已存在同名文件或文件夹/,
    );
    await assert.rejects(
      renameEntry({
        sourcePath: textFile.path,
        isDirectory: false,
        newName: 'notes.json',
      }),
      /扩展名仅支持/,
    );

    fs.writeFileSync(path.join(folder.path, 'inside.md'), '# inside\n', 'utf8');
    await deleteEntry({ targetPath: folder.path, isDirectory: true });
    assert.equal(fs.existsSync(folder.path), false);

    await deleteEntry({ targetPath: textFile.path, isDirectory: false });
    assert.equal(fs.existsSync(textFile.path), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('move and copy operations preserve content and handle collisions', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'md-reader-file-transfer-'));
  try {
    const source = await createMarkdownFile({ parentDirectory: root, name: 'source' });
    fs.writeFileSync(source.path, '# source\n', 'utf8');
    const folderA = await createFolder({ parentDirectory: root, name: 'A' });
    const folderB = await createFolder({ parentDirectory: folderA.path, name: 'B' });

    const moved = await moveEntry({
      sourcePath: source.path,
      isDirectory: false,
      targetDirectory: folderB.path,
    });
    assert.equal(moved.path, path.join(folderB.path, 'source.md'));
    assert.equal(fs.existsSync(source.path), false);
    assert.equal(fs.readFileSync(moved.path, 'utf8'), '# source\n');
    await assert.rejects(
      moveEntry({
        sourcePath: moved.path,
        isDirectory: false,
        targetDirectory: folderB.path,
      }),
      /已在目标文件夹中/,
    );
    await assert.rejects(
      moveEntry({
        sourcePath: folderA.path,
        isDirectory: true,
        targetDirectory: folderB.path,
      }),
      /不能把文件夹移动到自身或子文件夹中/,
    );

    const firstCopy = await copyEntry({
      sourcePath: moved.path,
      isDirectory: false,
      targetDirectory: folderB.path,
    });
    assert.equal(firstCopy.name, 'source 副本.md');
    assert.equal(fs.readFileSync(firstCopy.path, 'utf8'), '# source\n');
    const secondCopy = await copyEntry({
      sourcePath: moved.path,
      isDirectory: false,
      targetDirectory: folderB.path,
    });
    assert.equal(secondCopy.name, 'source 副本 2.md');

    const copiedToRoot = await copyEntry({
      sourcePath: moved.path,
      isDirectory: false,
      targetDirectory: root,
    });
    assert.equal(copiedToRoot.name, 'source.md');
    await assert.rejects(
      moveEntry({
        sourcePath: copiedToRoot.path,
        isDirectory: false,
        targetDirectory: folderB.path,
      }),
      /目标文件夹中已存在同名文件或文件夹/,
    );

    await assert.rejects(
      copyEntry({
        sourcePath: folderA.path,
        isDirectory: true,
        targetDirectory: folderB.path,
      }),
      /不能把文件夹复制到自身或子文件夹中/,
    );
    const copiedFolder = await copyEntry({
      sourcePath: folderA.path,
      isDirectory: true,
      targetDirectory: root,
    });
    assert.equal(copiedFolder.name, 'A 副本');
    assert.equal(
      fs.readFileSync(path.join(copiedFolder.path, 'B', 'source.md'), 'utf8'),
      '# source\n',
    );

    const folderC = await createFolder({ parentDirectory: root, name: 'C' });
    const movedFolder = await moveEntry({
      sourcePath: folderB.path,
      isDirectory: true,
      targetDirectory: folderC.path,
    });
    assert.equal(movedFolder.name, 'B');
    assert.equal(
      fs.readFileSync(path.join(folderC.path, 'B', 'source.md'), 'utf8'),
      '# source\n',
    );
    assert.equal(fs.existsSync(folderB.path), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
