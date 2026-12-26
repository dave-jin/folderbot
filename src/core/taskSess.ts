import { sessArea } from './autoArea'
import { sessionUnread } from './unread'
import type { SessionInfo } from './types'

/**
 * 할 일과 세션 (PO · 2026-12-26 Dave «할일은 세션과 연결되고 상태도 함께 표시되어야 하며 폴더로 넘기기를 클릭하면 … 새 세션에서 실행되어야 해»
 * · 기획 `01_기획/2026-12-26_기획_플래너-안의-오케스트레이터와-세션.md`)
 *
 * - 잇는 끈은 세션에 적힌 할 일 번호(`SessionInfo.task` = todo.md 줄의 `<!-- t:… -->`) 하나다. todo.md 에는 세션 이야기를 쓰지 않는다.
 * - 상태는 저장하지 않는다. 세션 상태에서 그때그때 셈하므로 두 값이 어긋날 일이 없다.
 * - 세션이 끝나도 할 일은 저절로 끝나지 않는다 — 봇이 한 차례 답했다는 것과 일이 끝났다는 것은 다르다.
 */
export type TaskState = 'wait' | 'run' | 'err' | 'done' | 'idle'
export const STATE_LABEL: Record<TaskState, string> = { wait: '내 답 기다림', run: '일하는 중', err: '문제 있어요', done: '끝났어요', idle: '쉼' }
/** 급한 차례 — 할 일 하나에 세션이 여럿이면 앞의 것이 줄에 선다 */
const RANK: Record<TaskState, number> = { wait: 0, run: 1, err: 2, done: 3, idle: 4 }
type S = Pick<SessionInfo, 'state' | 'pending' | 'bg' | 'stopped' | 'lastReplyAt' | 'readAt' | 'createdAt' | 'task' | 'cliSessionId' | 'queue' | 'held'>
/** 넘긴 뒤 시킬 말을 만드는 동안 — 세션은 있는데 아직 한 마디도 안 갔다. 그 틈에 «쉼» 이라고 하지 않는다 */
const STARTING_MS = 60_000

export function stateOf(s: S, now = Date.now()): TaskState {
  if (s.state === 'awaiting_input' || s.pending?.length) return 'wait'
  if (s.state === 'running' || (s.bg ?? 0) > 0 || (s.queue?.length && !s.held)) return 'run'
  if (s.state === 'error' || s.stopped) return 'err'
  if (sessionUnread(s.lastReplyAt, s.readAt)) return 'done'
  if (s.task && !s.lastReplyAt && !s.cliSessionId && now - s.createdAt < STARTING_MS) return 'run'
  return 'idle'
}
/** 상태 옆의 한 줄 — 지금 무엇을 하나 */
export function nowLine(s: SessionInfo, now = Date.now()): string {
  switch (stateOf(s, now)) {
    case 'wait': { const p = s.pending?.[0]; return !p ? '답을 기다려요' : p.ask ? askText(p.input) || '물어볼 것이 있어요' : `허락해 주세요 · ${p.displayName || p.toolName}` }
    case 'run': return s.activity || (s.state === 'running' ? '생각하는 중' : (s.bg ?? 0) > 0 ? '뒤에서 도는 일을 기다려요' : '시작하는 중')
    case 'err': return s.state === 'error' ? (s.lastError ?? '오류로 멈췄어요').split('\n').pop()!.slice(0, 120) : '사람이 멈췄어요'
    case 'done': return s.replySum?.lines[0] ?? '답이 왔어요'
    default: return ''
  }
}
function askText(input: Record<string, unknown>): string {
  const q = (input.questions as { question?: unknown }[] | undefined)?.[0]?.question; return typeof q === 'string' ? q.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
}
const byRank = (now: number) => (a: SessionInfo, b: SessionInfo) => RANK[stateOf(a, now)] - RANK[stateOf(b, now)] || b.lastActivity - a.lastActivity
/** 할 일 번호 → 그 세션들. 급한 것이 앞이다 */
export function taskSessions(all: Iterable<SessionInfo>, now = Date.now()): Map<string, SessionInfo[]> {
  const m = new Map<string, SessionInfo[]>(); for (const s of all) if (s.task) m.set(s.task, [...(m.get(s.task) ?? []), s])
  for (const l of m.values()) l.sort(byRank(now)); return m
}
/** 새로 또 넘기지 않고 이미 도는 것을 돌려줄까 */
export const live = (s: S, now = Date.now()): boolean => { const v = stateOf(s, now); return v === 'wait' || v === 'run' }

/**
 * 세션 보기의 묶음 — 내 답 기다림 · 일하는 중 · 끝나서 확인할 것 · 쉬는 중(이레 안) · 더 오래된 것 · 자동으로 도는 것.
 * 루틴과 봇끼리의 말은 «자동» 한 줄로 접지만, 답을 기다리는 것은 무엇이든 맨 위에 선다. 오케스트레이터와 나눈 대화는
 * 옆 칸이 그 자리라 여기 안 선다 — 기다리거나 할 일에 이어진 것만 선다.
 */
export interface SessGroups { wait: SessionInfo[]; run: SessionInfo[]; check: SessionInfo[]; rest: SessionInfo[]; old: SessionInfo[]; auto: SessionInfo[] }
export const REST_MS = 7 * 24 * 3600_000
export function sessGroups(all: Iterable<SessionInfo>, orchId: string, now = Date.now(), hit: (s: SessionInfo) => boolean = () => true): SessGroups {
  const g: SessGroups = { wait: [], run: [], check: [], rest: [], old: [], auto: [] }
  for (const s of [...all].sort((a, b) => b.lastActivity - a.lastActivity)) {
    if (!hit(s)) continue
    const v = stateOf(s, now)
    if (v === 'wait') g.wait.push(s)
    else if (sessArea(s) === 'auto') g.auto.push(s)
    else if (s.botId === orchId && !s.task) continue
    else if (v === 'run') g.run.push(s)
    else if (v === 'done' || (v === 'err' && now - s.lastActivity < REST_MS)) g.check.push(s)
    else if (now - s.lastActivity < REST_MS) g.rest.push(s)
    else g.old.push(s)
  }
  return g
}
