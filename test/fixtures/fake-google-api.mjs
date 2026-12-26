/**
 * 가짜 구글 (GC) — 로그인 · 캘린더 목록 · 일정. 유닛은 `fetch` 를 꽂고, 화면 검사는 `listen()` 으로 진짜 포트를 연다. 진짜 구글에는 닿지 않는다.
 * 진짜처럼 까다롭게 군다: 모르는 길 · 빠진 칸 · `sendUpdates=none` 이 없는 쓰기 · 낡은 `If-Match` 는 거절한다.
 */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

const SCOPE = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events'
export class FakeApi {
  constructor(now = () => Date.now()) {
    this.now = now; this.n = 0
    this.cals = [
      { id: 'me@example.com', summary: 'me@example.com', primary: true, selected: true, backgroundColor: '#9fe1e7', accessRole: 'owner' },
      { id: 'work@group', summary: '강의', selected: true, backgroundColor: '#f83a22', accessRole: 'owner' },
      { id: 'off@group', summary: '꺼 둔 것', backgroundColor: '#7bd148', accessRole: 'writer' },
      { id: 'kr@holiday', summary: '한국 휴일', selected: true, backgroundColor: '#16a765', accessRole: 'reader' }
    ]
    this.evs = new Map(this.cals.map((c) => [c.id, new Map()]))
    this.codes = new Map(); this.refresh = new Set(); this.access = new Map(); this.reqs = []; this.scope = SCOPE; this.deny = ''; this.fail = () => 0; this.life = 3600; this.keepsRefresh = true
  }
  stamp() { return new Date(this.now()).toISOString() }
  put(cal, e) { const id = e.id ?? `ev${++this.n}`, x = { status: 'confirmed', creator: { email: 'me@example.com' }, organizer: { email: cal, self: true }, eventType: 'default', htmlLink: `https://calendar.example.com/${id}`, ...e, id, updated: this.stamp(), etag: `"${++this.n}"` }; this.evs.get(cal).set(id, x); return x }
  live(cal = 'me@example.com') { return [...this.evs.get(cal).values()].filter((e) => e.status !== 'cancelled') }
  /** 로그인한 셈 치고 열쇠 하나 */
  grant() { const r = `1//r${++this.n}`; this.refresh.add(r); return r }
  logout() { this.refresh.clear(); this.access.clear() }

  /** @returns {{status:number, json?:unknown, to?:string}} */
  handle(method, url, headers, body) {
    const u = new URL(url), p = u.pathname, q = u.searchParams; this.reqs.push({ method, path: p, q: Object.fromEntries(q), body })
    const bad = (status, reason, message = reason) => ({ status, json: { error: { code: status, message, errors: [{ reason }] } } })
    const f = this.fail({ method, path: p }); if (f) return bad(f, f === 403 ? 'rateLimitExceeded' : 'backendError')
    if (p === '/auth') {
      const back = q.get('redirect_uri') ?? ''; if (!/^http:\/\/127\.0\.0\.1:\d+\/?$/.test(back) || q.get('code_challenge_method') !== 'S256' || !q.get('code_challenge') || q.get('response_type') !== 'code' || q.get('access_type') !== 'offline' || !q.get('state') || q.get('scope') !== SCOPE) return bad(400, 'invalid_request')
      const to = new URL(back); to.searchParams.set('state', q.get('state'))
      if (this.deny) to.searchParams.set('error', this.deny); else { const c = `4/c${++this.n}`; this.codes.set(c, { ch: q.get('code_challenge'), back }); to.searchParams.set('code', c) }
      return { status: 302, to: String(to) }
    }
    if (p === '/token') {
      const b = new URLSearchParams(body); if (b.get('client_id') !== 'test-client' || b.get('client_secret') !== 'test-secret') return { status: 401, json: { error: 'invalid_client' } }
      const at = () => { const t = `ya29.${++this.n}`; this.access.set(t, this.now() + this.life * 1000); return { access_token: t, expires_in: this.life, token_type: 'Bearer', scope: this.scope } }
      if (b.get('grant_type') === 'refresh_token') return this.refresh.has(b.get('refresh_token')) ? { status: 200, json: at() } : { status: 400, json: { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' } }
      const c = this.codes.get(b.get('code')); this.codes.delete(b.get('code'))
      if (!c || c.back !== b.get('redirect_uri') || c.ch !== createHash('sha256').update(b.get('code_verifier') ?? '').digest('base64url')) return { status: 400, json: { error: 'invalid_grant' } }
      return { status: 200, json: { ...at(), ...(this.keepsRefresh ? { refresh_token: this.grant() } : {}) } }
    }
    if (p === '/revoke') { this.refresh.delete(new URLSearchParams(body).get('token')); return { status: 200, json: {} } }
    const tok = /^Bearer (.+)$/.exec(headers.authorization ?? '')?.[1]; if (!tok || !(this.access.get(tok) > this.now())) return bad(401, 'authError')
    const seg = p.replace(/^\/calendar\/v3\//, '').split('/').map(decodeURIComponent)
    if (seg[0] === 'users') { if (!seg[3]) return { status: 200, json: { items: this.cals } }; const c = this.cals.find((x) => (seg[3] === 'primary' ? x.primary : x.id === seg[3])); return c ? { status: 200, json: c } : bad(404, 'notFound') }
    if (seg[0] !== 'calendars' || seg[2] !== 'events') return bad(404, 'unknownPath')
    const cal = seg[1] === 'primary' ? this.cals.find((c) => c.primary) : this.cals.find((c) => c.id === seg[1]); if (!cal) return bad(404, 'notFound')
    const evs = this.evs.get(cal.id), write = method !== 'GET'
    if (write && !/owner|writer/.test(cal.accessRole)) return bad(403, 'requiredAccessLevel')
    if (write && q.get('sendUpdates') !== 'none') return bad(400, 'sendUpdates 가 none 이 아니다')
    if (method === 'GET' && !seg[3]) {
      if (q.get('singleEvents') !== 'true') return bad(400, 'singleEvents')
      const from = Date.parse(q.get('timeMin') ?? ''), to = Date.parse(q.get('timeMax') ?? ''), [k, v] = (q.get('privateExtendedProperty') ?? '').split('='); if (Number.isNaN(from) || Number.isNaN(to)) return bad(400, 'time')
      const all = [...evs.values()].filter((e) => e.status !== 'cancelled' && (!k || e.extendedProperties?.private?.[k] === v) && Date.parse(e.end.dateTime ?? e.end.date) > from && Date.parse(e.start.dateTime ?? e.start.date) < to), at = Number(q.get('pageToken') ?? 0), size = Math.min(this.page ?? 250, Number(q.get('maxResults') ?? 250))
      return { status: 200, json: { items: all.slice(at, at + size), ...(all.length > at + size ? { nextPageToken: String(at + size) } : {}) } }
    }
    if (method === 'POST') { const b = JSON.parse(body); if (!b.start?.dateTime || !b.end?.dateTime) return bad(400, 'required'); return { status: 200, json: this.put(cal.id, b) } }
    const e = evs.get(seg[3]); if (!e) return bad(404, 'notFound')
    if (method === 'GET') return { status: 200, json: e }
    if (headers['if-match'] && headers['if-match'] !== e.etag) return bad(412, 'conditionNotMet')
    if (method === 'PATCH') { const b = JSON.parse(body); if (e.status === 'cancelled' && b.status !== 'confirmed') return bad(404, 'notFound'); return { status: 200, json: this.put(cal.id, { ...e, ...b, extendedProperties: { private: { ...e.extendedProperties?.private, ...b.extendedProperties?.private } } }) } }
    if (method === 'DELETE') { if (e.status === 'cancelled') return bad(410, 'deleted'); this.put(cal.id, { ...e, status: 'cancelled' }); return { status: 204 } }
    return bad(405, 'method')
  }
  fetch = async (url, o = {}) => {
    const h = Object.fromEntries(Object.entries(o.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), r = this.handle(o.method ?? 'GET', String(url), h, o.body === undefined ? undefined : String(o.body))
    return new Response(r.json === undefined ? null : JSON.stringify(r.json), { status: r.status, headers: r.to ? { location: r.to } : {} })
  }
  /** 화면 검사가 쓰는 진짜 서버. `slow` 를 주면 쓰기의 답이 그만큼(ms) 늦다 */
  async listen() {
    this.srv = createServer((req, res) => { let b = ''; req.on('data', (x) => (b += x)); req.on('end', async () => { if (this.slow && req.method !== 'GET') await new Promise((ok) => setTimeout(ok, this.slow)); const r = this.handle(req.method, `http://${req.headers.host}${req.url}`, req.headers, b || undefined); res.writeHead(r.status, { 'content-type': 'application/json', ...(r.to ? { location: r.to } : {}) }); res.end(r.json === undefined ? '' : JSON.stringify(r.json)) }) })
    await new Promise((ok) => this.srv.listen(0, '127.0.0.1', ok)); return `http://127.0.0.1:${this.srv.address().port}`
  }
  close() { this.srv?.close() }
}
