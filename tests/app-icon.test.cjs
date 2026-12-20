const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const iconDirectory = path.join(__dirname, '..', 'assets', 'icons');

test('application icon assets are present for desktop platforms', () => {
  for (const fileName of ['icon.svg', 'icon.png', 'icon.icns', 'icon.ico']) {
    const stat = fs.statSync(path.join(iconDirectory, fileName));
    assert.ok(stat.size > 0, `${fileName} should not be empty`);
  }

  const png = fs.readFileSync(path.join(iconDirectory, 'icon.png'));
  assert.deepEqual(
    [...png.subarray(0, 8)],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  );
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 1024);

  const icns = fs.readFileSync(path.join(iconDirectory, 'icon.icns'));
  assert.equal(icns.subarray(0, 4).toString('ascii'), 'icns');

  const ico = fs.readFileSync(path.join(iconDirectory, 'icon.ico'));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.ok(ico.readUInt16LE(4) >= 7);
});
