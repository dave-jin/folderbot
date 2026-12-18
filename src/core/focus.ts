/**
 * 집중 타이머 1판 (FT · 2026-12-18 Dave 카드 «집중 타이머 시작»)
 *
 * 왜 — Akiflow·Habitify 를 대체하는 첫 걸음. todo.md 할 일 하나로 25분 집중하고, 5분 쉬고, 집중한 분을 그 폴더에 남긴다.
 * 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-17_오늘-화면-목업/오늘-화면.html` 의 흐름 그대로다.
 *
 * - 타이머는 **호스트 하나가 하나만** 든다. 맥 앱·폰이 같은 값을 받는다(사람은 한 명이고 한 번에 한 일).
 * - 흐름: focus(25분) → pick(끝남 · 한 번 더 · 여기까지) → rest(5분) → (한 번 더면) focus · 아니면 끝.
 * - «멈추기» 는 일시정지가 아니다 — 그때까지 한 분을 들고 바로 pick 으로 간다(목업 «무엇을 골라도 N분은 기록돼요»).
 * - 이 파일은 순수하다(시각은 인자로 받는다). 호스트(`host/focusStore.ts`)가 저장·예약·알림을 한다.
 */

export type FocusPhase = 'focus' | 'pick' | 'rest'
export type FocusChoice = 'done' | 'again' | 'stop'

export interface FocusTimer {
  botId: string
  /** todo.md 줄 번호 — 남이 파일을 고치면 밀리므로 끝낼 때 `title` 과 함께 대조한다(완료 처리 API 와 같은 방식) */
  line: number
  title: string
  phase: FocusPhase
  /** 이번 집중을 시작한 시각 */
  startedAt: number
  /** focus·rest 가 끝나는 시각 — pick 에서는 의미 없다(0) */
  endsAt: number
  /** pick 에서 기록할 분 — 25분을 다 채웠으면 25, 멈췄으면 그때까지(최소 1) */
  spentMin: number
  /** rest 가 끝나면 같은 일을 다시 25분 할지(«한 번 더») */
  again: boolean
}

export const FOCUS_MS = 25 * 60_000
export const REST_MS = 5 * 60_000

export function startFocus(now: number, botId: string, line: number, title: string): FocusTimer {
  return { botId, line, title, phase: 'focus', startedAt: now, endsAt: now + FOCUS_MS, spentMin: 0, again: false }
}

/** 남은 밀리초 — pick 은 0 */
export function leftMs(t: FocusTimer, now: number): number {
  return t.phase === 'pick' ? 0 : Math.max(0, t.endsAt - now)
}

/** 집중한 분 — 반올림, 최소 1분, 최대 25분 */
export function spentOf(t: FocusTimer, now: number): number {
  return Math.min(FOCUS_MS / 60_000, Math.max(1, Math.round((now - t.startedAt) / 60_000)))
}

/** «멈추기» — focus 에서만. 그때까지 한 분을 들고 고르기로 */
export function stopFocus(t: FocusTimer, now: number): FocusTimer {
  if (t.phase !== 'focus') return t
  return { ...t, phase: 'pick', endsAt: 0, spentMin: spentOf(t, now) }
}

/**
 * 시각이 지났으면 다음 단계로 — 호스트가 예약한 때와 다시 켜졌을 때 부른다.
 * focus 가 끝나면 pick(25분), rest 가 끝나면 «한 번 더» 면 새 focus · 아니면 null(끝).
 * 쉬는 중에 호스트가 오래 꺼져 있었으면 «한 번 더» 의 새 집중은 **지금부터** 센다(지난 시간을 집중으로 치지 않는다).
 */
export function advance(t: FocusTimer, now: number): FocusTimer | null {
  if (t.phase === 'pick' || now < t.endsAt) return t
  if (t.phase === 'focus') return { ...t, phase: 'pick', endsAt: 0, spentMin: FOCUS_MS / 60_000 }
  return t.again ? startFocus(now, t.botId, t.line, t.title) : null
}

export interface FocusRecord {
  /** 집중 시작 · 끝(고른 시각) — ms */
  from: number
  to: number
  min: number
  title: string
  line: number
  pick: FocusChoice
}

/**
 * 고르기 — pick 에서만. 무엇을 골라도 기록은 남는다.
 * done = 할 일에 완료 표시 + 5분 쉬기 · again = 5분 쉬고 같은 일 25분 · stop = 할 일은 남기고 끝.
 */
export function pickFocus(t: FocusTimer, choice: FocusChoice, now: number): { next: FocusTimer | null; record: FocusRecord; completeTodo: boolean } | null {
  if (t.phase !== 'pick') return null
  const record: FocusRecord = { from: t.startedAt, to: now, min: t.spentMin, title: t.title, line: t.line, pick: choice }
  if (choice === 'stop') return { next: null, record, completeTodo: false }
  return { next: { ...t, phase: 'rest', endsAt: now + REST_MS, again: choice === 'again' }, record, completeTodo: choice === 'done' }
}

/** «그만 쉬기» — rest 를 지금 끝낸다 */
export function skipRest(t: FocusTimer, now: number): FocusTimer | null {
  if (t.phase !== 'rest') return t
  return advance({ ...t, endsAt: now }, now)
}

/** 저장된 값이 쓸 만한가 — 깨진 파일·옛 판을 걸러 낸다 */
export function cleanFocus(raw: unknown): FocusTimer | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const phase = r.phase
  if (phase !== 'focus' && phase !== 'pick' && phase !== 'rest') return null
  if (typeof r.botId !== 'string' || !r.botId || typeof r.title !== 'string') return null
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN)
  const line = num(r.line), startedAt = num(r.startedAt), endsAt = num(r.endsAt), spentMin = num(r.spentMin)
  if ([line, startedAt, endsAt, spentMin].some(Number.isNaN)) return null
  return { botId: r.botId, line, title: r.title, phase, startedAt, endsAt, spentMin, again: r.again === true }
}

/** m:ss — 화면 시계 */
export function clock(ms: number): string {
  const s = Math.ceil(Math.max(0, ms) / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** 기록 파일 이름에 쓸 맥 이름 — 두 맥이 같은 파일을 쓰면 Dropbox 충돌 사본이 난다(11/26 board.md 실측) */
export function focusFileName(host: string): string {
  const h = host.replace(/\.local$/, '').replace(/[^A-Za-z0-9가-힣._-]+/g, '-').replace(/^-+|-+$/g, '') || 'host'
  return `${h}.jsonl`
}
