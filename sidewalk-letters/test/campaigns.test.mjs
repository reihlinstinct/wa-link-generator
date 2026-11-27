import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { buildPrompt, buildLinks, fallbackLetter, validateInput, validateLetter, PERSONAS } from '../worker/logic.js';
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
  const mk = (campaign) => worker.fetch(new Request('https://w.test/draft', { method: 'POST', headers: { Origin: 'https://sidewalk-letters.reihlinstinct.workers.dev', 'Content-Type': 'application/json' }, body: JSON.stringify({ campaign, recipients: ['a'], gender: 'n' }) }), env);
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
    const d = await worker.fetch(new Request('https://w.test/draft', { method: 'POST', headers: { Origin: 'https://sidewalk-letters.reihlinstinct.workers.dev', 'Content-Type': 'application/json' }, body: JSON.stringify({ campaign: 'sidewalks', recipients: ['b'], gender: 'n' }) }), two);
    assert.equal(d.status, 400);
    camp.recipients = undefined;
    assert.deepEqual((await (await worker.fetch(new Request('https://w.test/recipients?c=sidewalks'), two)).json()).recipients, []);
    camp.recipients = 'a';
    assert.deepEqual((await (await worker.fetch(new Request('https://w.test/recipients?c=sidewalks'), two)).json()).recipients, []);
  } finally { camp.recipients = saved; }
});
test('examples match the visitor area: matched first and flagged, unmatched stay but unflagged', async () => {
  const items = JSON.stringify([
    { caption: 'a', streets: ['רחוב חרל״פ'] },
    { caption: 'b', streets: ['הפורצים'] },
    { caption: 'c' },
  ]);
  const e = { ...two, CAPS: { get: async () => items, put: async () => {} } };
  const q = (p) => worker.fetch(new Request('https://w.test/examples?c=sidewalks' + p), e);
  const matched = (await (await q('&area=' + encodeURIComponent('חרל״פ 60'))).json()).items;
  assert.equal(matched[0].caption, 'a');
  assert.equal(matched[0].matched, true);
  assert.equal(matched[1].matched, undefined);
  // no area -> nothing is flagged, order preserved
  const plain = (await (await q('')).json()).items;
  assert.deepEqual(plain.map((x) => x.caption), ['a', 'b', 'c']);
  assert.ok(plain.every((x) => x.matched === undefined));
  // tiny areas must never match (bidirectional substring floor)
  const tiny = (await (await q('&area=' + encodeURIComponent('ח'))).json()).items;
  assert.ok(tiny.every((x) => x.matched === undefined));
});
test('a matched item beyond the first six is not dropped by the cap', async () => {
  const items = JSON.stringify([...Array.from({ length: 6 }, (_, i) => ({ caption: 'n' + i })), { caption: 'hit', streets: ['חרל״פ'] }]);
  const e = { ...two, CAPS: { get: async () => items, put: async () => {} } };
  const r = await (await worker.fetch(new Request('https://w.test/examples?c=sidewalks&area=' + encodeURIComponent('רחוב חרל״פ 40')), e)).json();
  assert.equal(r.items[0].caption, 'hit');
  assert.equal(r.items[0].matched, true);
  assert.equal(r.items.length, 6);
});
test('recipients serves the campaign known-street suggestions', async () => {
  const r = await (await worker.fetch(new Request('https://w.test/recipients?c=sidewalks'), two)).json();
  assert.ok(Array.isArray(r.campaign.knownStreets));
  assert.ok(r.campaign.knownStreets.length > 3);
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
  const draft = (campaign) => worker.fetch(new Request('https://w.test/draft', { method: 'POST', headers: { Origin: 'https://sidewalk-letters.reihlinstinct.workers.dev', 'Content-Type': 'application/json' }, body: JSON.stringify({ campaign, recipients: ['a'], gender: 'n' }) }), e);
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

test('radak campaign: own recipients, personas, prompt and fallback; sidewalks unchanged', async () => {
  const contacts = { lion: { name: 'משה ליאון', role: 'ראש העיר' }, king: { name: 'אריה קינג', role: 'סגן ראש העיר' }, sasson: { name: 'אילן ששון', role: 'הממונה על האכיפה' }, bibi: { name: 'ניר ביבי', role: 'אכיפה' } };
  const radak = campaignOf('radak');
  assert.deepEqual(radak.recipients, ['lion', 'king']);
  assert.ok(!Object.hasOwn(radak.personas, 'transit'));
  assert.deepEqual(Object.keys(PERSONAS), Object.keys(CAMPAIGNS.sidewalks.personas));
  // enforcement contacts are not accepted for the thank-you campaign
  assert.equal(validateInput({ recipients: ['sasson'] }, ['lion', 'king'], radak).error, 'bad_recipients');
  // a sidewalk persona id is dropped, a radak one kept
  const v = validateInput({ recipients: ['lion'], personas: ['transit', 'family'] }, ['lion', 'king'], radak).value;
  assert.deepEqual(v.personas, ['family']);
  const p = buildPrompt(v, contacts, radak);
  assert.match(p.system, /Radak/);
  assert.match(p.system, /Do NOT ask for enforcement or bollards/);
  assert.ok(!/bollards \(or|written עמודים/.test(p.system));
  assert.match(p.user, /הרכיבה עם הילדים היא חלק מהשגרה שלנו/);
  for (const length of ['short', 'long']) for (let variant = 0; variant < 2; variant++) {
    const t = fallbackLetter({ ...v, length, area: '' }, contacts.king, variant, radak);
    assert.match(t, /^היי אריה, תודה על שביל האופניים ברחוב רד״ק\./);
    assert.match(t, /רשת שבילים|שבילים כאלה/);
    assert.ok(!/אכיפה|עמודים|מדרכ/.test(t), t);
    assert.equal(validateLetter(t), true, t);
  }
});
test('radak page and recipients endpoint serve the campaign config', async () => {
  const env = { CONTACTS: JSON.stringify({ lion: { name: 'א', role: 'ר' }, king: { name: 'ב', role: 'ס' }, sasson: { name: 'ג', role: 'ה' } }), CAPS: { get: async () => null, put: async () => {} }, AI: {} };
  const page = await worker.fetch(new Request('https://w.test/c/radak'), env);
  assert.equal(page.status, 200);
  const r = await (await worker.fetch(new Request('https://w.test/recipients?c=radak'), env)).json();
  assert.equal(r.campaign.title, 'תודה על השביל ברד״ק');
  assert.deepEqual(r.recipients.map((x) => x.id), ['lion', 'king']);
  assert.ok(r.personas.some((x) => x.id === 'cyclist') && !r.personas.some((x) => x.id === 'transit'));
  assert.deepEqual(r.campaign.knownStreets, []);
});
test('radak validator needs the street named and rejects newness claims; sidewalks unaffected', () => {
  const radak = campaignOf('radak');
  const good = 'היי משה, תודה על השביל ברחוב רד״ק. חשוב לנו שתמשיכו לפתח רשת שבילים בטוחה ורציפה בירושלים. תודה';
  assert.equal(validateLetter(good, radak), true);
  assert.equal(validateLetter(good.replace('רחוב רד״ק', 'העיר'), radak), false);
  assert.equal(validateLetter(good.replace('השביל', 'השביל החדש'), radak), false);
  assert.equal(validateLetter(good.replace('רחוב רד״ק', 'העיר')), true); // no campaign: generic rules only
});

test('radak validator: reviewer-known invented newness and usage forms are rejected; benefit and wishes pass (best-effort pattern check)', () => {
  const radak = campaignOf('radak');
  const mk = (mid) => `היי משה, תודה על השביל ברחוב רד״ק. ${mid} נשמח שתמשיכו לפתח רשת שבילים בטוחה ורציפה בירושלים!`;
  for (const bad of ['זה שביל חדש ואנחנו שמחים.', 'שנפתח לאחרונה והוא מצוין.', 'המון אנשים משתמשים בו.', 'כבר עשרות רוכבים עוברים בו.', 'כולם נהנים ממנו.', 'הרבה משפחות נהנות ממנו.', 'שביל אופניים חדש ברחוב.', 'הוא נחנך השנה.']) {
    assert.equal(validateLetter(mk(bad), radak), false, bad);
  }
  for (const good of ['שביל כזה עוזר להרבה אנשים לרכוב בבטחה.', 'נשמח לעוד שבילים חדשים בעיר.', 'הרבה אנשים ירכבו בו בבטחה.', 'הרכיבה עם הילדים היא חלק מהשגרה שלנו.']) {
    assert.equal(validateLetter(mk(good), radak), true, good);
  }
});
test('radak static fallback: every persona subset, length and variant passes the campaign validator (no invented claim)', () => {
  const radak = campaignOf('radak');
  const ids = ['lion', 'king'];
  const contacts = { lion: { name: 'משה ליאון', role: 'ראש העיר' } };
  const keys = Object.keys(radak.personas);
  for (let m = 0; m < 1 << keys.length; m++) {
    const personas = keys.filter((_, i) => m & (1 << i));
    for (const length of ['short', 'long']) for (const variant of [0, 1]) {
      const input = validateInput({ recipients: ['lion'], personas, length }, ids, radak).value;
      const fb = fallbackLetter(input, contacts.lion, variant, radak);
      assert.equal(validateLetter(fb, radak), true, `${personas} ${length} ${variant}: ${fb}`);
    }
  }
});
