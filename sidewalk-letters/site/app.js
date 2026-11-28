const API = '';
const CM = location.pathname.match(/^\/c\/([a-z0-9-]{1,40})\/?$/);
const CAMP = CM ? CM[1] : '';
let IMG = null;
// Aggregate event only. Never send visitor details, message text or outgoing URLs.
function metric(event) {
  void fetch('/event', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ campaign: CAMP || 'sidewalks', event }), keepalive: true }).catch(() => {});
}

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, text) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
};
function option(group, name, id, label, checked) {
  const w = el('label', { class: 'opt' });
  const i = el('input', { type: 'checkbox', name, value: id });
  if (checked) i.checked = true;
  w.append(i, el('span', {}, label));
  group.append(w);
}
async function init() {
  $('status').textContent = 'טוענים את רשימת הנמענים...';
  $('go').disabled = true;
  try {
    const r = await (await fetch(`${API}/recipients?c=${encodeURIComponent(CAMP)}`)).json();
    if (r.campaign) {
      document.title = r.campaign.title; document.querySelector('h1').textContent = r.campaign.title;
      document.querySelector('.lead').textContent = r.campaign.lead; IMG = r.campaign.image || null;
      if (r.campaign.areaHint) $('areahint').textContent = r.campaign.areaHint;
      if (r.campaign.examplesTitle) $('extitle').textContent = r.campaign.examplesTitle;
    }
    r.recipients.forEach((x) => option($('recipients'), 'r', x.id, `${x.name}, ${x.role}`, true));
    r.personas.forEach((x) => option($('personas'), 'p', x.id, x.label, false));
    (r.campaign && r.campaign.knownStreets || []).forEach((s) => $('streets').append(el('option', { value: s })));
    $('status').textContent = '';
    $('go').disabled = false;
    metric('page_load');
  } catch {
    $('status').textContent = 'לא הצלחנו לטעון את הרשימה. נסו לרענן.'; $('go').disabled = true;
  }
}
const checked = (name) => [...document.querySelectorAll(`input[name=${name}]:checked`)].map((i) => i.value);

function card(l) {
  const a = el('article');
  a.append(el('h2', {}, `${l.name}, ${l.role}`));
  a.append(el('pre', {}, l.text));
  const copy = el('button', { type: 'button', class: 'sec' }, 'העתקת הטקסט');
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(l.text); copy.textContent = 'הועתק'; } catch { copy.textContent = 'סמנו והעתיקו ידנית'; }
  });
  a.append(copy);
  if (l.links.email) { const m = el('a', { class: 'btn', href: l.links.email }, 'שליחה במייל'); a.append(m); }
  if (l.links.whatsapp) { const w = el('a', { class: 'btn', href: l.links.whatsapp, rel: 'noopener', target: '_blank' }, 'שליחה בוואטסאפ'); w.addEventListener('click', () => metric('whatsapp_open')); a.append(w); }
  return a;
}

// Example photos belong to the area they were fetched for: any area edit or new submit drops them and invalidates in-flight fetches.
let exSeq = 0;
function clearEx() { $('exlist').replaceChildren(); $('ex').hidden = true; }
function invalidateExamples() { exSeq++; clearEx(); }
// Any form edit makes the shown drafts, share image and photos stale (they were made for the old inputs): drop them all, so an old area can never be sent or shared for a new one.
let draftSeq = 0, drafting = false;
function resetResults() {
  invalidateExamples();
  $('img').hidden = true;
  if (drafting) { draftSeq++; drafting = false; $('go').disabled = false; $('out').removeAttribute('aria-busy'); $('out').replaceChildren(); $('status').textContent = 'שיניתם משהו. נסחו מחדש כדי לקבל פניות מעודכנות.'; return; }
  if ($('out').children.length) { $('out').replaceChildren(); $('status').textContent = 'שיניתם משהו. נסחו מחדש כדי לקבל פניות מעודכנות.'; }
}
$('f').addEventListener('input', resetResults);
$('f').addEventListener('change', resetResults);
// Gender of the first-person wording: the visitor's choice from the popup. It is forgotten when the name changes, so a new name is classified again.
let chosenGender = '';
const GENDER_WORD = { m: 'לשון זכר', f: 'לשון נקבה', n: 'ניסוח ניטרלי' };
$('name').addEventListener('input', () => { chosenGender = ''; });
function askGender(done, current) {
  const dlg = el('div', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'gq', class: 'dlg' });
  const box = el('div', { class: 'dlgbox' });
  box.append(el('h2', { id: 'gq' }, 'באיזו לשון לנסח?'));
  box.append(el('p', { class: 'hint' }, 'בעברית פועלים ותארים בגוף ראשון מתחלפים לפי מגדר, ואין לנו דרך לדעת מהשם. הבחירה משפיעה רק על הניסוח.'));
  const pick = (g) => { dlg.remove(); done(g); };
  for (const [g, label] of [['m', 'לשון זכר (אני מבקש)'], ['f', 'לשון נקבה (אני מבקשת)'], ['n', 'ניסוח ניטרלי (בלי פעלים מגדריים)']]) {
    const b = el('button', { type: 'button', class: g === current ? 'cur' : 'sec' }, label);
    b.addEventListener('click', () => pick(g));
    box.append(b);
  }
  const cancel = el('button', { type: 'button', class: 'sec' }, 'ביטול');
  cancel.addEventListener('click', () => { dlg.remove(); $('status').textContent = ''; });
  box.append(cancel);
  dlg.append(box);
  dlg.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cancel.click(); });
  document.body.append(dlg);
  box.querySelector('button').focus();
}
// Display the mode actually used, without replacing the choice for the next AI retry.
function wordingInfo(d) {
  chosenGender = d.selectedGender || d.gender || chosenGender;
  if (!d.gender) return null;
  const template = d.source === 'template';
  const label = template ? 'הנוסח הבסיסי ניטרלי. בחירת הלשון נשמרה לניסיון הבא.'
    : `הניסוח ב${GENDER_WORD[d.gender] || ''}${d.genderSource === 'name' ? ' (לפי השם)' : ''}. `;
  const bar = el('p', { class: 'hint' }, label);
  if (!template) {
    const sw = el('button', { type: 'button', class: 'sec' }, 'שינוי לשון הניסוח');
    sw.addEventListener('click', () => askGender((g) => { chosenGender = g; submitDraft(g); }, chosenGender));
    bar.append(sw);
  }
  return bar;
}
$('f').addEventListener('submit', (e) => { e.preventDefault(); submitDraft(chosenGender); });
async function submitDraft(gender) {
  const recipients = checked('r');
  if (!recipients.length) { $('status').textContent = 'בחרו לפחות נמען אחד.'; return; }
  invalidateExamples();
  $('img').hidden = true;
  const mySeq = ++draftSeq; drafting = true; // a later edit or submit makes this response stale
  $('go').disabled = true;
  $('status').textContent = 'מנסחים...';
  $('out').replaceChildren();
  $('out').setAttribute('aria-busy', 'true');
  try {
    const res = await fetch(`${API}/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaign: CAMP, recipients, personas: checked('p'), name: $('name').value, gender, area: $('area').value, note: $('note').value, length: (document.querySelector('input[name=len]:checked') || {}).value || 'short' }),
    });
    const d = await res.json();
    if (mySeq !== draftSeq) return; // inputs changed while the draft was pending: drop the response
    if (res.ok && d.needGender) {
      // Name missing or not a confident match: ask, then resubmit. Nothing was generated yet.
      drafting = false; $('out').removeAttribute('aria-busy'); $('go').disabled = false; $('status').textContent = 'בחרו לשון ניסוח.';
      askGender((g) => { chosenGender = g; submitDraft(g); }, '');
      return;
    }
    if (res.status === 429) $('status').textContent = 'יותר מדי בקשות. נסו שוב מאוחר יותר.';
    else if (!res.ok) $('status').textContent = 'משהו השתבש. נסו שוב.';
    else {
      $('status').textContent = d.source === 'template' ? 'הנה הפניות (בנוסח בסיסי).' : 'הנה הפניות. קראו וערכו לפני שליחה.';
      const wording = wordingInfo(d);
      if (wording) $('out').append(wording);
      d.letters.forEach((l) => $('out').append(card(l)));
      showImage();
      loadExamples();
    }
  } catch {
    if (mySeq !== draftSeq) return;
    $('status').textContent = 'אין חיבור. נסו שוב.';
  }
  drafting = false;
  $('out').removeAttribute('aria-busy');
  $('go').disabled = false;
}
init();

// Optional share image, drawn locally in the browser (no upload).
function drawImage() {
  const c = $('cv'), g = c.getContext('2d');
  g.fillStyle = '#0b4f8a'; g.fillRect(0, 0, 1080, 1080);
  g.fillStyle = '#ffffff'; g.fillRect(60, 60, 960, 960);
  g.direction = 'rtl'; g.textAlign = 'center'; g.fillStyle = '#0b4f8a';
  g.font = 'bold 120px system-ui, Arial, sans-serif';
  g.fillText(IMG[0], 540, 430);
  g.fillText(IMG[1], 540, 570);
  g.font = '56px system-ui, Arial, sans-serif'; g.fillStyle = '#333';
  g.fillText(IMG[2], 540, 720);
  g.fillText(IMG[3], 540, 800);
  const area = $('area').value.trim();
  if (area) { g.font = '44px system-ui, Arial, sans-serif'; g.fillStyle = '#0b4f8a'; g.fillText(area.slice(0, 40), 540, 920); }
}
function toBlob() { return new Promise((r) => $('cv').toBlob(r, 'image/png')); }
$('dl').addEventListener('click', async () => {
  const a = el('a', { href: URL.createObjectURL(await toBlob()), download: 'sidewalks.png' });
  a.click();
});
$('share').addEventListener('click', async () => {
  const file = new File([await toBlob()], 'sidewalks.png', { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch { /* cancelled */ }
  } else { $('dl').click(); }
});
export function showImage() { if (!IMG) return; drawImage(); $('img').hidden = false; }

// Staged: drafts first. Real examples load afterwards and never block drafting.
async function loadExamples() {
  const seq = ++exSeq;
  clearEx();
  try {
    const area = $('area').value.trim();
    const r = await fetch(`${API}/examples?c=${encodeURIComponent(CAMP)}&area=${encodeURIComponent(area)}`);
    if (!r.ok) { if (seq === exSeq) clearEx(); return; } if (seq !== exSeq) return; // a newer request superseded this one
    const { items } = await r.json();
    if (seq !== exSeq) return;
    if (!items || !items.length) { clearEx(); return; }
    const local = items.filter((x) => x.matched);
    const others = items.filter((x) => !x.matched);
    const list = $('exlist'); list.replaceChildren();
    const card = (x) => {
      const a = el('article');
      if (x.image) a.append(el('img', { src: x.image, alt: x.caption, loading: 'lazy', width: '320' }));
      a.append(el('p', {}, x.caption + (x.case_no ? ` (פנייה ${x.case_no})` : '')));
      if (x.note) a.append(el('p', { class: 'hint' }, x.note));
      return a;
    };
    if (area && !local.length) list.append(el('p', { class: 'hint' }, `עדיין אין לנו תמונות מאזור ${area}.`));
    local.forEach((x) => list.append(card(x)));
    if (area && others.length) list.append(el('p', { class: 'hint' }, 'דוגמאות מאזורים אחרים:'));
    others.forEach((x) => list.append(card(x)));
    $('ex').hidden = false;
  } catch { if (seq === exSeq) clearEx(); /* examples are optional */ }
}
