import { existsSync, readFileSync } from 'node:fs'
import { KEEP_MS, allDayOn, dayTodos, due, sameTask, toAlarmEvent, toAlarmTask, wants, type AlarmEvent, type AlarmHabit, type AlarmRef, type AlarmTask, type NotifyPrefs, type Ring, type Snooze } from '../core/alarms'
import { addDays } from '../core/day'
import { ymd } from '../core/due'
import type { TodoItem } from '../core/types'
import type { DayService, Place } from './day'
import type { Gcal } from './gcal'
import { atomicWrite } from './paths'

/**
 * 일정 · 할 일 알림을 제때 울린다 (AL · 2026-12-27). 무엇을 울리고 뭐라고 적는지는 `core/alarms` 가 정한다. 여기는 자료를 모으고, 울린 것을 적어 두고, 다음 때를 기다린다.
 *
 * - 루틴과 같은 주인 맥 하나만 울린다. 두 맥이 같은 일정을 두 번 알리지 않게.
 * - 구글은 사흘치를 5분마다, 한 달치(하루 넘게 앞서 울리는 것)를 한 시간마다 읽는다. **울리기 직전에 들고 있는 것이 10초보다 낡았으면 한 번 더 읽는다** — 방금 취소하거나 옮긴 회의가 울리지 않게. 못 읽으면 들고 있던 것으로 울린다.
 * - 일정은 «직전에 읽은 때» 뒤에 울렸어야 할 것까지 본다. 그사이 밖에서 넣은 일정의 알림 시각이 이미 지났어도 놓치지 않는다. 처음 켠 때보다 앞의 것은 울리지 않는다.
 * - 울린 이름표와 «다시» 는 앱 데이터 `alarms.json` 에 남는다. 껐다 켜도 두 번 울리지 않고, 꺼져 있던 사이의 것은 10분 안이면 울리고 지났으면 목록에만 선다(하루까지).
 */
const NEAR_MS = 5 * 60_000, FAR_MS = 60 * 60_000, FRESH_MS = 10_000, STEP_MS = 60_000, SAVE_MS = 5 * 60_000, BACK_MS = 24 * 60 * 60_000
interface Span { events: AlarmEvent[]; /** 마지막으로 읽은 때 · 그 앞에 읽은 때 */ at: number; prev: number; tried: number; rev: number; bad?: boolean }
interface Saved { checked: number; near: number; far: number; fired: Record<string, number>; snoozes: Snooze[] }
export interface AlarmDeps {
  file: string
  gcal: Pick<Gcal, 'on' | 'rev' | 'forAlarms'>
  day: Pick<DayService, 'all' | 'calIds'>
  /** HB · 오늘 아직 안 한 습관 */
  habits?: () => AlarmHabit[]
  prefs: () => NotifyPrefs
  ring: (r: Ring) => void
  /** 이 맥이 울리는 맥인가 */
  owner: () => boolean
  now?: () => number
  log?: (m: string) => void
}

export class Alarms {
  private near: Span; private far: Span
  private fired: Record<string, number>; private snoozes: Snooze[]
  private checked: number; private savedAt = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private busy: Promise<void> | null = null; private again = false; private closed = false

  constructor(private d: AlarmDeps) {
    let s: Partial<Saved> = {}; const now = this.now()
    try { if (existsSync(d.file)) s = JSON.parse(readFileSync(d.file, 'utf8')) as Partial<Saved> ?? {} } catch { /* 못 읽으면 지금부터 센다 */ }
    const back = (t: unknown): number => (typeof t === 'number' && t <= now ? Math.max(t, now - BACK_MS) : now), span = (t: unknown): Span => ({ events: [], at: back(t), prev: back(t), tried: 0, rev: -1 })
    this.checked = back(s.checked); this.near = span(s.near); this.far = span(s.far)
    this.fired = s.fired && typeof s.fired === 'object' ? s.fired : {}; this.snoozes = Array.isArray(s.snoozes) ? s.snoozes.filter((z) => z?.key && typeof z.at === 'number' && z.ref) : []
  }
  private now(): number { return this.d.now?.() ?? Date.now() }
  private save(): void {
    const now = this.now(); for (const [k, t] of Object.entries(this.fired)) if (now - t > KEEP_MS) delete this.fired[k]
    this.savedAt = now; atomicWrite(this.d.file, JSON.stringify({ checked: this.checked, near: this.near.at, far: this.far.at, fired: this.fired, snoozes: this.snoozes } satisfies Saved))
  }

  /** 무엇이 바뀌었을 때 · 깨어났을 때 · 다음 때가 됐을 때 — 여러 번 불러도 한 번에 하나씩 돈다 */
  kick(): Promise<void> {
    if (this.closed) return Promise.resolve()
    if (this.busy) { this.again = true; return this.busy }
    this.busy = (async () => {
      do { this.again = false; try { await this.pass() } catch (e) { this.d.log?.(`알림 확인 실패: ${(e as Error).message}`) } } while (this.again && !this.closed)
      this.busy = null
    })()
    return this.busy
  }
  close(): void { this.closed = true; if (this.timer) clearTimeout(this.timer) }
  private wait(next: number | null): void {
    if (this.timer) clearTimeout(this.timer); if (this.closed) return
    const now = this.now(); this.timer = setTimeout(() => void this.kick(), Math.max(250, Math.min(STEP_MS, (next ?? now + STEP_MS) - now))); this.timer.unref?.()
  }

  private async read(s: Span, from: string, to: string, every: number): Promise<boolean> {
    const now = this.now(), rev = this.d.gcal.rev
    if (rev === s.rev && now - s.tried < every) return true
    s.tried = now
    try {
      const r = await this.d.gcal.forAlarms(from, to), bad = new Set(r.bad), seen = new Set<string>()
      if (rev !== this.d.gcal.rev) { s.rev = -1; this.again = true; return false }   // 읽는 사이 여기서 고쳤다 — 옛 것으로 덮지 않는다
      const got = r.events.map((e) => toAlarmEvent(e, r.basic)).filter((e): e is AlarmEvent => !!e && !seen.has(e.id) && !!seen.add(e.id))
      s.events = [...got, ...s.events.filter((e) => e.cal && bad.has(e.cal) && !seen.has(e.id))]; s.prev = s.at; s.at = now; s.rev = rev; s.bad = false; return true
    } catch (e) { if (!s.bad) this.d.log?.(`알림이 쓸 일정을 못 읽었어요: ${(e as Error).message}`); s.bad = true; s.rev = rev; return false }   // 들고 있던 것으로 울리고, 다음 때에 다시 읽는다
  }
  /** 끄거나 끊은 동안의 것은 나중에 울리지 않는다 */
  private skip(now: number): void { for (const s of [this.near, this.far]) Object.assign(s, { events: [], at: now, prev: now, tried: 0, rev: -1 }) }

  private scene(now: number, prefs: NotifyPrefs) {
    const today = ymd(new Date(now)), rows: { t: TodoItem; p: Place }[] = [...this.d.day.all()], ids = this.d.gcal.on ? this.d.day.calIds(rows) : new Set<string>()
    const near = this.near.events.filter((e) => !ids.has(e.id)), have = new Set(near.map((e) => e.id)), edge = new Date(`${addDays(today, 3)}T00:00:00`).getTime()
    // 먼 것은 한 시간에 한 번 읽으므로, 사흘 안의 일정은 자주 읽는 쪽만 믿는다 — 지운 일정이 먼 쪽에 남아 울리지 않게
    const far = this.far.events.filter((e) => !ids.has(e.id) && !have.has(e.id) && e.start >= edge), events = [...near, ...far], isFar = new Set(far.map((e) => e.id))
    return {
      now, prefs, events, isFar, tasks: rows.map(({ t, p }) => toAlarmTask(t, p)).filter((t): t is AlarmTask => !!t), habits: wants(prefs, 'habit') ? this.d.habits?.() ?? [] : [],
      day: { todos: dayTodos(rows, today), events: wants(prefs, 'event') || wants(prefs, 'day') ? near.filter((e) => allDayOn(e, today)).map((e) => e.title) : [] },
      since: { event: (e: AlarmEvent) => (isFar.has(e.id) ? this.far.prev : this.near.prev), other: this.checked }, fired: (k: string) => k in this.fired, snoozes: this.snoozes
    }
  }
  private async pass(): Promise<void> {
    const start = this.now(), prefs = this.d.prefs()
    if (!this.d.owner()) { this.checked = start; this.skip(start); this.snoozes = []; this.wait(null); return }
    const cal = this.d.gcal.on && (wants(prefs, 'event') || wants(prefs, 'day')), today = ymd(new Date(start)), load = (near: number, far: number) => Promise.all([this.read(this.near, today, addDays(today, 3), near), wants(prefs, 'event') ? this.read(this.far, addDays(today, 2), addDays(today, 30), far) : null])
    if (cal) await load(NEAR_MS, FAR_MS); else this.skip(start)
    let now = this.now(), scene = this.scene(now, prefs), r = due(scene)
    // 울리기 직전 — 들고 있는 것이 낡았으면 다시 읽고 다시 센다
    const evs = r.rings.filter((x) => x.kind !== 'task' && x.kind !== 'habit' && !(x.ref.k === 'day' && !scene.day.events.length)), far = evs.some((x) => x.ref.k === 'event' && scene.isFar.has(x.ref.id))
    if (cal && evs.length && (now - this.near.at > FRESH_MS || (far && now - this.far.at > FRESH_MS))) { await load(FRESH_MS, far ? FRESH_MS : FAR_MS); now = this.now(); scene = this.scene(now, prefs); r = due(scene) }
    if (this.closed) return
    for (const x of r.rings) { for (const k of [x.key, ...x.also]) this.fired[k] = now }
    if (r.dropped.length) this.snoozes = this.snoozes.filter((z) => !r.dropped.includes(z.key))
    this.checked = now
    // 울리기 전에 적는다 — 울리다 꺼지면 다시 켰을 때 두 번 울리는 것보다 낫다
    if (r.rings.length || r.dropped.length || now - this.savedAt > SAVE_MS) this.save()
    for (const x of r.rings) this.d.ring(x)
    this.wait(r.next)
  }

  /** «10분 뒤 다시» · «한 시간 뒤 다시» */
  later(ref: AlarmRef, title: string, min: number): number {
    const at = this.now() + min * 60_000; this.snoozes = [...this.snoozes.filter((z) => JSON.stringify(z.ref) !== JSON.stringify(ref)), { key: `z:${at.toString(36)}:${Math.random().toString(36).slice(2, 6)}`, at, ref, title }].slice(-50)
    this.save(); void this.kick(); return at
  }
  /** 알림이 가리키는 할 일의 지금 줄 — 없어졌거나 끝냈거나 옮겼으면 null */
  find(ref: Extract<AlarmRef, { k: 'task' }>): { p: Place; t: TodoItem } | null {
    for (const { t, p } of this.d.day.all()) { const a = toAlarmTask(t, p); if (a && sameTask(a, ref)) return { p, t } }
    return null
  }
}
