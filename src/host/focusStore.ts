import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { advance, chooseFocus, cleanFocus, cleanLast, endFocus, focusFileName, lastMemo, pauseFocus, resumeFocus, skipRest, spentOf, startFocus, type FocusChoice, type FocusLast, type FocusStart, type FocusTimer, type FocusWhy, type Step } from '../core/focus'
import { CFG_DEFAULT, type FocusCfg } from '../core/focusCfg'
import { atomicWrite, ensureDir } from './paths'

/**
 * 포커스 모드 장부 (FT 2026-12-18 → FM 2026-12-27) — 호스트 하나가 타이머 하나를 든다. 상태 전이는 `core/focus` 가 한다.
 * - 상태는 **앱 데이터** `<dataDir>/focus.json` — 호스트가 다시 켜져도 이어 간다(꺼진 사이 끝날 시각이 지났으면 켜질 때 넘긴다).
 * - 기록은 **그 폴더** `.folderbot/focus/<맥 이름>.jsonl` 에 덧붙이기만 한다 — 맥마다 파일을 나눠 Dropbox 충돌 사본을 막는다.
 *   🔴 집중 한 줄은 **끝나는 순간** 쓴다. 고른 것 · «어디까지» · 들른 이유는 나중에 `ref`(그 집중의 `from`)를 단 줄로 덧붙인다.
 * - 끝날 시각에 `setTimeout` 하나만 건다(`unref` — 이것 때문에 프로세스가 안 꺼지는 일은 없다).
 */
export interface FocusDeps {
  dataDir: string
  host: () => string
  botAbs: (botId: string) => string | null
  cfg?: () => FocusCfg
  /** 끝난 집중을 습관에 더한다 — 더한 습관 이름을 돌려준다 */
  ended?: (x: FocusLast) => string[]
  /** 상태가 바뀔 때마다 — 화면 프레임 · 알림 */
  onChange: (t: FocusTimer | null, why: FocusWhy, last: FocusLast | null) => void
  log?: (m: string) => void
}
/** 이만큼 쉬었으면 긴 휴식 횟수를 처음부터 센다 */
const RUN_GAP = 3 * 60 * 60_000
/** 안 고른 끝 카드는 여기까지만 들고 있는다 — «끝나면 묻기» 로 기다리는 중이면 고를 때까지 */
const LAST_KEEP = 6 * 60 * 60_000

export class FocusStore {
  private t: FocusTimer | null = null
  private last: FocusLast | null = null
  private run = { n: 0, at: 0 }
  private timer: NodeJS.Timeout | null = null
  private file: string
  /** 소리를 낼 화면 — 껐다 켜면 잊는다(마지막으로 만진 화면이 다시 잡는다) */
  ear = ''

  constructor(private d: FocusDeps, now = Date.now()) {
    this.file = join(d.dataDir, 'focus.json')
    try {
      const r = existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, unknown> | null : null
      if (r && 'phase' in r) {   // 1판의 파일은 타이머 하나였다. 고르기를 기다리던 것은 아직 기록 전이다
        this.t = cleanFocus(r)
        if (this.t?.phase === 'pick') { const t = this.t; this.last = { from: t.startedAt, to: t.startedAt + t.spentMin * 60_000, min: t.spentMin, title: t.title, line: t.line, botId: t.botId, len: t.len }; this.record(this.last) }
        this.save()   // 새 모양으로 바로 적는다 — 안 그러면 켤 때마다 같은 집중을 또 기록한다
      } else if (r) { this.t = cleanFocus(r.t); this.last = cleanLast(r.last); const n = r.run as typeof this.run | undefined; if (n && typeof n.n === 'number' && typeof n.at === 'number') this.run = { n: n.n, at: n.at }; if (this.t?.phase === 'pick' && !this.last) this.t = null }
    } catch { this.t = null }
    if (this.t) this.tick(now, false)
  }

  private cfg(): FocusCfg { return this.d.cfg?.() ?? CFG_DEFAULT }
  get(): FocusTimer | null { return this.t }
  lastOne(now = Date.now()): FocusLast | null { return this.last && (this.t?.phase === 'pick' || now - this.last.to < LAST_KEEP) ? this.last : null }

  start(x: Omit<FocusStart, 'len'> & { len?: number }, now = Date.now()): FocusTimer {
    const memo = this.memo(x.botId, x.title)?.memo; this.last = null
    this.set(startFocus(now, { ...x, len: x.len ?? this.cfg().len, ...(memo ? { memo } : {}) }), 'start', now); return this.t!
  }
  pause(now = Date.now()): FocusTimer | null { if (this.t && pauseFocus(this.t, now) !== this.t) this.set(pauseFocus(this.t, now), 'pause', now); return this.t }
  resume(now = Date.now()): FocusTimer | null { if (this.t?.pausedAt) this.set(resumeFocus(this.t, now), 'resume', now); return this.t }
  /** [마치기] */
  stop(now = Date.now()): FocusTimer | null { const r = this.t && endFocus(this.t, now, this.cfg(), this.count(now)); if (r) this.step(r, now); return this.t }
  skipRest(now = Date.now()): FocusTimer | null { const r = this.t && skipRest(this.t, now, this.cfg()); if (r) this.step(r, now); return this.t }

  /** 고르기 — 할 일의 완료 표시는 부른 쪽(게이트웨이)이 한다. 고를 것이 없으면 null */
  pick(choice: FocusChoice, memo = '', now = Date.now()): { t: FocusTimer | null; last: FocusLast } | null {
    const last = this.lastOne(now); if (!last || this.t?.phase === 'focus') return null
    this.append(last.botId, { ref: last.from, pick: choice, ...(memo.trim() ? { memo: memo.trim().slice(0, 500) } : {}), at: new Date(now).toISOString() })
    const next = chooseFocus(this.t, last, choice, now, this.cfg(), this.count(now)); this.last = null; this.set(next, 'pick', now)
    return { t: this.t, last }
  }
  /** «5분 더» — 같은 일을 짧게 한 번 더. 앞 집중은 이미 기록돼 있다 */
  more(min: number, now = Date.now()): FocusTimer | null {
    const l = this.lastOne(now); if (!l || this.t?.phase === 'focus') return null
    return this.start({ botId: l.botId, line: l.line, title: l.title, len: min, extra: true, ...(l.rel ? { rel: l.rel } : {}), ...(l.habit ? { habit: l.habit } : {}) }, now)
  }
  /** «하던 일 바꾸기» — 여기까지 기록하고 쉬지 않고 끝낸다 */
  switchOff(why = '', now = Date.now()): FocusLast | null {
    const t = this.t; if (t?.phase !== 'focus') return null
    const last = endFocus(t, now, this.cfg(), 0)!.ended!; last.habits = this.record(last)
    this.append(t.botId, { ref: last.from, pick: 'switch', ...(why.trim() ? { why: why.trim().slice(0, 200) } : {}), at: new Date(now).toISOString() })
    this.last = null; this.set(null, 'switch', now); return last
  }
  /** 다른 폴더에 들렀다 — 이유를 적었을 때만 남긴다(단단히) */
  visit(to: string, why: string, now = Date.now()): void { const t = this.t; if (t?.phase === 'focus' && why.trim()) this.append(t.botId, { ref: t.startedAt, visit: to.slice(0, 120), why: why.trim().slice(0, 200), min: spentOf(t, now), at: new Date(now).toISOString() }) }
  /** 지난번에 이 일을 어디까지 했나 */
  memo(botId: string, title: string): { at: number; memo: string } | null {
    const abs = this.d.botAbs(botId); if (!abs) return null
    const dir = join(abs, '.folderbot', 'focus'); let hit: { at: number; memo: string } | null = null
    try { for (const f of readdirSync(dir)) if (f.endsWith('.jsonl')) { const m = lastMemo(readFileSync(join(dir, f), 'utf8'), title); if (m && m.at > (hit?.at ?? 0)) hit = m } } catch { /* 아직 기록이 없다 */ }
    return hit
  }

  /** 시각이 지났으면 넘긴다 — 예약한 setTimeout 과 켜질 때 */
  tick(now = Date.now(), emit = true): void {
    const r = this.t && advance(this.t, now, this.cfg(), this.count(now))
    if (r) this.step(r, now, emit); else this.arm(now)
  }
  dispose(): void { if (this.timer) clearTimeout(this.timer); this.timer = null }

  private count(now: number): number { return now - this.run.at > RUN_GAP ? 0 : this.run.n }
  private step(r: Step, now: number, emit = true): void {
    if (r.ended) { const habits = this.record(r.ended); this.last = { ...r.ended, ...(habits.length ? { habits } : {}) }; if (r.counts) this.run = { n: this.count(now) + 1, at: now } }
    if (r.why === 'again') this.last = null
    this.set(r.t, r.why, now, emit)
  }
  private set(t: FocusTimer | null, why: FocusWhy, now: number, emit = true): void {
    this.t = t; this.save(); this.arm(now); if (!emit) return
    try { this.d.onChange(t, why, this.last) } catch (e) { this.d.log?.(`포커스 모드 알림 실패: ${(e as Error).message}`) }
  }
  private arm(now: number): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null; const t = this.t
    if (!t || t.phase === 'pick' || t.pausedAt) return
    this.timer = setTimeout(() => this.tick(), Math.max(0, t.endsAt - now) + 50); this.timer.unref?.()
  }
  private save(): void {
    try { atomicWrite(this.file, JSON.stringify({ t: this.t, last: this.last, run: this.run })) } catch (e) { this.d.log?.(`포커스 모드 저장 실패: ${(e as Error).message}`) }
  }
  private record(x: FocusLast): string[] {
    const { from, to, min, title, line, rel, habit } = x; this.append(x.botId, { from, to, min, title, line, ...(rel ? { rel } : {}), ...(habit ? { habit } : {}), at: new Date(to).toISOString() })
    try { return this.d.ended?.(x) ?? [] } catch (e) { this.d.log?.(`집중한 시간을 습관에 못 더했어요: ${(e as Error).message}`); return [] }
  }
  /** 그 폴더의 기록에 한 줄 — 폴더를 못 찾으면 쓰지 않고 로그만 */
  private append(botId: string, x: object): void {
    const abs = this.d.botAbs(botId)
    if (!abs) { this.d.log?.(`집중 기록을 못 남겼어요 — 폴더를 찾지 못했어요(${botId})`); return }
    try { const dir = join(abs, '.folderbot', 'focus'); ensureDir(dir); appendFileSync(join(dir, focusFileName(this.d.host())), JSON.stringify(x) + '\n') } catch (e) { this.d.log?.(`집중 기록 쓰기 실패: ${(e as Error).message}`) }
  }
}
