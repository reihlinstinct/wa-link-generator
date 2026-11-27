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
  assert.equal((await get('/examples?c=nope')).status, 404);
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

const two = { CONTACTS: '{"a":{"name":"x","role":"y","salutation":"z"},"b":{"name":"q","role":"y","salutation":"z"}}', CAPS: { get: async () => null, put: async () => {} }, AI: {} };
test('a campaign exposes only its own recipient allowlist, not every contact', async () => {
  const camp = CAMPAIGNS.sidewalks;
  const saved = camp.recipients;
  camp.recipients = ['a', 'ghost'];
  try {
    const r = await (await worker.fetch(new Request('https://w.test/recipients?c=sidewalks'), two)).json();
    assert.deepEqual(r.recipients.map((x) => x.id), ['a']);
    const d = await worker.fetch(new Request('https://w.test/draft', { method: 'POST', headers: { Origin: 'https://sidewalk-letters.reihlinstinct.workers.dev', 'Content-Type': 'application/json' }, body: JSON.stringify({ campaign: 'sidewalks', recipients: ['b'] }) }), two);
    assert.equal(d.status, 400);
    camp.recipients = undefined;
    assert.deepEqual((await (await worker.fetch(new Request('https://w.test/recipients?c=sidewalks'), two)).json()).recipients, []);
    camp.recipients = 'a';
    assert.deepEqual((await (await worker.fetch(new Request('https://w.test/recipients?c=sidewalks'), two)).json()).recipients, []);
  } finally { camp.recipients = saved; }
});
test('examples KV that is not an array or valid JSON yields no items', async () => {
  for (const v of ['{"caption":"x"}', '"str"', 'null', '123', '{bad']) {
    const e = { ...two, CAPS: { get: async () => v, put: async () => {} } };
    assert.deepEqual((await (await worker.fetch(new Request('https://w.test/examples?c=sidewalks'), e)).json()).items, []);
  }
});

test('non-object CONTACTS is a controlled 500, not a throw', async () => {
  for (const c of ['null', '[]', '"x"', '5', '{bad']) {
    const r = await worker.fetch(new Request('https://w.test/recipients?c=sidewalks'), { ...two, CONTACTS: c });
    assert.equal(r.status, 500);
    assert.equal((await r.json()).error, 'server_config');
  }
});
test('HTML responses carry a CSP header with frame-ancestors none', async () => {
  for (const p of ['/', '/c/sidewalks']) {
    const csp = (await get(p)).headers.get('Content-Security-Policy');
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /script-src 'self'/);
  }
});

test('AI failure: default campaign uses its template, a campaign without fallback gets 503', async () => {
  const e = { CONTACTS: '{"a":{"name":"x","role":"y","salutation":"z"}}', CAPS: { get: async () => null, put: async () => {} }, AI: { run: async () => { throw new Error('quota'); } } };
  const draft = (campaign) => worker.fetch(new Request('https://w.test/draft', { method: 'POST', headers: { Origin: 'https://sidewalk-letters.reihlinstinct.workers.dev', 'Content-Type': 'application/json' }, body: JSON.stringify({ campaign, recipients: ['a'] }) }), e);
  const savedR = CAMPAIGNS.sidewalks.recipients; CAMPAIGNS.sidewalks.recipients = ['a'];
  CAMPAIGNS.other = { ...CAMPAIGNS.sidewalks, topic: 'OTHER', fallback: false, recipients: ['a'] };
  try {
    const d = await draft('sidewalks');
    assert.equal(d.status, 200);
    assert.equal((await d.json()).source, 'template');
    const o = await draft('other');
    assert.equal(o.status, 503);
    assert.equal((await o.json()).error, 'unavailable');
  } finally { delete CAMPAIGNS.other; CAMPAIGNS.sidewalks.recipients = savedR; }
});

test('all five contacts can be selected together (the default selection), six cannot', async () => {
  const { validateInput } = await import('../worker/logic.js');
  const five = ['a', 'b', 'c', 'd', 'e'];
  assert.equal(validateInput({ recipients: five }, five).value.recipients.length, 5);
  assert.ok(validateInput({ recipients: [...five, 'f'] }, [...five, 'f']).error);
});

test('names or roles with a straight double quote are given to the model with gershayim so its JSON stays valid', async () => {
  const { buildPrompt } = await import('../worker/logic.js');
  const c = { a: { name: 'א', salutation: 'מר א', role: 'סמנכ"ל וראש מינהל' } };
  const { user } = buildPrompt({ recipients: ['a'], personas: [], name: '', area: '', note: '' }, c, CAMPAIGNS.sidewalks);
  assert.ok(!user.includes('"'));
  assert.ok(user.includes('סמנכ\u05f4ל'));
});

test('parseLetters rejects model JSON broken by an unescaped quote (so the title fix matters), accepts the valid form', async () => {
  const { parseLetters } = await import('../worker/logic.js');
  const ok = 'שלום רב, אני פונה אליך בנושא חסימת מדרכות בשכונה שלנו ואבקש לחזק את האכיפה ואת ההגנה על הולכי הרגל. תודה על הטיפול.';
  const broken = `{"letters":{"a":"${ok} סמנכ"ל נכבד"}}`;
  assert.equal(parseLetters(broken, ['a']), null);
  assert.deepEqual(parseLetters({ letters: { a: ok } }, ['a']), { a: ok });
  assert.deepEqual(parseLetters(`{"letters":{"a":"${ok}"}}`, ['a']), { a: ok });
});
