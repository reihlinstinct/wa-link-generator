const API = '';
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
  try {
    const r = await (await fetch(`${API}/recipients`)).json();
    r.recipients.forEach((x) => option($('recipients'), 'r', x.id, `${x.name}, ${x.role}`, true));
    r.personas.forEach((x) => option($('personas'), 'p', x.id, x.label, false));
  } catch {
    $('status').textContent = 'לא הצלחנו לטעון את הרשימה. נסו לרענן.';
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
  if (l.links.whatsapp) { const w = el('a', { class: 'btn', href: l.links.whatsapp, rel: 'noopener', target: '_blank' }, 'שליחה בוואטסאפ'); a.append(w); }
  return a;
}

$('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const recipients = checked('r');
  if (!recipients.length) { $('status').textContent = 'בחרו לפחות נמען אחד.'; return; }
  $('go').disabled = true;
  $('status').textContent = 'מנסחים...';
  $('out').replaceChildren();
  try {
    const res = await fetch(`${API}/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipients, personas: checked('p'), name: $('name').value, area: $('area').value, note: $('note').value }),
    });
    const d = await res.json();
    if (res.status === 429) $('status').textContent = 'יותר מדי בקשות. נסו שוב מאוחר יותר.';
    else if (!res.ok) $('status').textContent = 'משהו השתבש. נסו שוב.';
    else {
      $('status').textContent = d.source === 'template' ? 'הנה הפניות (בנוסח בסיסי).' : 'הנה הפניות. קראו וערכו לפני שליחה.';
      d.letters.forEach((l) => $('out').append(card(l)));
    }
  } catch {
    $('status').textContent = 'אין חיבור. נסו שוב.';
  }
  $('go').disabled = false;
});
init();
