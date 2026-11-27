import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignOf } from '../worker/campaigns.js';
import { validateInput, validateLetter, parseLetters, fallbackLetter, buildLinks, buildPrompt, sign, PERSONAS, firstNameOf } from '../worker/logic.js';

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
test('letter validation rejects corrupted glyphs from the model', () => {
  assert.equal(validateLetter('היי משה, יש הרבה מכוניות ש\uFFFDוסמות מדרכות ומקשות על הולכי הרגל בשכונה שלנו כל יום מחדש.'), false);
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
test('fallback: natural greeting by first name, no slash forms, no ceremonial opening', () => {
  const v = validateInput({ recipients: ['a'], personas: ['stroller'], area: 'בקעה' }, ids).value;
  const t = fallbackLetter(v, { name: 'משה ליאון', salutation: 'ראש העיר מר משה ליאון', role: 'ראש העיר' });
  assert.match(t, /^היי משה,/);
  assert.ok(!t.includes('/'));
  for (const bad of ['פנייתי זו', 'שלום רב', 'בברכה', 'מר משה']) assert.ok(!t.includes(bad), bad); // the role (ראש העיר) is intentionally named in the ask
});
test('fallback is valid and natural for every persona, none and multi, both lengths', () => {
  const all = [undefined, ...Object.keys(PERSONAS), ['stroller', 'walker']];
  for (const p of all) {
    for (const length of ['short', 'long']) {
      const v = validateInput({ recipients: ['a'], personas: p ? [].concat(p) : [], area: 'חרל״פ', length }, ids).value;
      const t = fallbackLetter(v, { name: 'משה ליאון', salutation: 'ראש העיר מר משה ליאון', role: 'ראש העיר' });
      assert.equal(validateLetter(t), true, `${p} ${length}: ${t}`);
      assert.match(t, /^היי משה,/);
      assert.ok(!t.includes('/'), t);
    }
  }
});
test('fallback persona sentences are neutral whole sentences, never raw-label predicates', () => {
  const mk = (personas) => fallbackLetter(validateInput({ recipients: ['a'], personas }, ids).value, contacts.a);
  assert.match(mk(['happy_bollards']), /העמודים שהותקנו עושים שינוי אמיתי, ועוד כאלה יעזרו מאוד/);
  assert.ok(!mk(['happy_bollards']).includes('אני שמח'));
  assert.match(mk(['frustrated_enforcement']), /חוסר האכיפה מתסכל מאוד\./);
  assert.ok(!mk(['frustrated_enforcement']).includes('אני מתוסכל'));
  assert.match(mk(['transit']), /התחבורה הציבורית היא הדרך שלי להתנייד/);
  assert.match(mk(['stroller']), /המדרכה היא הדרך היחידה שלי להתקדם עם העגלה\./);
});
test('fallback ask fits the recipient responsibility without naming the role', () => {
  const mk = (role) => fallbackLetter(validateInput({ recipients: ['a'] }, ids).value, { name: 'א', role });
  assert.match(mk('הממונה על האכיפה'), /אכיפה/);
  assert.ok(!mk('הממונה על האכיפה').includes('הממונה'));
  assert.match(mk('ראש העיר'), /עמודים/);
  assert.ok(!mk('ראש העיר').includes('ראש העיר'));
});
test('multi-persona selection composes one coherent identity', () => {
  const t = fallbackLetter(validateInput({ recipients: ['a'], personas: ['stroller', 'elderly'] }, ids).value, contacts.a);
  assert.match(t, /אני אדם מבוגר, והנכדים שלי יוצאים איתי בעגלה\./);
  assert.ok(!t.includes('הורה לילד'), t);
  const p = buildPrompt(validateInput({ recipients: ['a'], personas: ['stroller', 'elderly'] }, ids).value, contacts);
  assert.match(p.system, /ONE coherent identity/);
  assert.match(p.user, /אני אדם מבוגר, והנכדים שלי יוצאים איתי בעגלה/); // the model gets the composed identity, not raw labels
  assert.ok(!p.user.includes('הורה לילד בעגלה'));
});
test('composition holds across permutations and 3/4 selections; both moods kept as one contrast', () => {
  const composed = (personas) => buildPrompt(validateInput({ recipients: ['a'], personas }, ids).value, contacts).user;
  for (const perm of [['elderly', 'stroller'], ['stroller', 'elderly'], ['elderly', 'stroller', 'transit'], ['transit', 'stroller', 'elderly', 'disabled']]) {
    const u = composed(perm);
    assert.match(u, /אני אדם מבוגר, והנכדים שלי יוצאים איתי בעגלה/);
    assert.ok(!u.includes('הורה לילד בעגלה'), u);
  }
  const moods = composed(['happy_bollards', 'frustrated_enforcement']);
  assert.ok(!moods.includes('שמח שהותקנו עמודים'));
  assert.match(moods, /העמודים שהותקנו עושים שינוי אמיתי, ובכל זאת חוסר האכיפה מתסכל מאוד\./);
  // moods-only selection: no broken empty identity sentence in the fallback
  const fbMoods = fallbackLetter(validateInput({ recipients: ['a'], personas: ['happy_bollards', 'frustrated_enforcement'] }, ids).value, contacts.a);
  assert.ok(!fbMoods.includes('אני .'), fbMoods);
  assert.match(fbMoods, /^היי א, העמודים שהותקנו עושים שינוי אמיתי, ובכל זאת חוסר האכיפה מתסכל מאוד\. המדרכות/);
  assert.equal(validateLetter(fbMoods), true);
  const fb = fallbackLetter(validateInput({ recipients: ['a'], personas: ['stroller', 'elderly', 'transit'] }, ids).value, contacts.a);
  assert.match(fb, /אני אדם מבוגר, והנכדים שלי יוצאים איתי בעגלה\./);
  assert.match(fb, /התחבורה הציבורית/); // third selection is kept
  assert.equal(validateLetter(fb), true);
  // mixed selection with both moods dropped: remaining aspects are proper phrases, never raw labels
  const mixed = fallbackLetter(validateInput({ recipients: ['a'], personas: ['stroller', 'happy_bollards', 'frustrated_enforcement', 'disabled'] }, ids).value, contacts.a);
  assert.match(mixed, /המדרכה היא הדרך היחידה שלי להתקדם עם העגלה\. אני אדם עם מוגבלות\./);
  assert.ok(!mixed.includes('הורה לילד'), mixed);
  assert.match(mixed, /אני אדם עם מוגבלות\. העמודים שהותקנו עושים שינוי אמיתי, ובכל זאת חוסר האכיפה מתסכל מאוד\./); // both moods kept, after the identity
  assert.equal(validateLetter(mixed), true);
});
test('bus-boarding clause appears only for the transit persona, never invented for others', () => {
  const long = (personas) => fallbackLetter(validateInput({ recipients: ['a'], personas, length: 'long' }, ids).value, contacts.a);
  assert.ok(long(['transit']).includes('גם העלייה לאוטובוס נחסמת.'));
  assert.ok(!/נחסמת\.? גם|לכביש וגם/.test(long(['transit'])));
  assert.ok(!long(['stroller']).includes('אוטובוס'));
  assert.ok(!long([]).includes('אוטובוס'));
  const t = buildPrompt(validateInput({ recipients: ['a'], personas: ['transit'] }, ids).value, contacts);
  assert.match(t.user, /התחבורה הציבורית היא הדרך שלי להתנייד/);
});
test('firstNameOf handles title-only salutations and ASCII honorific variants', () => {
  assert.equal(firstNameOf({ salutation: 'ראש העיר מר משה ליאון' }), 'משה');
  assert.equal(firstNameOf({ name: 'ד"ר ניר' }), 'ניר');
  assert.equal(firstNameOf({ name: 'עו"ד דנה' }), 'דנה');
});
test('greeting skips honorifics in the contact name', () => {
  const v = validateInput({ recipients: ['a'] }, ids).value;
  assert.match(fallbackLetter(v, { name: 'מר אמיר בן דוד', role: 'x' }), /^היי אמיר,/);
  assert.match(fallbackLetter(v, { name: 'ד״ר ניר', role: 'x' }), /^היי ניר,/);
});
test('validation enforces what the prompt bans: slash forms and ceremonial style fall back to template', () => {
  const base = 'היי משה, המדרכות חסומות במכוניות חונות ואי אפשר לעבור בלי לרדת לכביש. תודה על הטיפול.';
  assert.equal(validateLetter(base.replace('המדרכות חסומות', 'אני כותב/ת שהמדרכות חסומות')), false);
  assert.equal(validateLetter(base.replace('היי משה,', 'פנייתי זו אל ראש העיר.')), false);
  assert.equal(validateLetter(base + ' בברכה,'), false);
  assert.equal(validateLetter(base), true);
});
test('length: default short, long accepted, garbage falls back to short', () => {
  assert.equal(validateInput({ recipients: ['a'] }, ids).value.length, 'short');
  assert.equal(validateInput({ recipients: ['a'], length: 'long' }, ids).value.length, 'long');
  assert.equal(validateInput({ recipients: ['a'], length: 'huge' }, ids).value.length, 'short');
  assert.equal(validateInput({ recipients: ['a'], length: ['long'] }, ids).value.length, 'short');
  assert.equal(validateInput({ recipients: ['a'], length: '__proto__' }, ids).value.length, 'short');
  const v = validateInput({ recipients: ['a'], length: 'long', personas: ['walker'] }, ids).value;
  const longT = fallbackLetter(v, contacts.a);
  assert.ok(longT.length > fallbackLetter({ ...v, length: 'short' }, contacts.a).length);
  assert.equal(validateLetter(longT), true);
});
test('prompt: WhatsApp style, first-name greeting, no slash forms, length instruction', () => {
  const v = validateInput({ recipients: ['a'], length: 'long' }, ids).value;
  const { system, user } = buildPrompt(v, contacts);
  assert.match(system, /WhatsApp/);
  assert.match(system, /FIRST name/);
  assert.match(system, /NEVER use slash forms/);
  assert.match(system, /5 to 7 full sentences/);
  assert.match(system, /never announce the addressee/);
  assert.match(user, /name=א/);
  const short = buildPrompt(validateInput({ recipients: ['a'] }, ids).value, contacts);
  assert.match(short.system, /2 to 3 short sentences/);
});
test('links: wa only when phone, email always encoded', () => {
  const t = 'שלום & להתראות';
  assert.match(buildLinks(contacts.a, t).whatsapp, /^https:\/\/wa\.me\/972540000000\?text=/);
  assert.equal(buildLinks(contacts.b, t).whatsapp, undefined);
  assert.match(buildLinks(contacts.b, t).email, /^mailto:b@x\.test\?subject=/);
});

test('fallback never uses a gendered first-person predicate, for every persona subset', () => {
  const keys = Object.keys(PERSONAS);
  const bad = /אני (הולך|הולכת|שמח|שמחה|מתוסכל|מתוסכלת|נוסע|נוסעת|מטייל|מטיילת|גר|גרה|מתנייד|מתניידת|הורה|תושב)/;
  for (let m = 1; m < 1 << keys.length; m++) {
    const personas = keys.filter((_, i) => m & (1 << i));
    for (const variant of [0, 1]) for (const length of ['short', 'long']) {
      const t = fallbackLetter({ ...validateInput({ recipients: ['a'], personas }, ids).value, length }, contacts.a, variant);
      assert.ok(!bad.test(t), t);
    }
  }
});

test('prompt identity is never a gendered participle phrase (model gets neutral first-person sentences)', () => {
  const bad = /(שמטייל|שנוסע|שמתנייד|ששמח|שמתוסכל|שרוכב|הורה שמ)/;
  const keys = Object.keys(PERSONAS);
  for (let m = 1; m < 1 << keys.length; m++) {
    const personas = keys.filter((_, i) => m & (1 << i));
    const u = buildPrompt(validateInput({ recipients: ['a'], personas }, ids).value, contacts).user;
    assert.ok(!bad.test(u), u);
  }
});
test('validateLetter rejects masculine first-person participles and accepts neutral forms', () => {
  const ok = 'היי משה, המדרכות באזור חרל״פ חסומות במכוניות חונות. אבקש עמודים ואכיפה עקבית נגד חניה על מדרכות. תודה';
  assert.equal(validateLetter(ok), true);
  assert.equal(validateLetter(ok.replace('אבקש', 'אני מבקש')), false);
  assert.equal(validateLetter(ok.replace('אבקש', 'אני רואה שצריך')), false);
  assert.equal(validateLetter(ok.replace('אבקש', 'נשמח לקבל')), true);
});
test('every selected persona intent survives composition, for every selection of 1-4 personas, in fallback AND prompt', () => {
  const marker = { stroller: 'עגלה', disabled: 'מוגבלות', walker: 'ההליכה ברגל', elderly: 'מבוגר', transit: 'התחבורה הציבורית', happy_bollards: 'העמודים שהותקנו', frustrated_enforcement: 'חוסר האכיפה' };
  const keys = Object.keys(PERSONAS).filter((k) => k !== 'other');
  const all = Object.keys(PERSONAS);
  for (let m = 1; m < 1 << all.length; m++) {
    const personas = all.filter((_, i) => m & (1 << i));
    if (personas.length > 4) continue; // the form accepts at most 4 selections
    const input = validateInput({ recipients: ['a'], personas }, ids).value;
    const fb = fallbackLetter(input, contacts.a);
    const user = buildPrompt(input, contacts).user;
    for (const k of keys) {
      if (!personas.includes(k)) continue;
      assert.ok(fb.includes(marker[k]), `fallback lost ${k} for ${personas}: ${fb}`);
      assert.ok(user.includes(marker[k]), `prompt lost ${k} for ${personas}: ${user}`);
    }
  }
});
test('long multi-persona fallback stays readable', () => {
  const fb = fallbackLetter({ ...validateInput({ recipients: ['a'], personas: ['elderly', 'stroller', 'transit', 'disabled'] }, ids).value, length: 'long' }, contacts.a);
  assert.match(fb, /אני אדם מבוגר, והנכדים שלי יוצאים איתי בעגלה\. התחבורה הציבורית היא הדרך שלי להתנייד בעיר\. אני אדם עם מוגבלות\./);
});

test('radak validator: any double-quote form of the street name passes; benefit wishes pass, usage-count claims do not', () => {
  const rc = campaignOf('radak');
  const base = 'היי משה, תודה על שביל האופניים ברחוב רד״ק. שביל כזה עוזר להרבה אנשים לרכוב בבטחה. נשמח לעוד כאלה בירושלים!';
  for (const q of ['״', '"', '\u201d', '\u201c']) assert.equal(validateLetter(base.replace('״', q), rc), true, q);
  assert.equal(validateLetter(base.replace('רד״ק', 'המרכז'), rc), false);
  assert.equal(validateLetter(base.replace('עוזר להרבה אנשים לרכוב', 'הרבה אנשים משתמשים בו כל בוקר'), rc), false);
  assert.equal(validateLetter(base.replace('האופניים', 'האופניים החדש'), rc), false);
});
test('both moods selected: appreciation and frustration are kept together in prompt and fallback', () => {
  const input = validateInput({ recipients: ['a'], personas: ['frustrated_enforcement', 'happy_bollards'] }, ids).value;
  const re = /העמודים שהותקנו עושים שינוי אמיתי, ובכל זאת חוסר האכיפה מתסכל מאוד/;
  const fb = fallbackLetter(input, contacts.a);
  assert.match(fb, re);
  assert.match(buildPrompt(input, contacts).user, re);
  assert.equal(validateLetter(fb), true);
});
