import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { advance, cleanFocus, focusFileName, pickFocus, skipRest, startFocus, stopFocus, type FocusChoice, type FocusRecord, type FocusTimer } from '../core/focus'
import { atomicWrite, ensureDir } from './paths'

/**
 * 집중 타이머 장부 (FT · 2026-12-18) — 호스트 하나가 타이머 하나를 든다. 상태 전이는 `core/focus` 가 한다.
 * - 상태는 **앱 데이터** `<dataDir>/focus.json` — 호스트가 다시 켜져도 이어 간다(꺼진 사이 끝날 시각이 지났으면 켜질 때 넘긴다).
 * - 기록은 **그 폴더** `.folderbot/focus/<맥 이름>.jsonl` 에 한 줄씩 덧붙인다 — 맥마다 파일을 나눠 Dropbox 충돌 사본을 막는다.
 * - 끝날 시각에 `setTimeout` 하나만 건다(`unref` — 이것 때문에 프로세스가 안 꺼지는 일은 없다).
 */
export interface FocusDeps {
  dataDir: string
  host: () => string
  botAbs: (botId: string) => string | null
  /** 상태가 바뀔 때마다 — 화면 프레임 · 알림 */
  onChange: (t: FocusTimer | null, why: 'start' | 'stop' | 'end' | 'pick' | 'rest-end' | 'again') => void
  log?: (m: string) => void
}

export class FocusStore {
  private t: FocusTimer | null = null
  private timer: NodeJS.Timeout | null = null
  private file: string

  constructor(private d: FocusDeps, now = Date.now()) {
    this.file = join(d.dataDir, 'focus.json')
    try { if (existsSync(this.file)) this.t = cleanFocus(JSON.parse(readFileSync(this.file, 'utf8'))) } catch { this.t = null }
    if (this.t) this.tick(now, false)
  }

  get(): FocusTimer | null { return this.t }

  start(botId: string, line: number, title: string, now = Date.now()): FocusTimer {
    this.set(startFocus(now, botId, line, title), 'start')
    return this.t!
  }

  stop(now = Date.now()): FocusTimer | null {
    if (this.t?.phase === 'focus') this.set(stopFocus(this.t, now), 'stop')
    return this.t
  }

  /** 고르기 — 기록을 쓰고 다음 단계로. completeTodo 는 부른 쪽(게이트웨이)이 할 일 파일을 고친다 */
  pick(choice: FocusChoice, now = Date.now()): { t: FocusTimer | null; record: FocusRecord; botId: string; completeTodo: boolean } | null {
    const cur = this.t
    if (!cur) return null
    const r = pickFocus(cur, choice, now)
    if (!r) return null
    this.write(cur.botId, r.record)
    this.set(r.next, 'pick')
    return { t: this.t, record: r.record, botId: cur.botId, completeTodo: r.completeTodo }
  }

  skipRest(now = Date.now()): FocusTimer | null {
    if (this.t?.phase === 'rest') { const again = this.t.again; this.set(skipRest(this.t, now), again ? 'again' : 'rest-end') }
    return this.t
  }

  /** 시각이 지났으면 넘긴다 — 예약한 setTimeout 과 켜질 때 */
  tick(now = Date.now(), emit = true): void {
    const cur = this.t
    if (!cur) return
    const n = advance(cur, now)
    if (n === cur) { this.arm(now); return }
    const why = cur.phase === 'focus' ? 'end' : cur.again ? 'again' : 'rest-end'
    if (emit) this.set(n, why)
    else { this.t = n; this.save(); this.arm(now) }
  }

  dispose(): void { if (this.timer) clearTimeout(this.timer); this.timer = null }

  private set(t: FocusTimer | null, why: Parameters<FocusDeps['onChange']>[1]): void {
    this.t = t
    this.save()
    this.arm(Date.now())
    try { this.d.onChange(t, why) } catch (e) { this.d.log?.(`집중 타이머 알림 실패: ${(e as Error).message}`) }
  }

  private arm(now: number): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const t = this.t
    if (!t || t.phase === 'pick') return
    this.timer = setTimeout(() => this.tick(), Math.max(0, t.endsAt - now) + 50)
    this.timer.unref?.()
  }

  private save(): void {
    try { atomicWrite(this.file, JSON.stringify(this.t)) } catch (e) { this.d.log?.(`집중 타이머 저장 실패: ${(e as Error).message}`) }
  }

  /** 그 폴더 `.folderbot/focus/<맥>.jsonl` 에 한 줄 — 폴더를 못 찾으면 쓰지 않고 로그만 */
  private write(botId: string, r: FocusRecord): void {
    const abs = this.d.botAbs(botId)
    if (!abs) { this.d.log?.(`집중 기록을 못 남겼어요 — 폴더를 찾지 못했어요(${botId})`); return }
    try {
      const dir = join(abs, '.folderbot', 'focus')
      ensureDir(dir)
      appendFileSync(join(dir, focusFileName(this.d.host())), JSON.stringify({ ...r, at: new Date(r.to).toISOString() }) + '\n')
    } catch (e) { this.d.log?.(`집중 기록 쓰기 실패: ${(e as Error).message}`) }
  }
}
