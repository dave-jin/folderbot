/** Folder Bot — 호스트·클라이언트가 공유하는 순수 타입 (Electron/DOM 의존 없음) */
import type { MoveTo } from './loose'
import type { FocusLast, FocusTimer } from './focus'
import type { FocusCfg } from './focusCfg'
import type { Draft } from './draft'
import type { AskMark } from './askMark'
import type { DocReq } from './docReq'
import type { BgTask } from './bgTasks'
import type { AlarmRef, NotifyPrefs } from './alarms'

export type SessionState = 'idle' | 'running' | 'awaiting_input' | 'done' | 'error'

export type SessionEvent =
  | { kind: 'user_sent' }
  | { kind: 'permission_requested' }
  | { kind: 'input_provided' }
  | { kind: 'result_received'; isError: boolean }
  | { kind: 'process_exited'; code: number | null }
  | { kind: 'stream_activity' }
  | { kind: 'acknowledged' }

export type Vendor = 'claude' | 'codex'
/**
 * 권한 모드 — Claude Code CLI 의 `--permission-mode` 값 그대로다.
 * EB · `auto` = «자동»(Claude 가 권한을 판단 · CLI 2.1.322 실측) · `default` = «수동»(바꾸기 전에 늘 묻기). 화면 이름은 `core/permPolicy.PERM_MODE_MENU`.
 * 🔴 저장된 `default` 를 `auto` 로 옮기지 않는다 — 이름만 «수동» 으로 바뀐 것이고, 조용히 옮기면 권한이 풀린다.
 */
export type PermissionMode = 'default' | 'acceptEdits' | 'plan' | 'bypassPermissions' | 'dontAsk' | 'auto'

/** 폴더 규칙 (루트 CLAUDE.md 의 ```yaml folder-rules 블록) */
export interface FolderRules {
  preset: 'para' | 'johnny-decimal' | 'custom'
  roles: { inbox: string[]; active: string[]; reference: string[]; archive: string[] }
  naming: { project?: string }
  harness: string[]
  /** 폴더명 `날짜_타입-이름` 의 타입 목록 — 없으면 core/botName 의 기본 목록 */
  types?: string[]
}

export interface Candidate {
  /** 루트 기준 상대 경로 */
  rel: string
  name: string
  /** PARA 범주 등 1단계 폴더명 */
  section: string
  harness: boolean
  mtime: number
  active: boolean
}

export interface BotConfig {
  vendor?: Vendor
  /** 코드 세션의 작업 폴더(cwd) — 볼트 밖 `~/dev/…` 를 가리킨다. 참조 폴더와 다르다(BC) */
  repo?: string
  /**
   * 참조 폴더 (BC · 2026-09-27) — 볼트 기준 상대 경로 목록, 최대 5개. 봇이 **읽으려고** 붙이는 폴더다.
   * 🔴 작업 폴더(cwd)는 바꾸지 않고 `--add-dir` 로만 붙인다. 예전 D 는 `repo` 를 재사용해 cwd 가 옮겨갔다.
   */
  refs?: string[]
  candidate?: boolean
  color?: string
  routines?: RoutineDef[]
}

export interface RoutineDef {
  name: string
  cron: string
  prompt: string
  vendor?: Vendor
  /** 사람이 없을 때 승인 정책: readonly · folder(폴더 안 쓰기 허용) · auto(EB · Claude 가 권한을 판단 — `--permission-mode auto`) · always(기본 · routines.ts DEFAULT_ROUTINE_APPROVE) */
  approve?: 'readonly' | 'folder' | 'auto' | 'always'
  push?: boolean
  /** 꺼 두면 스케줄에 안 건다 — 지우지 않고 잠시 멈추는 길 (AA-4). 없으면 켜진 것으로 본다 */
  enabled?: boolean
  /**
   * BR-2 · 실패하면 10분 뒤 한 번 다시 — **기본 켬**, `false` 로 끈다(2026-11-16 Dave «전부 기본 켬» · 10/9 의 «기본 끔» 을 뒤집었다).
   * 판정은 `core/routineRetry` 의 `retryOn()` 한 곳 — `r.retry === true` 로 직접 보지 않는다.
   */
  retry?: boolean
  /** BR-2 · 호스트가 꺼져 있어 놓친 회차를 켜질 때 한 번 보충한다(6시간 안) — 기본 켬, false 로 끈다 */
  catchup?: boolean
  /**
   * 이 루틴이 찾은 할 일 — `add` 는 바로 정식 봇 줄로, 없거나 `propose` 면 제안으로(기본).
   * `.bot.yml` 에 사람이 적는다(2026-12-26 Dave · 기업문의 챙기기). `approve` 처럼 봇의 루틴 도구로는 못 바꾼다.
   */
  todo?: 'add' | 'propose'
  /**
   * 🔴 아래 둘은 **저장하지 않는다** — 스케줄러가 매번 새로 채워 화면으로 보내는 값이다(AA-1).
   * `.bot.yml` 에 새면 다음에 읽을 때 «지난 오류» 가 살아 있는 것처럼 보인다. 저장 직전에 `stripRuntime()` 로 턴다.
   */
  lastError?: string
  nextRun?: number
}

/** 화면용 값(lastError·nextRun)을 턴다 — `.bot.yml` 에는 사람이 적은 것만 남는다 */
export function stripRuntime(r: RoutineDef): RoutineDef {
  const { lastError: _e, nextRun: _n, ...rest } = r
  return rest
}

export interface Bot {
  id: string
  /** 루트 기준 상대 경로 · 오케스트레이터는 '' */
  rel: string
  abs: string
  name: string
  /** 레일 표시 이름 — 폴더명에서 파생(core/botName) · `display_name:` 으로 덮음. 정렬·검색·rel 은 여전히 `name` */
  displayName: string
  /** 폴더명의 타입 조각(강의·컨설팅…) — 목록에 있을 때만 */
  kind?: string
  /** 폴더명의 날짜 — 표시용 마감 칩 */
  due?: { date: string; precision: 'day' | 'month' | 'year' }
  /** CK-1 · 이 폴더 todo.md 의 안 끝난 줄 중 가장 이른 마감(`📅`) — 레일 «마감일» 정렬은 줄 마감이 폴더 마감보다 먼저 본다 */
  todoDue?: string
  section: string
  color: string
  orchestrator: boolean
  startedAt: number
  vendor: Vendor
  repo?: string
  /** 참조 폴더의 절대 경로 (BC) — `.bot.yml refs` 를 볼트 루트 기준으로 푼 것 */
  refs?: string[]
  routines: RoutineDef[]
  /** 레일 맨 위 「고정」 칸에 두는 봇 — 최대 3개 (루프 3/10) */
  pinned?: boolean
  /** 레일 자리를 누가 정했나 (A) — `user` 는 끌어 놓은 자리라 `bots_reorder` 가 못 건드린다 · `orchestrator` 는 도구가 놓은 자리 */
  orderedBy?: 'user' | 'orchestrator'
}

export interface SessionInfo {
  id: string
  botId: string
  name: string
  /**
   * 이 세션을 도는 에이전트 (2026-09-13 Dave 재정의).
   * 🔴 **벤더는 폴더가 아니라 세션의 성질이다** — 한 폴더에 Claude 세션과 Codex 세션이 **섞여** 산다.
   *    그래서 회사 표식도 왼쪽 폴더 레일이 아니라 **세션 목록**에 붙는다.
   * ⚠ 안 주면 봇의 값(= 폴더를 시작할 때 고른 것)을 따른다 — 옛 세션 파일에는 이 칸이 없다.
   */
  vendor?: Vendor
  state: SessionState
  cliSessionId: string | null
  createdAt: number
  lastActivity: number
  alive: boolean
  hibernated: boolean
  pending: PermissionRequest[]
  lastError?: string
  routine?: string
  /** 봇의 «🤝 소통» 세션 — 봇끼리 오가는 말은 모두 여기로 온다(봇마다 하나 · 2026-10-02) */
  comm?: boolean
  /** 다른 봇이 보내서 열린 세션(옛 «위임 ·» · «요청 ←») — 세션 정리의 «봇끼리» 판정 */
  delegated?: boolean
  /** ON · 이 세션에 일을 맡긴 봇 id(`bot_send`·`orch_ask` 가 연 소통·위임 세션) — 오케스트레이터 «작업» 목록이 «내가 맡긴 일» 을 가른다 */
  delegatedFrom?: string
  /** OS · 오케스트레이터가 맡긴 마지막 턴의 답 요약 — 작업 카드 밑(`core/oneThread`) */
  replySum?: ReplySum
  /** OT · 권하는 프로젝트 — 사람이 아직 안 골랐을 때만 온다(`core/placeGuess`) */
  guess?: { to: string; why: string }
  /** OT · 프로젝트 없는 대화 — `botId` 는 오케스트레이터지만 오케스트레이터의 대화가 아니다(`core/loose`) */
  loose?: boolean
  /** OT · 하던 일이 끝나면 옮길 자리 */
  moving?: MoveTo
  /** PO · 이 세션이 맡은 할 일의 번호(todo.md 줄의 `t:`) — 상태는 `core/taskSess` 가 셈한다 */
  task?: string
  /** GD · 할 일을 넘겨 열었지만 아직 안 보낸 세션 — `fill` 시킬 말을 짓는 중 · `ready` 입력칸에 채워 뒀다(사람이 고쳐서 보낸다) */
  unsent?: 'fill' | 'ready'
  /** BQ-4 · 연결(Bridge) 채널 세션이면 상대 id */
  channel?: string
  /** DB · `folderbot ask` 로 온 편지 표시 — 묻는 중·답함이면 화면이 맨 위로 올린다(`core/askMark`) */
  asks?: AskMark[]
  /** CC · 사람이 이어받아 채팅으로 옮긴 자동 세션 — 자동 정리에서 빠진다(`core/autoArea`) */
  adopted?: boolean
  /** CC · 갈아탄 옛 채널 · 봇마다 하나만 남긴 소통의 나머지 — 자동화 영역에 남고 7일 뒤 정리 */
  exChannel?: boolean
  exComm?: boolean
  /** 호스트가 들고 있는 대기 말 — 다른 봇이 보낸 말이 이 세션이 일하는 중에 오면 끝날 때까지 기다린다 */
  queue?: QueuedMsg[]
  /** CL-1 · 사람이 멈춰 대기 말을 붙잡아 둔 세션 */
  held?: boolean
  /** CL-1 · 사람이 멈춘 턴 — 다음 사람 말이 지운다 */
  stopped?: { at: number }
  /** 지금 하는 일 한 줄 (도구명 · 요약 / 생각 중 / 답 쓰는 중) */
  activity?: string
  /**
   * AB · **지금 돌고 있는 도구 한 개** (2026-09-23). 「생각 중」과 「남을 기다리는 중」을 가르는 유일한 단서다 —
   * 판정은 `core/waiting.holderOf()` 가 하고(순수), 여기서는 **사실만** 적어 보낸다. 턴이 끝나거나 답이 오면 지운다.
   */
  inflight?: { name: string; summary?: string; since: number }
  /** S · 마지막으로 **봇이 낸 말**의 시각 — 이것과 `readAt` 의 크기 비교 하나가 «안 읽음» 이다 (`core/unread`) */
  lastReplyAt?: number
  /** S · 내가 **맨 아래까지 봤다**고 적은 시각. 볼트에 남아 기기를 가로질러 같다 */
  readAt?: number
  /** 턴이 끝난 뒤에도 돌고 있는 백그라운드 서브에이전트 수 — 회수·업데이트 적용은 이게 0 일 때만 */
  bg?: number
  /** 이번 턴 시작 시각 — 경과 시간은 이걸로 잰다 */
  turnStartedAt?: number
  /** J-4 · 마지막 rondo_open/reveal — 그 순간 화면이 다른 봇을 보고 있었거나 끊겼어도 돌아오면 연다(`core/docReq`) */
  docReq?: DocReq
  model?: string
  effort?: string
  permissionMode?: PermissionMode
  /** 컨텍스트 사용량 — 마지막 턴의 입력 토큰(캐시 포함) / 창 크기 */
  ctx?: { used: number; window: number }
  /** CF-2 · CLI init 이 알려 준 슬래시 명령 수 — 바뀌면 화면이 `/` 메뉴를 다시 받는다 */
  slashN?: number
  /** 모델·노력·모드를 바꿨는데 턴이 도는 중이라 다음 턴부터 적용 */
  restartPending?: boolean
  /**
   * EB · 살아 있는 워커가 **실제로** 도는 권한 모드 — CLI 가 `system/init`·`system/status` 로 말해 준 값(없으면 모른다).
   * 저장된 값(`permissionMode`)과 다를 수 있다: 모드를 안 정한 세션은 지금의 «새 채팅 기본 권한» 을 따라 뜬다(워커가 없으면 다음에 뜰 모드).
   */
  liveMode?: PermissionMode
  /** EB · 도는 중에 모드를 바꿨을 때 — `now` 워커에 바로 적용됨(set_permission_mode) · `next` 이 턴은 호스트가 대신 답하고 다음 워커부터. 턴이 끝나면 지운다 */
  modeApplied?: 'now' | 'next'
}

/** 슬래시 자동완성 항목 — 스킬(.claude/skills) · 명령(.claude/commands) · CLI 내장 */
export interface SlashCmd {
  name: string
  desc: string
  kind: 'skill' | 'command' | 'cli'
  scope: 'folder' | 'root' | 'user' | 'cli'
}

/** 하네스 — 이 폴더에서 실제로 쓸 수 있는 지침·스킬·커넥터 */
export type HarnessScope = 'folder' | 'root' | 'user' | 'builtin'
export interface HarnessItem { name: string; desc: string; scope: HarnessScope; kind: 'skill' | 'mcp' }
export interface HarnessRow {
  rel: string
  name: string
  section: string
  /** Claude Code 가 읽는 지침 */
  claudeMd: boolean
  /** Codex 가 읽는 지침 */
  agentsMd: boolean
  skills: number
  mcp: number
  by: Record<HarnessScope, number>
}
export interface HarnessDetail extends HarnessRow { skillList: HarnessItem[]; mcpList: HarnessItem[] }
/** EA · 봇이 부를 수 있는 에이전트 정의 한 개(`.claude/agents/<이름>.md`) — 읽기만 한다 */
export interface AgentDef { name: string; desc: string; scope: 'folder' | 'user'; model?: string }

/** 호스트 대기열의 말 한 개 — `from` 은 보낸 봇 id */
/** `origin` — 이 말이 나가 시작하는 턴의 출처(core/turnGuard). 비면 'bot' */
export interface QueuedMsg {
  text: string; from: string; fromName?: string; t: number; origin?: import('./turnGuard').TurnFrom
  /** BQ-4 · 편지 묶음이면 그 편지 id 들 — 큐에서 편지끼리는 한 턴에 묶여 나가고, 두 번 넣지 않는 판정에도 쓴다 */
  letters?: string[]
  /** BU · 폴더 봇 보고 묶음 — 편지처럼 큐에서 한 턴에 묶인다 */
  reports?: boolean
  /** 급한 편지 — 큐 맨 앞(앞선 급한 것들 뒤) */
  urgent?: boolean
  /** CN · «Dave 말» 편지 묶음이 이 턴에서 연 도구 — 다른 편지와 한 턴에 섞지 않는다 */
  grant?: string[]
}

export interface PermissionRequest {
  requestId: string
  toolName: string
  displayName: string
  description: string
  input: Record<string, unknown>
  suggestions: unknown[]
  /** AskUserQuestion 이면 true */
  ask?: boolean
  /**
   * 미뤄진 질문(`tool_deferred`)이면 true — CLI 는 턴을 이미 끝냈으므로 채팅을 보내도 된다.
   * 호스트가 그 글로 질문을 닫는다(2026-10-02). `control_request` 로 온 질문은 CLI 가 답을 기다리는 중이라 false.
   */
  deferred?: boolean
}

/** 대화 항목 — 화면이 그리는 단위 */
export type ChatItem =
  | { id: string; t: number; kind: 'user'; text: string; /** J-4 · 어느 기기에서 보냈나 */ from?: { device: string; main: boolean; tier: 'desktop' | 'phone' | 'browser' }; /** EC · 턴을 멈추지 않고 도는 중에 끼워 넣은 말(`priority: "next"`) — 화면이 «끼워 넣음» 표시를 단다 */ steer?: boolean }
  | { id: string; t: number; kind: 'assistant'; text: string; streaming?: boolean }
  | { id: string; t: number; kind: 'tool'; name: string; summary: string; input?: Record<string, unknown>; result?: string; isError?: boolean; parentId?: string }
  | { id: string; t: number; kind: 'thinking'; text: string; streaming?: boolean }
  /** Task/Agent 도구 하나 = 서브에이전트 하나. 자식 도구 줄은 parentId 로 이 id 를 가리킨다 */
  | { id: string; t: number; kind: 'subagent'; name: string; prompt: string; tools: number; last: string; status: 'run' | 'done' | 'error'; result?: string; /** run_in_background — 턴이 끝나도 계속 돈다. 끝은 system/task_notification 이 알린다 */ bg?: boolean; taskId?: string; /** EA · 사람이 이 작업 하나를 멈췄다(`stop_task`) — 상태는 `error` 로 두되(옛 화면이 «끝남» 으로 읽지 않게) 화면은 «멈춤» 이라 적는다 */ stopped?: boolean }
  /** TodoWrite — 세션당 하나(최신)만 남긴다 */
  | { id: string; t: number; kind: 'todos'; items: { content: string; status: 'pending' | 'in_progress' | 'completed'; activeForm?: string }[] }
  | { id: string; t: number; kind: 'system'; text: string }
  | { id: string; t: number; kind: 'result'; ok: boolean; durationMs: number; costUsd?: number; error?: string }
  /** `cards` 는 화면(`core/chatRows`)만 채운다 — 이 턴이 새로 쓴 파일 중 미리보기 카드로 펼칠 것 */
  | { id: string; t: number; kind: 'files'; paths: string[]; cards?: string[] }
  /** CL-1 B · 되감기 — `from`(멈춘 사람 말) 부터 이 줄 앞까지는 CLI 대화에서 빠졌다. 화면은 «이전 시도» 로 접는다 */
  | { id: string; t: number; kind: 'rewind'; from: string }

export interface TodoItem {
  line: number
  done: boolean
  title: string
  desc: string
  by: 'me' | 'bot'
  /** 같은 파일에 제목이 같은 줄이 앞에 몇 개 있나 — 없으면 안 온다. 화면이 둘을 가려 연다 */
  nth?: number
  /** 이 줄 위의 가장 가까운 `## 제목` — 없으면 ''. 화면의 섹션이 된다 (V15) */
  section: string
  /** CK-1 · 줄 끝 `📅 YYYY-MM-DD` — 바깥에서 정해진 날 */
  due?: string
  /** 옛 Akiflow 짝 표식 — 줄 끝 `<!-- ak:ID -->`. 동기화는 12/27 에 뺐고, 남은 표식이 제목에 드러나지 않게 읽고 지키기만 한다 */
  ak?: string
  /** CK-3 · 봇이 제안만 한 줄(`<!-- bot:proposed -->`) — 사람이 [넣기] 하기 전에는 정식 할 일이 아니다 */
  proposed?: boolean
  /** 제안한 날 — 7일 지나면 제안 칸에서 접는다 */
  proposedAt?: string
  /** TP-3 · 세부 파일 id(`<!-- note:ID -->`) — 사진·프롬프트·지난 경위가 `todo.assets/notes/ID.md` 에 있다 */
  note?: string
  /** TP-7 · 끝낸 날(`✅ YYYY-MM-DD`) */
  doneAt?: string
  /** DY · 할 날(`⏳ YYYY-MM-DD` · 옵시디언 Tasks 표기) — 마감(`due`)은 바깥에서 정해진 날, 이것은 내가 하기로 한 날 */
  sched?: string
  /** DY · 할 날의 시각 `HH:MM`(`<!-- at:14:00 -->`) — `sched` 가 있을 때만 뜻이 있다 */
  at?: string
  /** DY · 구글 캘린더에 만든 시간 칸의 id(`<!-- gcal:ID -->`) — 옮기고 지울 때 쓴다 */
  gcal?: string
  /** CS · 바뀌지 않는 줄 번호(`<!-- t:ID -->`) — 시각을 정한 줄에만 있다 */
  id?: string
  /** TS · 나중으로 미룬 일(`<!-- someday -->`) */
  someday?: boolean
  /** TD · 중요(`⏫`) · 본문 끝의 `#태그` 들 */
  flag?: boolean
  tags?: string[]
  /** RP · 반복(`<!-- rep:… -->`) — `core/repeat` 의 규칙 글 */
  rep?: string
}

export interface AuthState {
  /** loggedin · loggedout · unreadable(이 문맥에선 못 읽음) · unknown */
  verdict: 'loggedin' | 'loggedout' | 'unreadable' | 'unknown'
  email?: string
  plan?: string
  checkedAt: number
  reason?: string
  /** login = 키체인 로그인 · token = setup-token 장기 토큰 */
  mode?: 'login' | 'token'
  /**
   * 키체인에 **쓸 수 있는 로그인**이 있나 — 장기 토큰을 빼고 따로 물어본 답이다.
   * 🔴 이 값이 참이면 워커에 `CLAUDE_CODE_OAUTH_TOKEN` 을 **안 넣는다**: 토큰이 있으면 CLI 가
   *    claude.ai 커넥터(MCP) 로딩을 통째로 건너뛴다(`session.ts` 의 `cleanClaudeEnv` 머리말).
   */
  keychain?: boolean
}

/** `event` 일정 · `task` 시간을 잡은 할 일 · `day` 아침 모음 · `focus` 포커스 모드 · `habit` 습관 (AL · HB · 2026-12-27) */
export type NotifyKind = 'awaiting' | 'done' | 'error' | 'todo' | 'routine' | 'event' | 'task' | 'day' | 'focus' | 'habit'

export interface NotifyEvent {
  id: string
  t: number
  kind: NotifyKind
  botId: string
  sessionId?: string
  title: string
  body: string
  read: boolean
  /** AL · 무엇의 알림인가 — 누르면 여는 창이 쓴다 */
  ref?: AlarmRef
  /** 이 알림은 맥 배너를 띄우지 않는다(종류를 껐거나 조용한 시간) */
  mac?: false
}

/** SSE 프레임 */
export type Frame =
  | { ev: 'hello'; version: string; serverTime: number; /** BJ · 화면 판 지문 */ build?: string }
  | { ev: 'bots'; bots: Bot[]; /** A · 오케스트레이터가 순서를 바꿨다 → 그 기기의 레일 정렬을 «직접» 으로 */ reorderedBy?: 'orchestrator' }
  | { ev: 'sessions'; botId: string; sessions: SessionInfo[] }
  | { ev: 'chat'; sessionId: string; item: ChatItem; replace?: boolean }
  /** EA · 맡긴 일 한 줄이 생기거나 바뀌었다(`core/bgTasks`) — 전체 목록은 대화를 받을 때(`/sessions/:id/chat`) 함께 온다 */
  | { ev: 'task'; sessionId: string; botId: string; task: BgTask }
  | { ev: 'state'; sessionId: string; botId: string; state: SessionState }
  | { ev: 'activity'; sessionId: string; botId: string; activity: string; turnStartedAt?: number }
  | { ev: 'permission'; sessionId: string; botId: string; req: PermissionRequest }
  | { ev: 'notify'; n: NotifyEvent }
  | { ev: 'auth'; auth: AuthState }
  | { ev: 'todo'; botId: string; items: TodoItem[] }
  | { ev: 'files'; botId: string }
  /** 에이전트가 문서 창을 열거나(rondo_open) 그 기기의 Finder 로 보여 달라(rondo_reveal) — turn 은 그 세션의 턴 시각(한 턴에 한 번) */
  | { ev: 'doc'; botId: string; sid: string; rel: string; action: 'open' | 'reveal'; turn: number; /** J-3 · 요청이 온 기기 — 그 기기만 연다 */ device?: string; /** J-4 · 요청 시각 — 세션의 `docReq` 와 같은 열쇠 */ at: number }
  | { ev: 'inbox'; count: number }
  /** BQ-9 · 연결(Bridge) 화면을 다시 읽어라 — 편지 들어옴·보냄·끊김·설정. 내용은 싣지 않는다(`GET /api/bridges`) */
  | { ev: 'bridges' }
  /** DR · 입력창 초안이 바뀌었다 — 같은 세션을 연 다른 기기가 받아 이어 쓴다. 보내서 비우면 draft 는 null */
  /** OT · 대화가 다른 봇으로 옮겨 갔다 — 그 대화를 보던 화면이 주소를 따라 옮긴다 */
  | { ev: 'moved'; sid: string; from: string; to: string; loose?: boolean }
  | { ev: 'draft'; botId: string; sid: string; draft: Draft | null; by: string }
  /** FM · 포커스 모드가 바뀌었다 — focus 가 null 이면 꺼졌다. `last` 는 끝났지만 아직 안 고른 집중 · `ear` 는 소리를 낼 화면. 재접속 때는 `/api/state` 로 맞춘다 */
  | { ev: 'focus'; focus: FocusTimer | null; last: FocusLast | null; ear: string }
  /** FM · 포커스 모드 설정 */
  | { ev: 'focuscfg'; cfg: FocusCfg }
  /** UN · 칸 순서가 바뀌었다 — 다른 기기도 바로 따른다 */
  | { ev: 'cols'; cols: string }
  /** AL · 알림 설정이 바뀌었다 */
  | { ev: 'prefs'; prefs: NotifyPrefs }
  /** DY · «오늘» 이 바뀌었다(Inbox 할 일 · 습관 · 캘린더) — 값은 안 싣는다. 화면이 `/api/today` 를 다시 읽는다 */
  | { ev: 'today' }
  /** UN · 그 폴더의 문서 속 할 일이 바뀌었다 */
  | { ev: 'doctodo'; botId: string }

export const STATE_LABEL: Record<SessionState, string> = {
  idle: '쉼', running: '일하는 중', awaiting_input: '내 답 기다림', done: '끝났어요', error: '문제 있어요'
}

// CN · 판과 주황 예약은 `core/botColor` 한 곳에 있다(2026-10-16)
export { PALETTE_HEX as BOT_COLORS, ORCH_COLOR } from './botColor'
export const DEFAULT_PORT = 7373

/** OS · 작업 카드 밑 답 요약 — `wait` 앞 세 줄을 세우고 Haiku 를 기다림 · `llm` Haiku 요약 · `head` 앞 세 줄(짧은 답 · Haiku 실패) */
export type ReplySum = { at: number; lines: string[]; via: 'wait' | 'llm' | 'head'; full: string }
