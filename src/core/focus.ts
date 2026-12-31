import type { FocusCfg } from './focusCfg'

/**
 * 포커스 모드의 셈 (FT 2026-12-18 «집중 타이머» 1판 → FM 2026-12-27 Dave «뽀모도로라고 하기보다는 포커스 모드 … 지금 내가 무엇에 집중하고 있는지 명확하게»)
 * 기획 볼트 `01_기획/2026-12-27_기획초안_습관-관리와-포커스-모드.md` 4절 · 시안 `03_디자인/2026-12-27_습관-포커스-시안`.
 *
 * - 타이머는 **호스트 하나가 하나만** 든다. 맥 앱 · 폰이 같은 값을 받는다(사람은 한 명이고 한 번에 한 일).
 * - 흐름: focus → (끝나는 순간 기록) → rest → 끝. «물어보기» 로 두면 쉬기 전에 pick 에서 기다린다. «계속 세기» 면 종만 치고 [마치기] 까지 센다.
 * - 🔴 기록은 **끝나는 순간** 남는다(`ended`). 무엇으로 마쳤는지(끝냈어요 · 이어서 · 여기까지)는 나중에 골라도 되고 안 골라도 된다.
 * - 이 파일은 순수하다(시각은 인자로 받는다). 호스트(`host/focusStore.ts`)가 저장 · 예약 · 알림을 한다.
 */

export type FocusPhase = 'focus' | 'pick' | 'rest'
export type FocusChoice = 'done' | 'again' | 'stop'
export type FocusWhy = 'start' | 'stop' | 'end' | 'ring' | 'pause' | 'resume' | 'pick' | 'rest-end' | 'again' | 'switch'

export interface FocusTimer {
  botId: string
  /** todo.md 줄 번호 — 남이 파일을 고치면 밀리므로 끝낼 때 `title` 과 함께 대조한다. 0 이면 할 일로 적지 않은 일(직접 적기 · 습관) */
  line: number
  /** FA · 문서에 적은 할 일이면 그 문서 — `line` 은 이 문서의 줄이다. 없으면 todo.md */
  rel?: string
  title: string
  phase: FocusPhase
  /** 이번 집중(또는 쉬기)을 시작한 시각 */
  startedAt: number
  /** focus · rest 가 끝나는 시각 — pick 에서는 의미 없다(0) */
  endsAt: number
  /** pick 에서 보일 분 */
  spentMin: number
  /** 쉬고 나면 같은 일을 다시 할지(«이어서») */
  again: boolean
  /** 정한 길이(분) */
  len: number
  /** 멈춰 있던 시간의 합(ms) — 집중한 시간에서 뺀다 */
  paused: number
  /** 지금 멈춰 있으면 멈춘 시각 */
  pausedAt?: number
  /** 쉬기의 길이(분) · 긴 휴식인가 */
  restMin: number
  long?: boolean
  /** «끝냈어요» 를 골랐다 — 저절로 다시 집중을 켜 둬도 이 일로는 돌아가지 않는다 */
  over?: boolean
  /** 계속 세기 — 정한 시간이 지나 종을 쳤다 */
  rang?: boolean
  /** «5분 더» — 긴 휴식 횟수에 넣지 않는다 */
  extra?: boolean
  /** 이어진 습관의 번호 */
  habit?: string
  /** 지난번에 «어디까지 했나요?» 에 적은 글 */
  memo?: string
}
/** 끝났지만 아직 «끝냈어요 · 이어서 · 여기까지» 를 안 고른 집중 */
export interface FocusLast { from: number; to: number; min: number; title: string; line: number; rel?: string; botId: string; len: number; habit?: string; /** 시간이 더해진 습관 이름 */ habits?: string[] }

const MIN = 60_000
/** 계속 세기를 잊고 둬도 여기서 멈춘다 */
export const MAX_MIN = 180
export interface FocusStart { botId: string; line: number; rel?: string; title: string; len: number; habit?: string; extra?: boolean; memo?: string }

export function startFocus(now: number, x: FocusStart): FocusTimer {
  return { botId: x.botId, line: x.line, title: x.title, phase: 'focus', startedAt: now, endsAt: now + x.len * MIN, spentMin: 0, again: false, len: x.len, paused: 0, restMin: 0,
    ...(x.rel ? { rel: x.rel } : {}), ...(x.habit ? { habit: x.habit } : {}), ...(x.extra ? { extra: true } : {}), ...(x.memo ? { memo: x.memo } : {}) }
}
/** 남은 밀리초 — pick 과 «계속 세기» 의 넘긴 시간은 0. 멈춰 있으면 멈춘 그 값 */
export function leftMs(t: FocusTimer, now: number): number { return t.phase === 'pick' || t.rang ? 0 : Math.max(0, t.endsAt - (t.pausedAt ?? now)) }
/** 이 단계의 전체 길이 */
export const spanMs = (t: FocusTimer): number => (t.phase === 'rest' ? t.restMin : t.len) * MIN
/** 계속 세기에서 정한 시간을 넘긴 만큼 */
export function overMs(t: FocusTimer, now: number): number { return t.rang ? Math.max(0, (t.pausedAt ?? now) - t.startedAt - t.paused - t.len * MIN) : 0 }
/** 집중한 분 — 멈춘 시간은 빼고 반올림, 최소 1분 */
export function spentOf(t: FocusTimer, now: number): number { return Math.min(MAX_MIN, Math.max(1, Math.round(((t.pausedAt ?? now) - t.startedAt - t.paused) / MIN))) }

export function pauseFocus(t: FocusTimer, now: number): FocusTimer { return t.phase === 'focus' && !t.pausedAt ? { ...t, pausedAt: now } : t }
export function resumeFocus(t: FocusTimer, now: number): FocusTimer {
  if (!t.pausedAt) return t
  const { pausedAt, ...x } = t, gap = Math.max(0, now - pausedAt); return { ...x, endsAt: t.endsAt + gap, paused: t.paused + gap }
}

export interface Step { t: FocusTimer | null; why: FocusWhy; /** 막 끝난 집중 — 부른 쪽이 기록한다 */ ended?: FocusLast; /** 긴 휴식 횟수에 넣나 */ counts?: boolean }
type EndCfg = Pick<FocusCfg, 'end' | 'auto' | 'rest' | 'long' | 'every'>

/** 쉬기로 — `n` 은 이번 것까지 센 횟수. 이미 다 지났으면 null */
function toRest(t: FocusTimer, at: number, now: number, cfg: EndCfg, n: number, again = false): FocusTimer | null {
  const long = n > 0 && n % cfg.every === 0, restMin = long ? cfg.long : cfg.rest, endsAt = at + restMin * MIN
  if (endsAt <= now && !again) return null
  const { pausedAt: _p, rang: _r, long: _l, ...x } = t
  return { ...x, phase: 'rest', startedAt: at, endsAt: Math.max(endsAt, now), spentMin: 0, paused: 0, restMin, again, ...(long ? { long: true } : {}) }
}
function finish(t: FocusTimer, at: number, now: number, cfg: EndCfg, n: number, why: 'stop' | 'end'): Step {
  const min = spentOf(t, at), counts = !t.extra && min >= t.len
  const ended: FocusLast = { from: t.startedAt, to: t.pausedAt ?? at, min, title: t.title, line: t.line, botId: t.botId, len: t.len, ...(t.rel ? { rel: t.rel } : {}), ...(t.habit ? { habit: t.habit } : {}) }
  if (cfg.end === 'ask') { const { pausedAt: _p, rang: _r, ...x } = t; return { t: { ...x, phase: 'pick', endsAt: 0, spentMin: min }, why, ended, counts } }
  return { t: toRest(t, at, now, cfg, counts ? n + 1 : 0), why, ended, counts }
}
/** [마치기] — 그때까지 한 분을 기록하고 끝날 때와 같은 자리로 간다 */
export function endFocus(t: FocusTimer, now: number, cfg: EndCfg, n: number): Step | null { return t.phase === 'focus' ? finish(t, now, now, cfg, n, 'stop') : null }

/**
 * 시각이 지났으면 다음 단계로 — 호스트가 예약한 때와 다시 켜졌을 때 부른다. 아직이면 null.
 * 맥이 잠들었다 늦게 깨어나도 기록은 **정한 때에 끝난 것**으로 남는다. 다시 하는 집중은 지금부터 센다(지난 시간을 집중으로 치지 않는다).
 */
export function advance(t: FocusTimer, now: number, cfg: EndCfg, n: number): Step | null {
  if (t.phase === 'pick' || t.pausedAt || now < t.endsAt) return null
  if (t.phase === 'focus') {
    const cap = t.startedAt + t.paused + MAX_MIN * MIN
    if (cfg.end === 'count' && !t.rang && now < cap) return { t: { ...t, rang: true, endsAt: cap }, why: 'ring' }
    return finish(t, t.endsAt, now, cfg, n, 'end')
  }
  if (t.again || (cfg.auto && !t.long && !t.over)) return { t: startFocus(now, { botId: t.botId, line: t.line, rel: t.rel, title: t.title, len: t.len, habit: t.habit }), why: 'again' }
  return { t: null, why: 'rest-end' }
}
/** «그만 쉬기» */
export function skipRest(t: FocusTimer, now: number, cfg: EndCfg): Step | null { return t.phase === 'rest' ? advance({ ...t, endsAt: now }, now, cfg, 0) : null }

/**
 * 고르기 — 쉬는 중이든 쉬기가 끝난 뒤든 고를 수 있다.
 * done = 할 일에 완료 표시하고 마저 쉬기 · again = 쉬고 같은 일 · stop = 할 일은 남기고 쉬기도 끝.
 */
export function chooseFocus(t: FocusTimer | null, last: FocusLast, choice: FocusChoice, now: number, cfg: EndCfg, n: number): FocusTimer | null {
  if (choice === 'stop') return null
  if (!t) return choice === 'again' ? startFocus(now, { botId: last.botId, line: last.line, rel: last.rel, title: last.title, len: last.len, habit: last.habit }) : null
  if (t.phase === 'pick') { const r = toRest(t, now, now, cfg, last.min >= last.len && !t.extra ? n : 0, choice === 'again'); return r && choice === 'done' ? { ...r, over: true } : r }
  return t.phase === 'rest' ? { ...t, again: choice === 'again', ...(choice === 'done' ? { over: true } : {}) } : t
}

/** 저장된 값이 쓸 만한가 — 깨진 파일을 걸러 내고, 1판(25 · 5분 고정)의 값은 채워서 읽는다 */
export function cleanFocus(raw: unknown): FocusTimer | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>, phase = r.phase
  if (phase !== 'focus' && phase !== 'pick' && phase !== 'rest') return null
  if (typeof r.botId !== 'string' || !r.botId || typeof r.title !== 'string') return null
  const num = (v: unknown, or = NaN) => (typeof v === 'number' && Number.isFinite(v) ? v : or)
  const line = num(r.line), startedAt = num(r.startedAt), endsAt = num(r.endsAt), spentMin = num(r.spentMin)
  if ([line, startedAt, endsAt, spentMin].some(Number.isNaN)) return null
  const str = (k: string) => (typeof r[k] === 'string' && r[k] ? { [k]: r[k] as string } : {}), yes = (k: string) => (r[k] === true ? { [k]: true } : {})
  return { botId: r.botId, line, title: r.title, phase, startedAt, endsAt, spentMin, again: r.again === true, len: num(r.len, 25), paused: num(r.paused, 0), restMin: num(r.restMin, phase === 'rest' ? 5 : 0),
    ...(Number.isNaN(num(r.pausedAt)) ? {} : { pausedAt: num(r.pausedAt) }), ...yes('long'), ...yes('over'), ...yes('rang'), ...yes('extra'), ...str('rel'), ...str('habit'), ...str('memo') }
}
export function cleanLast(raw: unknown): FocusLast | null {
  const r = raw as FocusLast | null; if (!r || typeof r !== 'object' || typeof r.botId !== 'string' || typeof r.title !== 'string') return null
  return [r.from, r.to, r.min, r.line, r.len].every((v) => typeof v === 'number' && Number.isFinite(v)) ? r : null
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

/** 폴더 기록에서 같은 일의 마지막 «어디까지» 를 찾는다 — 집중 줄(`from`)과 덧붙인 줄(`ref`)이 짝이다 */
export function lastMemo(text: string, title: string): { at: number; memo: string } | null {
  const mine = new Set<number>(); let hit: { at: number; memo: string } | null = null
  for (const l of text.split('\n')) {
    if (!l.trim()) continue
    let r: { from?: number; ref?: number; title?: string; memo?: string }; try { r = JSON.parse(l) as typeof r } catch { continue }
    if (typeof r.from === 'number' && r.title === title) mine.add(r.from)
    if (typeof r.ref === 'number' && mine.has(r.ref)) { if (typeof r.memo === 'string' && r.memo.trim()) hit = { at: r.ref, memo: r.memo.trim() } }
  }
  return hit
}
