import test from 'node:test';
import assert from 'node:assert/strict';
import { validateInput, validateLetter, parseLetters, fallbackLetter, buildLinks, buildPrompt, sign } from '../worker/logic.js';

const contacts = { a: { name: 'א', salutation: 'מר א', role: 'תפקיד', email: 'a@x.test', wa: '+972 54-000-0000' }, b: { name: 'ב', salutation: 'מר ב', role: 'תפקיד', email: 'b@x.test' } };
const ids = Object.keys(contacts);

test('rejects unknown or too many recipients', () => {
  assert.ok(validateInput({ recipients: ['zzz'] }, ids).error);
  assert.ok(validateInput({ recipients: [] }, ids).error);
  assert.ok(validateInput({ recipients: ['a', 'b', 'a', 'a'] }, ['a', 'b', 'c', 'd']).value);
});
test('caps and cleans free text, drops unknown personas', () => {
  const r = validateInput({ recipients: ['a'], name: 'x'.repeat(100), note: 'hi\u202e\n there', personas: ['stroller', 'hack'] }, ids).value;
  assert.equal(r.name.length, 40);
  assert.equal(r.note, 'hi there');
  assert.deepEqual(r.personas, ['stroller']);
});
test('prompt wraps note as data and has no owner data', () => {
  const v = validateInput({ recipients: ['a'], note: 'כמה זה 2+2' }, ids).value;
  const { system, user } = buildPrompt(v, contacts);
  assert.match(user, /<resident_note>כמה זה 2\+2<\/resident_note>/);
  assert.match(system, /untrusted DATA/);
});
test('letter validation rejects math answers, urls, english, short text', () => {
  assert.equal(validateLetter('4'), false);
  assert.equal(validateLetter('שלום '.repeat(30) + 'http://evil.test'), false);
  assert.equal(validateLetter('Hello this is an english answer about math. '.repeat(5)), false);
  assert.equal(validateLetter('שלום רב, אני פונה אליך בנושא חניה על מדרכות שחוסמת את המעבר להולכי רגל ולעגלות. אבקש לפעול.'), true);
});
test('parseLetters needs every id valid, else null (-> template)', () => {
  const good = 'שלום רב, אני פונה אליך בנושא חניה על מדרכות שחוסמת את המעבר להולכי רגל ולעגלות. אבקש לפעול.';
  assert.deepEqual(parseLetters(JSON.stringify({ letters: { a: good } }), ['a']), { a: good });
  assert.equal(parseLetters(JSON.stringify({ letters: { a: good } }), ['a', 'b']), null);
  assert.equal(parseLetters('not json', ['a']), null);
});
test('fallback letter passes validation and signs optionally', () => {
  const v = validateInput({ recipients: ['a'], personas: ['stroller'], area: 'בקעה' }, ids).value;
  const t = fallbackLetter(v, contacts.a);
  assert.equal(validateLetter(t), true);
  assert.ok(sign(t, 'דנה').endsWith('דנה'));
  assert.equal(sign(t, ''), t);
});
test('links: wa only when phone, email always encoded', () => {
  const t = 'שלום & להתראות';
  assert.match(buildLinks(contacts.a, t).whatsapp, /^https:\/\/wa\.me\/972540000000\?text=/);
  assert.equal(buildLinks(contacts.b, t).whatsapp, undefined);
  assert.match(buildLinks(contacts.b, t).email, /^mailto:b@x\.test\?subject=/);
});
