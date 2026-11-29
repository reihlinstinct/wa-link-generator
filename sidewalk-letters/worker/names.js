// Gender of the visitor's first name, used only to pick masculine or feminine first-person Hebrew.
// Probability comes from Israeli population data (namestats.js: counts of people with each current first name, by sex, born 1949-2024).
// P(female) = female / (male + female). The name is used only when it is clear enough (CONFIDENCE); otherwise the site asks the visitor.
// The lookup runs in the Worker on the typed name only. The name is not sent anywhere else and is not stored.
import { NAME_COUNTS } from './namestats.js';

export const CONFIDENCE = 0.9; // minimum probability of the more likely gender to use a name without asking
let TABLE = null;
const table = () => {
  if (!TABLE) {
    TABLE = new Map();
    for (const line of NAME_COUNTS.split('\n')) {
      const [name, m, f] = line.split('|');
      TABLE.set(name, [Number(m), Number(f)]);
    }
  }
  return TABLE;
};
// Common Latin spellings map to the Hebrew name whose statistics are used. Anything else typed in Latin letters asks.
const LATIN = Object.fromEntries(Object.entries({
  דוד: 'david', משה: 'moshe', יוסי: 'yossi yosi', יוסף: 'yosef joseph', אבי: 'avi', אלי: 'eli', אברהם: 'avraham abraham', מיכאל: 'michael mike',
  אדם: 'adam', אלכס: 'alex', דן: 'dan', יונתן: 'yonatan jonathan', אמיר: 'amir', אורן: 'oren', איתן: 'eitan', איתי: 'itai itay', גיא: 'guy',
  תומר: 'tomer', ניר: 'nir', רועי: 'roi', עידו: 'ido', שרה: 'sarah sara', רחל: 'rachel rahel', לאה: 'leah', רבקה: 'rebecca rivka', מרים: 'miriam',
  אסתר: 'esther', רות: 'ruth', נעמי: 'naomi', דנה: 'dana', מאיה: 'maya', נועה: 'noa', שירה: 'shira', מיכל: 'michal', יעל: 'yael', הילה: 'hila',
  הדס: 'hadas', תמר: 'tamar', ענת: 'anat', אורלי: 'orly orli', נורית: 'nurit', גלית: 'galit', ליאת: 'liat', לימור: 'limor', לילך: 'lilach',
  ענבל: 'inbal', רונית: 'ronit', סיון: 'sivan', קרן: 'keren', אפרת: 'efrat', טלי: 'tali', טליה: 'talia talya',
}).flatMap(([he, latin]) => latin.split(' ').map((l) => [l, he])));
const HONORIFICS = new Set(['מר', 'גברת', 'גב', 'ד״ר', 'דר', 'פרופ', 'פרופ׳', 'עו״ד', 'mr', 'mrs', 'ms', 'dr', 'prof']);
const norm = (w) => w.replace(/["'\u05f4\u05f3\u2019.]/g, '').toLowerCase();
// First word of the name that is not an honorific. A hyphenated name stays one word here (inferGender checks every part).
export function firstGivenName(name) {
  const tokens = String(name || '').trim().split(/\s+/).filter(Boolean);
  return tokens.find((t) => !HONORIFICS.has(norm(t)) && !HONORIFICS.has(t)) || '';
}
// { pFemale, count } for a name present in the data, else null.
export function genderStats(name) {
  let w = norm(firstGivenName(name));
  if (!w || /[\-־]/.test(w)) return null; // a hyphenated name has no single statistic; inferGender handles its parts
  if (!/^[\u05d0-\u05ea]+$/.test(w)) w = LATIN[w] || '';
  const e = w && table().get(w);
  if (!e) return null;
  const [m, f] = e;
  return { pFemale: f / (m + f), count: m + f };
}
// 'm', 'f' or null (ask the visitor).
const confident = (s) => (!s ? null : s.pFemale >= CONFIDENCE ? 'f' : 1 - s.pFemale >= CONFIDENCE ? 'm' : null);
// A hyphenated name (דוד-מיכל) is used only when every part is confident and they all agree; otherwise it asks.
export function inferGender(name) {
  const parts = firstGivenName(name).split(/[\-־]+/).filter(Boolean);
  if (!parts.length) return null;
  const gs = parts.map((p) => confident(genderStats(p)));
  return gs.every((g) => g && g === gs[0]) ? gs[0] : null;
}
