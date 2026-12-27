import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'

/**
 * 구글 로그인 (GC · 2026-12-26 · PRD §4.10) — 기본 브라우저에서 허용하고 `127.0.0.1` 로 돌아온다(PKCE).
 *
 * 🔴 열쇠(refresh token)와 앱 비밀값은 맥의 열쇠고리에만 있다. 파일 · 로그 · 화면에 가는 답 · 명령 인자에 남기지 않는다 — 오류 글에도 구글이 준 본문을 그대로 싣지 않는다.
 * - 열쇠고리는 맥에 원래 있는 `security` 를 거친다. 앱이 직접 쓰면 임시 서명이라 판이 바뀔 때마다 암호 창이 뜬다(11/19 에 겪음).
 * - 짧은 열쇠(access token)는 메모리에만 있고, 다 되기 1분 앞에 새로 받는다. 여럿이 같이 물어도 한 번만 받는다.
 * - 로그인이 바뀌면(이음 · 끊음) 번호(`turn`)가 오른다 — 그 앞에 시작한 일이 늦게 끝나도 새 로그인을 덮지 않는다.
 * - `invalid_grant` 만 «로그인이 풀렸다» 다. 끊김 · 구글 고장 · 열쇠고리를 못 연 것은 잠깐의 일이라 다시 로그인하라고 하지 않는다.
 */
/** auth 로그인이 풀림 · gone 그 일정이 없음 · stale 본 것과 달라짐 · lock 보기만 하는 일정 · net 그 밖(끊김 · 시간 넘김 · 잠깐 거절) */
export class GcalError extends Error { constructor(public kind: 'auth' | 'gone' | 'net' | 'stale' | 'lock', msg: string) { super(msg) } }

export const SCOPES = ['https://www.googleapis.com/auth/calendar.calendarlist.readonly', 'https://www.googleapis.com/auth/calendar.events']
/** EV · 사람을 초대할 때 연락처에서 찾는다 — 허용하지 않아도 캘린더는 이어지고, 그때는 메일 주소로 초대한다 */
export const PEOPLE_SCOPES = ['https://www.googleapis.com/auth/contacts.readonly', 'https://www.googleapis.com/auth/contacts.other.readonly']
export const LOGIN_MS = 10 * 60_000
const TIMEOUT = 25_000

export interface Secrets { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void>; del(k: string): Promise<void> }
export class MemSecrets implements Secrets {
  private m = new Map<string, string>()
  async get(k: string): Promise<string | null> { return this.m.get(k) ?? null }
  async set(k: string, v: string): Promise<void> { this.m.set(k, v) }
  async del(k: string): Promise<void> { this.m.delete(k) }
}
/** 앱 데이터 폴더마다 다른 꼬리표 */
export const secretTag = (dir: string): string => `:${createHash('sha256').update(dir).digest('hex').slice(0, 8)}`
/** 맥 열쇠고리 — 넣을 때 값은 표준 입력으로만 간다. `tag` 는 앱 데이터 폴더마다 다르다(시험판이 쓰는 판의 열쇠를 덮지 않게) */
export class Keychain implements Secrets {
  constructor(private service: string, private tag = '') {}
  private run(args: string[], input = ''): Promise<{ code: number; out: string }> {
    return new Promise((res, rej) => {
      const p = execFile(process.env.FOLDERBOT_SECURITY_BIN || '/usr/bin/security', args, { timeout: 10_000 }, (e, out) => { const code = e ? (typeof e.code === 'number' ? e.code : -1) : 0; if (code === -1) rej(new Error('열쇠고리가 답하지 않아요')); else res({ code, out }) })
      p.stdin?.on('error', () => {}); p.stdin?.end(input)
    })
  }
  async get(k: string): Promise<string | null> {
    const r = await this.run(['find-generic-password', '-s', this.service, '-a', k + this.tag, '-w'])
    if (r.code === 44) return null
    if (r.code) throw new Error(`열쇠고리를 못 열었어요(${r.code})`)
    return r.out.trim() || null
  }
  async set(k: string, v: string): Promise<void> {
    if (!/^[\w\-./~+=]+$/.test(v)) throw new Error('열쇠의 모양이 이상해요')
    await this.run(['-i'], `add-generic-password -U -s "${this.service}" -a "${k + this.tag}" -w "${v}"\n`)
    if ((await this.get(k)) !== v) throw new Error('열쇠고리에 못 적었어요')   // `security -i` 는 안의 명령이 실패해도 0 으로 끝난다
  }
  async del(k: string): Promise<void> { await this.run(['delete-generic-password', '-s', this.service, '-a', k + this.tag]) }
}

/** 검사할 때만 다른 곳을 부른다 — 이 맥 안의 주소가 아니면 무시한다. 열쇠가 엉뚱한 곳으로 가지 않게 */
export const fakeBase = (): string | undefined => { const b = process.env.FOLDERBOT_GOOGLE_BASE; return b && /^http:\/\/127\.0\.0\.1:\d+$/.test(b) ? b : undefined }
export interface Client { id: string; secret: string }
const APP_KEYS = 'Folder Bot Google OAuth'

interface Pending { state: string; verifier: string; back: string; port: number; until: number; srv: Server; timer: ReturnType<typeof setTimeout>; who: (fresh: string) => Promise<string>; done: (err: string, who: string) => void; busy?: Promise<void> }
export interface AuthDeps { dataDir: string; secrets?: Secrets; client?: Client; fetch?: typeof fetch; base?: string; now?: () => number }
const b64 = (n: number): string => randomBytes(n).toString('base64url')
const page = (title: string, sub: string): string => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Folder Bot</title><style>body{font:16px/1.6 -apple-system,system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#1d1d1f;background:#fbfbfa}main{text-align:center;padding:24px}h1{font-size:20px;margin:0 0 6px}p{margin:0;color:#6b6b70}@media(prefers-color-scheme:dark){body{background:#1c1c1e;color:#f2f2f4}p{color:#a0a0a6}}</style><main><h1>${title}</h1><p>${sub}</p></main></html>`

export class GoogleAuth {
  private secrets: Secrets
  private client: Client | null
  private wait: Pending | null = null
  private at = ''
  private exp = 0
  private getting: Promise<string> | null = null
  private turn = 0
  private leaving: Promise<void> | null = null
  /** 이 맥의 열쇠고리에서 앱의 열쇠를 찾아도 되는가 */
  private look = false
  readonly fetch: typeof fetch
  readonly base: string | undefined
  /** 앱의 열쇠를 찾아본 뒤 끝난다 */
  readonly ready: Promise<void>
  constructor(private d: AuthDeps) {
    this.base = d.base ?? fakeBase(); this.fetch = d.fetch ?? fetch; this.client = d.client ?? (this.base ? { id: 'test-client', secret: 'test-secret' } : null)
    this.secrets = d.secrets ?? (this.base ? new MemSecrets() : new Keychain('Folder Bot Google', secretTag(d.dataDir)))
    this.look = !this.client && process.platform === 'darwin' && !process.env.FOLDERBOT_NO_KEYCHAIN && !process.env.FOLDERBOT_NO_AUTH && !process.env.FOLDERBOT_QA; this.ready = this.look ? this.find() : Promise.resolve()
  }
  private async find(): Promise<void> { try { const k = new Keychain(APP_KEYS), id = await k.get('client_id'), secret = await k.get('client_secret'); if (id && secret) this.client = { id, secret } } catch { /* 못 열면 옛 방식으로 돈다 */ } }
  /** 켜질 때 열쇠고리가 잠겨 있었으면 쓸 때 다시 찾는다 */
  private async app(): Promise<Client> { await this.ready; if (!this.client && this.look) await this.find(); if (!this.client) throw new GcalError('net', '이 앱에는 구글 로그인이 준비되지 않았어요'); return this.client }
  private now(): number { return this.d.now?.() ?? Date.now() }
  /** 구글에 직접 이을 수 있는 앱인가 */
  get can(): boolean { return !!this.client }
  get waiting(): boolean { return !!this.wait && this.now() < this.wait.until }

  /** 로그인 주소를 만들고 돌아올 문을 연다. `who` 는 받은 열쇠로 누구인지 묻고(던지면 잇지 않는다), `done` 은 열쇠까지 넣은 뒤(아니면 사람이 읽을 까닭). `hint` 는 이어 둔 계정 */
  async start(who: (fresh: string) => Promise<string>, done: (err: string, who: string) => void, hint = ''): Promise<{ url: string; port: number; state: string }> {
    const c = await this.app(); await this.leaving; this.cancel(); const state = b64(24), verifier = b64(48)
    const srv = createServer((req, res) => {
      const say = (code: number, a: string, b: string) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', connection: 'close' }); res.end(page(a, b)) }
      let u: URL; try { u = new URL(req.url ?? '/', `http://127.0.0.1:${(srv.address() as { port: number }).port}`) } catch { say(404, '없는 주소예요', ''); return }
      if (req.method !== 'GET' || u.pathname !== '/') { say(404, '없는 주소예요', ''); return }
      if (this.wait?.srv !== srv || u.searchParams.get('state') !== state) { say(400, '이 로그인은 받을 수 없어요', 'Folder Bot 에서 다시 눌러 주세요.'); return }
      this.finish(u.href).then(() => say(200, '구글 캘린더를 이었어요', '이 창은 닫고 Folder Bot 으로 돌아가세요.'), (e: Error) => say(200, '잇지 못했어요', `${e.message} Folder Bot 에서 다시 눌러 주세요.`))
    })
    await new Promise<void>((ok, no) => { srv.once('error', no); srv.listen(0, '127.0.0.1', () => { srv.off('error', no); ok() }) }); srv.unref()
    const port = (srv.address() as { port: number }).port, back = `http://127.0.0.1:${port}`
    const timer = setTimeout(() => this.cancel(), LOGIN_MS); timer.unref()
    this.wait = { state, verifier, back, port, until: this.now() + LOGIN_MS, srv, timer, who, done }
    const q = new URLSearchParams({ client_id: c.id, redirect_uri: back, response_type: 'code', scope: [...SCOPES, ...PEOPLE_SCOPES].join(' '), code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state, access_type: 'offline', prompt: hint ? 'consent' : 'consent select_account', ...(hint ? { login_hint: hint } : {}) })
    return { url: `${this.base ? `${this.base}/auth` : 'https://accounts.google.com/o/oauth2/v2/auth'}?${q}`, port, state }
  }
  cancel(): void { const w = this.wait; this.wait = null; if (w) { clearTimeout(w.timer); w.srv.close() } }

  /** 구글이 돌려보낸 주소 — 이 맥의 문으로 왔거나, 다른 기기에서 넘겨받았거나, 사람이 붙여 넣었다 */
  finish(text: string): Promise<void> {
    let u: URL; try { u = new URL(text.trim()) } catch { return Promise.reject(new GcalError('net', '구글에서 돌아온 주소를 통째로 넣어 주세요.')) }
    const w = this.wait
    if (!w || this.now() >= w.until) { this.cancel(); return Promise.reject(new GcalError('net', '시간이 지났어요. 다시 눌러 주세요.')) }
    if (u.origin !== w.back || u.searchParams.get('state') !== w.state) return Promise.reject(new GcalError('net', '방금 연 로그인의 주소가 아니에요. 다시 눌러 주세요.'))
    return (w.busy ??= this.take(w, u.searchParams).then((who) => w.done('', who), (e: Error) => { if (this.wait === w) w.done(e.message, ''); throw e }).finally(() => { if (this.wait === w) this.cancel() }))
  }
  private async take(w: Pending, q: URLSearchParams): Promise<string> {
    if (q.get('error')) throw new GcalError('net', q.get('error') === 'access_denied' ? '로그인을 취소했어요.' : '구글이 로그인을 받아 주지 않았어요.')
    const r = await this.ask({ grant_type: 'authorization_code', code: q.get('code') ?? '', code_verifier: w.verifier, redirect_uri: w.back })
    if (!r.ok) throw new GcalError('net', '구글이 로그인을 받아 주지 않았어요.')
    const got = String(r.json.scope ?? '').split(' ')
    if (!SCOPES.every((s) => got.includes(s))) throw new GcalError('net', '캘린더 목록 보기와 일정 고치기, 두 가지를 모두 허용해 주세요.')
    if (typeof r.json.refresh_token !== 'string') throw new GcalError('net', '구글이 이어 둘 열쇠를 주지 않았어요.')
    // 여기까지 와야 옛 열쇠를 바꾼다 — 새 로그인이 실패해도 이어 둔 것은 그대로다
    const access = String(r.json.access_token), who = await w.who(access)
    if (this.wait !== w) throw new GcalError('net', '로그인을 그만뒀어요.')
    const n = ++this.turn; this.getting = null; await this.secrets.set('refresh', r.json.refresh_token)
    if (n !== this.turn) throw new GcalError('net', '로그인을 그만뒀어요.')
    this.keep(access, r.json.expires_in, r.json.scope); return who
  }
  /** 받은 권한 — 짧은 열쇠를 받을 때마다 구글이 알려 준다. 파일에 적지 않는다 */
  private got: string[] = []
  private keep(t: string, sec: unknown, scope?: unknown): string { if (typeof scope === 'string') this.got = scope.split(' '); this.at = t; this.exp = this.now() + (Number(sec) || 3600) * 1000; return t }
  private async ask(p: Record<string, string>, path = 'token'): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
    const c = await this.app(); let r: Response
    try { r = await this.fetch(this.base ? `${this.base}/${path}` : `https://oauth2.googleapis.com/${path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...p }).toString(), signal: AbortSignal.timeout(TIMEOUT) }) } catch { throw new GcalError('net', '구글에 닿지 못했어요.') }
    return { ok: r.ok, status: r.status, json: (await r.json().catch(() => ({}))) as Record<string, unknown> }
  }

  /** 지금 쓸 짧은 열쇠. `again` 은 구글이 그 열쇠를 안 받았을 때 */
  async token(again = false): Promise<string> {
    if (!again && this.at && this.now() < this.exp - 60_000) return this.at
    if (this.getting) return this.getting
    const p: Promise<string> = this.renew().finally(() => { if (this.getting === p) this.getting = null }); return (this.getting = p)
  }
  private async renew(): Promise<string> {
    const n = this.turn; let key: string | null; try { key = await this.secrets.get('refresh') } catch (e) { throw new GcalError('net', (e as Error).message) }
    if (!key) throw new GcalError('auth', '구글 로그인이 없어요')
    const r = await this.ask({ grant_type: 'refresh_token', refresh_token: key }); if (n !== this.turn) return this.token()
    if (r.json.error === 'invalid_grant' || r.json.error === 'invalid_client') throw new GcalError('auth', '구글 로그인이 풀렸어요')
    if (!r.ok || typeof r.json.access_token !== 'string') throw new GcalError('net', `구글이 답하지 않아요(${r.status})`)
    if (typeof r.json.refresh_token === 'string') await this.secrets.set('refresh', r.json.refresh_token)
    return this.keep(r.json.access_token, r.json.expires_in, r.json.scope)
  }
  /** 이 권한을 받았는가 */
  async has(scope: string): Promise<boolean> { await this.token(); return this.got.includes(scope) }
  /** 구글에서도 끊고 열쇠를 지운다. 구글에 못 닿아도 이 맥의 열쇠는 지운다 */
  async logout(): Promise<void> {
    const w = this.wait; this.cancel(); this.turn++; this.getting = null; this.at = ''; this.exp = 0; this.got = []
    const p = (async () => {
      await w?.busy?.catch(() => {}); const key = await this.secrets.get('refresh').catch(() => null)
      await this.secrets.del('refresh').catch(() => {}); if (key) await this.ask({ token: key }, 'revoke').catch(() => {})
    })()
    this.leaving = p; await p; if (this.leaving === p) this.leaving = null   // 새 로그인은 끊기가 끝난 뒤에 시작한다
  }
}
