// Gender of the visitor's first name, used only to pick masculine or feminine first-person Hebrew.
// This is a curated lookup, not a statistical model: a name is "confident" only when it is in the masculine or feminine list below.
// Unisex, rare, foreign and unknown names return null, and the site asks the visitor instead of guessing.
const words = (s) => new Set(s.split(/\s+/).filter(Boolean));
const MASC = words(`דוד דויד משה יוסי יוסף אברהם אבי אבנר איתן איתי אילן אלי אליהו אלון אמיר אמנון אסף אריה ארז אורי אורן אופיר אהרון בועז בני בנימין ברק גדעון גיא גידי דן דורון דביר חיים חגי יאיר יגאל יהונתן יונתן יהודה יואב יצחק ירון ישראל לביא מאיר מיכאל מוטי מנחם מרדכי נדב ניר נתן נתנאל עידו עילי עמיחי עמוס עוז עופר פנחס צבי צחי קובי רונן רועי שלום שלמה שמעון שמואל שאול תומר תמיר ליאם אדם אלעד דור מתן רפאל ראובן רן שגיא ששון אביחי אלכס מיכה יעקב יוחנן אליעזר זאב אפרים מנשה נחום חנן אוהד אוריאל אביעד גלעד אורי אבשלום אריה בן ברוך גבריאל הלל זכריה חזקי טוביה יחזקאל ישי כפיר מנור נסים עזרא ערן פיני צור קדם רונן שמעיה תם`);
const FEM = words(`שרה שרית רחל לאה רבקה מרים אסתר רות נעמי דינה דבורה חנה חנית יעל מיכל נועה נעה שירה מורן מאיה מיה ליאת לימור לילך ליאורה רונית רונה ענת עינת עדנה אורנה אורית אילנה איילת אילת אפרת אתי גילה גלית גליה דנה דפנה הילה הדס ורד זהבה חגית טליה טלי יפעת יפה יהודית ירדנה כרמית כנרת לילה מירב מירי מרגלית מיטל נורית נילי נעמה סיון סיגל סימה ענבל עפרה ענבר פנינה צופיה קרן ריקי רעות שולמית שושנה שלומית שמרית תהילה תמר תמרה תלמה תקווה אביגיל אביטל אדוה אילה אלה אלינור אסנת אריאלה דורית דליה דקלה ליהי ליאן ליה נגה עלמה צליל רוית רינה רוזה שוש שלי שירן אורלי אורטל איריס אנה בתיה גאולה גבריאלה הגר חיה טובה יוכבד יונית ימית כוכבה מלכה מעין נחמה נטלי סוזן סיוון פזית צביה קורין רויטל רבקי רחלי רונית שיראל שירלי תאיר תרצה`);
// Common Latin spellings (visitors sometimes type their name in English).
const LATIN_M = words('david moshe yossi yosef joseph avi eli ron avraham abraham michael mike john adam alex dan yoni yonatan jonathan amir omri oren ori eitan itai gil guy ben tom tomer nir roi ido');
const LATIN_F = words('sarah sara rachel rahel leah rebecca miriam esther ruth naomi dana maya noa shira michal yael hila hadas tamar anat orly orli nurit galit liat limor lilach inbal ronit sivan keren efrat tali talia talya');
const HONORIFICS = new Set(['מר', 'גברת', 'גב', 'ד״ר', 'דר', 'פרופ', 'פרופ׳', 'עו״ד', 'mr', 'mrs', 'ms', 'dr', 'prof']);
const norm = (w) => w.replace(/["'\u05f4\u05f3\u2019.]/g, '').toLowerCase();
export function firstGivenName(name) {
  const tokens = String(name || '').trim().split(/[\s\-־]+/).filter(Boolean);
  return tokens.find((t) => !HONORIFICS.has(norm(t)) && !HONORIFICS.has(t)) || '';
}
// Returns 'm', 'f' or null (ask the visitor). Entries ending in -x/-לא above are deliberately ambiguous and never match.
export function inferGender(name) {
  const w = norm(firstGivenName(name));
  if (!w) return null;
  if (/[\u05d0-\u05ea]/.test(w)) {
    const m = MASC.has(w), f = FEM.has(w);
    return m && !f ? 'm' : f && !m ? 'f' : null;
  }
  const m = LATIN_M.has(w), f = LATIN_F.has(w);
  return m && !f ? 'm' : f && !m ? 'f' : null;
}
