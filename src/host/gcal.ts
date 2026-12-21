import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { CalEvent, CalState } from '../core/day'
import { atomicWrite } from './paths'

/**
 * 구글 캘린더 (DY · 2026-12-21) — 일정을 읽고, 시각을 정한 할 일을 시간 칸으로 적는다.
 *
 * 🔴 앱은 구글 열쇠를 갖지 않는다. 메인에 이미 로그인된 `gog` CLI 를 부르기만 한다(열쇠는 gog 의 키체인에 있다).
 *    앱이 직접 로그인하는 길은 앱 서명 · 업데이트 출처 숙제를 푼 뒤의 일이다(기획 `2026-12-16_기획초안` §7).
 * - 처음에는 꺼져 있다. 사람이 «오늘» 에서 [연결] 을 누르면 켠다 — 상태는 앱 데이터 `<dataDir>/gcal.json`(볼트가 아니다).
 * - 읽기는 하루치를 5분 동안 들고 있는다(한 번에 1.6초 · 12/21 실측). 화면을 막지 않으려고 들고 있던 것을 먼저 주고 뒤에서 새로 읽는다.
 * - 쓰기는 한 줄로 세운다 — 같은 할 일을 연달아 옮겨도 차례가 뒤집히지 않는다.
 * - 초대 메일은 보내지 않는다(`--send-updates none`). 만드는 칸은 늘 기본 캘린더(primary)다.
 */
export const GCAL_FRESH_MS = 5 * 60_000
interface Saved { on: boolean; account?: string }
type Run = (args: string[]) => Promise<unknown>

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
  private chain: Promise<void> = Promise.resolve()
  /** 끄거나 계정을 바꾸면 하나 오른다 — 그 전에 시작한 읽기가 늦게 와서 옛 일정을 되살리지 않게 */
  private gen = 0

  constructor(private d: { dataDir: string; changed: () => void; log?: (m: string) => void; bin?: () => string | null; run?: Run }) {
    this.file = join(d.dataDir, 'gcal.json')
    try { const r = JSON.parse(readFileSync(this.file, 'utf8')) as Saved; if (r?.on === true && typeof r.account === 'string') this.st = { on: true, account: r.account } } catch { /* 처음 */ }
  }
  private bin(): string | null { return this.d.bin ? this.d.bin() : gogBin() }
  get on(): boolean { return this.st.on }

  private exec: Run = (args) => {
    if (this.d.run) return this.d.run(args)
    const bin = this.bin(); if (!bin) return Promise.reject(new Error('gog 가 없어요'))
    return new Promise((res, rej) => execFile(bin, [...args, '--json', '--no-input'], { timeout: 25_000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ''}` } }, (e, out, se) => {
      if (e) { rej(new Error((String(se).trim().split('\n').pop() || e.message).slice(0, 200))); return }
      try { res(out.trim() ? JSON.parse(out) : {}) } catch { rej(new Error('캘린더 답을 못 읽었어요')) }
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
  private reset(): void { this.gen++; this.day = ''; this.events = []; this.at = 0; this.err = ''; this.reading = null }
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

  /** 쓰기 줄 세우기 — 실패는 화면에 «못 적었어요» 로 남기고 다음 것은 계속한다 */
  enqueue(job: () => Promise<void>): Promise<void> {
    this.chain = this.chain.then(job).then(() => {
      if (this.err === WRITE_ERR) { this.err = '' }
    }, (e) => { this.err = WRITE_ERR; this.d.log?.(`캘린더 쓰기 실패: ${(e as Error).message}`) }).then(() => this.d.changed())
    return this.chain
  }
  async create(title: string, day: string, from: number, min: number): Promise<string> {
    const r = await this.exec(['calendar', 'create', 'primary', `--summary=${title}`, `--from=${rfc3339(day, from)}`, `--to=${rfc3339(day, from + min)}`, '--send-updates=none', '--private-prop=folderbot=1', `--account=${this.st.account}`]) as { event?: { id?: string }; id?: string }
    const id = r.event?.id ?? r.id
    if (!id) throw new Error('만든 시간 칸의 id 가 없어요')
    return id
  }
  async update(id: string, title: string, day: string, from: number, min: number): Promise<void> {
    await this.exec(['calendar', 'update', 'primary', id, `--summary=${title}`, `--from=${rfc3339(day, from)}`, `--to=${rfc3339(day, from + min)}`, '--send-updates=none', `--account=${this.st.account}`])
  }
  async remove(id: string): Promise<void> {
    try { await this.exec(['calendar', 'delete', 'primary', id, '--force', '--send-updates=none', `--account=${this.st.account}`]) }
    // 사람이 구글에서 먼저 지웠으면 할 일이 끝난 것이다
    catch (e) { if (!/404|410|not found|deleted/i.test((e as Error).message)) throw e }
  }
}
const WRITE_ERR = '캘린더에 못 적었어요'
