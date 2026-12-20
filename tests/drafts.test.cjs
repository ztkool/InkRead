const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDraftStore } = require('../electron/drafts.cjs');

function tempStore() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'md-reader-drafts-'));
  return {
    root,
    store: createDraftStore({ directory: path.join(root, 'drafts') }),
  };
}

test('drafts persist, overwrite and delete across store instances', () => {
  const { root, store } = tempStore();
  try {
    assert.equal(store.get('/notes/a.md'), null);
    store.set('/notes/a.md', 'first');
    store.set('/notes/b.md', 'second');
    assert.equal(store.get('/notes/a.md').content, 'first');
    assert.equal(store.get('/notes/b.md').content, 'second');
    assert.equal(typeof store.get('/notes/a.md').updatedAt, 'number');

    store.set('/notes/a.md', 'updated');
    const reopened = createDraftStore({ directory: store.directory });
    assert.equal(reopened.get('/notes/a.md').content, 'updated');
    assert.equal(reopened.get('/notes/b.md').content, 'second');

    assert.equal(reopened.delete('/notes/b.md'), true);
    assert.equal(reopened.get('/notes/b.md'), null);
    assert.equal(reopened.deleteIfContentMatches('/notes/a.md', 'other'), false);
    assert.equal(reopened.get('/notes/a.md').content, 'updated');
    assert.equal(reopened.deleteIfContentMatches('/notes/a.md', 'updated'), true);
    assert.equal(reopened.get('/notes/a.md'), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('draft paths follow file and directory renames and removals', () => {
  const { root, store } = tempStore();
  try {
    store.set('/notes/a.md', 'A');
    store.set('/notes/sub/b.md', 'B');
    store.set('/other/c.md', 'C');

    assert.equal(store.renamePath('/notes', '/archive', true), 2);
    assert.equal(store.get('/notes/a.md'), null);
    assert.equal(store.get('/notes/sub/b.md'), null);
    assert.equal(store.get('/archive/a.md').content, 'A');
    assert.equal(store.get('/archive/sub/b.md').content, 'B');
    assert.equal(store.get('/other/c.md').content, 'C');

    assert.equal(store.renamePath('/archive/a.md', '/archive/a-renamed.md', false), 1);
    assert.equal(store.get('/archive/a.md'), null);
    assert.equal(store.get('/archive/a-renamed.md').content, 'A');

    assert.equal(store.removePath('/archive/sub', true), 1);
    assert.equal(store.get('/archive/sub/b.md'), null);
    assert.equal(store.get('/other/c.md').content, 'C');

    assert.equal(store.removePath('/archive/a-renamed.md', false), 1);
    assert.equal(store.get('/archive/a-renamed.md'), null);
    assert.equal(store.get('/other/c.md').content, 'C');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('clear removes every cached draft and corrupted files are ignored', () => {
  const { root, store } = tempStore();
  try {
    store.set('/notes/a.md', 'A');
    store.set('/notes/b.md', 'B');
    const before = fs.readdirSync(store.directory).sort();
    assert.equal(before.length, 2);

    store.clear();
    assert.equal(store.get('/notes/a.md'), null);
    assert.equal(store.get('/notes/b.md'), null);
    assert.equal(fs.existsSync(store.directory), false);

    fs.mkdirSync(store.directory, { recursive: true });
    fs.writeFileSync(path.join(store.directory, 'corrupt.json'), 'not json', 'utf8');
    store.set('/notes/c.md', 'C');
    assert.equal(store.get('/notes/c.md').content, 'C');
    assert.equal(store.renamePath('/notes', '/archive', true), 1);
    assert.equal(store.get('/archive/c.md').content, 'C');
    assert.equal(store.get('/notes/c.md'), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
