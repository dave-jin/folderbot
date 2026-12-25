import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Remote, Slot } from '../core/calSync'
import { addDays, type CalEvent, type CalState } from '../core/day'
import { ymd } from '../core/due'
import { atomicWrite } from './paths'

/**
 * 구글 캘린더 (DY · 2026-12-21) — 일정을 읽고, 시각을 정한 할 일을 시간 칸으로 적는다.
 *
 * 🔴 앱은 구글 열쇠를 갖지 않는다. 메인에 이미 로그인된 `gog` CLI 를 부르기만 한다(열쇠는 gog 의 키체인에 있다).
 *    앱이 직접 로그인하는 길은 앱 서명 · 업데이트 출처 숙제를 푼 뒤의 일이다(기획 `2026-12-16_기획초안` §7).
 * - 처음에는 꺼져 있다. 사람이 «오늘» 에서 [연결] 을 누르면 켠다 — 상태는 앱 데이터 `<dataDir>/gcal.json`(볼트가 아니다).
 * - 읽기는 하루치를 5분 동안 들고 있는다(한 번에 1.6초 · 12/21 실측). 화면을 막지 않으려고 들고 있던 것을 먼저 주고 뒤에서 새로 읽는다.
 * - 쓰기의 차례 · 장부 · 다시 하기는 `calSync` 가 맡는다. 여기는 한 번 부르고 답이나 까닭(`GcalError`)을 돌려준다.
 * - 초대 메일은 보내지 않는다(`--send-updates none`). 만드는 칸은 늘 기본 캘린더(primary)다 — 시험할 때만 `FOLDERBOT_GCAL_ID` 로 바꾼다.
 * - 우리가 만든 칸에는 숨은 표시 `folderbot=1` 과 할 일 번호 `fbid=…` 를 단다. 표시가 없는 일정은 고치지도 지우지도 않는다.
 */
export const GCAL_FRESH_MS = 5 * 60_000
interface Saved { on: boolean; account?: string }
type Run = (args: string[]) => Promise<unknown>

/** auth 로그인이 풀림 · gone 그 일정이 없음 · net 그 밖(끊김 · 시간 넘김 · 잠깐 거절) */
export class GcalError extends Error { constructor(public kind: 'auth' | 'gone' | 'net', msg: string) { super(msg) } }
export const errKind = (m: string): GcalError['kind'] => /invalid_grant|no auth for|gog auth|\b401\b|unauthenticated|unauthorized|expired or revoked|keychain|keyring/i.test(m) ? 'auth' : /\b(404|410)\b|not found|has been deleted/i.test(m) ? 'gone' : 'net'
const calId = (): string => process.env.FOLDERBOT_GCAL_ID || 'primary'

/** gog 의 일정 한 건 → 맞추기가 견줄 모양. 참석자 · 반복 · 종일 · 열 시간 넘는 것 · 우리 표시가 없는 것은 `locked` */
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

/** gog 의 일정 한 건 → 화면이 쓸 모양. 취소됐거나 내가 거절한 것은 뺀다. 자정을 넘는 일정은 그날 안으로 자른다 */
export function toCalEvent(raw: unknown, day: string): CalEvent | null {
  const e = raw as { id?: string; summary?: string; status?: string; transparency?: string; eventType?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; attendees?: { self?: boolean; responseStatus?: string }[] }
  if (!e?.id || e.status === 'cancelled' || e.eventType === 'workingLocation') return null
  if (e.attendees?.find((a) => a.self)?.responseStatus === 'declined') return null
  const title = (e.summary ?? '').trim() || '제목 없는 일정'
  const free = e.transparency === 'transparent' ? { free: true } : {}
  if (e.start?.date) return e.start.date <= day && day < (e.end?.date ?? '9999') ? { id: e.id, title, from: 0, to: 0, allDay: true, ...free } : null
  const a = Date.parse(e.start?.dateTime ?? ''), b = Date.parse(e.end?.dateTime ?? '')
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  const [y, m, d] = day.split('-').map(Number); const d0 = new Date(y, m - 1, d).getTime(), d1 = new Date(y, m - 1, d + 1).getTime()
  if (b < d0 || a >= d1 || (b === d0 && a < d0)) return null
  const mm = (t: number) => Math.round((t - d0) / 60_000)
  return { id: e.id, title, from: Math.max(0, mm(a)), to: Math.min(24 * 60, Math.max(mm(b), mm(a))), ...free }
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
  /** TS · 한 주 보기가 읽은 기간들 — `시작일|날수` 마다 하나. 오래 안 본 것부터 버린다 */
  private spans = new Map<string, { at: number; err: string; days: { day: string; events: CalEvent[] }[]; reading: Promise<void> | null }>()

  constructor(private d: { dataDir: string; changed: () => void; log?: (m: string) => void; bin?: () => string | null; run?: Run }) {
    this.file = join(d.dataDir, 'gcal.json')
    try { const r = JSON.parse(readFileSync(this.file, 'utf8')) as Saved; if (r?.on === true && typeof r.account === 'string') this.st = { on: true, account: r.account } } catch { /* 처음 */ }
  }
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
  disconnect(): void { this.save({ on: false }); this.reset() }
  private reset(): void { this.gen++; this.day = ''; this.events = []; this.at = 0; this.err = ''; this.reading = null; this.spans.clear() }
  private save(s: Saved): void { this.st = s; atomicWrite(this.file, JSON.stringify(s)) }

  /** 들고 있는 것을 바로 준다. 낡았으면 뒤에서 새로 읽고 `changed` 를 부른다 */
  view(day: string, now = Date.now()): { state: CalState; account?: string; error?: string; events: CalEvent[] } {
    if (!this.st.on) return { state: this.bin() ? 'off' : 'none', events: [] }
    if (!this.bin()) return { state: 'none', events: [] }
    const same = this.day === day
    if (!same || now - this.at > GCAL_FRESH_MS) void this.refresh(day)
    return { state: this.err ? 'err' : same && this.at ? 'ok' : 'wait', account: this.st.account, ...(this.err ? { error: this.err } : {}), events: same ? this.events : [] }
  }

  refresh(day: string): Promise<void> {
    if (this.reading) return this.reading
    const gen = this.gen
    const p = (async () => {
      const next = (() => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d + 1) })()
      const to = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
      let events: CalEvent[] | null = null; let err = ''
      try {
        const r = await this.exec(['calendar', 'events', '--all', `--from=${rfc3339(day, 0)}`, `--to=${rfc3339(to, 0)}`, '--all-pages', '--max=250', `--account=${this.st.account}`]) as { events?: unknown[] }
        const seen = new Set<string>()
        // 같은 일정이 두 캘린더에 있으면 한 번만
        events = (r.events ?? []).map((e) => toCalEvent(e, day)).filter((e): e is CalEvent => !!e && !seen.has(e.id) && !!seen.add(e.id)).sort((a, b) => a.from - b.from)
      } catch (e) { err = (e as Error).message; this.d.log?.(`캘린더 읽기 실패: ${err}`) }
      if (gen !== this.gen) return
      this.reading = null
      const was = JSON.stringify([this.day, this.events, this.err, !!this.at])
      if (events) this.events = events; else if (this.day !== day) this.events = []
      this.day = day; this.at = Date.now(); this.err = err ? '일정을 못 읽었어요' : ''
      if (JSON.stringify([this.day, this.events, this.err, true]) !== was) this.d.changed()
    })()
    this.reading = p
    return p
  }

  /** TS · 여러 날의 일정 — `view` 와 같은 약속(들고 있던 것을 먼저 주고, 낡았으면 뒤에서 새로 읽는다) */
  span(from: string, n: number, now = Date.now()): { state: CalState; account?: string; error?: string; days: { day: string; events: CalEvent[] }[] } {
    const none = Array.from({ length: n }, (_, i) => ({ day: addDays(from, i), events: [] as CalEvent[] }))
    if (!this.st.on || !this.bin()) return { state: this.bin() ? 'off' : 'none', days: none }
    const c = this.spans.get(`${from}|${n}`)
    if (!c || now - c.at > GCAL_FRESH_MS) void this.refreshSpan(from, n)
    return { state: c?.err ? 'err' : c?.at ? 'ok' : 'wait', account: this.st.account, ...(c?.err ? { error: c.err } : {}), days: c?.days.length ? c.days : none }
  }
  refreshSpan(from: string, n: number): Promise<void> {
    const key = `${from}|${n}`, c = this.spans.get(key) ?? { at: 0, err: '', days: [], reading: null }
    if (c.reading) return c.reading
    this.spans.delete(key); this.spans.set(key, c); for (const k of this.spans.keys()) { if (this.spans.size <= 8) break; this.spans.delete(k) }
    const gen = this.gen
    c.reading = (async () => {
      let raw: unknown[] | null = null
      try { raw = (await this.exec(['calendar', 'events', '--all', `--from=${rfc3339(from, 0)}`, `--to=${rfc3339(addDays(from, n), 0)}`, '--all-pages', '--max=250', `--account=${this.st.account}`]) as { events?: unknown[] }).events ?? [] } catch (e) { this.d.log?.(`캘린더 읽기 실패: ${(e as Error).message}`) }
      if (gen !== this.gen) return
      const was = JSON.stringify([c.days, c.err, !!c.at])
      if (raw) c.days = Array.from({ length: n }, (_, i) => { const day = addDays(from, i), seen = new Set<string>(); return { day, events: raw.map((e) => toCalEvent(e, day)).filter((e): e is CalEvent => !!e && !seen.has(e.id) && !!seen.add(e.id)).sort((a, b) => a.from - b.from) } })
      c.reading = null; c.at = Date.now(); c.err = raw ? '' : '일정을 못 읽었어요'
      if (JSON.stringify([c.days, c.err, true]) !== was) this.d.changed()
    })()
    return c.reading
  }

  // ── 시간 칸 (부르는 차례는 calSync) ──
  private one(r: unknown): Remote | null { const x = r as { event?: unknown }; return toRemote(x?.event ?? r) }
  private body(id: string, s: Slot): string[] { return [`--summary=${s.title}`, `--from=${rfc3339(s.day, s.at)}`, `--to=${rfc3339(s.day, s.at + s.min)}`, '--send-updates=none', '--private-prop=folderbot=1', `--private-prop=fbid=${id}`, `--account=${this.st.account}`] }
  async create(id: string, s: Slot): Promise<Remote> {
    const r = this.one(await this.exec(['calendar', 'create', calId(), ...this.body(id, s)]))
    if (!r) throw new GcalError('net', '만든 시간 칸의 id 가 없어요')
    return r
  }
  async update(id: string, gid: string, s: Slot): Promise<Remote> {
    const r = this.one(await this.exec(['calendar', 'update', calId(), gid, ...this.body(id, s)]))
    if (r?.gone) throw new GcalError('gone', '구글에서 지운 칸이에요')
    if (!r) throw new GcalError('net', '고친 시간 칸을 못 읽었어요')
    return r
  }
  async remove(gid: string): Promise<void> {
    await this.exec(['calendar', 'delete', calId(), gid, '--force', '--send-updates=none', `--account=${this.st.account}`])
    for (const c of this.spans.values()) for (const d of c.days) d.events = d.events.filter((e) => e.id !== gid)
    this.events = this.events.filter((e) => e.id !== gid)   // 들고 있던 하루치에 남아 «다른 일정» 으로 다시 그려지지 않게
  }
  /** 할 일 번호로 찾는다 — 만들었는데 답을 못 받았을 때 */
  async find(id: string): Promise<Remote | null> {
    const r = await this.exec(['calendar', 'events', calId(), `--private-prop-filter=fbid=${id}`, `--from=${rfc3339('2020-01-01', 0)}`, `--to=${rfc3339('2100-01-01', 0)}`, '--max=10', `--account=${this.st.account}`]) as { events?: unknown[] }
    return (r.events ?? []).map(toRemote).find((e) => e && e.id === id && !e.gone) ?? null
  }
  /** `from` 부터 `to` 앞까지 우리가 만든 칸 */
  async mine(from: string, to: string): Promise<Remote[]> {
    const r = await this.exec(['calendar', 'events', calId(), '--private-prop-filter=folderbot=1', `--from=${rfc3339(from, 0)}`, `--to=${rfc3339(to, 0)}`, '--all-pages', '--max=250', `--account=${this.st.account}`]) as { events?: unknown[] }
    return (r.events ?? []).map(toRemote).filter((e): e is Remote => !!e)
  }
  /** 한 건 — 지운 것은 `gone`, 아예 없는 번호는 null */
  async check(gid: string): Promise<Remote | null> {
    try { return this.one(await this.exec(['calendar', 'event', calId(), gid, `--account=${this.st.account}`])) } catch (e) { if (e instanceof GcalError && e.kind === 'gone') return null; throw e }
  }
}
