// Public campaign registry. No secrets or contacts here (contacts stay in the single CONTACTS secret).
// To add a campaign: add an entry; its page is /c/<id>. Each campaign has its own topic, examples key and optional image.
const SW_PERSONAS = {
  stroller: 'הורה לילד בעגלה',
  disabled: 'אדם עם מוגבלות',
  walker: 'אדם שמתנייד בהליכה',
  elderly: 'אדם מבוגר',
  transit: 'אדם שנוסע בתחבורה ציבורית',
  happy_bollards: 'שמח שהותקנו עמודים',
  frustrated_enforcement: 'מתוסכל מחוסר האכיפה וההפקרות',
  other: 'תושב או הולך רגל',
};
const SW_FALLBACK_PHRASES = {
  stroller: 'המדרכה היא הדרך היחידה שלי להתקדם עם העגלה.',
  disabled: 'אני אדם עם מוגבלות.',
  walker: 'ההליכה ברגל היא הדרך העיקרית שלי להתנייד בעיר.',
  elderly: 'אני אדם מבוגר.',
  transit: 'התחבורה הציבורית היא הדרך שלי להתנייד בעיר.',
  happy_bollards: 'העמודים שהותקנו עושים שינוי אמיתי, ועוד כאלה יעזרו מאוד.',
  frustrated_enforcement: 'חוסר האכיפה מתסכל מאוד.',
  other: 'העיר הזאת היא הבית שלי.',
};
export const DEFAULT_CAMPAIGN = 'sidewalks';
export const CAMPAIGNS = {
  sidewalks: {
    title: 'מדרכות פנויות',
    lead: 'בחרו למי לפנות, ספרו קצת על עצמכם (הכול רשות), ותקבלו ניסוח אישי לכל נמען. אתם שולחים בעצמכם, מהמייל או מהוואטסאפ שלכם.',
    subject: 'פנייה בנושא חסימת מדרכות',
    topic: 'cars blocking sidewalks and blocking comfortable access to bus boarding (parking on sidewalks, blocked bus stops, bollards, enforcement)',
    examplesKey: 'examples',
    image: ['מדרכה היא', 'להולכי רגל', 'חניה על המדרכה חוסמת עגלות,', 'כיסאות גלגלים והולכי רגל'],
    // Contact ids (keys of the CONTACTS secret) this campaign may expose. Deny by default: a campaign without this list exposes nobody.
    recipients: ['lion', 'king', 'bendavid', 'sasson', 'bibi'],
    // Streets with a documented sidewalk-parking problem (from public reporting). Shown as area suggestions; the chosen street flows into the message itself.
    knownStreets: ['רחוב חרל״פ', 'הפורצים', 'הפלמ״ח', 'פייר קניג', 'הסדנא', 'בן סרוק', 'רחוב למ״ה', 'כובשי קטמון', 'ביל״ו', 'המנורה'],
    fallback: true,
    personas: SW_PERSONAS,
    // Persona wording. Prompt phrases are neutral noun phrases; fallback phrases are whole sentences with no first-person participle.
    persona: {
      fallback: { phrase: SW_FALLBACK_PHRASES, sep: ' ' },
      // Selections that must compose into ONE coherent identity (first matching combo wins), and moods that cancel out.
      combos: [
        { all: ['elderly', 'stroller'], fallback: 'אני אדם מבוגר, והנכדים שלי יוצאים איתי בעגלה.' },
        { all: ['elderly', 'transit'], fallback: 'אני אדם מבוגר, והתחבורה הציבורית היא הדרך שלי להתנייד בעיר.' },
        // Appreciation and frustration are kept together as one contrast (the bollards help, the missing enforcement still hurts).
        { all: ['happy_bollards', 'frustrated_enforcement'], tail: true, fallback: 'העמודים שהותקנו עושים שינוי אמיתי, ובכל זאת חוסר האכיפה מתסכל מאוד.' },
      ],
      dropTogether: [],
    },
    styleExample: 'היי משה, ברחוב חרל״פ המדרכה חסומה במכוניות ואין איפה לעבור. אבקש עמודים שימנעו חנייה על המדרכה. תודה',
    weaveExample: 'e.g. "אני הורה עם עגלה ברחוב חרל״פ ואין שם מדרכה פנויה"',
    askRule: 'Every message must contain a clear, concrete ask (such as enforcement or bollards, written עמודים), not only a description of the problem. Make the ask fit the recipient\'s role without naming the role.',
    areaHint: 'רחובות שאנחנו יודעים שסובלים מהתופעה מופיעים כהצעות; הרחוב שתבחרו ישולב בנוסח ההודעה.',
    examplesTitle: 'פניות שהוגשו בעניין',
    // Deterministic fallback text, used only when generation fails.
    fallbackText(ctx) {
      const { greet, who, area, personas, role, variant, long } = ctx;
      const where = area ? ` באזור ${area}` : '';
      const problem = `המדרכות${where} חסומות במכוניות חונות. אי אפשר לעבור בלי לרדת לכביש.`;
      const boarding = personas.includes('transit') ? ' גם העלייה לאוטובוס נחסמת.' : '';
      const more = `כשהמדרכה חסומה, הורים עם עגלות, אנשים עם מוגבלות ומבוגרים נאלצים לרדת לכביש.${boarding} מדרכה צריכה להישאר מקום בטוח להולכי רגל.`;
      const asks = String(role || '').includes('אכיפה')
        ? ['אשמח לחיזוק האכיפה נגד חניה על מדרכות, במיוחד במקומות שהמעבר בהם נחסם לגמרי.', 'אשמח שתגבירו את האכיפה נגד חניה על מדרכות, כי היא חוסמת את המעבר לגמרי.']
        : ['אשמח שתקדמו התקנת עמודים במקומות הבעייתיים ואכיפה עקבית נגד חניה על מדרכות.', 'אשמח אם תקדמו עמודים שמונעים כניסה של מכוניות למדרכה, יחד עם אכיפה נגד החניה עליה.'];
      const parts = [`${greet}${who}`, problem, asks[variant % asks.length], 'תודה!'];
      if (long) parts.splice(2, 0, more);
      return parts;
    },
  },
  // Thank-you campaign for the Radak bicycle path. Same engine, own topic, personas, asks and recipients.
  // To add another campaign: copy this entry, change the fields, add contact ids from CONTACTS to `recipients`.
  radak: {
    title: 'תודה על השביל ברד״ק',
    lead: 'בחרו למי להודות, ספרו קצת על עצמכם (הכול רשות), ותקבלו ניסוח אישי לכל נמען. אתם שולחים בעצמכם, מהמייל או מהוואטסאפ שלכם.',
    subject: 'תודה על שביל האופניים ברחוב רד״ק',
    topic: 'thanking the city for the bicycle path on Radak street (רחוב רד״ק) in Jerusalem, and expressing the wish that the city keeps developing a safe, continuous bicycle path network in Jerusalem. This is a THANK-YOU message, not a complaint',
    examplesKey: 'examples-radak',
    // Thank-you only: reject invented usage, newness or size claims about the path.
    requireMention: /רד״ק/,
    styleExample: 'היי משה, תודה על השביל ברחוב רד״ק. חשוב לנו שתמשיכו לפתח רשת שבילים בטוחה ורציפה בירושלים. תודה',
    // Best-effort pattern check, NOT a semantic guarantee: the prompt rule (askRule) is the main control and this only rejects the common
    // invented-claim forms (a miss is possible; a false reject only costs a retry or the template). Rejected: the path called new or just
    // opened; invented usage ("many/dozens of people ride/use it", plural present-tense usage verbs after a quantity word); frequency and
    // length claims. Allowed on purpose: benefit wishes ("עוזר להרבה אנשים לרכוב") and wishing for more new paths ("עוד שבילים חדשים").
    bannedClaims: new RegExp([
      'החדש|החדשה',
      'שביל(?: האופניים| אופניים)? חדש(?![א-ת])',
      'לאחרונה|(?<![א-ת])(?:נפתח|נחנך|נסלל|הוקם|הושלם)(?![א-ת])',
      '(?<![א-ת])(?:הרבה|המון|רבים|רבות|עשרות|מאות|אלפי|אלפים|כולם|כולן)(?: \\S+){0,3} (?:משתמש|רוכב|עובר|נהנ|מנצל)(?:ים|ות)(?![א-ת])',
      'צעד גדול|מדי יום|כל יום|קילומטר|ק״מ',
    ].join('|')),
    image: ['תודה על', 'שביל האופניים', 'ברחוב רד״ק', 'עוד שבילים בטוחים ורציפים בירושלים'],
    recipients: ['lion', 'king'],
    knownStreets: [],
    fallback: true,
    personas: { cyclist: 'רכיבה על אופניים בעיר', family: 'רכיבה עם ילדים', commuter: 'רכיבה לעבודה או ללימודים', walker: 'טיולים ברחבי העיר', other: 'תושבי העיר' },
    persona: {
      fallback: { phrase: { cyclist: 'הרכיבה באופניים היא חלק מהיומיום שלי.', family: 'הרכיבה עם הילדים היא חלק מהשגרה שלנו.', commuter: 'הרכיבה היא הדרך שלי להגיע לעבודה או ללימודים.', walker: 'הטיולים ברחבי העיר חשובים לי.', other: 'העיר הזאת היא הבית שלי.' }, sep: ' ' },
      combos: [],
      dropTogether: [],
    },
    weaveExample: 'e.g. "הרכיבה עם הילדים היא חלק מהשגרה שלנו, ושביל כזה עושה אותה בטוחה יותר"',
    askRule: 'Every message must say thank you for the bicycle path on Radak street and express ONE concrete wish: that the city keeps developing a safe, continuous bicycle path network in Jerusalem. Do NOT ask for enforcement or bollards. Name the street in the message (רחוב רד״ק) and call it "השביל" or "שביל האופניים", never "החדש" or any claim about newness. Do NOT invent how many people use the path, dates, incidents or any detail about the path itself beyond that it is on Radak street.',
    areaHint: 'אפשר לציין שכונה או רחוב. זה רשות.',
    examplesTitle: 'תודות שנשלחו',
    fallbackText(ctx) {
      const { greet, who, long, variant } = ctx;
      const thanks = 'תודה על שביל האופניים ברחוב רד״ק.';
      const asks = ['חשוב לנו שתמשיכו לפתח רשת שבילים בטוחה ורציפה בירושלים. נשמח לעוד כאלה!', 'נשמח לראות עוד שבילים כאלה ורשת שבילים בטוחה ורציפה בכל העיר.'];
      const more = 'שביל כזה מאפשר לעוד אנשים לרכוב בבטחה, ורשת רציפה עושה את זה אפילו יותר טוב.';
      const parts = [`${greet} ${thanks}`, who.trim(), asks[variant % asks.length]];
      if (long) parts.splice(2, 0, more);
      return parts.filter(Boolean);
    },
  },
};
export const campaignOf = (id) => (id == null || id === '' ? CAMPAIGNS[DEFAULT_CAMPAIGN] : Object.hasOwn(CAMPAIGNS, id) ? CAMPAIGNS[id] : null);
export const allowedIds = (camp, contacts) => (Array.isArray(camp.recipients) ? camp.recipients.filter((id) => Object.hasOwn(contacts, id)) : []);
export const CAMPAIGN_PATH = /^\/c\/([a-z0-9-]{1,40})\/?$/;
