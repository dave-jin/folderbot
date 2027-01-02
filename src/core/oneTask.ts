import { sessArea } from './autoArea'
import { curTalk, ofOrch } from './loose'
import { stateOf, type TaskState } from './taskSess'
import type { SessionInfo } from './types'

/**
 * 할 일 하나에 대화 하나 (OT · 2027-01-02 Dave «하나만 보이기»).
 *
 * 목록의 한 줄은 «일» 하나다 — 할 일과 그 대화를 한 줄로 묶고, 할 일로 안 남긴 대화는 혼자 한 줄이다.
 * 한 할 일에 대화가 여럿이면 지금 대화 하나만 보이고 나머지는 «지난 대화» 다(`loose.curTalk`). 저장하는 것은 없다 — 그때그때 셈한다.
 */
export interface TodoLike { botId: string; id?: string; title: string; /** 문서에 적힌 할 일의 문서 */ rel?: string; /** 같은 이름이 여럿일 때 몇 번째 */ nth?: number; done?: boolean; someday?: boolean }
export interface Work<T extends TodoLike = TodoLike> {
  key: string; title: string
  /** 어느 프로젝트의 일인가 — 비어 있으면 «프로젝트 없음» */
  botId: string
  todo?: T; cur?: SessionInfo; past: SessionInfo[]
  /** 대화가 없으면 비어 있다 */
  state?: TaskState
  /** 지난 대화가 내 답을 기다린다 — 그 대화로 바로 간다 */
  pastWait?: SessionInfo
  at: number
}
/** 할 일 없는 대화가 이만큼 조용하면 목록에서 접힌다 */
export const FOLD_MS = 7 * 24 * 3600_000
/** 사람이 여는 대화인가 — 관리자와의 대화와 자동으로 도는 것은 관리자 안에 산다 */
export const isTalk = (x: SessionInfo): boolean => !ofOrch(x) && sessArea(x) === 'chat'

/** 번호가 없는 할 일의 열쇠 — 화면의 `keyOf` 와 같은 꼴이다(이름을 고치면 둘이 함께 바뀐다) */
export const bareKey = (t: TodoLike): string => `${t.botId}|${t.rel ? `${t.rel}|` : ''}${t.title}${t.nth ? `\n${t.nth}` : ''}`

export function worksOf<T extends TodoLike>(todos: readonly T[], sessions: Iterable<SessionInfo>, inbox = ''): Work<T>[] {
  const all = [...sessions], by = new Map<string, SessionInfo[]>(), out: Work<T>[] = [], used = new Set<string>()
  for (const s of all) if (s.task) by.set(s.task, [...(by.get(s.task) ?? []), s])
  for (const t of todos) {
    const l = (t.id && by.get(t.id)) || []; for (const s of l) used.add(s.id)
    const { cur, past } = curTalk(l), pastWait = past.find((s) => stateOf(s) === 'wait')
    out.push({ key: t.id ? `t:${t.id}` : bareKey(t), title: t.title, botId: t.botId === inbox ? '' : t.botId, todo: t, cur, past, state: cur && stateOf(cur), pastWait, at: cur?.lastActivity ?? 0 })
  }
  // 할 일이 목록에 없는 대화 — 아직 안 남겼거나(번호만 있다) 할 일이 지워졌다. 같은 번호끼리는 한 줄이다
  const rest = new Map<string, SessionInfo[]>()
  for (const s of all) if (!used.has(s.id) && isTalk(s)) { const k = s.task ? `t:${s.task}` : `s:${s.id}`; rest.set(k, [...(rest.get(k) ?? []), s]) }
  for (const [key, l] of rest) {
    const { cur, past } = curTalk(l); if (!cur) continue
    out.push({ key, title: cur.name, botId: cur.loose ? '' : cur.botId, cur, past, state: stateOf(cur), pastWait: past.find((s) => stateOf(s) === 'wait'), at: cur.lastActivity })
  }
  // 자동으로 도는 것과 관리자 대화는 내 답이 필요할 때만 올라온다
  for (const s of all) if (!used.has(s.id) && !isTalk(s) && stateOf(s) === 'wait') out.push({ key: `s:${s.id}`, title: s.name, botId: s.botId, cur: s, past: [], state: 'wait', at: s.lastActivity })
  return out
}

export interface WorkGroups<T extends TodoLike = TodoLike> {
  /** 내 답을 기다려요 */ wait: Work<T>[]
  /** 하는 중 */ run: Work<T>[]
  /** 확인할 것 — 답이 왔는데 안 읽었거나 멈췄다 */ check: Work<T>[]
  /** 할 일로 안 남긴 대화 — 이레 안 */ talk: Work<T>[]
  /** 이레 넘게 조용한 대화 */ old: Work<T>[]
}
export function groupWorks<T extends TodoLike>(ws: readonly Work<T>[], now = Date.now()): WorkGroups<T> {
  const g: WorkGroups<T> = { wait: [], run: [], check: [], talk: [], old: [] }
  for (const w of [...ws].sort((a, b) => b.at - a.at)) {
    if (w.todo?.done && w.state !== 'wait' && w.state !== 'run') continue
    const fresh = now - w.at < FOLD_MS
    if (w.state === 'wait' || w.pastWait) g.wait.push(w)
    else if (w.state === 'run') g.run.push(w)
    else if (w.state === 'done' || (w.state === 'err' && fresh)) g.check.push(w)
    else if (!w.todo) (fresh ? g.talk : g.old).push(w)
  }
  return g
}
/** 맨 위 묶음에 이미 선 할 일 — 아래 날짜 묶음에서는 뺀다(한 일이 두 번 보이지 않게) */
export const liftedIds = (g: WorkGroups): Set<string> => new Set([...g.wait, ...g.run, ...g.check].flatMap((w) => (w.todo?.id ? [w.todo.id] : [])))
/** 이 번호나 이 대화가 든 일 */
export const findWork = <T extends TodoLike>(ws: readonly Work<T>[], sid?: string, tk?: string): Work<T> | undefined =>
  ws.find((w) => (sid && (w.cur?.id === sid || w.past.some((p) => p.id === sid))) || (!sid && tk && (w.todo?.id === tk || w.key === `t:${tk}` || w.key === tk)))
