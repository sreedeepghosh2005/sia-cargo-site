'use strict';
/*
 * Cargo Services SIA website server.
 *
 *   npm run dev      -> http://127.0.0.1:3100, inquiry emails are written to data/outbox/
 *   npm start        -> the same, inquiry emails go out through SMTP_URL
 *
 * Environment variables:
 *   PORT, HOST        default 3100 and 127.0.0.1
 *   BASE_URL          public address, used for canonical links
 *   SITE_LIVE         1 = allow search engines and remove the "Design preview" line
 *   PRIVACY_APPROVED  1 = remove the "Draft text" line from the privacy notice
 *   SMTP_URL          for example smtps://user:password@mail.example.com:465
 *   MAIL_FROM         sender address. MAIL_TO: receiver, default info@siacargoservice.com
 *   MAIL_MODE         file = write emails to data/outbox/ and send nothing
 *   RETENTION_DAYS    inquiries are deleted after this many days, default 180
 *   DATA_DIR          default ./data. Put it on a disk that survives a redeploy
 *   TRUST_PROXY       1 = read the visitor address from X-Forwarded-For (only behind a proxy)
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const nodemailer = require('nodemailer');
const { render, renderPrivacy } = require('./src/render');
const { check, toMail } = require('./src/inquiry');
const { SCHEMA, clean, usedBy } = require('./src/content');
const { makeUser, verify } = require('./src/users');

const env = process.env, ROOT = __dirname;
const DATA = path.resolve(env.DATA_DIR || path.join(ROOT, 'data'));
const PORT = env.PORT === undefined ? 3100 : Number(env.PORT), HOST = env.HOST || '127.0.0.1';
const DAYS = Number(env.RETENTION_DAYS) > 0 ? Number(env.RETENTION_DAYS) : 180;
const OPTS = { baseUrl: env.BASE_URL || 'https://siacargoservice.com', live: env.SITE_LIVE === '1', privacyApproved: env.PRIVACY_APPROVED === '1', retentionDays: DAYS };
const MAIL_TO = env.MAIL_TO || 'info@siacargoservice.com', MAIL_FROM = env.MAIL_FROM || 'website@siacargoservice.com';
const FILES = { content: path.join(DATA, 'content.json'), users: path.join(DATA, 'users.json'), inquiries: path.join(DATA, 'inquiries.json') };

/* ---------- storage ---------- */
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; } }
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}
let content = readJson(FILES.content, null) || readJson(path.join(ROOT, 'data', 'content.json'));
let inquiries = readJson(FILES.inquiries, []);
const loadUsers = () => readJson(FILES.users, {});
const saveInquiries = () => writeJson(FILES.inquiries, inquiries);

/* ---------- email ---------- */
const transport = env.MAIL_MODE === 'file' ? null : env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL, { connectionTimeout: 10e3, greetingTimeout: 10e3, socketTimeout: 20e3 }) : undefined;
async function sendMail(rec) {
  const mail = toMail(rec, MAIL_FROM, MAIL_TO);
  if (transport === undefined) throw new Error('SMTP_URL is not set');
  if (transport) return transport.sendMail(mail);
  const dir = path.join(DATA, 'outbox');
  fs.mkdirSync(dir, { recursive: true });
  const out = await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(mail);
  fs.writeFileSync(path.join(dir, rec.id + '.eml'), out.message, { mode: 0o600 });
}
const running = new Map();                 /* id -> promise, so one inquiry is never sent twice at once */
function deliver(rec) {
  if (rec.delivery === 'sent') return Promise.resolve(true);
  if (running.has(rec.id)) return running.get(rec.id);
  const p = sendMail(rec).then(() => { rec.delivery = 'sent'; rec.sentAt = new Date().toISOString(); return true; }, e => { rec.delivery = 'failed'; console.error(`Inquiry ${rec.id}: email failed (${e.code || e.message})`); return false; })
    .then(ok => { rec.tries = (rec.tries || 0) + 1; running.delete(rec.id); if (inquiries.includes(rec)) saveInquiries(); return ok; });
  running.set(rec.id, p);
  return p;
}
function removeOld() {
  const limit = Date.now() - DAYS * 864e5, old = inquiries.filter(r => Date.parse(r.createdAt) < limit);
  if (!old.length) return;
  inquiries = inquiries.filter(r => !old.includes(r)); saveInquiries(); old.forEach(dropOutbox);
}
const dropOutbox = r => fs.rmSync(path.join(DATA, 'outbox', r.id + '.eml'), { force: true });
removeOld();
setInterval(() => { removeOld(); inquiries.filter(r => r.delivery === 'failed' && r.tries < 12).forEach(deliver); }, 10 * 60e3).unref();

/* ---------- limits and sessions ---------- */
const hits = new Map(), sessions = new Map(), HOURS = 8;
function over(key, max, minutes) {
  const now = Date.now(), h = hits.get(key);
  if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + minutes * 60e3 }); return false; }
  return ++h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (h.reset < now) hits.delete(k); for (const [k, s] of sessions) if (s.expires < now) sessions.delete(k); }, 5 * 60e3).unref();
const clientIp = req => (env.TRUST_PROXY === '1' && (req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
function session(req) {
  const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || ''), s = m && sessions.get(m[1]);
  if (!s || s.expires < Date.now()) return null;
  const user = loadUsers()[s.email];
  return user ? { token: m[1], email: s.email, user } : null;
}
const cookie = (token, age) => `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${OPTS.live || env.TRUST_PROXY === '1' ? '; Secure' : ''}`;

/* ---------- http helpers ---------- */
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
function send(req, res, status, body, headers) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  let buf = Buffer.from(isJson ? JSON.stringify(body) : body);
  const h = Object.assign({ 'Content-Type': isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': CSP }, headers);
  if (OPTS.live) h['Strict-Transport-Security'] = 'max-age=15552000';
  if (/text|json|javascript|svg/.test(h['Content-Type'])) { h.Vary = 'Accept-Encoding'; if (buf.length > 1000 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { buf = zlib.gzipSync(buf); h['Content-Encoding'] = 'gzip'; } }
  h['Content-Length'] = buf.length;
  res.writeHead(status, h); res.end(req.method === 'HEAD' ? undefined : buf);
}
const HTML = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' };
const httpError = (status, message) => Object.assign(new Error(message), { status });
async function readBody(req) {
  if (!/^application\/json/i.test(req.headers['content-type'] || '')) throw httpError(415, 'Send JSON.');
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 60e3) throw httpError(413, 'Too large.'); chunks.push(c); }
  try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch (e) { /* falls through */ }
  throw httpError(400, 'Bad JSON.');
}

/* ---------- api ---------- */
async function api(req, res, route) {
  const reply = (status, body, headers) => send(req, res, status, body, headers), { method } = req;
  if (method !== 'GET') { const o = req.headers.origin; let same = !o; try { same = same || new URL(o).host === req.headers.host; } catch (e) { /* not same */ } if (!same) throw httpError(403, 'Wrong origin.'); }

  if (route === '/inquiries' && method === 'POST') {
    const body = await readBody(req);
    if (body.website) return reply(200, { ok: true });              /* hidden field: only bots fill it */
    const { q, errors } = check(body);
    if (errors.length) return reply(422, { errors });
    const key = /^[a-z0-9-]{16,64}$/i.test(body.key || '') ? body.key : crypto.randomUUID();
    let rec = inquiries.find(r => r.key === key);
    if (!rec) {
      if (over('q|' + clientIp(req), 6, 10)) return reply(429, { error: 'Too many inquiries.' });
      rec = { id: crypto.randomBytes(5).toString('hex'), key, createdAt: new Date().toISOString(), inquiry: q, delivery: 'waiting', tries: 0 };
      inquiries.unshift(rec); saveInquiries();
    } else if (rec.delivery !== 'sent' && !running.has(rec.id)) rec.inquiry = q;   /* a retry can carry corrected entries */
    return (await deliver(rec)) ? reply(200, { ok: true }) : reply(502, { error: 'Not sent.' });
  }

  if (route === '/login' && method === 'POST') {
    const b = await readBody(req), email = String(b.email || '').trim().toLowerCase().slice(0, 200), password = String(b.password || '').slice(0, 200);
    if (over('l|' + clientIp(req), 30, 15) || over('l|' + clientIp(req) + '|' + email, 10, 15)) throw httpError(429, 'Too many attempts. Try again in 15 minutes.');
    const users = loadUsers(), user = Object.hasOwn(users, email) ? users[email] : null;
    if (!verify(user, password)) throw httpError(401, 'Wrong email or password.');
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { email, expires: Date.now() + HOURS * 36e5 });
    return reply(200, { email, mustChangePassword: user.mustChangePassword }, { 'Set-Cookie': cookie(token, HOURS * 3600) });
  }

  const s = session(req);
  if (!s) throw httpError(401, 'Log in first.');
  if (route === '/me' && method === 'GET') return reply(200, { email: s.email, mustChangePassword: s.user.mustChangePassword });
  if (route === '/logout' && method === 'POST') { sessions.delete(s.token); return reply(200, { ok: true }, { 'Set-Cookie': cookie('', 0) }); }
  if (route === '/password' && method === 'POST') {
    const b = await readBody(req), next = String(b.next || '');
    if (over('p|' + s.email, 10, 15)) throw httpError(429, 'Too many attempts. Try again in 15 minutes.');
    if (!verify(s.user, String(b.current || ''))) throw httpError(403, 'The current password is wrong.');
    if (next.length < 12 || next.length > 200) throw httpError(400, 'Use at least 12 characters.');
    if (next === b.current) throw httpError(400, 'Choose a different password.');
    const users = loadUsers(); users[s.email] = makeUser(next, false); writeJson(FILES.users, users);
    for (const [k, v] of sessions) if (v.email === s.email && k !== s.token) sessions.delete(k);
    return reply(200, { ok: true });
  }
  if (s.user.mustChangePassword) throw httpError(403, 'Change your password first.');

  if (route === '/admin' && method === 'GET') return reply(200, { schema: SCHEMA, content, retentionDays: DAYS, inquiries: inquiries.map(({ key, ...r }) => r) });

  let m = /^\/admin\/inquiries\/([a-f0-9]{10})(\/retry)?$/.exec(route);
  if (m) {
    const rec = inquiries.find(r => r.id === m[1]);
    if (!rec) throw httpError(404, 'Inquiry not found.');
    if (m[2] && method === 'POST') { if (await deliver(rec)) return reply(200, { ok: true }); throw httpError(502, 'The email was not sent. Check SMTP_URL.'); }
    if (!m[2] && method === 'DELETE') { inquiries = inquiries.filter(r => r !== rec); saveInquiries(); dropOutbox(rec); return reply(200, { ok: true }); }
  }
  m = /^\/admin\/content\/([a-z]+)(?:\/([a-z0-9-]{1,40}))?$/.exec(route);
  if (m && Object.hasOwn(SCHEMA, m[1])) {
    const [, name, id] = m, i = content[name].findIndex(r => r.id === id);
    if (id && i < 0) throw httpError(404, 'Record not found.');
    if (method === 'DELETE' && id) {
      const uses = usedBy(content, name, id);
      if (uses.length) throw httpError(409, 'Other records use it. Change them first: ' + uses.join('; '));
      content[name].splice(i, 1); writeJson(FILES.content, content); return reply(200, { ok: true });
    }
    if ((method === 'PUT' && id) || (method === 'POST' && !id)) {
      const body = await readBody(req), { rec, error } = clean(content, name, body);
      if (error) throw httpError(400, error);
      const at = id ? content[name].findIndex(r => r.id === id) : -1;
      if (id && at < 0) throw httpError(404, 'Record not found.');
      if (id && body.updatedAt !== content[name][at].updatedAt) throw httpError(409, 'Another person changed this record. Reload the page, then edit again.');
      Object.assign(rec, { id: id || crypto.randomBytes(5).toString('hex'), updatedAt: new Date().toISOString(), updatedBy: s.email });
      if (rec.head) content[name].forEach(r => { r.head = false; });
      if (id) content[name][at] = rec; else content[name].push(rec);
      writeJson(FILES.content, content); return reply(200, { record: rec });
    }
  }
  throw httpError(404, 'Not found.');
}

/* ---------- pages and files ---------- */
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
function page(req, res, url) {
  const p = url.pathname, m = /^\/(en|lv)\/(privacy\.html)?$/.exec(p);
  if (p === '/' || p === '/en' || p === '/lv') return send(req, res, p === '/' ? 302 : 301, '', { Location: p === '/lv' ? '/lv/' : '/en/' });
  if (m) {
    const s = url.searchParams.get('preview') === '1' && session(req), preview = !!(s && !s.user.mustChangePassword);
    const o = Object.assign({}, OPTS, { preview });
    return send(req, res, 200, m[2] ? renderPrivacy(m[1], o) : render(content, m[1], o), preview ? Object.assign({}, HTML, { 'Cache-Control': 'no-store' }) : HTML);
  }
  if (p === '/robots.txt') return send(req, res, 200, OPTS.live ? `User-agent: *\nDisallow: /admin\nSitemap: ${OPTS.baseUrl}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
  if (p === '/sitemap.xml') return send(req, res, 200, `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['en', 'lv'].map(l => `<url><loc>${OPTS.baseUrl}/${l}/</loc></url>`).join('')}</urlset>`, { 'Content-Type': 'text/xml; charset=utf-8' });
  if (p === '/admin') return send(req, res, 200, fs.readFileSync(path.join(ROOT, 'src', 'admin.html')), { 'Content-Type': HTML['Content-Type'], 'X-Robots-Tag': 'noindex' });
  const a = /^\/assets\/([a-z0-9_-]+(\.[a-z]+))$/i.exec(p);
  if (a && TYPES[a[2]]) { try { return send(req, res, 200, fs.readFileSync(path.join(ROOT, 'assets', a[1])), { 'Content-Type': TYPES[a[2]], 'Cache-Control': 'public, max-age=300' }); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
  send(req, res, 404, 'Not found');
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url.pathname.slice(4));
    if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, 'Method not allowed.');
    page(req, res, url);
  } catch (e) {
    if (!e.status && e.code !== 'ERR_INVALID_URL') console.error(e);
    if (!res.headersSent) send(req, res, e.status || (e.code === 'ERR_INVALID_URL' ? 400 : 500), { error: e.status ? e.message : 'Server error.' }, e.status === 413 ? { Connection: 'close' } : undefined);
  }
});
server.listen(PORT, HOST, () => {
  console.log(`Website: http://${HOST}:${server.address().port}/en/   Admin: /admin`);
  console.log(transport ? `Inquiries go by email to ${MAIL_TO}` : transport === null ? 'Test mode: inquiry emails are written to data/outbox/' : 'SMTP_URL is not set. Visitors will see "We could not send your inquiry".');
});
