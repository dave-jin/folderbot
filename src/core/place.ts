import { ofOrch } from './loose'

/**
 * 메뉴 넷 (OT · 2027-01-02 Dave «메뉴가 복잡해지는건 원치 않아서» · 시안 `할일-대화-시안_2.html`).
 *
 * 화면의 자리는 오늘 · 모든 일 · 프로젝트 · 관리자 넷뿐이다. 주소에서 자리를 읽는 셈은 여기 한 곳에 둔다.
 * 🔴 목록에서 연 대화는 **목록의 자리를 지킨다** — 오늘에서 연 일이 프로젝트의 것이어도 메뉴는 «오늘» 에 서 있고, 닫으면 오늘로 돌아간다.
 */
export type Place = 'today' | 'all' | 'proj' | 'admin' | 'peer'
export type TodayView = 'day' | 'week' | 'month' | 'hab'
/** 주소에서 자리를 정하는 칸들 */
export interface PlaceHash { bot?: string; s?: string; today?: string; todo?: string; peer?: string; tk?: string; /** 폰 — 하루 시간표 한 장 */ tm?: string }

const WIDE: Record<string, TodayView> = { week: 'week', month: 'month', hab: 'hab' }
/** 오늘 안의 보기 — 한 주 · 한 달 · 습관은 목록 자리까지 넓게 쓴다 */
export const todayView = (h: PlaceHash): TodayView => (h.todo && WIDE[h.todo]) || 'day'

export function placeOf(h: PlaceHash, cur?: { botId: string; loose?: boolean }): Place {
  if (h.peer) return 'peer'
  if (h.today === '1') return 'today'
  if (h.todo) return h.todo === 'today' || WIDE[h.todo] ? 'today' : 'all'
  if (cur?.loose) return 'today'   // 어느 프로젝트의 것도 아니라 오늘 목록이 그 자리다
  if (!h.bot) return 'today'
  return cur ? (ofOrch(cur) ? 'admin' : 'proj') : h.bot === 'orch' ? 'admin' : 'proj'
}
/** 목록에서 고른 것이 있나 — 없으면 폰은 목록을, 맥은 빈 안내를 보여 준다 */
export const hasOpen = (h: PlaceHash): boolean => !!(h.s || h.tk)
/** 자리를 지킨 채 대화나 할 일을 여는 주소. 프로젝트 · 관리자에서는 자리 열쇠가 필요 없다 */
export function openHash(h: PlaceHash, place: Place, to: { bot: string; s?: string; tk?: string }): Record<string, string> {
  const o: Record<string, string> = { bot: to.bot }
  if (to.s) o.s = to.s
  if (to.tk) o.tk = to.tk
  if (place === 'today') { o.today = '1'; const v = todayView(h); if (v !== 'day') o.todo = v; else if (h.tm === '1') o.tm = '1' }   // 시간표에서 연 일은 닫으면 시간표로
  else if (place === 'all') o.todo = h.todo && !WIDE[h.todo] && h.todo !== 'today' ? h.todo : 'all'
  return o
}
/** 연 것을 닫고 그 자리의 목록으로 */
export function closeHash(h: PlaceHash, place: Place): Record<string, string> {
  if (place === 'proj' || place === 'admin') return { bot: h.bot ?? 'orch' }
  const { s: _s, tk: _t, ...rest } = openHash(h, place, { bot: h.bot ?? 'orch' }); return rest
}
