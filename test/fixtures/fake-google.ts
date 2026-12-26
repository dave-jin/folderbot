import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { GoogleAuth, MemSecrets } from '../../src/host/gauth'
import { Gcal, GcalError } from '../../src/host/gcal'

/** 가짜 구글 — `Gcal` 의 `run` 에 꽂는다. 실패 · 답 잃기 · 로그인 풀림 · 남이 옮기고 지운 것을 흉내 낸다. 진짜 구글에는 닿지 않는다 */
export interface Ev { id: string; summary?: string; status: string; start: { dateTime?: string; date?: string }; end: { dateTime?: string; date?: string }; updated: string; htmlLink: string; extendedProperties?: { private?: Record<string, string> }; attendees?: { email: string }[]; recurrence?: string[] }
export class FakeGoogle {
  evs = new Map<string, Ev>()
  calls: string[][] = []
  /** 다음 부름에 할 일 — `fail` 닿기 전에 끊김 · `lost` 구글은 했는데 답이 안 옴 */
  mode: (a: string[]) => 'ok' | 'fail' | 'lost' = () => 'ok'
  loggedOut = false
  gate: Promise<void> = Promise.resolve()
  private n = 0
  constructor(public now: () => number) {}
  count(k: string): number { return this.calls.filter((a) => a[1] === k).length }
  live(): Ev[] { return [...this.evs.values()].filter((e) => e.status !== 'cancelled') }
  stamp(): string { return new Date(this.now()).toISOString() }
  /** 사람이 구글에서 직접 고친 것 */
  touch(id: string, p: Partial<Ev>): void { const e = this.evs.get(id)!; this.evs.set(id, { ...e, ...p, updated: this.stamp() }) }
  run = async (a: string[]): Promise<unknown> => {
    this.calls.push(a)
    if (a[1] === 'create') await this.gate
    if (this.loggedOut) throw new GcalError('auth', '로그인이 풀렸어요')
    const m = this.mode(a); if (m === 'fail') throw new GcalError('net', '못 닿았어요')
    const r = this.act(a); if (m === 'lost') throw new GcalError('net', '답이 안 왔어요')
    return r
  }
  private act(a: string[]): unknown {
    const v = (k: string) => a.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3)
    const props = Object.fromEntries(a.filter((x) => x.startsWith('--private-prop=')).map((x) => x.slice(15).split('=') as [string, string]))
    if (a[1] === 'events') {
      const [k, val] = (v('private-prop-filter') ?? '=').split('='); const from = Date.parse(v('from') ?? ''), to = Date.parse(v('to') ?? '')
      return { events: this.live().filter((e) => (!k || e.extendedProperties?.private?.[k] === val) && !(Date.parse(e.end.dateTime ?? e.end.date!) <= from) && !(Date.parse(e.start.dateTime ?? e.start.date!) >= to)) }
    }
    if (a[1] === 'create') { const id = `ev${++this.n}`; const e: Ev = { id, status: 'confirmed', summary: v('summary'), start: { dateTime: v('from') }, end: { dateTime: v('to') }, updated: this.stamp(), htmlLink: `https://cal/${id}`, extendedProperties: { private: props } }; this.evs.set(id, e); return { event: e } }
    const e = this.evs.get(a[3]); if (!e) throw new GcalError('gone', '없어요')
    if (a[1] === 'event') return { event: e }
    if (a[1] === 'update') {
      if (e.status === 'cancelled') throw new GcalError('gone', '지워졌어요')
      const n: Ev = { ...e, summary: v('summary'), start: { dateTime: v('from') }, end: { dateTime: v('to') }, updated: this.stamp(), extendedProperties: { private: { ...e.extendedProperties?.private, ...props } } }; this.evs.set(e.id, n); return { event: n }
    }
    if (a[1] === 'delete') { if (e.status === 'cancelled') throw new GcalError('gone', '이미 지워졌어요'); this.evs.set(e.id, { ...e, status: 'cancelled', updated: this.stamp() }); return {} }
    throw new Error(`모르는 명령 ${a[1]}`)
  }
}

/** GC · 새 길로도 같은 검사를 돌린다 — 구글에 보내는 HTTP 를 위의 명령으로 옮겨 같은 가짜 구글에 묻는다. 모르는 모양이면 던진다 */
export function apiOver(g: FakeGoogle): typeof fetch {
  const say = (status: number, json?: unknown) => new Response(json === undefined ? null : JSON.stringify(json), { status })
  return (async (input: string | URL, o: RequestInit = {}) => {
    const u = new URL(String(input)), q = u.searchParams, m = o.method ?? 'GET'
    if (u.pathname === '/token') return g.loggedOut ? say(400, { error: 'invalid_grant' }) : say(200, { access_token: 'ya29.x', expires_in: 3600 })
    const p = /^\/calendar\/v3\/calendars\/primary\/events(?:\/([^/]+))?$/.exec(u.pathname); if (!p) throw new Error(`모르는 길 ${u.pathname}`)
    if (m !== 'GET' && q.get('sendUpdates') !== 'none') throw new Error('초대 메일이 나갈 수 있다')
    const b = o.body ? JSON.parse(String(o.body)) as { summary: string; start: { dateTime: string }; end: { dateTime: string }; extendedProperties: { private: Record<string, string> } } : null
    const put = b ? [`--summary=${b.summary}`, `--from=${b.start.dateTime}`, `--to=${b.end.dateTime}`, '--send-updates=none', ...Object.entries(b.extendedProperties.private).map(([k, v]) => `--private-prop=${k}=${v}`)] : []
    const a = p[1] ? ['calendar', m === 'GET' ? 'event' : m === 'PATCH' ? 'update' : 'delete', 'primary', p[1], ...put] : m === 'POST' ? ['calendar', 'create', 'primary', ...put] : ['calendar', 'events', 'primary', `--from=${q.get('timeMin')}`, `--to=${q.get('timeMax')}`, ...(q.get('privateExtendedProperty') ? [`--private-prop-filter=${q.get('privateExtendedProperty')}`] : [])]
    try { const r = await g.run(a) as { event?: unknown; events?: unknown[] }; return m === 'DELETE' ? say(204) : say(200, r.event ?? { items: r.events }) } catch (e) {
      const k = e instanceof GcalError ? e.kind : ''; if (k === 'auth') return say(401, { error: { code: 401, message: '로그인이 풀렸어요' } }); if (k === 'gone') return say(a[1] === 'delete' ? 410 : 404, { error: { code: 404, message: 'Not Found' } }); if (k === 'net') throw new TypeError('fetch failed'); throw e
    }
  }) as typeof fetch
}

/** 어느 길로 돌리나 — `calDirect.test.ts` 가 `direct` 로 바꾼 뒤 같은 검사를 다시 부른다 */
export const via = (): 'gog' | 'direct' => (globalThis as { FB_VIA?: 'direct' }).FB_VIA ?? 'gog'
export function gcalOver(g: FakeGoogle, dataDir: string): Gcal {
  if (via() === 'gog') return new Gcal({ dataDir, changed: () => {}, bin: () => '/x', run: g.run })
  const secrets = new MemSecrets(); void secrets.set('refresh', '1//r')
  return new Gcal({ dataDir, changed: () => {}, bin: () => null, now: g.now, auth: new GoogleAuth({ dataDir, secrets, fetch: apiOver(g), base: 'http://127.0.0.1:9', client: { id: 'test-client', secret: 'test-secret' }, now: g.now }) })
}
/** 이어 둔 상태로 시작한다 */
export function linkFirst(dataDir: string): void { mkdirSync(dataDir, { recursive: true }); writeFileSync(join(dataDir, 'gcal.json'), JSON.stringify({ on: true, account: 'me@example.com', ...(via() === 'direct' ? { via: 'google' } : {}) })) }
