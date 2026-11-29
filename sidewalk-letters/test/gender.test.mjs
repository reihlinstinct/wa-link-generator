import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { inferGender, firstGivenName, genderStats, CONFIDENCE } from '../worker/names.js';
import { buildPrompt, validateInput, validateLetter, parseLetters } from '../worker/logic.js';

const ORIGIN = 'https://sidewalk-letters.reihlinstinct.workers.dev';
const contacts = { lion: { name: 'משה ליאון', role: 'ראש העיר', salutation: 'מר משה ליאון', wa: '972500000000' } };
const ids = ['lion'];
function mkEnv(reply, calls) {
  return { CONTACTS: JSON.stringify(contacts), CAPS: { get: async () => null, put: async () => {} }, AI: { run: async () => { calls.n++; return { response: reply }; } } };
}
const draft = (env, extra) => worker.fetch(new Request('https://w.test/draft', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({ campaign: 'sidewalks', recipients: ['lion'], ...extra }) }), env);

test('inferGender: confident masculine and feminine names, honorifics and surnames ignored', () => {
  assert.equal(inferGender('דוד'), 'm');
  assert.equal(inferGender('David'), 'm');
  assert.equal(inferGender('מר דוד כהן'), 'm');
  assert.equal(inferGender('ד״ר מיכל לוי'), 'f');
  assert.equal(inferGender('Dana'), 'f');
  assert.equal(firstGivenName('גב׳ שרה'), 'שרה');
});
test('inferGender: unisex, mixed, unknown, empty and foreign-unknown names are NOT guessed', () => {
  for (const n of ['נועם', 'יובל', 'שחר', 'גל', 'אריאל', 'דניאל', 'טל', 'עדי', 'Xyz', 'John', '', '   ', 'מר', '12345']) assert.equal(inferGender(n), null, n);
});
test('hyphenated names: used only when every part is confident and agrees, else ask', () => {
  assert.equal(inferGender('דוד-משה'), 'm');
  assert.equal(inferGender('מיכל־שרה'), 'f');
  assert.equal(inferGender('דוד-מיכל'), null);
  assert.equal(inferGender('דוד-נועם'), null);
  assert.equal(inferGender('דוד-Xyz'), null);
  assert.equal(inferGender('ד״ר דוד-משה כהן'), 'm');
});
test('identical-spelling verb (אני חווה) is valid in both genders, no needless rejection', () => {
  const base = 'היי משה, המדרכות ברחביה חסומות במכוניות חונות. אני חווה את זה כל יום ואבקש עמודים ואכיפה עקבית נגד חניה על מדרכות. תודה';
  for (const g of ['m', 'f']) assert.equal(validateLetter(base, undefined, g), true, g);
  assert.equal(validateLetter(base.replace('אני חווה', 'אני מסתובב'), undefined, 'f'), false);
  assert.equal(validateLetter(base.replace('אני חווה', 'אני מסתובבת'), undefined, 'm'), false);
});
test('genderStats: probability from the Israeli population counts, Latin spellings map to the Hebrew name', () => {
  assert.ok(genderStats('דוד').pFemale < 0.001);
  assert.ok(genderStats('David').pFemale < 0.001);
  assert.ok(genderStats('מיכל').pFemale > 0.99);
  const n = genderStats('נועם');
  assert.ok(n.pFemale > 0.1 && n.pFemale < 0.9 && n.count > 1000);
  assert.equal(genderStats('Xyz'), null);
  assert.equal(CONFIDENCE, 0.9);
});
test('draft without gender and without a name asks, and does not call the model or count the request', async () => {
  const calls = { n: 0 };
  let puts = 0;
  const env = mkEnv('', calls); env.CAPS.put = async () => { puts++; };
  const r = await draft(env, {});
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { needGender: true, hasName: false });
  assert.equal(calls.n, 0); assert.equal(puts, 0);
});
test('draft with an ambiguous name asks; with a confident name it proceeds with that gender (David -> masculine)', async () => {
  const calls = { n: 0 };
  const amb = await (await draft(mkEnv('', calls), { name: 'נועם' })).json();
  assert.deepEqual(amb, { needGender: true, hasName: true });
  const good = 'היי משה, אני מסתובב ברחביה והמדרכות חסומות במכוניות חונות. אני מבקש עמודים ואכיפה עקבית נגד חניה על מדרכות. תודה';
  const reply = JSON.stringify({ letters: { lion: good } });
  const d = await (await draft(mkEnv(reply, calls), { name: 'דוד' })).json();
  assert.equal(d.gender, 'm'); assert.equal(d.genderSource, 'name'); assert.equal(d.source, 'ai');
  assert.match(d.letters[0].text, /אני מבקש/);
  assert.match(d.letters[0].text, /\nדוד$/);
});
test('an explicit visitor choice wins over the name, and is reported as chosen', async () => {
  const calls = { n: 0 };
  const good = 'היי משה, אני מסתובבת ברחביה והמדרכות חסומות במכוניות חונות. אני מבקשת עמודים ואכיפה עקבית נגד חניה על מדרכות. תודה';
  const d = await (await draft(mkEnv(JSON.stringify({ letters: { lion: good } }), calls), { name: 'דוד', gender: 'f' })).json();
  assert.equal(d.gender, 'f'); assert.equal(d.genderSource, 'chosen'); assert.equal(d.source, 'ai');
});
test('a model letter in the wrong gender (including the slash form) falls back to the template after the retry', async () => {
  const calls = { n: 0 };
  const wrong = 'היי משה, אני מסתובבת ברחביה והמדרכות חסומות במכוניות חונות. אני מבקשת עמודים ואכיפה עקבית נגד חניה על מדרכות. תודה';
  const d = await (await draft(mkEnv(JSON.stringify({ letters: { lion: wrong } }), calls), { name: 'דוד' })).json();
  assert.equal(d.source, 'template'); assert.equal(calls.n, 2);
  const slash = wrong.replace('מסתובבת', 'מסתובב/ת');
  assert.equal(validateLetter(slash, undefined, 'm'), false);
  assert.equal(validateLetter(slash, undefined, 'f'), false);
});
test('validateLetter per gender: matching forms pass, the other gender and neutral-mode participles are rejected', () => {
  const base = 'היי משה, המדרכות ברחביה חסומות במכוניות חונות. אני מבקש עמודים ואכיפה עקבית נגד חניה על מדרכות. תודה';
  const fem = base.replace('אני מבקש', 'אני מבקשת');
  assert.equal(validateLetter(base, undefined, 'm'), true);
  assert.equal(validateLetter(fem, undefined, 'm'), false);
  assert.equal(validateLetter(fem, undefined, 'f'), true);
  assert.equal(validateLetter(base, undefined, 'f'), false);
  assert.equal(validateLetter(base, undefined, 'n'), false);
  assert.equal(validateLetter(fem, undefined, 'n'), false);
  assert.equal(validateLetter(base.replace('אני מבקש', 'אבקש'), undefined, 'n'), true);
  // forms spelled the same in both genders are allowed in both
  assert.equal(validateLetter(base.replace('אני מבקש', 'אני רואה שצריך'), undefined, 'm'), true);
  assert.equal(validateLetter(base.replace('אני מבקש', 'אני רואה שצריך'), undefined, 'f'), true);
});
test('prompt carries the gender rule; neutral keeps the old neutral rule; the gender field is validated', () => {
  const mk = (gender) => buildPrompt(validateInput({ recipients: ['lion'], gender }, ids).value, contacts).system;
  assert.match(mk('m'), /The resident is male/);
  assert.match(mk('f'), /The resident is female/);
  assert.match(mk('n'), /Gender-neutral Hebrew only/);
  assert.equal(validateInput({ recipients: ['lion'], gender: 'x' }, ids).value.gender, '');
  assert.equal(validateInput({ recipients: ['lion'], gender: 'f' }, ids).value.gender, 'f');
});
test('parseLetters passes the gender through', () => {
  const t = 'היי משה, אני מסתובבת ברחביה והמדרכות חסומות במכוניות חונות. אני מבקשת עמודים ואכיפה עקבית נגד חניה על מדרכות. תודה';
  assert.ok(parseLetters({ letters: { lion: t } }, ['lion'], undefined, 'f'));
  assert.equal(parseLetters({ letters: { lion: t } }, ['lion'], undefined, 'm'), null);
});


test('template fallback reports neutral wording but preserves selected m/f for AI retries', async () => {
  for (const gender of ['m', 'f']) {
    const calls = { n: 0 };
    const env = mkEnv('', calls);
    const d = await (await draft(env, { gender })).json();
    assert.equal(d.source, 'template'); assert.equal(d.gender, 'n');
    assert.equal(d.genderSource, 'template'); assert.equal(d.selectedGender, gender);
    assert.equal(d.selectedGenderSource, 'chosen'); assert.equal(calls.n, 2);
    env.AI.run = async () => { throw new Error('offline failure'); };
    const failed = await (await draft(env, { gender })).json();
    assert.equal(failed.gender, 'n'); assert.equal(failed.selectedGender, gender);
  }
  const d = await (await draft(mkEnv('', { n: 0 }), { name: 'דוד' })).json();
  assert.equal(d.gender, 'n'); assert.equal(d.selectedGender, 'm');
  assert.equal(d.selectedGenderSource, 'name'); assert.equal(d.genderSource, 'template');
});

import { readFileSync } from 'node:fs';
import vm from 'node:vm';
test('wording UI hides template switch, keeps requested gender, and retains AI switching', () => {
  const src = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const start = src.indexOf('function wordingInfo(d)');
  const end = src.indexOf("$('f').addEventListener('submit'", start);
  const context = vm.createContext({
    chosenGender: '', GENDER_WORD: { m: 'לשון זכר', f: 'לשון נקבה', n: 'ניסוח ניטרלי' },
    el: (tag, attrs, text) => ({ tag, attrs, text, children: [], append(x) { this.children.push(x); }, addEventListener(event, fn) { this[event] = fn; } }),
    askGender: (done, current) => { context.current = current; done('f'); },
    submitDraft: (g) => { context.submitted = g; },
  });
  vm.runInContext(src.slice(start, end), context);
  for (const selectedGender of ['m', 'f']) {
    const bar = context.wordingInfo({ source: 'template', gender: 'n', genderSource: 'template', selectedGender });
    assert.match(bar.text, /ניטרלי/); assert.equal(bar.children.length, 0);
    assert.equal(context.chosenGender, selectedGender);
    // Even an old/cached template response must not offer the ineffective switch.
    assert.equal(context.wordingInfo({ source: 'template', gender: selectedGender }).children.length, 0);
  }
  const ai = context.wordingInfo({ source: 'ai', gender: 'm', genderSource: 'name', selectedGender: 'm' });
  assert.match(ai.text, /לשון זכר/); assert.match(ai.text, /לפי השם/);
  assert.equal(ai.children.length, 1); ai.children[0].click();
  assert.equal(context.current, 'm'); assert.equal(context.submitted, 'f');
  assert.equal(context.chosenGender, 'f');
});
