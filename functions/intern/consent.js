// GET /intern/consent – consent rates of the cookie banner, for Max only.
// Protected by HTTP basic auth: any user name, password = secret STATS_PASSWORD.

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'",
};

async function samePassword(a, b) {
  const hash = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

function givenPassword(request) {
  const m = /^Basic (.+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m) return null;
  try {
    const text = new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)));
    return text.slice(text.indexOf(':') + 1);
  } catch (e) { return null; }
}

const empty = () => ({ shown: 0, all: 0, analytics: 0, advertising: 0, none: 0, change: 0, revoked: 0 });

function add(t, r) {
  if (r.event === 'shown') t.shown += r.n;
  else if (r.event === 'choice') t[r.choice] += r.n;
  else { t.change += r.n; if (r.choice === 'none') t.revoked += r.n; }
  return t;
}

const decided = (t) => t.all + t.analytics + t.advertising + t.none;
const num = (n) => n.toLocaleString('de-DE');
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) + ' %' : '–');

function monday(day) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function table(title, first, groups) {
  const rows = groups.map(([name, t]) => {
    const d = decided(t);
    const rate = d ? Math.round((t.all / d) * 100) : 0;
    return `<tr><th scope="row">${name}</th><td>${num(t.shown)}</td><td>${num(d)}</td>
      <td class="rate"><span class="track"><span class="bar" style="width:${rate}%"></span></span>${pct(t.all, d)}</td>
      <td>${pct(t.analytics + t.advertising, d)}</td><td>${pct(t.none, d)}</td></tr>`;
  }).join('');
  return `<h2>${title}</h2><div class="scroll"><table><thead><tr><th scope="col">${first}</th><th scope="col">Banner gezeigt</th>
    <th scope="col">Entschieden</th><th scope="col">Alle akzeptiert</th><th scope="col">Teilweise</th><th scope="col">Nur notwendige</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

const tile = (label, value, note) => `<div class="tile"><p>${label}</p><strong>${value}</strong><small>${note}</small></div>`;

function pageHtml(rows, days) {
  const total = rows.reduce(add, empty());
  const d = decided(total);
  const by = (key) => {
    const map = new Map();
    for (const r of rows) { const k = key(r); map.set(k, add(map.get(k) || empty(), r)); }
    return map;
  };
  const weeks = [...by((r) => monday(r.day))].sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([k, t]) => [k.split('-').reverse().join('.'), t]);
  const devices = by((r) => r.device), langs = by((r) => r.lang);
  const named = (map, names) => Object.entries(names).filter(([k]) => map.has(k)).map(([k, n]) => [n, map.get(k)]);

  const body = !rows.length
    ? '<p class="note">Noch keine Daten in diesem Zeitraum. Öffne die Website in einem privaten Fenster und entscheide dich im Banner, dann taucht der erste Eintrag hier auf.</p>'
    : `<div class="tiles">
      ${tile('Alle akzeptiert', pct(total.all, d), `${num(total.all)} von ${num(d)} Entscheidungen`)}
      ${tile('Statistik erlaubt', pct(total.all + total.analytics, d), 'alle oder nur Statistik')}
      ${tile('Werbung erlaubt', pct(total.all + total.advertising, d), 'alle oder nur Werbung')}
      ${tile('Nur notwendige', pct(total.none, d), `${num(total.none)} von ${num(d)} Entscheidungen`)}
      ${tile('Ohne Entscheidung', pct(Math.max(0, total.shown - d), total.shown), `Banner ${num(total.shown)}-mal gezeigt`)}
      ${tile('Später geändert', num(total.change), `davon ${num(total.revoked)} auf nur notwendige`)}
      </div>
      ${d < 100 ? `<p class="note">Erst ${num(d)} Entscheidungen: Die Prozentwerte schwanken noch stark. Belastbar wird es ab etwa 100.</p>` : ''}
      ${table('Nach Woche', 'Woche ab', weeks)}
      ${table('Nach Gerät', 'Gerät', named(devices, { mobile: 'Handy und Tablet', desktop: 'Desktop' }))}
      ${table('Nach Sprache', 'Sprache', named(langs, { de: 'Deutsch', en: 'Englisch' }))}
      <p class="hint">Die Prozentwerte beziehen sich auf alle, die sich entschieden haben. „Banner gezeigt“ zählt den Einstieg in die Website, nicht jede Seite. Wer ohne Entscheidung wiederkommt oder neu lädt, zählt erneut. iPads melden sich oft als Desktop.</p>`;

  const link = (n, label) => `<a href="?days=${n}"${n === days ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Cookie-Banner: Zustimmungsraten</title><style>
@font-face{font-family:'Space Grotesk';src:url('/vendor/fonts/space-grotesk-latin.woff') format('woff');font-weight:300 700}
*{box-sizing:border-box}body{margin:0;background:#12110d;color:#f4f0e6;font:16px/1.5 'Space Grotesk',system-ui,sans-serif}
main{max-width:960px;margin:0 auto;padding:32px 20px 64px}h1{font-size:28px;line-height:1.2;margin:0 0 16px}h2{font-size:19px;margin:36px 0 8px}
nav{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:24px}nav a{color:#f4f0e6;text-decoration:none;border:1px solid #57503f;border-radius:10px;padding:9px 14px}
nav a[aria-current]{background:#fcba01;border-color:#fcba01;color:#12110d;font-weight:700}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.tile{border:1px solid #3a352b;border-radius:14px;padding:16px}
.tile p{margin:0;color:#c9c2b1;font-size:15px}.tile strong{display:block;font-size:32px;line-height:1.25}.tile small{color:#c9c2b1;font-size:14px}
.note{border-left:4px solid #fcba01;padding:4px 0 4px 14px;margin:24px 0}.hint{color:#c9c2b1;font-size:14px;margin-top:28px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:640px;font-variant-numeric:tabular-nums}
th,td{padding:10px 12px 10px 0;text-align:right;border-bottom:1px solid #3a352b;white-space:nowrap;font-weight:400}th:first-child{text-align:left}
thead th{color:#c9c2b1;font-size:14px}.track{display:inline-block;width:90px;height:10px;margin-right:10px;background:#2a261e;border-radius:4px;overflow:hidden}
.bar{display:block;height:100%;background:#fcba01;border-radius:0 4px 4px 0}
@media (min-width:760px){.tiles{grid-template-columns:repeat(3,1fr)}}@media (max-width:759px){.track{display:none}table{min-width:560px}}
</style></head><body><main><h1>Cookie-Banner: Zustimmungsraten</h1><nav aria-label="Zeitraum">${link(30, '30 Tage')}${link(90, '90 Tage')}${link(365, '12 Monate')}</nav>${body}</main></body></html>`;
}

const message = (text, status, extra = {}) =>
  new Response(`<!DOCTYPE html><meta charset="utf-8"><title>Zustimmungsraten</title><p>${text}</p>`, { status, headers: { ...HEADERS, ...extra } });

export async function onRequestGet({ request, env }) {
  if (!env.STATS_PASSWORD) return message('In Cloudflare fehlt noch das Secret STATS_PASSWORD.', 503);
  const given = givenPassword(request);
  if (given === null || !(await samePassword(given, env.STATS_PASSWORD))) {
    return message('Bitte mit Passwort anmelden.', 401, { 'WWW-Authenticate': 'Basic realm="Click-Capybara intern", charset="UTF-8"' });
  }
  if (!env.CONSENT_DB) return message('In Cloudflare fehlt noch die Datenbank-Verknüpfung CONSENT_DB.', 503);

  const asked = Number(new URL(request.url).searchParams.get('days'));
  const days = [30, 90, 365].includes(asked) ? asked : 30;
  const from = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  let rows = [];
  try {
    rows = (await env.CONSENT_DB.prepare('SELECT day, event, choice, lang, device, n FROM consent_stats WHERE day >= ?').bind(from).all()).results;
  } catch (err) {
    if (!/no such table/i.test(String(err))) throw err; // no table yet = nothing counted yet
  }
  return new Response(pageHtml(rows, days), { headers: HEADERS });
}
