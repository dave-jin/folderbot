import { readOps } from '../core/todoCli'
import type { ListWhen } from './taskTools'
import { replanText } from '../core/replan'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { secretAt } from './outside'
import type { BotMoved, Registry } from './registry'
import { ORCH_ID } from './registry'
import { INBOX_ID } from '../core/day'
import { LOOSE_TOOLS } from '../core/loose'
import type { Host } from './host'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { relUnder } from '../core/paths'
import { stripRuntime, type Bot, type RoutineDef } from '../core/types'
import { WHEN_EXAMPLES, confirmLine, describeCron, formatNext, isOnce, onceDone, parseWhen, sameOnce } from '../core/when'
import { turnBlock, daveSaidOf, daveSaidLine, ORCH_GRANTABLE } from '../core/turnGuard'
import { asksTodo, lastHumanText, newTodoId } from '../core/todo'
import type { DocReq } from '../core/docReq'
import { changeWhat } from '../core/routineBoard'
import { retryOn } from '../core/routineRetry'
import { renderBoardMd } from '../core/contextBoard'

interface Rpc { jsonrpc: '2.0'; id?: number | string; method?: string; params?: Record<string, unknown> }
type Tool = { name: string; description: string; inputSchema: Record<string, unknown> }
const obj = (props: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties: props, required })

/** 주기를 못 읽었을 때 봇에게 돌려줄 말 — **지어내지 말고 사람에게 물어라** 를 분명히 한다 */
function whenProblem(w: Exclude<ReturnType<typeof parseWhen>, { ok: true }>): Record<string, unknown> {
  if ('ask' in w) return { ok: false, ask: w.ask.q, options: w.ask.options.map((o) => ({ label: o.label, when: o.text })), note: '뜻이 갈려서 저장하지 않았어요. 사람에게 물어보고 고른 쪽을 사람 말로 다시 주세요 — cron 식을 지어내지 마세요' }
  return { ok: false, error: w.error, examples: w.examples, note: 'cron 식을 지어내지 말고 사람 말로 다시 주세요' }
}
/**
 * 루틴을 저장하고 스케줄을 다시 건다 — 화면용 값(lastError·nextRun)은 털어서 넣는다.
 * 🔴 BK · 자리는 `registry.saveRoutines` 가 정한다(오케스트레이터 = `.claude/routines.yml`) · 저장 뒤 다시 읽어 확인한다
 */
function saveRoutines(reg: Registry, host: Host, bot: { orchestrator?: boolean; abs: string }, routines: RoutineDef[]): void {
  reg.saveRoutines(bot, routines.map(stripRuntime))
  host.afterBotsChanged()
}

/** 도구 설명에 **「주기는 사람 말로 적는다」**를 분명히 써 둔다 — 안 쓰면 봇이 cron 식을 지어낸다(AA-5) */
/** 2026-11-16 · 실패하면 다시 돌리기는 기본 켬이다 — 봇이 끌 수 있어야 «두 번 하면 안 되는 루틴» 을 스스로 지킨다 */
const RETRY_DESC = '실패한 회차를 10분 뒤 한 번 다시 돌릴지 — **기본 켬**. 같은 일을 두 번 하면 안 되는 루틴(정해진 시각의 게시·발송)은 false 로 끈다. 다시 도는 회차는 «앞 회차가 해 둔 일을 먼저 확인하고 남은 것만» 이라는 한 줄을 받는다.'
const WHEN_DESC ='언제 돌릴지 **사람 말로** 적는다 — 「매일 저녁 8시」·「평일 아침 9시 반」·「두 시간마다」·「매달 1일 아침 9시」. **한 번만** 돌리려면 날짜나 때를 적는다 — 「내일 아침 9시」·「10/20 오후 3시」·「오늘 12:30」·「30분 뒤」·「금요일 오후 3시 한 번」(그 시각에 한 번 돌고 끝난다 · 정해진 시각의 게시·발송은 세션 안에서 기다리지 말고 이것으로 건다). 🔴 cron 식을 지어내지 마라. 뜻이 갈리는 값(「20」)은 저장되지 않고 되묻는 답이 온다 — 그때 사람에게 물어라.'

const COMMON: Tool[] = [
  { name: 'bots_list', description: '활성 봇 목록과 상태(세션 수·확인 대기)를 돌려준다.', inputSchema: obj({}) },
  { name: 'bot_status', description: '봇 하나의 세션 목록·상태·마지막 활동.', inputSchema: obj({ bot: { type: 'string', description: '봇 이름 또는 id' } }, ['bot']) },
  { name: 'bot_sessions', description: '봇의 세션 하나의 최근 대화(요약)를 읽는다.', inputSchema: obj({ bot: { type: 'string' }, session: { type: 'string', description: '세션 이름 또는 id (생략 시 최근)' }, limit: { type: 'number' } }, ['bot']) },
  { name: 'vault_tree', description: '루트 폴더 구조. dir(상대 경로)·depth.', inputSchema: obj({ dir: { type: 'string' }, depth: { type: 'number' } }) },
  { name: 'vault_search', description: '파일·폴더 이름 부분일치 검색 (최근 수정순).', inputSchema: obj({ query: { type: 'string' }, limit: { type: 'number' } }, ['query']) },
  { name: 'rules_get', description: '폴더 규칙(역할·naming·하네스 판정)을 돌려준다.', inputSchema: obj({}) },
  // 문서 창 (C · 2026-09-19) — 사용자가 보고 있는 화면의 문서 창에 연다 / 그 기기의 Finder 로 보여 준다. ⚠ 한 턴에 한 번만 먹는다(화면이 억제)
  { name: 'rondo_open', description: '사용자 화면의 문서 창에 파일을 연다(pdf·이미지·md). path 는 이 봇 폴더 기준 상대 경로 또는 절대 경로 — 볼트 밖 파일도 «루트 밖» 표시를 달고 열린다(비밀 자리는 안 열린다). 한 턴에 한 번만 열린다.', inputSchema: obj({ path: { type: 'string' } }, ['path']) },
  { name: 'rondo_reveal', description: '사용자가 보고 있는 기기의 Finder 에서 파일 위치를 보여 준다(호스트가 아니라 그 기기). path 는 봇 폴더 기준 상대 경로 또는 볼트 안 절대 경로.', inputSchema: obj({ path: { type: 'string' } }, ['path']) },
  /**
   * AA-5 · 루틴 도구 (2026-09-22 Dave). 봇은 자기 폴더에 어떤 루틴이 걸렸는지조차 몰랐다.
   * 🔴 **approve 는 일부러 없다.** `approve: always` 는 `approveToMode()` 를 거쳐 `bypassPermissions` 가 된다 —
   *    봇이 스스로 권한을 올리는 길을 열지 않는다. 승인 수준은 사람이 UI 에서만 바꾼다.
   *    EB(2026-11-11) · 선택지에 `auto`(Claude 가 권한을 판단)가 생겼지만 인자는 여전히 없다 — 설명과 `routine_list` 의 값으로만 알린다.
   */
  { name: 'routine_list', description: '이 폴더에 걸린 루틴 목록 — 주기(사람 말)·다음 실행·켜짐·마지막 오류. 루틴이 안 도는 것 같으면 여기부터 본다. 오케스트레이터는 bot 으로 다른 폴더 것도 본다.', inputSchema: obj({ bot: { type: 'string', description: '오케스트레이터만 — 다른 폴더 이름(또는 봇 id)' } }) },
  { name: 'routine_add', description: `이 폴더에 루틴을 새로 건다. when 은 ${WHEN_DESC} prompt 에는 «무엇을 확인하고, 변화가 없으면 어떻게 하라» 까지 적는다. 승인 수준(approve: always 묻지 않고 바로 · auto Claude 가 권한을 판단 · folder 이 폴더 안에서만 · readonly 계획만)은 여기서 못 바꾼다 — 사람이 화면에서 정한다.`, inputSchema: obj({ name: { type: 'string', description: '루틴 이름(이 폴더 안에서 유일)' }, when: { type: 'string', description: '사람 말로 적은 주기' }, prompt: { type: 'string', description: '루틴이 돌 때 보낼 말' }, push: { type: 'boolean', description: '끝나면 폰으로 알릴지' }, retry: { type: 'boolean', description: RETRY_DESC }, bot: { type: 'string', description: '오케스트레이터만 — 다른 폴더의 루틴을 다룰 때 그 폴더 이름(또는 봇 id)' }, why: { type: 'string', description: '오케스트레이터가 다른 봇 루틴을 바꿀 때 필수 — 이유 한 줄(그 폴더 CLAUDE.md 루틴 구역에 남는다)' } }, ['name', 'when', 'prompt']) },
  { name: 'routine_update', description: `루틴을 고친다. 준 값만 바뀐다. when 은 ${WHEN_DESC} 되돌릴 수 있게 **직전 값**을 결과에 담아 준다. 승인 수준(approve · always/auto/folder/readonly)은 여기서 못 바꾼다 — 사람이 화면에서 정한다.`, inputSchema: obj({ name: { type: 'string' }, when: { type: 'string' }, prompt: { type: 'string' }, push: { type: 'boolean' }, enabled: { type: 'boolean', description: '끄면 지우지 않고 잠시 멈춘다' }, retry: { type: 'boolean', description: RETRY_DESC }, bot: { type: 'string', description: '오케스트레이터만 — 다른 폴더의 루틴을 다룰 때 그 폴더 이름(또는 봇 id)' }, why: { type: 'string', description: '오케스트레이터가 다른 봇 루틴을 바꿀 때 필수 — 이유 한 줄(그 폴더 CLAUDE.md 루틴 구역에 남는다)' } }, ['name']) },
  { name: 'routine_run', description: '이 폴더의 루틴 하나를 지금 한 번 돌린다(새 루틴 세션). 루틴이 안 도는지 확인하거나 실패한 회차를 사람이 다시 돌려 달라고 할 때. 결과는 그 세션에 남는다. 오케스트레이터는 bot 으로 다른 폴더 것도 돌린다.', inputSchema: obj({ name: { type: 'string' }, bot: { type: 'string', description: '오케스트레이터만 — 다른 폴더 이름(또는 봇 id)' } }, ['name']) },
  /**
   * 🔴 **BU · orch_report — 답을 기다리지 않는 보고** (2026-10-09 소통 재설계). 폴더 봇이 루트 state.md 에 직접 쓰던 일을 대신한다.
   *    호스트가 5분 동안 모아 오케스트레이터의 소통 세션에 **한 턴으로** 넘긴다(장애·급함은 바로). 세션마다 시간당 20건.
   */
  { name: 'orch_report', description: '오케스트레이터에게 답이 필요 없는 보고를 남긴다 — 끝난 일(done) · 알릴 사실(report) · 장애(incident). 루틴 결과 보고도 이것으로. 호스트가 모아서 넘기므로 바로 답이 오지 않는다. 답이 필요하면 orch_ask 를 쓴다. 한 세션에서 한 시간에 20건까지.', inputSchema: obj({ kind: { type: 'string', enum: ['report', 'done', 'incident'] }, text: { type: 'string', description: '한두 문장 — 무엇이 · 영향 · 제안 행동. 근거 파일 경로를 붙인다' }, urgent: { type: 'boolean', description: '바로 넘겨야 하면' } }, ['kind', 'text']) },
  { name: 'routine_remove', description: '루틴을 지운다. 되돌릴 수 없으므로 **직전 값**을 결과에 담아 준다 — 잘못 지웠으면 그 값으로 routine_add 하면 된다. 오케스트레이터는 bot·why 로 다른 폴더 것도 지운다.', inputSchema: obj({ name: { type: 'string' }, bot: { type: 'string', description: '오케스트레이터만 — 다른 폴더의 루틴을 다룰 때 그 폴더 이름(또는 봇 id)' }, why: { type: 'string', description: '오케스트레이터가 다른 봇 루틴을 바꿀 때 필수 — 이유 한 줄(그 폴더 CLAUDE.md 루틴 구역에 남는다)' } }, ['name']) },
  /**
   * 🔴 **BH · orch_ask — 폴더 봇이 오케스트레이터에게 직접 요청한다** (2026-09-27 Dave).
   *    종전엔 `bot_send` 가 오케스트레이터 전용이라, 봇이 다른 봇의 도움이 필요하면 **사람이** 요청을 오케스트레이터로 옮기고 답을 되옮겼다.
   *    ⛔ 모든 봇에 `bot_send` 를 열지 않는다 — 봇끼리 일을 떠넘기는 고리가 생기고 «제 폴더만 본다» 는 경계가 무너진다.
   *    봇이 여는 길은 **오케스트레이터 한 곳**이고, 다른 봇에 나눠 주는 일은 여전히 오케스트레이터만 한다. 받는 쪽은 고정이라 인자가 없다.
   */
  { name: 'orch_ask', description: '다른 폴더 봇의 도움이 필요하거나 내 권한 밖의 일(폴더 이동·생성 등)이 필요할 때 오케스트레이터에게 요청한다. 받는 쪽은 오케스트레이터로 고정이다. 답은 이 세션으로 돌아온다 — 기다리는 동안 다른 일을 해도 된다. 사람이 시킨 턴이면 호스트가 사람이 마지막으로 친 말을 요청에 붙여 주고, 오케스트레이터는 그 원문이 시킨 폴더 일(만들기·옮기기·켜기·은퇴)을 다시 묻지 않고 한다 — 원문을 text 에 옮겨 적을 필요 없다. 한 세션에서 한 시간에 3건까지. 위임받은 세션·소통 세션에서는 못 쓴다.', inputSchema: obj({ text: { type: 'string', description: '무엇이 필요한지 · 왜 · 어떤 답을 원하는지' } }, ['text']) },
  /**
   * 🔴 CK-3 · 봇은 할 일을 **제안**하고 사람이 정한다 (2026-10-16 Dave «추천대로» · 볼트 `todo-rules`).
   *   `todo_add` 는 사람이 대화에서 «할 일로 적어 줘» 라고 한 턴에서만 정식 줄이 된다 — 그 밖의 턴(봇·루틴·바깥 상대)이 부르면 제안으로 내려간다.
   */
  /* LM · 연결 지도 (2026-11-04) — 이어진 폴더를 보고 · 찾고 · 그 폴더 파일을 읽는다(읽기만). 쓰기·시키기는 orch_ask */
  { name: 'links_get', description: '연결 지도에서 이 폴더(또는 folder)와 이어진 폴더를 본다 — 종류(문서 언급·봇 중계·같은 사람·장소·비슷한 일) · 근거 · 일의 줄기 · 가져다 쓸 파일. «봇 추측»(guess) 은 확인한 사실이 아니다. 다른 폴더 일을 시작하기 전에, 비슷한 일을 했던 폴더가 있는지 볼 때 쓴다.', inputSchema: obj({ folder: { type: 'string', description: '비우면 이 폴더 · 폴더 이름·경로·이름표' } }) },
  { name: 'links_search', description: '연결 지도에서 폴더·사람·장소·주제로 찾는다 — 이름표 · 줄기 이름 · 선의 근거 글(사람·장소 이름 포함)을 본다.', inputSchema: obj({ query: { type: 'string' } }, ['query']) },
  { name: 'links_read', description: '다른 폴더의 파일을 읽는다(읽기만 · 글 파일만 · 민감정보는 가려짐). path 를 비우면 그 폴더의 최근 파일 목록. 그 폴더에 쓰거나 그 봇에게 일을 시킬 일이면 orch_ask 로 부탁한다.', inputSchema: obj({ folder: { type: 'string', description: '폴더 이름·경로·이름표' }, path: { type: 'string', description: '그 폴더 기준 상대 경로 — 비우면 목록' } }, ['folder']) },
  { name: 'todo_add', description: '이 봇 폴더의 todo.md 에 정식 할 일 줄을 쓴다. 사람이 대화에서 «할 일로 적어 줘» 라고 했을 때만 쓴다 — 그 밖에 할 일이 생기면 todo_propose 로 제안한다(사람이 시키지 않은 턴에서 부르면 제안으로 내려간다. `todo: add` 를 켠 루틴의 턴만 바로 들어간다). 봇이 적은 줄로 표시된다.', inputSchema: obj({ title: { type: 'string', description: '한글 15자 이내' }, desc: { type: 'string', description: '설명 — 120자 안으로, 약 N분 · 첫 행동: … 처럼 소요 시간과 첫 행동을 붙인다. 길면 앞부분만 줄에 남고 나머지는 세부 파일로 간다' }, due: { type: 'string', description: '마감 YYYY-MM-DD — 바깥에서 정해진 날(제출일·행사일·약속일)만. 지어내지 않는다' }, for_user: { type: 'boolean', description: '사용자가 할 일이면 true (알림이 간다)' } }, ['title']) },
  { name: 'todo_propose', description: '할 일을 제안한다 — todo.md 에 «제안» 줄로 들어가고 화면 «제안» 칸에 뜬다. 사람이 [넣기] 해야 정식 할 일이 된다. 같은 일이 이미 있으면 새로 제안하지 말고 그 줄 설명에 덧붙이자고 대화에서 말한다. 봇 자신이 다음 세션에 할 일은 여기가 아니라 state.md «다음 작업» 에 쓴다.', inputSchema: obj({ title: { type: 'string', description: '한글 15자 이내' }, desc: { type: 'string', description: '설명 — 120자 안으로: 무엇을 왜 + «— 약 N분 · 첫 행동: …». 길면 앞부분만 줄에 남고 나머지는 그 할 일의 세부 파일(todo.assets/notes)로 간다' }, due: { type: 'string', description: '마감 YYYY-MM-DD — 바깥에서 정해진 날만' } }, ['title']) },
  /** BT · 할 일 읽고 고치기 (2026-12-26) — 폴더 봇은 제 폴더 것만 고친다. 바깥 상대의 채널에서는 읽기만(core/bridges.trustArgs) */
  { name: 'todo_list', description: '할 일을 읽는다. 폴더 봇은 이 폴더 것, 오케스트레이터는 전체(folder 로 좁힌다). 줄마다 key 가 있다 — todo_update 에 그대로 넣는다. late 는 밀린 일, repeat 는 반복, proposed 는 아직 제안.', inputSchema: obj({ when: { type: 'string', enum: ['open', 'today', 'late', 'week', 'done'], description: '기본 open(안 끝난 것 모두) · today 오늘 · late 밀린 것 · week 이레 안 · done 지난 이레에 끝낸 것' }, folder: { type: 'string', description: '오케스트레이터만 — 폴더 이름·경로 · 인박스' }, limit: { type: 'number' } }) },
  /** HB · 습관 (2026-12-27) — 물었을 때만 읽고, 사람이 말한 것만 적는다. 몸무게 같은 개인 기록이라 바깥 상대에게는 열지 않는다(core/bridges · 아래 callTool) */
  { name: 'habit_list', description: '사람의 습관 기록을 읽는다 — 습관마다 목표 · 오늘 · 이번 주 · 지난 28일 중 며칠. 사람이 습관을 물었을 때만 쓴다. 화면과 같은 셈이다. 하루 빠진 것을 나무라거나 «실패» 라고 하지 않는다. 목표나 설정을 바꾸는 것은 제안만 하고 사람이 플래너 «습관» 에서 정한다.', inputSchema: obj({}) },
  { name: 'habit_log', description: '사람이 «스트레칭 했어» 처럼 직접 말한 습관을 적는다. 말하지 않은 것을 짐작해서 적지 않는다 — 사람이 시킨 턴에서만 된다. amount 를 비우면 그날 목표를 채운 것으로 적는다. small 은 «작게 했다», undo 는 그날 적은 것을 뺀다.', inputSchema: obj({ name: { type: 'string', description: '습관 이름' }, day: { type: 'string', description: 'YYYY-MM-DD · 비우면 오늘' }, amount: { type: 'number', description: '한 양(분 · 번 · 그 습관의 단위)' }, small: { type: 'boolean' }, undo: { type: 'boolean' } }, ['name']) },
  { name: 'todo_update', description: '할 일 하나를 고친다 — 날짜(day)·시각(at) 옮기기 · 걸리는 시간(min) · 끝내기(done) · 나중에(someday) · 반복(repeat) · 세부 내용 끝에 덧붙이기(note). 준 값만 바뀐다. 글을 지우거나 덮어쓰지는 못한다. 반복 할 일을 끝내면 다음 날짜의 일이 생긴다. 폴더 봇은 이 폴더 것만.', inputSchema: obj({ key: { type: 'string', description: 'todo_list 가 준 key' }, day: { type: ['string', 'null'], description: 'YYYY-MM-DD · null 이면 날짜 빼기' }, at: { type: ['string', 'null'], description: '14:30 · null 이면 시각 빼기' }, min: { type: 'number' }, done: { type: 'boolean' }, someday: { type: 'boolean' }, note: { type: 'string' }, repeat: { type: ['string', 'null'], description: '«매주 토» · «매일» · «매달 5일» · null 이면 반복 끄기' } }, ['key']) },
]
const ORCH: Tool[] = [
  { name: 'todo_replan', description: '못 끝낸 일을 빈 시간에 다시 잡는다 — 하루 두 번 도는 정기동기화 루틴이 부른다. 새벽에는 이번 주, 낮에는 남은 오후를 본다. 캘린더 일정과 앞으로 시각을 정해 둔 일은 옮기지 않고, 세 번 넘게 밀린 일은 옮기지 않고 사람에게 묻는다. 사람은 화면에서 한 번에 되돌릴 수 있다. dry:true 면 셈만 하고 아무것도 바꾸지 않는다.', inputSchema: obj({ dry: { type: 'boolean' } }) },
  // RB-4 · 루틴 관리 페이지와 같은 계산 — 정기보고 «⏰ 루틴» 덩이(전체 요약 + 문제 + 고친 것)를 여기서 만든다
  { name: 'routines_overview', description: '모든 봇 루틴의 상태 — 요약 한 줄(지난 보고 뒤 회수·성공·건너뜀·실패·결과 없음·가장 몰린 때·오늘 예정 겹침) · 문제(실패·놓침·결과 줄 없음 · Dave 할 일 표시) · 그동안 바뀐 루틴. 정기보고 브리핑에 «⏰ 루틴» 덩이로 넣는다. since 를 안 주면 지난번 이 도구를 부른 뒤(처음이면 12시간).', inputSchema: obj({ since: { type: 'string', description: 'ISO 시각 — 이 뒤로' }, problemsOnly: { type: 'boolean' } }) },
  // 맥락 상황판 — 화면·할일이(board.md)와 같은 계산. bot 을 주면 그 폴더의 작업과 이야기
  { name: 'context_board', description: '맥락 상황판 — 오늘의 축 · 내가 나설 곳 · 목표마다 작업 진척. 화면·할일이 board.md 와 같은 값. bot 을 주면 그 폴더의 작업과 이야기.', inputSchema: obj({ period: { type: 'string', enum: ['today', 'week'], description: '기본 today(지난 24시간)' }, bot: { type: 'string', description: '폴더 이름·경로·봇 id — 주면 그 폴더의 목표·작업·이야기' } }) },
  { name: 'bots_candidates', description: '봇 후보 폴더(규칙의 active 글롭에 맞는 폴더)를 최근 수정순으로. 하네스 유무·활성 여부 포함.', inputSchema: obj({}) },
  { name: 'bot_start', description: '폴더에서 봇을 시작한다. 하네스가 없으면 깔아 준다. rel 은 루트 기준 상대 경로.', inputSchema: obj({ rel: { type: 'string' } }, ['rel']) },
  { name: 'bot_stop', description: '봇을 정지(휴면)한다. 기록은 남는다.', inputSchema: obj({ bot: { type: 'string' } }, ['bot']) },
  { name: 'bots_reorder', description: '레일(폴더 목록)의 봇 순서를 정한다. order 는 위에서부터 놓을 rel 목록 — 안 준 봇은 기존 차례로 뒤에 붙는다. 모르는 rel 이 하나라도 있으면 실패하고 순서는 그대로다. 사람이 끌어 놓은 봇(bots_list 의 orderedBy=user)은 자리를 지킨다. restore:true 는 처음 순서로 되돌린다.', inputSchema: obj({ order: { type: 'array', items: { type: 'string' }, description: '루트 기준 상대 경로(rel) 목록, 위에서부터' }, restore: { type: 'boolean', description: '처음 순서로 되돌리기' } }) },
  { name: 'bot_retire', description: '봇 폴더를 archive 로 옮기고 은퇴시킨다. ⚠ 사람이 시킨 턴, 또는 «Dave 가 직접 한 말» 이 붙은 요청(그 원문이 이 일을 시켰을 때)에서만.', inputSchema: obj({ bot: { type: 'string' } }, ['bot']) },
  { name: 'folder_create', description: '활성 범주(section)에 새 폴더를 만들고 하네스를 깐다. naming 규칙 적용(이름이 이미 날짜로 시작하면 그대로). ⚠ 사람이 시킨 턴, 또는 «Dave 가 직접 한 말» 이 붙은 요청(그 원문이 이 일을 시켰을 때)에서만.', inputSchema: obj({ section: { type: 'string', description: '만들 칸 — 볼트 규칙(rules_get)의 active 칸 이름 그대로(예: PARA 볼트면 "1. Projects"). 꼭 준다 — 비우면 만들지 않는다(볼트 맨 위에는 안 만든다)' }, name: { type: 'string' }, start: { type: 'boolean', description: '만든 뒤 봇도 시작' } }, ['section', 'name']) },
  { name: 'bot_send', description: '봇에게 지시를 보낸다. session 을 생략하면 그 봇의 «🤝 소통» 세션(봇마다 하나)으로 간다 — 그 세션이 일하는 중이면 큐에서 기다렸다가 차례로 나간다. orch_ask 에 답할 때는 요청 줄 머리의 세션 id 를 session 에 넣어 물어본 세션으로 돌려준다. todo.md 의 할 일을 맡길 때는 task 에 todo_list 가 준 key 를 넣는다 — 그 할 일 이름의 새 세션에서 돌고, 할 일 줄에 상태가 보인다(이미 도는 세션이 있으면 그리로 간다). name 을 주면 그 이름으로 새 세션을 연다(드물게). 결과는 bot_sessions 로 본다. 바깥 상대 채널에서 편지 일을 넘기면, 그 봇의 턴이 끝날 때 결과가 이 채널로 돌아온다 — 원 편지 id 를 re 로 단 done 편지로 돌려준다.', inputSchema: obj({ bot: { type: 'string' }, text: { type: 'string' }, session: { type: 'string' }, name: { type: 'string', description: '따로 새 세션을 열 때만 — 보통은 비운다' }, task: { type: 'string', description: '맡기는 할 일의 key(todo_list) — 할 일을 맡길 때만. 인박스의 일이면 그 폴더로 옮긴 뒤 맡긴다' }, re: { type: 'string', description: '바깥 상대 채널에서만 — 이 일이 어느 편지의 일인지(편지 id). 이 턴의 편지가 하나면 비워도 된다' } }, ['bot', 'text']) },
  { name: 'inbox_list', description: 'inbox 역할 폴더의 항목(폴더·파일)을 나열한다.', inputSchema: obj({}) },
  { name: 'folder_move', description: '루트 안에서 폴더·파일을 옮긴다(되돌리기 스냅샷 남김). 그 폴더(또는 그 안)의 봇은 같은 id·세션째 새 경로로 따라간다 — 다시 bot_start 하지 않는다. ⚠ 사람이 시킨 턴, 또는 «Dave 가 직접 한 말» 이 붙은 요청(그 원문이 이 일을 시켰을 때)에서만.', inputSchema: obj({ from: { type: 'string' }, to: { type: 'string' } }, ['from', 'to']) },
  { name: 'bot_reattach', description: '폴더를 옮겨 목록에서 빠진 옛 봇(이 기능 전에 옮긴 것)을 되붙인다. bot 없이 부르면 미리보기만 — 빠진 봇마다 옛 경로·새 경로·합칠 봇. bot(옛 봇 id)을 주면 그 하나만: 새 경로에 봇이 없으면 옛 봇이 id·세션째 새 경로로 서고, 이미 새 봇이 있으면 옛 세션을 그 새 봇으로 합치고 옛 줄을 뺀다(세션은 지우지 않는다). 사람이 고른 봇만 붙인다.', inputSchema: obj({ bot: { type: 'string', description: '옛 봇 id — 비우면 미리보기' } }) }
]

/**
 * BQ-6 · bridge_send — 연결 상대에게 편지를 쓴다. 상대의 `may_send` 에 든 봇에게만 보인다(기본 오케스트레이터만).
 * 🔴 봇이 우편함 파일을 손으로 쓰지 않게 한다 — 형식·시각·파일 이름 실수를 호스트가 막는다(host/bridge.ts send).
 */
const BRIDGE_SEND: Tool = { name: 'bridge_send', description: '연결(Bridge) 상대에게 편지를 쓴다 — 우편함 from-folderbot/ 에 FBMF 파일을 호스트가 만든다. kind: request(부탁) · reply(답 · re 필수) · report(알릴 사실) · done(끝난 일 · 앞 편지가 있으면 re) · incident(장애) · briefing(정기 브리핑). 본문은 짧게, 긴 자료는 볼트 경로로. 사람 결정이 필요하면 needs_human, 바로 봐야 하면 urgent.', inputSchema: obj({ peer: { type: 'string', description: '상대 id (예: halili)' }, kind: { type: 'string', enum: ['request', 'reply', 'report', 'done', 'incident', 'briefing'] }, title: { type: 'string', description: '한 줄 제목(한글 가능)' }, text: { type: 'string' }, re: { type: 'string', description: '회신이면 받은 편지 id' }, urgent: { type: 'boolean' }, needs_human: { type: 'boolean' } }, ['peer', 'kind', 'text']) }

/**
 * 🔴 DA · 폴더 봇의 연결 채널(바깥 상대가 `folderbot ask --to <폴더>` 로 바로 부른 곳)에서만 여는 `bot_send` — **자기 봇에게만**.
 * 파일을 고쳐야 하는 일을 그 봇의 «🤝 소통» 세션에 넘기는 길이다(채널은 trust 울타리 안이라 직접 못 고친다).
 * 다른 봇으로 넘기면 볼트 규칙 ①(폴더 봇끼리 직접 말하지 않는다)이 무너지므로 호스트가 막는다(callTool 'bot_send').
 */
const BOT_SEND_SELF: Tool = { name: 'bot_send', description: '파일을 고쳐야 하는 일을 이 봇 자신의 «🤝 소통» 세션에 넘긴다(bot 에는 이 봇 이름). 이 채널은 다른 봇에게는 넘길 수 없다 — 다른 폴더가 필요하면 상대에게 오케스트레이터로 다시 물어 달라고 답한다. 소통 세션의 턴이 끝나면 결과가 이 채널로 돌아온다 — 원 편지 id 를 re 로 단 done 편지로 돌려준다.', inputSchema: obj({ bot: { type: 'string', description: '이 봇 자신(이름·경로·id)' }, text: { type: 'string' }, re: { type: 'string', description: '이 일이 어느 편지의 일인지(편지 id) — 이 턴의 편지가 하나면 비워도 된다' } }, ['bot', 'text']) }
export function mcpTools(botId: string, bridge = false, directChannel = false, loose = false): Tool[] {
  if (loose) return COMMON.filter((t) => LOOSE_TOOLS.has(t.name))   // 🔴 OT · 프로젝트 없는 대화는 오케스트레이터 자리에 있어도 오케스트레이터가 아니다
  const base = botId === ORCH_ID ? [...COMMON, ...ORCH] : directChannel ? [...COMMON, BOT_SEND_SELF] : COMMON
  return bridge || directChannel ? [...base, BRIDGE_SEND] : base
}
const canBridge = (host: Host, botId: string): boolean => !!host.bridges?.peersFor(botId).length
/** DA · 이 세션이 폴더 봇의 연결 채널인가(오케스트레이터 채널은 아니다) */
const directChannelOf = (host: Host, botId: string, sid: string): string | null => { const r = sid ? host.sessions.get(sid) : undefined; return r?.channel && r.botId === botId && botId !== ORCH_ID ? r.channel : null }

/** 이 세션이 쓸 수 있는 도구 — 목록과 호출이 같은 판정을 쓴다 */
const toolsFor = (host: Host, botId: string, sid: string): Tool[] => mcpTools(botId, canBridge(host, botId), !!directChannelOf(host, botId, sid), !!sid && notOrch(host, botId, sid))
/** 🔴 OT · 프로젝트 없는 대화도 `/mcp/orch` 로 들어온다. 그 대화를 프로젝트로 옮기거나 지운 뒤 옛 주소로 부르면 «모르는 대화» 가 되므로, 관리자 대화로 확인된 것에만 관리자 도구를 연다 */
const notOrch = (host: Host, botId: string, sid: string): boolean => { const r = host.sessions.get(sid); return !!r?.loose || (botId === ORCH_ID && r?.botId !== ORCH_ID) }

export async function handleMcp(host: Host, botId: string, req: IncomingMessage, res: ServerResponse, body: string, sid = ''): Promise<void> {
  let msg: Rpc
  try { msg = JSON.parse(body) } catch { res.writeHead(400).end(); return }
  const reply = (result: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result })) }
  const error = (code: number, message: string) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code, message } })) }
  if (msg.method === 'initialize') return reply({ protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'folderbot', version: host.version } })
  if (msg.method === 'notifications/initialized' || msg.method === 'ping') { res.writeHead(msg.id === undefined ? 202 : 200, { 'content-type': 'application/json' }); res.end(msg.id === undefined ? '' : JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: {} })); return }
  if (msg.method === 'tools/list') return reply({ tools: toolsFor(host, botId, sid) })
  if (msg.method === 'tools/call') {
    const name = String(msg.params?.name ?? ''); const args = (msg.params?.arguments ?? {}) as Record<string, unknown>
    if (!toolsFor(host, botId, sid).some((t) => t.name === name)) return error(-32601, `이 봇은 ${name} 을 쓸 수 없어요`)
    // BS · 루틴·다른 봇·편지가 시작한 턴에서는 되돌리기 어려운 도구를 거절한다(core/turnGuard)
    const rec0 = sid ? host.sessions.get(sid) : undefined
    const blocked = turnBlock(name, rec0?.turnFrom, rec0?.turnGrant)
    if (blocked) return reply({ content: [{ type: 'text', text: `오류: ${blocked}` }], isError: true })
    try {
      const out = await callTool(host, botId, name, args, sid)
      return reply({ content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 1) }] })
    } catch (e) { return reply({ content: [{ type: 'text', text: `오류: ${(e as Error).message}` }], isError: true }) }
  }
  return error(-32601, 'method not found')
}

/** BU · orch_report 상한 — 세션(없으면 봇)마다 한 시간에 20건 */
const ORCH_REPORT_MAX = 20
const orchReports = new Map<string, number[]>()
/** BH · orch_ask 남용 상한 — 세션마다 한 시간에 3건. 호스트가 켜져 있는 동안만 센다(재시작하면 비운다) */
const ORCH_ASK_MAX = 3
const ORCH_ASK_WINDOW = 60 * 60 * 1000
const orchAsks = new Map<string, number[]>()
/** 검사용 — 세션별 요청 기록을 비운다 */
export function resetOrchAskForTest(): void { orchAsks.clear(); orchReports.clear() }
/** 요청 머리 한 줄 — 오케스트레이터는 이 줄로 «누가 · 어느 세션에서» 를 읽고 `bot_send(bot, text, session)` 으로 답을 돌려보낸다 */
export const orchAskHead = (name: string, botId: string, sid: string): string => `[요청 ← ${name} · ${botId} · ${sid}]`

/** RB-4 · 오케스트레이터가 지난번 routines_overview 를 부른 때 — 정기보고는 «지난 보고 뒤» 를 센다(호스트가 켜져 있는 동안만) */
let lastOverview: number | null = null
/**
 * 🔴 RB-4 · 루틴 도구의 대상 봇 (2026-10-30 Dave: «바로 고치되 고친것을 각 폴더봇이 알도록 claude.md 에 적어두어야 함»).
 *    `bot` 인자는 오케스트레이터만 · 다른 봇 루틴을 **바꿀** 때는 `why` 필수(그 폴더 CLAUDE.md 루틴 구역에 남는다).
 *    `approve`(승인 수준)는 어느 쪽이든 여전히 못 바꾼다 — 스키마에 없다.
 */
export function routineTarget(reg: Registry, callerId: string, a: Record<string, unknown>, mutate: boolean): { bot: Bot; foreign: boolean } {
  const q = typeof a.bot === 'string' ? a.bot.trim() : ''
  if (!q) { const b = reg.bot(callerId); if (!b) throw new Error('봇을 못 찾았어요'); return { bot: b, foreign: false } }
  if (callerId !== ORCH_ID) throw new Error('다른 폴더의 루틴은 오케스트레이터만 고칠 수 있어요 — 필요하면 orch_ask 로 부탁하세요')
  // 작은 지적 · id·폴더 경로가 먼저 · 이름이 같은 봇이 둘이면 첫 봇을 고르지 않고 거절한다(엉뚱한 폴더 루틴을 고치지 않게)
  const all = reg.bots(), exact = all.find((x) => x.id === q || x.rel === q)
  const named = exact ? [exact] : all.filter((x) => x.name === q || x.name.toLowerCase() === q.toLowerCase() || (x.id === ORCH_ID && q === '오케스트레이터'))   /* OT · 옛 이름으로도 부른다 — 볼트 지침과 다른 봇이 그렇게 적어 두었다 */
  if (named.length > 1) throw new Error(`«${q}» 이라는 봇이 ${named.length}개예요 — 폴더 경로로 골라 주세요: ${named.map((x) => x.rel).join(' · ')}`)
  const b = named[0]
  if (!b) throw new Error(`«${q}» 이라는 봇이 없어요 — bots_list 로 이름을 보세요`)
  const foreign = b.id !== callerId
  if (foreign && mutate && !(typeof a.why === 'string' && a.why.trim())) throw new Error('다른 봇 루틴을 고칠 때는 why(이유 한 줄)가 필요해요 — 그 폴더 CLAUDE.md 에 남습니다')
  return { bot: b, foreign }
}
function noteChange(host: Host, callerId: string, botId: string, foreign: boolean, routine: string, what: string, why: string, before?: RoutineDef, after?: RoutineDef): void {
  host.routineNotes?.record({ at: Date.now(), botId, routine, actor: foreign || callerId === ORCH_ID ? '오케스트레이터' : '이 폴더 봇', what, ...(why.trim() ? { why: why.trim() } : {}), ...(before ? { before } : {}), ...(after ? { after: stripRuntime(after) } : {}) })
  // 🔴 최종 리뷰 · 기록 뒤에 그 폴더 CLAUDE.md 구역을 바로 다시 쓴다 — 저장(afterBotsChanged)은 기록보다 먼저라 거기서 쓰면 «최근 바뀜» 이 한 박자 늦다
  host.routineNotes?.sync(host.registry.bots())
}

/** 폴더를 옮긴 뒤 답 글 꼬리 — 따라간 봇과 세션, 도는 턴이 있었는지(오케스트레이터가 다시 시킬지 정한다) */
function followNote(moved: BotMoved[] | undefined): string {
  if (!Array.isArray(moved) || !moved.length) return ''
  const n = moved.reduce((a, m) => a + (m.sessions ?? 0), 0), run = moved.reduce((a, m) => a + (m.running ?? 0), 0)
  return ` · 봇 ${moved.length}개가 같은 id·세션째 따라 옮겨졌어요(세션 ${n}개)${run ? ` · 일하던 세션 ${run}개는 이 턴이 끝나면 새 경로에서 다시 떠요(그 턴 동안은 옛 경로를 못 찾을 수 있어요)` : ''}`
}

async function callTool(host: Host, botId: string, name: string, a: Record<string, unknown>, sid = ''): Promise<unknown> {
  const reg: Registry = host.registry
  const s = (k: string) => (typeof a[k] === 'string' ? (a[k] as string) : '')
  const findBot = (q: string) => reg.bots().find((b) => b.id === q || b.name === q || (b.id === ORCH_ID && q === '오케스트레이터') || b.rel === q || b.name.toLowerCase() === q.toLowerCase())
  switch (name) {
    case 'bots_list': return reg.bots().map((b, i) => { const ss = host.sessions.list(b.id); return { id: b.id, name: b.name, displayName: b.displayName, rel: b.rel, ...(b.orchestrator ? {} : { order: i - 1, orderedBy: b.orderedBy ?? null }), sessions: ss.length, awaiting: ss.filter((x) => x.state === 'awaiting_input').length, running: ss.filter((x) => x.state === 'running').length, lastActivity: ss[0]?.lastActivity ?? null } })
    case 'bots_candidates': return reg.candidates().map((c) => ({ rel: c.rel, section: c.section, harness: c.harness, active: c.active, modified: new Date(c.mtime).toISOString() }))
    case 'bot_status': { const b = findBot(s('bot')); if (!b) throw new Error('그런 봇이 없어요'); return host.sessions.list(b.id).map((x) => ({ id: x.id, name: x.name, state: x.state, lastActivity: new Date(x.lastActivity).toISOString(), pending: x.pending.map((p) => p.displayName) })) }
    case 'bot_sessions': { const b = findBot(s('bot')); if (!b) throw new Error('그런 봇이 없어요'); const list = host.sessions.list(b.id); const sess = s('session') ? list.find((x) => x.id === s('session') || x.name === s('session')) : list[0]; if (!sess) return '세션이 없어요'; const items = host.sessions.items(sess.id).slice(-(Number(a.limit) || 30)); return items.map((it) => it.kind === 'user' ? `[사용자] ${it.text}` : it.kind === 'assistant' ? `[봇] ${it.text}` : it.kind === 'tool' ? `[도구] ${it.name} ${it.summary}` : it.kind === 'result' ? `[턴 끝] ${it.ok ? 'ok' : '오류 ' + (it.error ?? '')}` : it.kind === 'system' ? `[시스템] ${it.text}` : '').filter(Boolean).join('\n') }
    case 'bot_start': { const b = reg.start(s('rel')); host.afterBotsChanged(); return `시작했어요: ${b.name} (${b.rel})` }
    case 'bots_reorder': {
      const order = Array.isArray(a.order) ? (a.order as unknown[]).map(String) : []
      const restore = a.restore === true
      if (!restore && !order.length) throw new Error('order 에 rel 을 하나 이상 주거나 restore:true 로 부르세요')
      reg.reorderByAgent(order, restore)
      const now = reg.bots().filter((b) => !b.orchestrator)
      return `${restore ? '처음 순서로 되돌림' : '순서 바꿈'}: ${now.map((b, i) => `${i + 1}. ${b.rel}${b.orderedBy === 'user' ? ' (사람이 정한 자리)' : ''}`).join(' · ')}`
    }
    case 'bot_stop': { const b = findBot(s('bot')); if (!b || b.orchestrator) throw new Error('정지할 수 없는 봇'); reg.stop(b.id); host.afterBotsChanged(); return `정지: ${b.name}` }
    case 'bot_retire': { const b = findBot(s('bot')); if (!b) throw new Error('그런 봇이 없어요'); const to = reg.retire(b.id); host.afterBotsChanged(); return to === b.rel ? `은퇴 · 이미 보관 칸(${to})이라 옮기지 않고 봇만 껐어요` : `은퇴 · ${to} 로 옮겼어요` }
    case 'folder_create': {
      // 🔴 칸을 빼고 role:"active" 로 부르는 일이 실제로 있었다(11/20) — 규칙의 첫 active 칸으로 받아 준다. 둘 다 없으면 registry 가 거절한다
      const section = s('section') || (s('role') === 'active' ? reg.firstActiveSection() ?? '' : '')
      const rel = reg.createFolder(section, s('name')); let msg = `만들었어요: ${rel} (하네스 설치됨)`; if (a.start) { const b = reg.start(rel); host.afterBotsChanged(); msg += ` · 봇 시작: ${b.name}` } return msg }
    case 'orch_ask': {
      if (botId === ORCH_ID) throw new Error('오케스트레이터는 orch_ask 를 쓸 수 없어요 — 다른 봇에 나눠 줄 때는 bot_send 를 쓰세요')
      const me = reg.bot(botId); if (!me) throw new Error('봇을 못 찾았어요')
      const text = s('text').trim(); if (!text) throw new Error('text 가 비었어요 — 무엇이 필요한지 적어 주세요')
      const rec = sid ? host.sessions.get(sid) : undefined
      if (!rec) throw new Error('어느 세션에서 보냈는지 몰라요 — 답을 돌려받을 세션이 있어야 해요')
      // 가드 1 · 오케스트레이터가 bot_send 로 연 세션은 되묻지 못한다 — 막지 않으면 봇 ↔ 오케스트레이터 고리가 생긴다
      if (rec.delegatedFrom || rec.comm || rec.channel) throw new Error('위임받은 세션에서는 오케스트레이터에게 다시 요청할 수 없어요. 결과를 이 세션에 남기면 오케스트레이터가 읽어 갑니다.')
      // 가드 2 · 남용 상한
      const now = Date.now(); const log = (orchAsks.get(sid) ?? []).filter((t) => now - t < ORCH_ASK_WINDOW)
      if (log.length >= ORCH_ASK_MAX) throw new Error(`이 세션은 한 시간에 orch_ask 를 ${ORCH_ASK_MAX}건까지 보낼 수 있어요 — 가장 오래된 요청이 ${Math.ceil((ORCH_ASK_WINDOW - (now - log[0])) / 60000)}분 뒤에 풀려요. 급하면 사람에게 알리세요.`)
      const orch = reg.bot(ORCH_ID); if (!orch) throw new Error('오케스트레이터가 없어요')
      // CS · 사람이 시킨 턴이면 그 세션에서 사람이 마지막으로 친 말을 호스트가 붙인다 — 봇이 원문을 지어 넣을 수 없다 · 그 턴에서만 만들기·옮기기·켜기·은퇴가 열린다
      const said = daveSaidOf(host.sessions.items(sid), rec.turnFrom)
      const osid = host.sendToBot(orch, `${orchAskHead(me.name, me.id, sid)}\n${daveSaidLine(said)}\n${text}`, undefined, undefined, botId, said ? { grant: [...ORCH_GRANTABLE] } : {})   // 오케스트레이터의 «🤝 소통» 세션 하나로(2026-10-02)
      log.push(now); orchAsks.set(sid, log)
      return `오케스트레이터에게 보냈어요 · 오케스트레이터 세션 ${osid}${said ? ' · Dave 가 이 턴에 직접 한 말을 함께 붙였어요' : ''}. 답은 이 세션으로 돌아와요 — 기다리는 동안 다른 일을 해도 돼요.`
    }
    case 'orch_report': {
      if (botId === ORCH_ID) throw new Error('오케스트레이터는 orch_report 를 쓸 수 없어요 — 연결 상대에게는 bridge_send 를 쓰세요')
      const me = reg.bot(botId); if (!me) throw new Error('봇을 못 찾았어요')
      const kind = s('kind'); if (!['report', 'done', 'incident'].includes(kind)) throw new Error('kind 는 report · done · incident 중 하나예요')
      const text = s('text').trim(); if (!text) throw new Error('text 가 비었어요')
      const k = sid || botId, now = Date.now(); const log = (orchReports.get(k) ?? []).filter((t) => now - t < ORCH_ASK_WINDOW)
      if (log.length >= ORCH_REPORT_MAX) throw new Error(`한 시간에 orch_report 를 ${ORCH_REPORT_MAX}건까지 보낼 수 있어요 — 묶어서 한 건으로 보내세요`)
      log.push(now); orchReports.set(k, log)
      const when = host.orchReport(me, kind as 'report' | 'done' | 'incident', text, a.urgent === true, sid)
      return when === 'now' ? '오케스트레이터에게 바로 넘겼어요(급함·장애).' : '보고를 남겼어요 — 5분 안에 다른 보고와 묶여 오케스트레이터에게 갑니다. 답은 오지 않아요.'
    }
    case 'routine_run': {
      const { bot: b } = routineTarget(reg, botId, a, false)
      const def = b.routines.find((r) => r.name === s('name').trim()); if (!def) throw new Error(`「${s('name')}」 이라는 루틴이 없어요 — routine_list 로 이름을 보세요`)
      const rs = host.runRoutine(b, def)
      return `돌렸어요 · 루틴 세션 ${rs}`
    }
    case 'bot_send': {
      const b = findBot(s('bot')); if (!b) throw new Error('그런 봇이 없어요')
      // DA · 폴더 봇 채널은 자기 봇의 소통 세션에만 넘긴다 — 세션·이름은 고를 수 없다
      if (botId !== ORCH_ID) {
        if (!directChannelOf(host, botId, sid)) throw new Error('이 세션은 bot_send 를 쓸 수 없어요')
        if (b.id !== botId) throw new Error('이 채널은 다른 봇에게 일을 넘길 수 없어요 — 상대에게 «오케스트레이터로 다시 물어 달라» 고 답하세요')
        const to = host.sendDelegated(botId, sid ?? '', b, `[연결 채널에서 넘긴 일 · 세션 ${sid}]\n${s('text')}`, { re: s('re') || undefined })
        return `이 봇의 소통 세션에 넘겼어요 · 세션 ${to.sid}${to.note}`
      }
      // EC · 채널 세션이면 위임 표지를 붙이고 결과를 이 채널로 돌려받는다(host.sendDelegated) — 다른 세션은 종전 그대로
      const d = s('task') ? host.sendTask(sid ?? '', b, s('task'), s('text'), s('re') || undefined) : host.sendDelegated(botId, sid ?? '', b, s('text'), { session: s('session') || undefined, name: s('name') || undefined, re: s('re') || undefined }); const sid2 = d.sid; const q = host.sessions.get(sid2)?.queue?.length ?? 0; return q ? `큐에 넣었어요 — 그 세션이 하던 일을 끝내면 차례로 보내요(대기 ${q}개) · 세션 ${sid2}${d.note}` : `보냈어요 · 세션 ${sid2}${d.note}`
    }
    case 'inbox_list': return reg.inboxItems().map((i) => ({ rel: i.rel, dir: i.dir, modified: new Date(i.mtime).toISOString() }))
    case 'folder_move': { const moved = reg.move(s('from'), s('to')); host.afterBotsChanged(); return `옮겼어요: ${s('from')} → ${s('to')} (되돌리기 가능)${followNote(moved)}` }
    case 'bot_reattach': {
      if (!s('bot')) {
        const list = reg.orphans()
        if (!list.length) return '목록에서 빠진 봇이 없어요'
        return list.map((o) => ({ bot: o.id, was: o.rel, to: o.to ?? '(되돌리기 기록에서 못 찾음)', ...(o.into ? { mergeInto: `${o.into} (${reg.bot(o.into)?.name ?? ''})` } : o.to ? { act: '옛 봇이 새 경로로 선다' } : {}), sessions: host.sessions.list(o.id).length }))
      }
      const m = reg.reattach(s('bot')); host.afterBotsChanged()
      return m.into ? `되붙였어요: 옛 봇 ${m.id} 의 세션 ${m.sessions ?? 0}개를 ${reg.bot(m.into)?.name ?? m.into}(${m.into}) 로 합쳤어요 · 옛 줄은 뺐어요${m.running ? ` · 일하던 세션 ${m.running}개는 이 턴이 끝나면 새 경로에서 다시 떠요` : ''}`
        : `되붙였어요: ${m.id} 가 ${relative(reg.root, m.toAbs)} 로 섰어요 · 세션 ${m.sessions ?? 0}개${m.running ? ` · 일하던 세션 ${m.running}개는 이 턴이 끝나면 새 경로에서 다시 떠요` : ''}`
    }
    case 'vault_tree': return host.tree(s('dir'), Number(a.depth) || 2)
    case 'vault_search': return host.search(s('query'), Number(a.limit) || 40)
    case 'rules_get': return reg.rules
    case 'rondo_open': case 'rondo_reveal': {
      const b = reg.bot(botId); if (!b) throw new Error('봇을 못 찾았어요')
      const raw = s('path'); if (!raw) throw new Error('path 가 비었어요')
      const abs = resolve(isAbsolute(raw) ? raw : join(b.abs, raw))
      // RO · 볼트 밖도 연다(화면이 «루트 밖» 표시를 단다) — 비밀 자리만 막는다(2026-12-12 Dave)
      if (relUnder(reg.root, abs) === null && !(b.repo && relUnder(b.repo, abs) !== null) && !(b.refs ?? []).some((r) => relUnder(r, abs) !== null) && secretAt(abs)) throw new Error('비밀이 드는 자리(열쇠·비밀번호)라 문서 창에 열지 않아요')
      if (!existsSync(abs)) throw new Error(`없는 파일: ${raw}`)
      const rel = relative(b.abs, abs)
      const rec = host.sessions.get(sid)
      // J-3 · 요청이 온 기기만 연다 · J-4 · 세션에 남긴다 — 화면이 그 순간 다른 봇을 보고 있었거나 끊겼어도 돌아오면 연다
      const req: DocReq = { at: Date.now(), rel, action: name === 'rondo_open' ? 'open' : 'reveal', turn: rec?.turnStartedAt ?? 0, device: rec?.lastClient?.device }
      if (rec) rec.docReq = req
      host.broadcast({ ev: 'doc', botId: b.id, sid, ...req })
      return name === 'rondo_open' ? `문서 창에 열었어요: ${rel}` : `기기의 Finder 로 보여 드렸어요: ${rel}`
    }
    /* ── AA-5 · 루틴 (2026-09-22) ─────────────────────────────────────────
       🔴 저장 경로는 **기존 그대로** `.bot.yml` 이고, 저장 뒤 `afterBotsChanged()` 로 스케줄을 다시 건다.
          새 저장 포맷을 만들지 않는다 — 두 벌이 되는 순간 한쪽은 반드시 낡는다. */
    case 'routines_overview': {
      const now = Date.now(), since = s('since') ? Date.parse(s('since')) : (lastOverview ?? now - 12 * 3600_000)
      if (!Number.isFinite(since)) throw new Error('since 는 ISO 시각이에요(예: 2026-10-30T03:50)')
      lastOverview = now
      return host.routineOverview(since, a.problemsOnly === true)
    }
    case 'links_get': return host.links.toolGet(reg.bot(botId)?.orchestrator ? null : reg.bot(botId)?.rel ?? null, s('folder').trim())
    case 'links_search': return host.links.toolSearch(s('query'))
    case 'links_read': return host.links.toolRead(s('folder'), s('path').trim())
    case 'context_board': {
      const q = s('bot').trim()
      if (q) { const b = findBot(q); if (!b) throw new Error(`«${q}» 이라는 봇이 없어요 — bots_list 로 이름을 보세요`); return host.context.goal(b.id, null) }
      return renderBoardMd(host.context.board(s('period') === 'week' ? 'week' : 'today'))
    }
    case 'routine_list': {
      const { bot: b } = routineTarget(reg, botId, a, false)
      return host.routines.decorate(b.id, b.routines).map((r) => ({
        name: r.name, when: describeCron(r.cron), cron: r.cron, prompt: r.prompt,
        enabled: r.enabled !== false, push: !!r.push, retry: retryOn(r), approve: r.approve ?? 'always',
        next: r.nextRun ? formatNext(new Date(r.nextRun)) : null,
        error: r.lastError ?? null,
        ...(isOnce(r.cron) ? { once: true, finished: onceDone(r.cron) && !r.lastError } : {}),   // CR · 한 번짜리 · 지났고 돌았으면 끝난 것(안 돌았으면 error 에 «놓침»)
      }))
    }
    case 'routine_add': {
      const { bot: b, foreign } = routineTarget(reg, botId, a, true)
      const name = s('name').trim(); if (!name) throw new Error('루틴 이름을 적어 주세요')
      if (b.routines.some((r) => r.name === name)) throw new Error(`「${name}」 은 이미 있어요 — 고치려면 routine_update 를 쓰세요`)
      const w = parseWhen(s('when'))
      if (!w.ok) return whenProblem(w)
      if (w.past) return whenProblem({ ok: false, error: `${w.text.replace(/ 한 번$/, '')} — 이미 지난 시각이에요`, examples: WHEN_EXAMPLES })   // CR · 저장된 값이 아니면 지난 시각은 막는다
      const def: RoutineDef = { name, cron: w.cron, prompt: s('prompt'), ...(a.push === undefined ? {} : { push: !!a.push }), ...(a.retry === false ? { retry: false } : {}) }
      saveRoutines(reg, host, b, [...b.routines, def])
      noteChange(host, botId, b.id, foreign, name, `새로 걸림 · ${describeCron(def.cron)}`, s('why'), undefined, def)
      return { ok: true, name, when: w.text, confirm: confirmLine(w.cron), note: '승인 수준(approve)은 사람이 화면에서 정해요 — 기본은 «묻지 않고 바로 해요»(always) 이고, «자동»(auto · Claude 가 권한을 판단)으로 낮출 수 있어요. 낮춘 루틴이 승인을 물으면 정한 시간 뒤 거절돼 그 회차는 실패로 남습니다' }
    }
    case 'routine_update': {
      const { bot: b, foreign } = routineTarget(reg, botId, a, true)
      const name = s('name').trim()
      const cur = b.routines.find((r) => r.name === name); if (!cur) throw new Error(`「${name}」 이라는 루틴이 없어요`)
      const before = stripRuntime(cur)
      const patch: Partial<RoutineDef> = {}
      if (a.when !== undefined) {
        const w = parseWhen(s('when')); if (!w.ok) return whenProblem(w)
        if (w.past && !sameOnce(w.cron, cur.cron)) return whenProblem({ ok: false, error: `${w.text.replace(/ 한 번$/, '')} — 이미 지난 시각이에요`, examples: WHEN_EXAMPLES })
        patch.cron = w.cron
      }
      if (a.prompt !== undefined) patch.prompt = s('prompt')
      if (a.push !== undefined) patch.push = !!a.push
      if (a.enabled !== undefined) patch.enabled = !!a.enabled
      if (a.retry !== undefined) patch.retry = !!a.retry
      if (!Object.keys(patch).length) throw new Error('바꿀 값을 하나는 주세요 (when · prompt · push · enabled · retry)')
      const next = { ...before, ...patch }
      saveRoutines(reg, host, b, b.routines.map((r) => (r.name === name ? next : r)))
      noteChange(host, botId, b.id, foreign, name, changeWhat(before, next) || '바뀐 것 없음', s('why'), before, next)
      // 🔴 prompt 교체는 되돌릴 수 없다 — 직전 값을 담아 준다
      return { ok: true, name, when: describeCron(next.cron), confirm: confirmLine(next.cron), before }
    }
    case 'routine_remove': {
      const { bot: b, foreign } = routineTarget(reg, botId, a, true)
      const name = s('name').trim()
      const cur = b.routines.find((r) => r.name === name); if (!cur) throw new Error(`「${name}」 이라는 루틴이 없어요`)
      const before = stripRuntime(cur)
      saveRoutines(reg, host, b, b.routines.filter((r) => r.name !== name))
      noteChange(host, botId, b.id, foreign, name, '지움', s('why'), before, undefined)
      // 🔴 되돌릴 수 없으므로 직전 값을 그대로 돌려준다 — 이 값으로 routine_add 하면 복구된다
      return { ok: true, removed: name, before, undo: '잘못 지웠으면 before 의 값으로 routine_add 하면 돌아와요' }
    }
    case 'bridge_send': {
      // DA · 채널 세션은 자기 상대에게만(폴더 봇 채널은 may_send 밖이어도 자기 상대에게 답한다)
      const ch = directChannelOf(host, botId, sid)
      if (ch && s('peer') !== ch) throw new Error(`이 채널은 «${ch}» 에게만 편지를 쓸 수 있어요`)
      const out = host.bridges.send(s('peer'), botId, { kind: s('kind'), text: s('text'), title: s('title') || undefined, re: s('re') || undefined, urgent: a.urgent === true, needsHuman: a.needs_human === true }, { channel: !!ch || host.sessions.get(sid)?.channel === s('peer') })
      return `편지를 썼어요 · ${out.id} · ${out.rel}`
    }
    case 'todo_list': return host.tasks.list({ folder: botId === ORCH_ID ? s('folder') || undefined : botId, when: (s('when') || 'open') as ListWhen, limit: typeof a.limit === 'number' ? a.limit : undefined })
    case 'habit_list': case 'habit_log': {
      const rec = sid ? host.sessions.get(sid) : undefined; if (rec?.channel || rec?.turnFrom === 'peer') throw new Error('습관 기록은 바깥 상대에게 열지 않아요')
      if (name === 'habit_list') return host.day.habits.text()
      if (rec?.turnFrom !== 'human') throw new Error('사람이 말한 턴에서만 적을 수 있어요')
      return host.day.habits.botLog(s('name'), { day: s('day').trim() || undefined, ...(typeof a.amount === 'number' ? { amount: a.amount } : {}), small: a.small === true, undo: a.undo === true })
    }
    case 'todo_update': {
      const { key: _, ...to } = a, [op] = readOps([{ ...to, op: 'update', key: s('key') }]); if (op.op !== 'update') throw new Error('못 읽었어요')
      const { op: _o, key, ...rest } = op, r = host.tasks.update(key, rest, host.sessions.get(sid)?.loose ? INBOX_ID : botId === ORCH_ID ? undefined : botId); return `고쳤어요 · ${r.title} · ${r.folder}${r.next ? ` · 다음은 ${r.next}` : ''}`
    }
    case 'todo_replan': return replanText(await host.day.replan.run(a.dry === true), a.dry === true)
    case 'todo_add': case 'todo_propose': {
      const rec = sid ? host.sessions.get(sid) : undefined
      const b = reg.bot(rec?.loose && rec.moving ? rec.moving.botId : botId); if (!b) throw new Error('봇을 못 찾았어요')   // OT · 답이 끝나면 옮길 대화의 할 일은 갈 프로젝트에 적는다
      const due = s('due').trim(); if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('마감은 YYYY-MM-DD 로 주세요(바깥에서 정해진 날만)')
      const from = rec?.turnFrom
      // 사람이 «할 일로 적어 줘» 한 턴의 todo_add 만 정식 줄 — 나머지는 제안(CK-3 규칙 2와 그 예외)
      const proposed = name === 'todo_propose' || (from !== undefined && !host.routineAdds(rec) && (from !== 'human' || !asksTodo(lastHumanText(rec?.items ?? []))))   // `todo: add` 를 켠 루틴도 바로 넣는다
      // OT · 프로젝트 없는 대화가 남긴 첫 할 일은 그 대화의 할 일이다 — 번호로 잇는다
      const own = rec?.loose && !rec.task ? newTodoId() : undefined
      host.todoAdd(b, s('title'), s('desc'), 'bot', !proposed && !!a.for_user, '', { ...(due ? { due } : {}), ...(proposed ? { proposed: true } : {}), ...(own ? { id: own } : {}) })
      if (own) host.sessions.setTask(sid, own)
      return proposed ? `제안으로 올렸어요 — 사람이 «제안» 칸에서 [넣기] 하면 할 일이 돼요${name === 'todo_add' ? ' (사람이 «할 일로 적어 줘» 한 턴이 아니라 제안으로 내렸어요)' : ''}` : '추가했어요'
    }
  }
  throw new Error('unknown tool')
}
