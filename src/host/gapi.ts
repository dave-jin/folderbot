import { isAkiflowCopy, type RawEvent } from '../core/event'
import { GcalError, type GoogleAuth } from './gauth'

/**
 * 구글 캘린더를 부르는 두 길 (GC · 2026-12-26) — 구글에 직접(`GoogleApi`) · 옛 `gog` 명령(`GogCli`). `Gcal` 은 `Src` 만 안다.
 * 돌려주는 일정은 구글이 준 모양 그대로다. 어느 캘린더의 것인지만 `_cal` 로 달아 준다.
 */
export interface Body { title: string; from: string; to: string; props?: Record<string, string> }
export interface Src {
  /** 볼 캘린더 모두의 일정. `bad` 는 못 읽은 캘린더 */
  around(from: string, to: string, cals: string[], /** AL · 알림이 쓸 칸(알림 시각 · 회의 링크)까지 */ alarm?: boolean): Promise<{ events: unknown[]; bad: string[] }>
  list(cal: string, q: { from: string; to: string; prop: string; all?: boolean }): Promise<unknown[]>
  get(cal: string, id: string): Promise<unknown>
  add(cal: string, b: Body): Promise<unknown>
  /** 준 칸만 바꾼다 */
  patch(cal: string, id: string, b: Partial<Body>, etag?: string): Promise<unknown>
  del(cal: string, id: string, etag?: string): Promise<void>
}
export type Run = (args: string[]) => Promise<unknown>

export class GogCli implements Src {
  constructor(private run: Run, private account: () => string | undefined) {}
  private who(): string { return `--account=${this.account()}` }
  private body(b: Partial<Body>): string[] { return [...(b.title === undefined ? [] : [`--summary=${b.title}`]), ...(b.from && b.to ? [`--from=${b.from}`, `--to=${b.to}`] : []), '--send-updates=none', ...Object.entries(b.props ?? {}).map(([k, v]) => `--private-prop=${k}=${v}`), this.who()] }
  private evs(r: unknown): unknown[] { return (r as { events?: unknown[] }).events ?? [] }
  private one(r: unknown): unknown { return (r as { event?: unknown })?.event ?? r }
  async around(from: string, to: string): Promise<{ events: unknown[]; bad: string[] }> { return { events: this.evs(await this.run(['calendar', 'events', '--all', `--from=${from}`, `--to=${to}`, '--all-pages', '--max=250', this.who()])), bad: [] } }
  async list(cal: string, q: { from: string; to: string; prop: string; all?: boolean }): Promise<unknown[]> { return this.evs(await this.run(['calendar', 'events', cal, `--private-prop-filter=${q.prop}`, `--from=${q.from}`, `--to=${q.to}`, ...(q.all ? ['--all-pages', '--max=250'] : ['--max=10']), this.who()])) }
  async get(cal: string, id: string): Promise<unknown> { return this.one(await this.run(['calendar', 'event', cal, id, this.who()])) }
  async add(cal: string, b: Body): Promise<unknown> { return this.one(await this.run(['calendar', 'create', cal, ...this.body(b)])) }
  async patch(cal: string, id: string, b: Partial<Body>): Promise<unknown> { return this.one(await this.run(['calendar', 'update', cal, id, ...this.body(b)])) }
  async del(cal: string, id: string): Promise<void> { await this.run(['calendar', 'delete', cal, id, '--force', '--send-updates=none', this.who()]) }
}

/** 쓰는 칸만 받는다 — 참석자의 주소는 이 맥에 들이지 않는다. 일정 설명은 Akiflow 복사본인지 보고 그 자리에서 버린다(`around`). 만든 이의 주소는 내 것인지 견주기만 하고 화면 · 파일로 넘기지 않는다 */
const EV = 'id,etag,status,summary,start,end,updated,htmlLink,recurringEventId,recurrence,location,eventType,transparency,locked,creator(email),organizer(email,self),attendees(self,organizer,responseStatus),extendedProperties(private)'
/** AL · 일정 알림이 더 받는 칸 */
const EV_ALARM = ',reminders,hangoutLink,conferenceData(entryPoints(entryPointType,uri))'
const AT_ONCE = 6, PAGES = 40
export interface RawCal { id: string; summary?: string; summaryOverride?: string; primary?: boolean; selected?: boolean; hidden?: boolean; deleted?: boolean; backgroundColor?: string; accessRole?: string; /** AL · 이 캘린더의 기본 알림 */ defaultReminders?: { method?: string; minutes?: number }[] }

export class GoogleApi implements Src {
  constructor(private auth: GoogleAuth) {}
  private async call(method: string, path: string, q: Record<string, string> = {}, o: { body?: unknown; etag?: string; token?: string; people?: boolean } = {}): Promise<Record<string, unknown>> {
    const url = `${o.people ? `${this.auth.base ?? 'https://people.googleapis.com'}/v1/` : `${this.auth.base ?? 'https://www.googleapis.com'}/calendar/v3/`}${path}?${new URLSearchParams(q)}`
    for (let again = false; ; again = true) {
      const tok = o.token ?? await this.auth.token(again); let r: Response
      try { r = await this.auth.fetch(url, { method, headers: { authorization: `Bearer ${tok}`, ...(o.body ? { 'content-type': 'application/json' } : {}), ...(o.etag ? { 'if-match': o.etag } : {}) }, ...(o.body ? { body: JSON.stringify(o.body) } : {}), signal: AbortSignal.timeout(25_000) }) } catch { throw new GcalError('net', '구글에 닿지 못했어요') }
      if (r.status === 401 && !again && !o.token) continue
      if (r.status === 204) return {}
      const j = (await r.json().catch(() => null)) as Record<string, unknown> | null
      if (r.ok) { if (!j) throw new GcalError('net', '캘린더 답을 못 읽었어요'); return j }
      const why = (j as { error?: { errors?: { reason?: string }[]; status?: string } } | null)?.error, reason = why?.errors?.[0]?.reason ?? why?.status ?? ''
      const kind = r.status === 401 || /insufficientPermissions|insufficientScopes|SCOPE_INSUFFICIENT/i.test(reason) ? 'auth' : r.status === 404 || r.status === 410 ? 'gone' : r.status === 412 ? 'stale' : 'net'
      throw new GcalError(kind, kind === 'auth' ? '구글 로그인이 풀렸어요' : kind === 'gone' ? '구글에 없는 일정이에요' : `구글이 거절했어요(${r.status}${reason ? ` ${reason.slice(0, 60)}` : ''})`)
    }
  }
  private async pages(path: string, q: Record<string, string>): Promise<unknown[]> {
    const out: unknown[] = []; let next = ''
    for (let i = 0; i < PAGES; i++) { const r = await this.call('GET', path, { ...q, ...(next ? { pageToken: next } : {}) }) as { items?: unknown[]; nextPageToken?: string }; out.push(...(r.items ?? [])); if (!r.nextPageToken) return out; next = r.nextPageToken }
    throw new GcalError('net', '일정이 너무 많아서 다 못 읽었어요')
  }
  private evs(cal: string): string { return `calendars/${encodeURIComponent(cal)}/events` }
  private body(b: Partial<Body>): unknown { return { ...(b.title === undefined ? {} : { summary: b.title }), ...(b.from && b.to ? { start: { dateTime: b.from }, end: { dateTime: b.to } } : {}), ...(b.props ? { extendedProperties: { private: b.props } } : {}) } }
  private tag(cal: string, x: unknown): unknown { return { ...(x as object), _cal: cal } }

  /** 로그인하자마자 누구인지 — 아직 열쇠고리에 넣기 전이라 받은 열쇠를 그대로 쓴다 */
  async me(token: string): Promise<string> { return String((await this.call('GET', 'users/me/calendarList/primary', { fields: 'id' }, { token })).id) }
  async calendars(): Promise<RawCal[]> { return (await this.pages('users/me/calendarList', { maxResults: '250', fields: 'nextPageToken,items(id,summary,summaryOverride,primary,selected,hidden,deleted,backgroundColor,accessRole,defaultReminders)' })) as RawCal[] }
  async around(from: string, to: string, cals: string[], alarm = false): Promise<{ events: unknown[]; bad: string[] }> {
    const got = new Map<string, unknown[]>(), bad: string[] = [], left = [...cals]; let last: unknown = null
    const work = async () => { for (let c = left.shift(); c; c = left.shift()) { try { got.set(c, (await this.pages(this.evs(c), { timeMin: from, timeMax: to, singleEvents: 'true', maxResults: '250', fields: `nextPageToken,items(${EV}${alarm ? EV_ALARM : ''},description)` })).flatMap((x) => { const { description, ...e } = x as { description?: string }; return isAkiflowCopy(description) ? [] : [this.tag(c, e)] })) } catch (e) { if (e instanceof GcalError && e.kind === 'auth') throw e; last = e; bad.push(c) } } }
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, cals.length) }, work))
    if (last && bad.length === cals.length) throw last
    return { events: cals.flatMap((c) => got.get(c) ?? []), bad }
  }
  async list(cal: string, q: { from: string; to: string; prop: string }): Promise<unknown[]> { return this.pages(this.evs(cal), { timeMin: q.from, timeMax: q.to, singleEvents: 'true', maxResults: '250', privateExtendedProperty: q.prop, fields: `nextPageToken,items(${EV})` }) }
  async get(cal: string, id: string): Promise<unknown> { return this.tag(cal, await this.call('GET', `${this.evs(cal)}/${encodeURIComponent(id)}`, { fields: EV })) }
  async add(cal: string, b: Body): Promise<unknown> { return this.tag(cal, await this.call('POST', this.evs(cal), { sendUpdates: 'none', fields: EV }, { body: this.body(b) })) }
  async patch(cal: string, id: string, b: Partial<Body>, etag?: string): Promise<unknown> { return this.tag(cal, await this.call('PATCH', `${this.evs(cal)}/${encodeURIComponent(id)}`, { sendUpdates: 'none', fields: EV }, { body: this.body(b), etag })) }
  async del(cal: string, id: string, etag?: string): Promise<void> { await this.call('DELETE', `${this.evs(cal)}/${encodeURIComponent(id)}`, { sendUpdates: 'none' }, { etag }) }
  /** 지운 일정 되살리기 */
  async revive(cal: string, id: string): Promise<unknown> { return this.tag(cal, await this.call('PATCH', `${this.evs(cal)}/${encodeURIComponent(id)}`, { sendUpdates: 'none', fields: EV }, { body: { status: 'confirmed' } })) }

  // ── 일정 상세 (EV) — 모든 칸을 읽고, 고친 칸을 구글의 모양으로 보낸다. `mail` 이 참일 때만 초대한 사람에게 메일이 간다 ──
  async full(cal: string, id: string): Promise<RawEvent> { return (await this.call('GET', `${this.evs(cal)}/${encodeURIComponent(id)}`)) as unknown as RawEvent }
  async write(cal: string, id: string | null, body: Record<string, unknown>, mail: Mail, etag?: string): Promise<RawEvent> {
    return (await this.call(id ? 'PATCH' : 'POST', id ? `${this.evs(cal)}/${encodeURIComponent(id)}` : this.evs(cal), { sendUpdates: mail, conferenceDataVersion: '1' }, { body, etag })) as unknown as RawEvent
  }
  async cut(cal: string, id: string, mail: Mail, etag?: string): Promise<void> { await this.call('DELETE', `${this.evs(cal)}/${encodeURIComponent(id)}`, { sendUpdates: mail }, { etag }) }
  /** 반복 일정이 그때까지 몇 번 있었나 — 지운 것도 센다(횟수로 끝나는 규칙이 그렇게 센다) */
  async before(cal: string, id: string, till: string): Promise<number> { return (await this.pages(`${this.evs(cal)}/${encodeURIComponent(id)}/instances`, { timeMax: till, showDeleted: 'true', maxResults: '250', fields: 'nextPageToken,items(id)' })).length }

  /** 사람 찾기 — `other` 는 연락처에 없지만 메일을 주고받은 사람. 빈 글로 부르면 구글이 찾을 준비를 한다 */
  async people(q: string, other: boolean): Promise<{ mail: string; name: string }[]> {
    const r = await this.call('GET', other ? 'otherContacts:search' : 'people:searchContacts', { query: q, pageSize: '10', readMask: 'names,emailAddresses' }, { people: true }) as { results?: { person?: { names?: { displayName?: string }[]; emailAddresses?: { value?: string }[] } }[] }
    return (r.results ?? []).flatMap(({ person: p }) => (p?.emailAddresses ?? []).filter((e) => e.value).map((e) => ({ mail: e.value!, name: p?.names?.[0]?.displayName ?? '' })))
  }
}
/** all 모두에게 · externalOnly 구글을 안 쓰는 사람에게만 · none 아무에게도 */
export type Mail = 'all' | 'externalOnly' | 'none'
