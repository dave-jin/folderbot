import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Remote, Slot } from '../core/calSync'
import { addDays, type CalEvent, type CalInfo, type TodayData } from '../core/day'
import { MEET } from '../core/alarms'
import { isAkiflowCopy } from '../core/event'
import { ymd } from '../core/due'
import { GoogleApi, GogCli, type Body, type RawCal, type Run, type Src } from './gapi'
import { GcalError, GoogleAuth } from './gauth'
import { GEvents } from './gevent'
import { atomicWrite } from './paths'

export { GcalError } from './gauth'

/**
 * 구글 캘린더 (DY · 2026-12-21) — 일정을 읽고, 시각을 정한 할 일을 시간 칸으로 적는다.
 *
 * GC(2026-12-26) · 구글을 부르는 길은 둘이다: 앱이 직접 로그인한 것(`gauth` · `gapi`)과 옛 `gog` 명령. 새로 로그인하지 않은 맥은 옛 길로 돈다.
 * - 캘린더를 켜고 끄기와 일정 고치기(`edit` · `drop` · `revive`)는 직접 이은 때만 된다. 고칠 수 있는지는 화면을 믿지 않고 여기서 다시 읽어 정한다(`lockOf`).
 * - 처음에는 꺼져 있다. 사람이 «오늘» 에서 [연결] 을 누르면 켠다 — 상태는 앱 데이터 `<dataDir>/gcal.json`(볼트가 아니다).
 * - 읽기는 하루치를 5분 동안 들고 있는다(한 번에 1.6초 · 12/21 실측). 화면을 막지 않으려고 들고 있던 것을 먼저 주고 뒤에서 새로 읽는다.
 * - 쓰기의 차례 · 장부 · 다시 하기는 `calSync` 가 맡는다. 여기는 한 번 부르고 답이나 까닭(`GcalError`)을 돌려준다.
 * - 초대 메일은 보내지 않는다(`--send-updates none`). 만드는 칸은 늘 기본 캘린더(primary)다 — 시험할 때만 `FOLDERBOT_GCAL_ID` 로 바꾼다.
 * - 우리가 만든 칸에는 숨은 표시 `folderbot=1` 과 할 일 번호 `fbid=…` 를 단다. 표시가 없는 일정은 고치지도 지우지도 않는다.
 */
export const GCAL_FRESH_MS = 5 * 60_000
interface Saved { on: boolean; account?: string; /** 없으면 옛 `gog` */ via?: 'google'; /** 사람이 켜고 끈 캘린더 — 없는 것은 구글 화면을 따른다 */ shown?: Record<string, boolean> }

export const errKind = (m: string): GcalError['kind'] => /invalid_grant|no auth for|gog auth|\b401\b|unauthenticated|unauthorized|expired or revoked|keychain|keyring/i.test(m) ? 'auth' : /\b(404|410)\b|not found|has been deleted/i.test(m) ? 'gone' : 'net'
const calId = (): string => process.env.FOLDERBOT_GCAL_ID || 'primary'

/** 구글의 일정 한 건 → 맞추기가 견줄 모양. 참석자 · 반복 · 종일 · 열 시간 넘는 것 · 우리 표시가 없는 것은 `locked` */
export function toRemote(raw: unknown): Remote | null {
  const e = raw as { id?: string; summary?: string; status?: string; updated?: string; htmlLink?: string; recurringEventId?: string; recurrence?: string[]; attendees?: unknown[]; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; extendedProperties?: { private?: Record<string, string> } }
  if (!e?.id) return null
  const a = Date.parse(e.start?.dateTime ?? ''), b = Date.parse(e.end?.dateTime ?? ''), t = new Date(Number.isNaN(a) ? 0 : a), min = Math.round((b - a) / 60_000), mine = e.extendedProperties?.private ?? {}
  const again = !!e.recurringEventId || !!e.recurrence?.length
  return {
    gid: e.id, ...(mine.fbid && !again ? { id: mine.fbid } : {}), title: (e.summary ?? '').trim(), day: ymd(t), at: t.getHours() * 60 + t.getMinutes(), min: Number.isNaN(min) ? 0 : min,
    updated: Date.parse(e.updated ?? '') || 0, gone: e.status === 'cancelled', locked: again || !!e.attendees?.length || mine.folderbot !== '1' || !(min >= 1 && min <= 600), ...(e.htmlLink ? { url: e.htmlLink } : {}),
  }
}

export function gogBin(): string | null {
  const env = process.env.FOLDERBOT_GOG_BIN
  if (env !== undefined) return env && existsSync(env) ? env : null
  return ['/opt/homebrew/bin/gog', '/usr/local/bin/gog', join(homedir(), '.local/bin/gog')].find((p) => existsSync(p)) ?? null
}

const NONAME = '제목 없는 일정', tidy = (s: string): string => s.replace(/\s+/g, ' ').trim()
/** 구글의 일정 한 건 → 화면이 쓸 모양. 취소됐거나 내가 거절한 것은 뺀다. 자정을 넘는 일정은 그날 안으로 자른다 */
export function toCalEvent(raw: unknown, day: string, lock?: (raw: unknown) => string): CalEvent | null {
  const e = raw as { _cal?: string; htmlLink?: string; id?: string; summary?: string; status?: string; transparency?: string; eventType?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; recurringEventId?: string; recurrence?: string[]; location?: string; hangoutLink?: string; conferenceData?: { entryPoints?: { entryPointType?: string }[] }; organizer?: { self?: boolean }; attendees?: { self?: boolean; organizer?: boolean; responseStatus?: string }[] }
  if (!e?.id || e.status === 'cancelled' || e.eventType === 'workingLocation' || isAkiflowCopy((raw as { description?: unknown }).description)) return null
  if (e.attendees?.find((a) => a.self)?.responseStatus === 'declined') return null
  const title = (e.summary ?? '').trim() || NONAME
  const why = lock?.(raw), me = e.attendees?.find((a) => a.self), site = (e.location ?? '').trim()
  const free = { ...(e.recurringEventId || e.recurrence?.length ? { rep: true } : {}), ...(e.attendees?.some((a) => !a.self) ? { guests: true } : {}), ...(me && !me.organizer && !e.organizer?.self ? { asked: true } : {}), ...(site && !/https?:\/\/|온라인|줌|zoom|meet|teams|웨비나|전화/i.test(site) ? { site: true } : {}), ...(e.hangoutLink || e.conferenceData?.entryPoints?.some((p) => p.entryPointType === 'video') || MEET.test(site) ? { call: true } : {}), ...(e.transparency === 'transparent' ? { free: true } : {}), ...(e._cal ? { cal: e._cal } : {}), ...(why ? { lock: why } : {}), ...(e._cal && /^https:\/\//.test(e.htmlLink ?? '') ? { url: e.htmlLink } : {}) }
  if (e.start?.date) return e.start.date <= day && day < (e.end?.date ?? '9999') ? { id: e.id, title, from: 0, to: 0, allDay: true, ...free } : null
  const a = Date.parse(e.start?.dateTime ?? ''), b = Date.parse(e.end?.dateTime ?? '')
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  const [y, m, d] = day.split('-').map(Number); const d0 = new Date(y, m - 1, d).getTime(), d1 = new Date(y, m - 1, d + 1).getTime()
  if (b < d0 || a >= d1 || (b === d0 && a < d0)) return null
  const mm = (t: number) => { if (t <= d0) return 0; if (t >= d1) return 24 * 60; const x = new Date(t); return x.getHours() * 60 + x.getMinutes() }   // 벽시계의 분 — 서머타임이 바뀌는 날에도 적힌 시각 그대로
  const from = mm(a); return { id: e.id, title, from, to: Math.max(from, mm(b)), ...free, ...(b === a || a < d0 || b > d1 ? { odd: true } : {}) }
}

type Lockish = { recurringEventId?: string; recurrence?: string[]; attendees?: unknown[]; locked?: boolean; eventType?: string; creator?: { email?: string }; organizer?: { self?: boolean }; start?: { date?: string; dateTime?: string }; end?: { dateTime?: string } }
/** 여기서 고칠 수 없는 일정이면 그 까닭 — 고치면 남의 일정까지 바뀌거나 우리가 다루지 못한다. 빈 글이면 상세에서 고칠 수 있다 */
export function lockOf(raw: unknown, role = '', me = ''): string {
  const e = raw as Lockish
  if (!/^(owner|writer)$/.test(role)) return '읽기만 되는 캘린더예요'
  if (e.eventType && e.eventType !== 'default') return '구글이 만든 일정이에요'
  // `organizer.self` 는 «이 캘린더가 연 일정» 이라는 뜻이라 함께 쓰는 캘린더에서는 남이 만든 것도 참이다 — 만든 이를 따로 견준다. 모르면 잠근다
  if (!e.organizer?.self || !me || e.creator?.email?.toLowerCase() !== me.toLowerCase()) return '다른 사람이 만든 일정이에요'
  return e.locked ? '구글에서 잠근 일정이에요' : ''
}
/** 끌어서 바로 고치기(`edit` · `drop`)에서 빼는 것 — 어디까지 바꿀지, 메일을 보낼지 물어야 하거나 시간표에 한 칸으로 서지 않는다. 상세(`GEvents`)에서는 고친다 */
export function askFirst(raw: unknown): string {
  const e = raw as Lockish
  if (e.attendees?.length) return '참석자가 있는 일정이에요'
  if (e.recurringEventId || e.recurrence?.length) return '반복 일정이에요'
  if (e.start?.date) return '종일 일정이에요'
  const a = Date.parse(e.start?.dateTime ?? ''), b = Date.parse(e.end?.dateTime ?? ''), d = new Date(a)
  if (b === a) return '길이가 없는 일정이에요'
  return !(b > a) || b > new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() ? '자정을 넘는 일정이에요' : ''
}

/** 그 맥의 시간대로 적은 RFC3339 — `2026-12-21T14:00:00+09:00` */
export function rfc3339(day: string, min: number): string {
  const [y, m, d] = day.split('-').map(Number); const t = new Date(y, m - 1, d, 0, min)
  const off = -t.getTimezoneOffset(); const p = (n: number) => String(Math.abs(n)).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}:00${off < 0 ? '-' : '+'}${p(Math.trunc(off / 60))}:${p(off % 60)}`
}

export class Gcal {
  private st: Saved = { on: false }
  private file: string
  private day = ''
  private events: CalEvent[] = []
  private at = 0
  private err = ''
  private reading: Promise<void> | null = null
  /** 끄거나 계정을 바꾸면 하나 오른다 — 그 전에 시작한 읽기가 늦게 와서 옛 일정을 되살리지 않게 */
  private gen = 0
  /** 잇거나 끊을 때마다 하나 오른다 — 옛 계정의 캘린더 목록이 늦게 와서 새 계정을 덮지 않게 */
  private link = 0
  /** TS · 한 주 보기가 읽은 기간들 — `시작일|날수` 마다 하나. 오래 안 본 것부터 버린다 */
  private spans = new Map<string, { at: number; err: string; days: { day: string; events: CalEvent[] }[]; reading: Promise<void> | null }>()

  private auth: GoogleAuth
  private api: GoogleApi
  private gog: GogCli
  /** EV · 일정 상세 · 만들기 · 초대 */
  readonly ev: GEvents
  private cals: RawCal[] = []
  private calsAt = 0
  private bad: string[] = []
  /** 로그인이 풀렸다 — 다시 로그인해야 이어진다 */
  private need = false
  private loginErr = ''
  /** 여기서 지운 일정 — 이것만 되살린다 */
  private cut: { cal: string; id: string }[] = []

  constructor(private d: { dataDir: string; changed: () => void; log?: (m: string) => void; bin?: () => string | null; run?: Run; auth?: GoogleAuth; now?: () => number }) {
    this.file = join(d.dataDir, 'gcal.json')
    try { const r = JSON.parse(readFileSync(this.file, 'utf8')) as Saved; if (r && typeof r === 'object') this.st = { on: r.on === true && typeof r.account === 'string', ...(typeof r.account === 'string' && r.on ? { account: r.account } : {}), ...(r.via === 'google' ? { via: r.via } : {}), ...(r.shown && typeof r.shown === 'object' ? { shown: r.shown } : {}) } } catch { /* 처음 */ }
    this.auth = d.auth ?? new GoogleAuth({ dataDir: d.dataDir }); this.api = new GoogleApi(this.auth); this.gog = new GogCli((a) => this.exec(a), () => this.st.account)
    this.ev = new GEvents({
      api: this.api, direct: () => this.direct, me: () => this.st.account, now: () => this.now(), rfc: rfc3339, has: (x) => this.auth.has(x), lock: (raw, role) => lockOf(raw, role, this.st.account), swap: (id, raw) => this.swap(id, raw),
      cals: async () => { await this.loadCals(); return this.cals }, info: (c) => this.calList().find((x) => x.id === c.id) ?? { name: c.id, color: '#9aa0a6' },
      reload: () => { this.stale(); this.at = 0; for (const c of this.spans.values()) c.at = 0 }
    })
    void this.auth.ready.then(() => { if (this.auth.can && !this.st.on) d.changed() })
  }
  private now(): number { return this.d.now?.() ?? Date.now() }
  private get direct(): boolean { return this.st.on && this.st.via === 'google' }
  private src(): Src { return this.direct ? this.api : this.gog }
  /** 구글을 부를 길이 있는가 */
  private get can(): boolean { return this.direct || !!this.bin() }
  private bin(): string | null { return this.d.bin ? this.d.bin() : gogBin() }
  get on(): boolean { return this.st.on }

  private exec: Run = (args) => {
    if (this.d.run) return this.d.run(args)
    const bin = this.bin(); if (!bin) return Promise.reject(new GcalError('net', 'gog 가 없어요'))
    return new Promise((res, rej) => execFile(bin, [...args, '--json', '--no-input'], { timeout: 25_000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ''}` } }, (e, out, se) => {
      if (e) { const m = String(se).trim() || e.message; rej(new GcalError(errKind(m), (m.split('\n').find((x) => x.trim()) ?? m).slice(0, 200))); return }
      try { res(out.trim() ? JSON.parse(out) : {}) } catch { rej(new GcalError('net', '캘린더 답을 못 읽었어요')) }
    }))
  }

  /** 로그인된 계정 중 캘린더 권한이 있는 것 */
  async accounts(): Promise<string[]> {
    if (!this.bin()) return []
    const r = await this.exec(['auth', 'list']) as { accounts?: { email?: string; services?: string[] }[] }
    return (r.accounts ?? []).filter((a) => a.email && (!a.services || a.services.includes('calendar'))).map((a) => a.email!)
  }

  connect(account: string): void { this.save({ on: true, account }); this.reset() }
  async disconnect(): Promise<void> { const direct = this.direct; this.auth.cancel(); this.loginErr = ''; this.save({ on: false }); this.reset(); this.d.changed(); if (direct) await this.auth.logout() }
  private reset(): void { this.stale(); this.link++; this.day = ''; this.events = []; this.at = 0; this.err = ''; this.spans.clear(); this.cals = []; this.calsAt = 0; this.bad = []; this.need = false; this.cut = [] }
  /** 도는 중인 읽기를 버린다 — 고치기 앞의 것이 늦게 와서 덮지 않게. 들고 있던 것은 그대로 둔다 */
  private stale(): void { this.gen++; this.reading = null; for (const c of this.spans.values()) c.reading = null }

  // ── 직접 잇기 (GC) ──
  /** 로그인 주소 — 사람이 있는 기기의 브라우저에서 연다. 이어지면 `linked` 를 부른다 */
  linked: () => void = () => {}
  async login(): Promise<{ url: string; port: number; state: string }> {
    // 이어 둔 계정이 있으면 그 계정이어야 한다 — 다른 계정이 되면 넣어 둔 시간 칸이 두 벌이 된다
    const want = this.st.on ? this.st.account ?? '' : '', me = async (t: string) => { const w = await this.api.me(t); if (want && w.toLowerCase() !== want.toLowerCase()) throw new GcalError('net', `${want} 로 이어 둔 캘린더예요. 그 계정으로 로그인해 주세요. 다른 계정을 쓰려면 «캘린더 그만 보기» 를 먼저 눌러 주세요.`); return w }
    const r = await this.auth.start(me, (err, who) => {
      this.loginErr = err; if (err) this.d.log?.(`구글 로그인 실패: ${err}`)
      else { const same = this.st.account === who; this.save({ on: true, account: who, via: 'google', ...(same && this.st.shown ? { shown: this.st.shown } : {}) }); this.reset(); this.linked() }
      this.d.changed()
    }, want)
    this.loginErr = ''; this.d.changed(); return r
  }
  finish(back: string): Promise<void> { return this.auth.finish(back) }
  cancelLogin(): void { this.auth.cancel(); this.loginErr = ''; this.d.changed() }

  private isOn(c: RawCal): boolean { return this.st.shown?.[c.id] ?? c.selected === true }
  private async loadCals(): Promise<string[]> {
    if (!this.cals.length || this.now() - this.calsAt > 2 * GCAL_FRESH_MS) { const n = this.link, got = await this.api.calendars(); if (n !== this.link) throw new GcalError('net', '그사이 로그인이 바뀌었어요'); this.cals = got.filter((c) => c.id && !c.deleted && !c.hidden).sort((a, b) => Number(!!b.primary) - Number(!!a.primary) || Number(this.writes(b)) - Number(this.writes(a))); this.calsAt = this.now() }
    return this.cals.filter((c) => this.isOn(c)).map((c) => c.id)
  }
  private writes(c?: RawCal): boolean { return /^(owner|writer)$/.test(c?.accessRole ?? '') }
  private calList(): CalInfo[] { return this.cals.map((c) => ({ id: c.id, name: c.summaryOverride || c.summary || c.id, color: /^#[0-9a-f]{6}$/i.test(c.backgroundColor ?? '') ? c.backgroundColor! : '#9aa0a6', on: this.isOn(c), write: this.writes(c), ...(c.primary ? { primary: true } : {}), ...(this.bad.includes(c.id) ? { bad: true } : {}) })) }
  /** 캘린더 켜고 끄기 — 끄면 들고 있던 것에서 바로 빠지고, 켜면 새로 읽는다. 구글 쪽 설정은 안 바꾼다 */
  show(id: string, on: boolean): void {
    if (!this.direct || !this.cals.some((c) => c.id === id)) return
    this.save({ ...this.st, shown: { ...this.st.shown, [id]: on } }); this.stale(); if (on) { this.at = 0; for (const c of this.spans.values()) c.at = 0 }
    this.d.changed()
  }
  private only = (evs: CalEvent[]): CalEvent[] => { if (!this.direct) return evs; const off = new Set(this.cals.filter((c) => !this.isOn(c)).map((c) => c.id)); return off.size ? evs.filter((e) => !e.cal || !off.has(e.cal)) : evs }
  private lock = (raw: unknown): string => (this.direct ? lockOf(raw, this.cals.find((c) => c.id === (raw as { _cal?: string })._cal)?.accessRole, this.st.account) : '')
  /** 어느 하루의 것 — 같은 일정이 두 캘린더에 있으면 앞의 캘린더(내 것)로 한 번만 */
  private pick(raw: unknown[], day: string): CalEvent[] { const seen = new Set<string>(); return raw.map((e) => toCalEvent(e, day, this.direct ? this.lock : undefined)).filter((e): e is CalEvent => !!e && !seen.has(e.id) && !!seen.add(e.id)).sort((a, b) => a.from - b.from) }
  /** `from` 부터 `to` 앞까지 모든 일정 — 로그인이 풀렸는지도 여기서 안다 */
  private async around(from: string, to: string): Promise<unknown[]> {
    const n = this.link; try { const r = await this.src().around(rfc3339(from, 0), rfc3339(to, 0), this.direct ? await this.loadCals() : []); if (n === this.link) { this.bad = r.bad; this.need = false } return r.events } catch (e) { if (n === this.link) this.need = this.direct && e instanceof GcalError && e.kind === 'auth'; throw e }
  }
  /** AL · 일정이 바뀌었을 수 있다 — 여기서 고쳤거나, 캘린더를 켜고 껐거나, 새로 이었다 */
  get rev(): number { return this.gen }
  /** AL · 알림이 쓸 일정 — 보이는 캘린더의 것만, 화면이 들고 있는 것과 따로 읽는다(알림 시각과 회의 링크는 화면에 안 쓴다) */
  async forAlarms(from: string, to: string): Promise<{ events: unknown[]; bad: string[]; basic: (cal?: string) => number[] }> {
    if (!this.direct) return { ...(await this.src().around(rfc3339(from, 0), rfc3339(to, 0), [], true)), basic: () => [10] }
    const on = await this.loadCals(), r = await this.api.around(rfc3339(from, 0), rfc3339(to, 0), on, true)
    const pops = new Map(this.cals.map((x) => [x.id, (x.defaultReminders ?? []).filter((d) => d.method === 'popup' && typeof d.minutes === 'number').map((d) => d.minutes!)]))
    return { ...r, basic: (cal) => pops.get(cal ?? '') ?? [] }
  }
  private extra(): Pick<TodayData['cal'], 'via' | 'cals' | 'login'> {
    const w = this.auth.waiting, l = { ...(w ? { wait: true } : {}), ...(this.loginErr ? { err: this.loginErr } : {}), ...(this.need ? { need: true } : {}), ...(this.auth.can ? { can: true } : {}) }
    return { ...(this.direct ? { via: 'google' as const, cals: this.calList() } : this.st.on ? { via: 'gog' as const } : {}), ...(Object.keys(l).length ? { login: l } : {}) }
  }
  private save(s: Saved): void { this.st = s; atomicWrite(this.file, JSON.stringify(s)) }

  /** 들고 있는 것을 바로 준다. 낡았으면 뒤에서 새로 읽고 `changed` 를 부른다 */
  view(day: string, now = this.now()): Pick<TodayData['cal'], 'state' | 'account' | 'error' | 'events' | 'via' | 'cals' | 'login'> {
    if (!this.st.on || !this.can) return { state: !this.st.on && (this.bin() || this.auth.can) ? 'off' : 'none', events: [], ...this.extra() }
    const same = this.day === day
    if (!same || now - this.at > GCAL_FRESH_MS) void this.refresh(day)
    return { state: this.err ? 'err' : same && this.at ? 'ok' : 'wait', account: this.st.account, ...(this.err ? { error: this.err } : {}), events: same ? this.only(this.events) : [], ...this.extra() }
  }

  refresh(day: string): Promise<void> {
    if (this.reading) return this.reading
    const gen = this.gen
    const p = (async () => {
      let events: CalEvent[] | null = null; let err = ''
      try {
        events = this.pick(await this.around(day, addDays(day, 1)), day)
      } catch (e) { err = (e as Error).message; this.d.log?.(`캘린더 읽기 실패: ${err}`) }
      if (gen !== this.gen) return
      this.reading = null
      const wide = () => JSON.stringify([...this.spans.values()].flatMap((c) => c.days.filter((d) => d.day === day)))
      const was = JSON.stringify([this.day, this.events, this.err, !!this.at]), wideWas = wide()
      // PL · 플래너는 여러 날을 따로 들고 있다 — 새로 읽은 하루는 거기에도 옮긴다(노트와 플래너가 다른 말을 하지 않게)
      if (events) { const now = events; this.events = now; for (const c of this.spans.values()) c.days = c.days.map((d) => (d.day === day ? { day, events: now } : d)) } else if (this.day !== day) this.events = []
      this.day = day; this.at = this.now(); this.err = err ? '일정을 못 읽었어요' : ''
      if (JSON.stringify([this.day, this.events, this.err, true]) !== was || wide() !== wideWas) this.d.changed()
    })()
    this.reading = p
    return p
  }

  /** TS · 여러 날의 일정 — `view` 와 같은 약속(들고 있던 것을 먼저 주고, 낡았으면 뒤에서 새로 읽는다) */
  span(from: string, n: number, now = this.now()): Pick<TodayData['cal'], 'state' | 'account' | 'error' | 'via' | 'cals' | 'login'> & { days: { day: string; events: CalEvent[] }[] } {
    const none = Array.from({ length: n }, (_, i) => ({ day: addDays(from, i), events: [] as CalEvent[] }))
    if (!this.st.on || !this.can) return { state: !this.st.on && (this.bin() || this.auth.can) ? 'off' : 'none', days: none, ...this.extra() }
    const c = this.spans.get(`${from}|${n}`)
    if (!c || now - c.at > GCAL_FRESH_MS) void this.refreshSpan(from, n)
    return { state: c?.err ? 'err' : c?.at ? 'ok' : 'wait', account: this.st.account, ...(c?.err ? { error: c.err } : {}), days: c?.days.length ? c.days.map((d) => ({ day: d.day, events: this.only(d.events) })) : none, ...this.extra() }
  }
  refreshSpan(from: string, n: number): Promise<void> {
    const key = `${from}|${n}`, c = this.spans.get(key) ?? { at: 0, err: '', days: [], reading: null }
    if (c.reading) return c.reading
    this.spans.delete(key); this.spans.set(key, c); for (const k of this.spans.keys()) { if (this.spans.size <= 8) break; this.spans.delete(k) }
    const gen = this.gen
    c.reading = (async () => {
      let raw: unknown[] | null = null
      try { raw = await this.around(from, addDays(from, n)) } catch (e) { this.d.log?.(`캘린더 읽기 실패: ${(e as Error).message}`) }
      if (gen !== this.gen) return
      const was = JSON.stringify([c.days, c.err, !!c.at])
      if (raw) { const all = raw; c.days = Array.from({ length: n }, (_, i) => { const day = addDays(from, i); return { day, events: this.pick(all, day) } }) }
      c.reading = null; c.at = this.now(); c.err = raw ? '' : '일정을 못 읽었어요'
      if (JSON.stringify([c.days, c.err, true]) !== was) this.d.changed()
    })()
    return c.reading
  }

  /** EV · 여러 날이 바뀐 뒤 — 보고 있는 하루와 기간을 새로 읽고 끝낸다. 들고 있던 것이 아직 새것이면 부르지 않는다 */
  async settle(day: string, span?: [string, number]): Promise<void> {
    const c = span && this.spans.get(span.join('|')); await Promise.all([...(this.at ? [] : [this.refresh(day)]), ...(span && !c?.at ? [this.refreshSpan(...span)] : [])])
  }

  // ── 일정 고치기 (GC) ──
  /** 고친 것을 들고 있던 하루 · 한 주에 바로 옮긴다. `raw` 가 없으면 뺀다 */
  private swap(id: string, raw: unknown | null): void {
    this.stale(); const put = (evs: CalEvent[], day: string) => { const e = raw ? toCalEvent(raw, day, this.lock) : null; return [...evs.filter((x) => x.id !== id), ...(e ? [e] : [])].sort((a, b) => a.from - b.from) }
    if (this.day) this.events = put(this.events, this.day)
    for (const c of this.spans.values()) c.days = c.days.map((d) => ({ day: d.day, events: put(d.events, d.day) }))
    this.d.changed()
  }
  /** 고치기 바로 앞에 다시 읽는다 — 사람이 본 것과 같고 고쳐도 되는 것만 돌려준다 */
  private async fresh(cal: string, id: string, was: Slot): Promise<string | undefined> {
    if (!this.direct) throw new GcalError('lock', '구글에 직접 이으면 여기서 고칠 수 있어요')
    await this.loadCals(); const c = this.cals.find((x) => x.id === cal); if (!c) throw new GcalError('gone', '그 캘린더를 찾지 못했어요')
    let raw: unknown; try { raw = await this.api.get(cal, id) } catch (e) { if (e instanceof GcalError && e.kind === 'gone') this.swap(id, null); throw e }
    const r = toRemote(raw); if (!r || r.gone) { this.swap(id, null); throw new GcalError('gone', '구글에서 지운 일정이에요') }
    const why = lockOf(raw, c.accessRole, this.st.account) || askFirst(raw); if (why) throw new GcalError('lock', `${why} — 구글 캘린더에서 고쳐 주세요`)
    if (!this.at0(raw, was)) { this.swap(id, raw); throw new GcalError('stale', '그사이 구글에서 바뀐 일정이에요 — 새로 읽었어요') }
    return (raw as { etag?: string }).etag
  }
  /** 구글의 일정이 이 모양 그대로인가 — 화면이 쓰는 셈(`toCalEvent`)으로 견준다 */
  private at0(raw: unknown, s: Slot): boolean { const e = toCalEvent(raw, s.day); return !!e && !e.allDay && e.from === s.at && e.to - e.from === s.min && tidy(e.title) === tidy(s.title) }
  /** 보낸다 — 그사이 바뀌었으면 새로 읽고 알린다. 답을 잃었으면 다시 읽어 `ok` 인지 본다(됐는데 안 됐다고 말하지 않게) */
  private async sent(cal: string, id: string, f: () => Promise<unknown>, ok: (now: unknown | null) => boolean): Promise<unknown> {
    try { return await f() } catch (e) {
      if (!(e instanceof GcalError) || (e.kind !== 'stale' && e.kind !== 'net')) throw e
      const now = await this.api.get(cal, id).catch((x) => (x instanceof GcalError && x.kind === 'gone' ? null : undefined))
      if (e.kind === 'net' && now !== undefined && ok(now)) return now
      if (now !== undefined) this.swap(id, now)
      throw e.kind === 'net' ? e : new GcalError('stale', '그사이 구글에서 바뀐 일정이에요 — 새로 읽었어요')
    }
  }
  async edit(cal: string, id: string, was: Slot, to: Slot): Promise<void> {
    const title = tidy(to.title); if (!title) throw new GcalError('lock', '일정 이름을 적어 주세요')
    if (!/^\d{4}-\d\d-\d\d$/.test(to.day) || !Number.isInteger(to.at) || !Number.isInteger(to.min) || to.at < 0 || to.min < (was.min < 5 && to.min === was.min ? 1 : 5) || to.at + to.min > 24 * 60) throw new GcalError('lock', '그 시각에는 둘 수 없어요')
    const etag = await this.fresh(cal, id, was)
    // 바꾼 칸만 보낸다 — 이름 없는 일정에 화면의 대신 쓰는 이름을 적거나, 안 고친 이름의 빈칸을 줄이지 않는다
    const body = { ...(title === tidy(was.title) ? {} : { title: title === NONAME ? '' : title }), ...(to.day === was.day && to.at === was.at && to.min === was.min ? {} : { from: rfc3339(to.day, to.at), to: rfc3339(to.day, to.at + to.min) }) }
    if (Object.keys(body).length) this.swap(id, await this.sent(cal, id, () => this.api.patch(cal, id, body, etag), (now) => !!now && this.at0(now, to)))
  }
  async drop(cal: string, id: string, was: Slot): Promise<void> {
    const etag = await this.fresh(cal, id, was); await this.sent(cal, id, () => this.api.del(cal, id, etag), (now) => !now || !!toRemote(now)?.gone)
    this.cut = [...this.cut, { cal, id }].slice(-50); this.swap(id, null)
  }
  async revive(cal: string, id: string): Promise<void> {
    if (!this.cut.some((x) => x.cal === cal && x.id === id)) throw new GcalError('gone', '되살릴 일정이 없어요')
    this.swap(id, await this.sent(cal, id, () => this.api.revive(cal, id), (now) => !!now && !toRemote(now)?.gone)); this.cut = this.cut.filter((x) => x.id !== id)
  }

  // ── 시간 칸 (부르는 차례는 calSync) ──
  private body(id: string, s: Slot): Body { return { title: s.title, from: rfc3339(s.day, s.at), to: rfc3339(s.day, s.at + s.min), props: { folderbot: '1', fbid: id } } }
  async create(id: string, s: Slot): Promise<Remote> {
    const r = toRemote(await this.src().add(calId(), this.body(id, s)))
    if (!r) throw new GcalError('net', '만든 시간 칸의 id 가 없어요')
    return r
  }
  async update(id: string, gid: string, s: Slot): Promise<Remote> {
    const r = toRemote(await this.src().patch(calId(), gid, this.body(id, s)))
    if (r?.gone) throw new GcalError('gone', '구글에서 지운 칸이에요')
    if (!r) throw new GcalError('net', '고친 시간 칸을 못 읽었어요')
    return r
  }
  async remove(gid: string): Promise<void> {
    await this.src().del(calId(), gid)
    for (const c of this.spans.values()) for (const d of c.days) d.events = d.events.filter((e) => e.id !== gid)
    this.events = this.events.filter((e) => e.id !== gid)   // 들고 있던 하루치에 남아 «다른 일정» 으로 다시 그려지지 않게
  }
  /** 할 일 번호로 찾는다 — 만들었는데 답을 못 받았을 때 */
  async find(id: string): Promise<Remote | null> {
    const r = await this.src().list(calId(), { from: rfc3339('2020-01-01', 0), to: rfc3339('2100-01-01', 0), prop: `fbid=${id}` })
    return r.map(toRemote).find((e) => e && e.id === id && !e.gone) ?? null
  }
  /** `from` 부터 `to` 앞까지 우리가 만든 칸 */
  async mine(from: string, to: string): Promise<Remote[]> {
    return (await this.src().list(calId(), { from: rfc3339(from, 0), to: rfc3339(to, 0), prop: 'folderbot=1', all: true })).map(toRemote).filter((e): e is Remote => !!e)
  }
  /** 한 건 — 지운 것은 `gone`, 아예 없는 번호는 null */
  async check(gid: string): Promise<Remote | null> {
    try { return toRemote(await this.src().get(calId(), gid)) } catch (e) { if (e instanceof GcalError && e.kind === 'gone') return null; throw e }
  }
}
