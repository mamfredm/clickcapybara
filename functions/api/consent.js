// POST /api/consent – counts what happens with the cookie banner (see head.html: ccSend).
// Only daily totals are stored: no IP address, no ID, no cookie, no exact time, no user agent.
// Needs the D1 binding CONSENT_DB (production only). Without it nothing is counted and the site works as before.

const EVENTS = ['shown', 'choice', 'change'];
const CHOICES = ['all', 'analytics', 'advertising', 'none'];
const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|facebookexternalhit/i;

const CREATE = `CREATE TABLE IF NOT EXISTS consent_stats (
  day TEXT NOT NULL, event TEXT NOT NULL, choice TEXT NOT NULL, lang TEXT NOT NULL, device TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event, choice, lang, device))`;
const COUNT = `INSERT INTO consent_stats (day, event, choice, lang, device, n) VALUES (?, ?, ?, ?, ?, 1)
  ON CONFLICT (day, event, choice, lang, device) DO UPDATE SET n = n + 1`;

const done = (status = 204) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) return done(403);
  if (Number(request.headers.get('Content-Length')) > 200) return done(413);

  let body;
  try { body = JSON.parse(await request.text()); } catch (e) { return done(400); }
  if (!body || !EVENTS.includes(body.e)) return done(400);
  if (body.e !== 'shown' && !CHOICES.includes(body.c)) return done(400);

  const ua = request.headers.get('User-Agent') || '';
  if (!env.CONSENT_DB || !ua || BOTS.test(ua)) return done();

  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  const row = [
    day, body.e, body.e === 'shown' ? '' : body.c,
    body.l === 'en' ? 'en' : 'de',
    /Mobi|Android|iPhone|iPad/i.test(ua) ? 'mobile' : 'desktop',
  ];
  const count = () => env.CONSENT_DB.prepare(COUNT).bind(...row).run();
  try {
    await count();
  } catch (err) {
    try {
      if (!/no such table/i.test(String(err))) throw err;
      await env.CONSENT_DB.prepare(CREATE).run(); // first call ever: set the table up
      await count();
    } catch (e) { console.error('consent stats:', e); }
  }
  return done();
}
