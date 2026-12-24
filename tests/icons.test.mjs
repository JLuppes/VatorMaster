import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url));

// a PNG holds its width and height at bytes 16 and 20
const size = (name) =>
{
    const png = read(`public/${name}`);
    return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
};

test('every home screen icon exists at the size the manifest gives', () =>
{
    const { icons } = JSON.parse(read('public/manifest.json'));
    assert.ok(icons.length);
    for (const icon of icons)
        assert.equal(size(icon.src), icon.sizes, icon.src);
});

test('the page links the manifest and the iPhone icon', () =>
{
    const page = read('index.html').toString();
    assert.match(page, /rel="manifest" href="\.\/manifest\.json"/);
    assert.match(page, /rel="apple-touch-icon" href="\.\/apple-touch-icon\.png"/);
    assert.equal(size('apple-touch-icon.png'), '180x180');
});
