/**
 * 포커스 모드 설정 (FM · 2026-12-27) — 모든 기기가 같은 값을 쓴다. 호스트 설정에 남고 `focuscfg` 프레임으로 퍼진다.
 * 기본값은 Dave 가 쓰던 Session 의 값이다(주방 타이머 · 음량 10% · 징 · 저절로 쉬기 · 메뉴 막대).
 */
export type AskLevel = 'soft' | 'ask' | 'hard'
export type TickSound = 'timer' | 'clock' | 'wood' | 'metro' | 'rain' | 'none'
export type RestSound = 'wave' | 'rain' | 'bird' | 'none'
export type EndSound = 'gong' | 'bell' | 'none'
export interface FocusCfg {
  /** 집중 · 짧은 휴식 · 긴 휴식(분) · 몇 번마다 긴 휴식 */
  len: number; rest: number; long: number; every: number
  /** 시간이 끝나면 — 저절로 쉬기 · 계속 세기 · 물어보기 */
  end: 'rest' | 'count' | 'ask'
  /** 쉬고 나면 저절로 다시 집중 — 긴 휴식 뒤에는 멈춘다 */
  auto: boolean
  /** 다른 폴더로 갈 때 — 조용히 · 되묻기 · 단단히 */
  ask: AskLevel
  /** 들르는 시간(분) */
  visit: number
  tick: TickSound; vol: number
  /** 끝나기 몇 분 전에 종 한 번 — 0 이면 안 울린다 */
  pre: number
  fin: EndSound; restS: RestSound
  /** 10분마다 짧은 소리 */
  pulse: boolean
  /** 집중하는 동안 다른 봇 소식을 모아 둔다 */
  hold: boolean
  /** 메뉴 막대에 하는 일과 남은 시간 */
  menu: boolean
}
export const CFG_DEFAULT: FocusCfg = { len: 25, rest: 5, long: 15, every: 4, end: 'rest', auto: false, ask: 'ask', visit: 5, tick: 'timer', vol: 10, pre: 2, fin: 'gong', restS: 'wave', pulse: false, hold: true, menu: true }

export const TICKS: [TickSound, string][] = [['timer', '주방 타이머'], ['clock', '벽시계'], ['wood', '나무'], ['metro', '메트로놈'], ['rain', '빗소리'], ['none', '없음']]
export const RESTS: [RestSound, string][] = [['wave', '파도'], ['rain', '빗소리'], ['bird', '새소리'], ['none', '없음']]
export const ENDS: [EndSound, string][] = [['gong', '징'], ['bell', '종'], ['none', '없음']]

const NUM: Partial<Record<keyof FocusCfg, [number, number]>> = { len: [5, 120], rest: [1, 30], long: [5, 60], every: [2, 8], visit: [1, 30], vol: [0, 100], pre: [0, 5] }
const ONE: Partial<Record<keyof FocusCfg, readonly string[]>> = { end: ['rest', 'count', 'ask'], ask: ['soft', 'ask', 'hard'], tick: TICKS.map((x) => x[0]), restS: RESTS.map((x) => x[0]), fin: ENDS.map((x) => x[0]) }
/** 저장된 것이나 화면이 보낸 것을 `was` 위에 얹는다 — 모르는 칸과 이상한 값은 버리고, 수는 범위 안으로 당긴다 */
export function readFocusCfg(x: unknown, was: FocusCfg = CFG_DEFAULT): FocusCfg {
  const out: FocusCfg = { ...was }; if (!x || typeof x !== 'object') return out
  const o = out as unknown as Record<string, unknown>
  for (const k of Object.keys(CFG_DEFAULT) as (keyof FocusCfg)[]) {
    const v = (x as Record<string, unknown>)[k], n = NUM[k], one = ONE[k]
    if (n) { if (typeof v === 'number' && Number.isFinite(v)) o[k] = Math.min(n[1], Math.max(n[0], Math.round(v))) }
    else if (one) { if (typeof v === 'string' && one.includes(v)) o[k] = v }
    else if (typeof v === 'boolean') o[k] = v
  }
  return out
}
