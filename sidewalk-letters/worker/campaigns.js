// Public campaign registry. No secrets or contacts here (contacts stay in the single CONTACTS secret).
// To add a campaign: add an entry; its page is /c/<id>. Each campaign has its own topic, examples key and optional image.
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
  },
};
export const campaignOf = (id) => (id == null || id === '' ? CAMPAIGNS[DEFAULT_CAMPAIGN] : Object.hasOwn(CAMPAIGNS, id) ? CAMPAIGNS[id] : null);
export const allowedIds = (camp, contacts) => (Array.isArray(camp.recipients) ? camp.recipients.filter((id) => Object.hasOwn(contacts, id)) : []);
export const CAMPAIGN_PATH = /^\/c\/([a-z0-9-]{1,40})\/?$/;
