import type { SessionInfo } from './types'
import { sessLocked } from './cleanup'
import { sessionUnread } from './unread'
import { sessArea, type AreaFacts } from './autoArea'

/**
 * EC · **세션 창 상태 탭** (2026-11-11) — «전체 · 내 답 기다림 · 일하는 중 · 안 읽음 · 쉼».
 *
 * 🔴 **세션 하나는 탭 하나에만 든다**(전체 빼고) — 그래서 네 탭의 수를 더하면 전체다. 차례는 «사람이 먼저 나설 것» 순이다:
 *    내 답 기다림 → 일하는 중 → 안 읽음 → 쉼. 일하는 중인데 지난 답을 안 읽은 세션은 «일하는 중» 이다(AN — 도는 중에는 «가서 봐라» 가 아니다).
 * 🔴 **판정을 새로 짓지 않는다** — 기다림은 상황판 띠 «내 답을 기다림» 과 같은 원천(`awaiting_input`), 일하는 중은 세션 정리의 잠금 사유
 *    (`core/cleanup.sessLocked` 의 «일하는 중 · 뒤에서 도는 중»), 안 읽음은 `core/unread.sessionUnread` 다.
 */
export type SessTab = 'all' | 'wait' | 'work' | 'unread' | 'rest'
export const SESS_TABS: { k: SessTab; t: string }[] = [
  { k: 'all', t: '전체' }, { k: 'wait', t: '내 답 기다림' }, { k: 'work', t: '일하는 중' }, { k: 'unread', t: '안 읽음' }, { k: 'rest', t: '쉼' }
]

type TabFields = Pick<SessionInfo, 'state' | 'lastReplyAt' | 'readAt' | 'bg' | 'queue'>

/** «내 답을 기다림» — 승인·질문 카드가 걸려 사람의 답을 기다린다. 상황판 띠 · 세션 창 탭 · «다음 기다리는 세션» 단축키가 이 하나를 쓴다 */
export function isWaiting(x: Pick<SessionInfo, 'state'>): boolean { return x.state === 'awaiting_input' }

/** 이 세션이 드는 탭(전체 빼고 하나) */
export function sessTabOf(x: TabFields): Exclude<SessTab, 'all'> {
  if (isWaiting(x)) return 'wait'
  const lock = sessLocked(x)
  if (lock === '일하는 중' || lock === '뒤에서 일하는 중') return 'work'
  if (sessionUnread(x.lastReplyAt, x.readAt)) return 'unread'
  return 'rest'
}
export function tabMatch(x: TabFields, tab: SessTab): boolean { return tab === 'all' || sessTabOf(x) === tab }
/** 탭마다 몇 개인가 — `all` 은 전체 */
export function tabCounts(list: TabFields[]): Record<SessTab, number> {
  const c: Record<SessTab, number> = { all: list.length, wait: 0, work: 0, unread: 0, rest: 0 }
  for (const x of list) c[sessTabOf(x)]++
  return c
}

/**
 * «내 답을 기다리는» 세션들 — 최근에 움직인 것부터(같으면 id 순 · 차례가 흔들리지 않게).
 * `known` 을 주면 그 봇의 세션만(레일에 없는 봇의 세션은 갈 데가 없다).
 */
export function waitingOrder<S extends Pick<SessionInfo, 'id' | 'botId' | 'state' | 'lastActivity'>>(sessions: S[], known?: (botId: string) => boolean): S[] {
  return sessions.filter((x) => isWaiting(x) && (!known || known(x.botId))).sort((a, b) => b.lastActivity - a.lastActivity || a.id.localeCompare(b.id))
}
/**
 * 다음으로 뛸 기다리는 세션 — 지금 세션이 목록에 있으면 그다음 것(끝이면 처음으로 돈다), 없으면 맨 앞.
 * 기다리는 세션이 지금 세션 하나뿐이면 그 세션을 돌려준다(그 카드로 초점만 옮긴다). 하나도 없으면 null.
 */
export function nextWaiting(ids: string[], cur?: string | null): string | null {
  if (!ids.length) return null
  const i = cur ? ids.indexOf(cur) : -1
  return ids[(i + 1) % ids.length]
}

/**
 * DX · **«확인 기다림»** (2026-11-29 Dave: *«내 답 기다림 뿐만 아니라 '확인 기다림' 항목 [읽지 않은 끝난 업무]를 초록색 박스로 추가해줘»*).
 *    끝났는데(일하는 중·내 답 기다림이 아님) 내가 아직 안 본 답이 있는 **채팅** 세션 — 세션 창 «안 읽음» 탭과 같은 판정(`sessTabOf`)이다.
 * 🔴 자동화 세션(루틴 · 소통 · 채널 · 봇끼리)은 뺀다 — 아무도 안 읽는 루틴 답이 띠를 덮는다(10/19 «루틴 세션은 루틴마다 하나»).
 *    폴더의 안 읽음 수(`App` 의 `unreadSess`)도 채팅만 센다. 같은 원천을 쓴다.
 * 차례는 최근에 답이 온 것부터(같으면 id 순). `known` 을 주면 레일에 있는 봇의 세션만.
 */
export function unreadOrder<S extends TabFields & AreaFacts & Pick<SessionInfo, 'id' | 'botId'>>(sessions: S[], known?: (botId: string) => boolean): S[] {
  return sessions.filter((x) => sessArea(x) === 'chat' && sessTabOf(x) === 'unread' && (!known || known(x.botId)))
    .sort((a, b) => (b.lastReplyAt ?? 0) - (a.lastReplyAt ?? 0) || a.id.localeCompare(b.id))
}

/**
 * RB · **«진행 중»** (2026-12-04 Dave: *«왼쪽 상단에 현재는 기다리는 것, 완료된것까지 보이는데, 진행 중인것도 보여주면 좋겠어»* → 카드 답 *«각각 따로 주황색 띠를 하나 더 줘»*).
 *    지금 일하는 중이거나 뒤에서 일하는 중인 **채팅** 세션 — 세션 창 «일하는 중» 탭과 같은 판정(`sessTabOf` 의 work)이다.
 * 🔴 자동화 세션(루틴 · 소통 · 채널 · 봇끼리)은 뺀다 — «확인 기다림» 과 같은 규칙(사람이 시킨 일만 띠에 선다).
 * 차례는 이번 턴을 최근에 시작한 것부터(없으면 마지막 움직임 · 같으면 id 순). `known` 을 주면 레일에 있는 봇의 세션만.
 */
export function runningOrder<S extends TabFields & AreaFacts & Pick<SessionInfo, 'id' | 'botId' | 'lastActivity' | 'turnStartedAt'>>(sessions: S[], known?: (botId: string) => boolean): S[] {
  const t = (x: S) => x.turnStartedAt ?? x.lastActivity
  return sessions.filter((x) => sessArea(x) === 'chat' && sessTabOf(x) === 'work' && (!known || known(x.botId)))
    .sort((a, b) => t(b) - t(a) || a.id.localeCompare(b.id))
}
