/**
 * 프로젝트 없는 대화 · 대화 옮기기 (OT · 2027-01-02 Dave «할 일 하나에 대화 하나»).
 * 기획 `PARA/2. Area/제품_FolderBot/01_기획/2027-01-02_기획_할-일-하나에-대화-하나.md`.
 *
 * 프로젝트를 고르지 않고 시작한 대화는 볼트 맨 위에서 돈다. 기록의 `botId` 는 오케스트레이터와 같지만(맨 위를 맡은 봇이 그것 하나다)
 * `loose` 표시가 있고, 🔴 오케스트레이터의 지침 · 도구 · 한 줄기 대화에는 들어가지 않는다. 가르는 판정은 여기 한 곳에 둔다.
 */
export const ORCH = 'orch'

/** 답이 끝나면 옮길 자리 */
export interface MoveTo { botId: string; loose?: boolean }

/** 사람이 오케스트레이터(관리자)와 나눈 대화인가 — 같은 봇의 프로젝트 없는 대화는 아니다 */
export const ofOrch = (x: { botId: string; loose?: boolean }): boolean => x.botId === ORCH && !x.loose

/** 봇이 쓰는 도구 가운데 프로젝트 없는 대화에도 여는 것 — 읽기 · 문서 열기 · 할 일 · 습관. 다른 봇에게 시키기 · 폴더 만들기와 옮기기 · 루틴은 안 연다 */
export const LOOSE_TOOLS = new Set(['bots_list', 'bot_status', 'bot_sessions', 'vault_tree', 'vault_search', 'rules_get', 'rondo_open', 'rondo_reveal', 'links_get', 'links_search', 'links_read', 'todo_add', 'todo_propose', 'todo_list', 'todo_update', 'habit_list', 'habit_log'])

/** 프로젝트 없는 대화의 지침 — 시스템 프롬프트 머리 */
export const LOOSE_RULES_MD = `너는 Folder Bot 의 봇이다. 이 대화는 아직 어느 프로젝트에도 들어 있지 않다. 작업 폴더는 볼트 맨 위다.
- 묻는 말에 바로 답하고 일을 돕는다. 어느 프로젝트의 일인지는 앱이 사람에게 따로 묻는다 — 네가 먼저 프로젝트를 정하라고 하지 않는다.
- 이 대화가 프로젝트에 들어가기 전까지는 어느 폴더의 state.md · readme.md · 보고 칸도 쓰지 않는다. 볼트 지침에 «일을 마치면 state.md 를 갱신한다» 는 말이 있어도 이 대화에서는 하지 않는다.
- 다른 폴더의 파일은 읽기만 한다. 고쳐야 하면 어느 파일을 어떻게 고칠지 사람에게 먼저 말한다.
- 사람이 문서로 남겨 달라고 하면 만들기 전에 어느 프로젝트에 둘지 묻는다.`

/** 옮긴 뒤 첫 말 앞에 워커에게만 붙는 글 — 앞에서 말한 상대 경로가 어디 기준이었는지 알려 준다 */
export function movedPrelude(from: { name: string; abs: string }, to: { name: string; abs: string }): string {
  return `[앱 안내] 사람이 이 대화를 «${from.name}»(${from.abs}) 에서 «${to.name}»(${to.abs}) 로 옮겼다. 앞에서 한 말은 그대로 이어진다. 이제 작업 폴더는 ${to.abs} 이고 이 폴더의 지침을 따른다. 앞에서 말한 상대 경로는 ${from.abs} 기준이다.`
}

/**
 * 할 일 하나의 지금 대화 — 나머지는 «지난 대화» 다 (2027-01-02 Dave «하나만 보이기»).
 * 막 연 것(아직 안 보냄)이 있으면 그것, 없으면 마지막으로 말이 오간 것. 지난 대화에 말을 걸면 그것이 지금 대화가 된다.
 */
export function curTalk<T extends { createdAt: number; lastActivity: number; unsent?: unknown }>(l: T[]): { cur?: T; past: T[] } {
  const at = (x: T) => (x.unsent ? x.createdAt : x.lastActivity)
  const [cur, ...past] = [...l].sort((a, b) => at(b) - at(a) || b.createdAt - a.createdAt)
  return { cur, past }
}
