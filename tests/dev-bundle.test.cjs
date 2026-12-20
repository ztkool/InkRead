const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

test(
  'macOS development Electron app is branded as InkRead',
  { skip: process.platform !== 'darwin' },
  () => {
    const executable = require('electron');
    const appBundle = path.resolve(path.dirname(executable), '..', '..');
    assert.equal(path.basename(appBundle), 'InkRead.app');

    const plistPath = path.join(appBundle, 'Contents', 'Info.plist');
    const plistValues = execFileSync(
      '/usr/libexec/PlistBuddy',
      [
        '-c',
        'Print :CFBundleName',
        '-c',
        'Print :CFBundleDisplayName',
        plistPath,
      ],
      { encoding: 'utf8' },
    )
      .trim()
      .split('\n');
    assert.deepEqual(plistValues, ['InkRead', 'InkRead']);
  },
);
