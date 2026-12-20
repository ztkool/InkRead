const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  createPathGuard,
  getPathKind,
  listFolder,
  readMarkdownFile,
  resolveLinkedFile,
  resolveLocalImage,
} = require('../electron/files.cjs');

function makeFixture() {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-reader-files-')));
  const docs = path.join(root, 'docs');
  fs.mkdirSync(path.join(docs, 'nested'), { recursive: true });
  fs.mkdirSync(path.join(docs, 'node_modules', 'pkg'), { recursive: true });
  fs.mkdirSync(path.join(docs, '.hidden'), { recursive: true });
  fs.mkdirSync(path.join(docs, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(docs, 'empty'), { recursive: true });

  fs.writeFileSync(path.join(docs, 'README.md'), '\uFEFF# Demo\n\nHello.\n', 'utf8');
  fs.writeFileSync(path.join(docs, 'nested', 'guide.markdown'), '# Guide\n', 'utf8');
  fs.writeFileSync(path.join(docs, 'nested', 'notes.txt'), 'Notes\n', 'utf8');
  fs.writeFileSync(path.join(docs, 'nested', 'ignored.json'), '{}\n', 'utf8');
  fs.writeFileSync(path.join(docs, 'node_modules', 'pkg', 'README.md'), '# Dep\n', 'utf8');
  fs.writeFileSync(path.join(docs, '.hidden', 'secret.md'), '# Secret\n', 'utf8');
  fs.writeFileSync(path.join(docs, 'assets', 'cover.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(root, 'outside.md'), '# Outside\n', 'utf8');
  fs.writeFileSync(path.join(root, 'outside.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return { root, docs };
}

test('readMarkdownFile reads markdown, strips BOM, and rejects unsupported files', async () => {
  const { root, docs } = makeFixture();
  try {
    const document = await readMarkdownFile(path.join(docs, 'README.md'));
    assert.equal(document.name, 'README.md');
    assert.equal(document.content, '# Demo\n\nHello.\n');
    assert.equal(document.baseDir, docs);
    assert.ok(document.size > 0);
    assert.equal(typeof document.modifiedAt, 'number');

    await assert.rejects(
      readMarkdownFile(path.join(docs, 'nested', 'ignored.json')),
      /仅支持 Markdown 或文本文件/,
    );
    await assert.rejects(readMarkdownFile(docs), /所选路径不是文件/);
    await assert.rejects(readMarkdownFile(path.join(root, 'missing.md')), /文件不存在或无法访问/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('listFolder returns sorted markdown files and skips hidden and heavy directories', async () => {
  const { root, docs } = makeFixture();
  try {
    const folder = await listFolder(docs);
    assert.equal(folder.name, 'docs');
    assert.equal(folder.fileCount, 3);
    assert.equal(folder.truncated, false);
    assert.deepEqual(
      folder.nodes.map((node) => [node.type, node.name]),
      [
        ['directory', 'assets'],
        ['directory', 'empty'],
        ['directory', 'nested'],
        ['file', 'README.md'],
      ],
    );
    const nested = folder.nodes.find((node) => node.name === 'nested');
    assert.deepEqual(
      nested.children.map((node) => node.name),
      ['guide.markdown', 'notes.txt'],
    );
    assert.equal(folder.nodes.some((node) => node.name === 'node_modules'), false);
    assert.equal(folder.nodes.some((node) => node.name === '.hidden'), false);
    const emptyDirectory = folder.nodes.find((node) => node.name === 'empty');
    assert.deepEqual(emptyDirectory.children, []);
    const assetsDirectory = folder.nodes.find((node) => node.name === 'assets');
    assert.deepEqual(assetsDirectory.children, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('path guard allows links and images inside opened folders only', () => {
  const { root, docs } = makeFixture();
  try {
    const guard = createPathGuard();
    guard.addRoot(docs);

    const link = resolveLinkedFile({
      baseDir: docs,
      href: 'nested/guide.markdown#guide',
      guard,
    });
    assert.equal(link.path, fs.realpathSync.native(path.join(docs, 'nested', 'guide.markdown')));
    assert.equal(link.anchor, 'guide');

    assert.throws(
      () =>
        resolveLinkedFile({
          baseDir: docs,
          href: 'nested/ignored.json',
          guard,
        }),
      /目前只能打开 Markdown 或文本文件/,
    );
    assert.throws(
      () =>
        resolveLinkedFile({
          baseDir: docs,
          href: '../outside.md',
          guard,
        }),
      /只能打开当前阅读范围内的本地文件/,
    );

    const image = resolveLocalImage({
      baseDir: docs,
      src: 'assets/cover.png',
      guard,
    });
    assert.equal(image.path, fs.realpathSync.native(path.join(docs, 'assets', 'cover.png')));
    assert.equal(image.mimeType, 'image/png');

    assert.equal(
      resolveLocalImage({
        baseDir: docs,
        src: '../outside.png',
        guard,
      }),
      null,
    );
    assert.equal(
      resolveLocalImage({
        baseDir: docs,
        src: 'https://example.com/cover.png',
        guard,
      }),
      null,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('getPathKind distinguishes files, folders, and missing paths', async () => {
  const { root, docs } = makeFixture();
  try {
    assert.equal(await getPathKind(docs), 'folder');
    assert.equal(await getPathKind(path.join(docs, 'README.md')), 'file');
    assert.equal(await getPathKind(path.join(root, 'missing')), 'missing');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
