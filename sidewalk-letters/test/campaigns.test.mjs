import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { buildPrompt, buildLinks } from '../worker/logic.js';
import { CAMPAIGNS, campaignOf } from '../worker/campaigns.js';

const kv = (val) => ({ get: async (k) => (k === 'examples' ? val : null), put: async () => {} });
const env = { CONTACTS: '{"a":{"name":"x","role":"y","salutation":"z","wa":"972500000000"}}', CAPS: kv('[{"caption":"c"}]'), AI: { run: async () => ({ response: '' }) } };
const get = (p) => worker.fetch(new Request('https://w.test' + p), env);

test('default and /c/<id> serve the page; unknown campaign is 404', async () => {
  assert.equal((await get('/')).status, 200);
  const r = await get('/c/sidewalks');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<canvas/);
  assert.equal((await get('/c/nope')).status, 404);
  assert.equal((await get('/c/..%2fx')).status, 404);
});
test('recipients and examples are per campaign; unknown campaign rejected', async () => {
  assert.equal((await (await get('/recipients?c=sidewalks')).json()).campaign.title, CAMPAIGNS.sidewalks.title);
  assert.equal((await get('/recipients?c=nope')).status, 404);
  assert.equal((await (await get('/examples?c=sidewalks')).json()).items.length, 1);
  assert.deepEqual((await (await get('/examples?c=nope')).json()).items, []);
});
test('draft requires a known campaign', async () => {
  const mk = (campaign) => worker.fetch(new Request('https://w.test/draft', { method: 'POST', headers: { Origin: 'https://sidewalk-letters.reihlinstinct.workers.dev', 'Content-Type': 'application/json' }, body: JSON.stringify({ campaign, recipients: ['a'] }) }), env);
  assert.equal((await mk('nope')).status, 400);
});
test('campaign topic and subject drive the prompt and mail link', () => {
  const camp = { ...CAMPAIGNS.sidewalks, topic: 'TOPIC-X', subject: 'SUBJ-X' };
  const c = { a: { salutation: 's', role: 'r', email: 'a@x.test' } };
  assert.match(buildPrompt({ recipients: ['a'], personas: [], name: '', area: '', note: '' }, c, camp).system, /TOPIC-X/);
  assert.match(buildLinks(c.a, 't', camp).email, /subject=SUBJ-X/);
  assert.equal(campaignOf('zzz'), null);
});
