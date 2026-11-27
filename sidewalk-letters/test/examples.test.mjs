import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const kv = (val) => ({ get: async () => val, put: async () => {} });
const env = (examples) => ({ CONTACTS: '{"a":{"name":"x","role":"y","salutation":"z"}}', CAPS: kv(examples), AI: {} });
const call = async (examples) => {
  const r = await worker.fetch(new Request('https://w.test/examples'), env(examples));
  return r.json();
};

test('examples default empty when KV has nothing', async () => {
  assert.deepEqual((await call(null)).items, []);
});
test('examples ignore malformed KV', async () => {
  assert.deepEqual((await call('not json')).items, []);
});
test('examples cap length/count, drop foreign image hosts, keep text as data', async () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ caption: 'c'.repeat(500), note: 'n'.repeat(500), case_no: '1'.repeat(80), image: i === 0 ? 'https://evil.test/x.jpg' : 'https://reihlinstinct.github.io/wa-link-generator/sidewalk-letters/img/a.jpg' }));
  const { items } = await call(JSON.stringify(many));
  assert.equal(items.length, 6);
  assert.equal(items[0].caption.length, 200);
  assert.equal(items[0].note.length, 200);
  assert.equal(items[0].case_no.length, 30);
  assert.equal(items[0].image, undefined);
  assert.ok(items[1].image.startsWith('https://reihlinstinct.github.io/'));
});
test('examples never expose helper fields', async () => {
  const { items } = await call(JSON.stringify([{ caption: 'ok', _sha256: 'abc', secret: 'x' }]));
  assert.deepEqual(Object.keys(items[0]).sort(), ['caption']);
});

import { areaMatches, normArea } from '../worker/logic.js';
import { readFileSync } from 'node:fs';
test('areaMatches: quote variants, whole words, no short false matches', () => {
  assert.equal(areaMatches('חרל"פ', ['רחוב חרל״פ']), true);
  assert.equal(areaMatches("רחוב חרל״פ", ['חרל״פ']), true);
  assert.equal(areaMatches('בן', ['בן סרוק']), false);
  assert.equal(areaMatches('פייר', ['פייר קניג']), true);
  assert.equal(areaMatches('פי', ['פייר קניג']), false);
  assert.equal(areaMatches('הפורצים', ['הפלמ״ח']), false);
  assert.equal(areaMatches('', ['חרל״פ']), false);
  assert.equal(normArea('רחוב  הפורצים'), 'הפורצים');
});
test('/examples returns matched flag for ASCII-quoted area and output content', async () => {
  const items = [{ caption: 'א', streets: ['חרל״פ'] }, { caption: 'ב', streets: ['הפורצים'] }];
  const e = env(JSON.stringify(items));
  const r = await worker.fetch(new Request('https://x/examples?c=sidewalks&area=' + encodeURIComponent('חרל"פ')), e);
  const j = await r.json();
  assert.equal(j.items[0].caption, 'א'); assert.equal(j.items[0].matched, true); assert.equal(j.items[1].matched, undefined);
});
test('client clears stale examples before fetching and on failure/empty', () => {
  const src = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('async function loadExamples'));
  assert.ok(fn.indexOf('clearEx();') < fn.indexOf('await fetch'));
  assert.ok(/!r\.ok\) \{ if \(seq === exSeq\) clearEx/.test(fn));
  assert.ok(/items\.length\) \{ clearEx/.test(fn));
  assert.ok(/catch \{ if \(seq === exSeq\) clearEx/.test(fn));
});
