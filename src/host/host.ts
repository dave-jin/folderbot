import { COL_DEFAULT, readCols } from '../core/columns'
import { invalidateUsage } from './usage'
import { planNow, refreshPlan } from './planUsage'
import { DEVICE_RULES_MD, type ClientCtx } from '../core/clientCtx'
import { VISUAL_RULES_MD } from '../core/visualBlocks'
import { mdPlain } from '../core/mdPlain'   // 알림 미리보기는 글자만 — 마크다운 기호가 그대로 나왔다(2026-09-25)
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { execFile, execFileSync } from 'node:child_process'
import { hostname } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { TODO_RULES_PROMPT, asksTodo, lastHumanText, newTodoId, parseTodo, setMetaLine } from '../core/todo'
import type { AuthState, Bot, Frame, PermissionMode, PermissionRequest, RoutineDef, SessionState, TodoItem } from '../core/types'
import { STATE_LABEL, stripRuntime } from '../core/types'
import type { TurnFrom } from '../core/turnGuard'
import { checkAuth } from './auth'
import { FolderWatch } from './watch'
import { NameIndex } from './nameIndex'
import { Notifier } from './notify'
import { type HostConfig, absRoot, atomicWrite, dataDir, saveConfig } from './paths'
import { isEmptyDraft } from '../core/draft'
import { DraftStore } from './drafts'
import { FocusStore } from './focusStore'
import type { FocusLast, FocusTimer } from '../core/focus'
import { readFocusCfg, type FocusCfg } from '../core/focusCfg'
import { habitsForFolder, keyOfHabit } from '../core/habit'
import { Alarms } from './alarms'
import { DayError, DayService } from './day'
import { readPrefs, type NotifyPrefs } from '../core/alarms'
import { TaskTools } from './taskTools'
import { giveTask, type GiveIn, type GiveOut } from './give'
import { live } from '../core/taskSess'
import { INBOX_ID } from '../core/day'
import { LOOSE_RULES_MD } from '../core/loose'
import { plainTitle } from '../core/docTodo'
import type { GuessDid } from '../core/placeGuess'
import { GuessBook, askPlace } from './placeGuess'
import { headSum, turnReply } from '../core/oneThread'
import { llmTodoPrompt } from './todoPromptLLM'
import { NoteService } from './note'
import { McpAuth } from './mcpAuth'
import { BridgeHub, type Incoming } from './bridge'
import { INTERRUPTED_REASON, RunLog } from './runs'
import { clock } from '../core/timeText'
import { HOOK_GAP_MS, MAIL_GAP_MS, mailWake, readWakeEnv, wakePeer, WakeBatcher, type HeldWake } from './wake'
import { AskDesk, answerAfter } from './ask'
import { DelegationDesk, type Group } from './delegate'
import { delegMark, pickRe, resultBatch, type ChatLine } from '../core/delegate'
import { OpsWatch } from './opsWatch'
import { isDaveSaid, letterBatch } from '../core/fbmf'
import { askPatternHits, askTarget, ownsPeer, wakeMail, type AskBot, type PeerDef, type WakePayload } from '../core/bridges'
import type { QueuedMsg } from '../core/types'
import type { BgTask } from '../core/bgTasks'
/** BX · 셸이 주는 업데이트 상태(`desktop/updater.js state()`) · 새벽 적용 걸기/풀기 */
export interface ShellUpdate { state: () => unknown; dawn: (on: boolean) => unknown }
import { type BotMoved, ORCH_ID, Registry, canon, ORCH_REQUEST_RULES_MD, DAVE_SAID_RULES_MD, ORCH_ASK_HINT, ORCH_REPORT_HINT, LETTER_RULES_MD } from './registry'
import { CATCHUP_WINDOW_MS, Routines, routineRun, RETRY_DELAY_MS, StartQueue } from './routines'
import { rerunnable, retryOn } from '../core/routineRetry'
import { boardSummary, latestStarts, pairRuns } from '../core/routineBoard'
import { buildBoard, type Board } from './routineBoard'
import { RoutineNotes } from './routineNotes'
import { parseOps } from '../core/ops'
import { RUN_TIMEOUT_MS } from '../core/runs'
import { autoToDrop, sessArea } from '../core/autoArea'
import { isPermMode } from '../core/permPolicy'
import { approvalTimeoutMin, fmtWait } from '../core/approvalTimeout'
import { mark } from './slow'
import { SessionManager, SteerRefused, setOauthToken, setKeychainLogin, AUTH_ERROR, type SessionRec } from './session'
import { readTodo, todoAdd, todoContext } from './todoStore'
import { BOARD_REL, buildOverview, type Overview } from '../core/overview'
import { buildOverviewPage, type OverviewPage } from '../core/overviewPage'
import { recent as recentFiles, tree as fileTree } from './files'
import { ConflictBook, sweep as sweepCopies } from './docSave'
import { ContextService } from './context'
import { LinkService } from './links'
import type { PlanUsage } from '../core/usage'

/** 호스트 — 모든 부품을 묶고, 화면으로 나갈 프레임을 만든다 */

export class Host {
  readonly version: string
  readonly registry: Registry
  readonly sessions = new SessionManager()
  /** BF · 문서 창 충돌 사본 장부 — 필요 없어진 사본은 `sweepClashes` 가 스스로 휴지통에 넣는다 */
  readonly clashes = new ConflictBook()
  /** DR · 입력창 초안 — 기기를 건너 같은 세션에서 이어 쓴다(앱 데이터 · Dropbox 밖) */
  readonly drafts = new DraftStore(dataDir())
  /** OT · 프로젝트 제안과 누른 결과 */
  readonly guesses = new GuessBook(join(dataDir(), 'place-guess.jsonl'))
  /** FT · 집중 타이머 — 호스트 하나가 하나만 든다(`host/focusStore.ts`) */
  readonly focus: FocusStore
  /** DY · «오늘» — 할 날 · 시각 · 습관 · 구글 캘린더(`host/day.ts`) */
  readonly day: DayService
  /** BT · 봇과 할일이가 쓰는 할 일 도구 */
  readonly tasks: TaskTools
  readonly alarms: Alarms
  readonly note: NoteService
  readonly notifier: Notifier
  readonly routines: Routines
  /** BT · 로컬 MCP 세션 토큰 */
  readonly mcpAuth = new McpAuth(dataDir())
  /** 연결(Bridge) — 바깥 상대와 편지 파일로 대화한다(host/bridge.ts) */
  readonly bridges: BridgeHub
  /** DA · `folderbot ask` 대기 창구 — 묻는 편지 id 마다 화면 앞에서 기다리는 쪽(host/ask.ts) */
  readonly askDesk = new AskDesk()
  /** EC · 위임 표 — 채널이 넘긴 일의 결과를 원 편지로 돌려준다(host/delegate.ts) · 호스트가 다시 떠도 남는다 */
  readonly delegs = new DelegationDesk(join(dataDir(), 'delegations.json'))
  /** BR-1 · 루틴 실행 기록 */
  readonly runs: RunLog
  /** BZ · 호스트 운영 감시(`.claude/ops.yml` 의 명령을 주기마다) */
  readonly ops: OpsWatch
  /** 파일 이름 색인 — `/exists` 가 이름만 적힌 것을 볼트 전체에서 찾을 때 (host/nameIndex 머리말) */
  readonly names = new NameIndex()
  /** 맥락 상황판 — 턴 끝 카드 · 폴더 작업 묶기 · 판(host/context.ts) */
  readonly context: ContextService
  /** LM · 연결 지도 — 폴더끼리 문서 언급·봇 중계·같은 사람·장소·비슷한 일(host/links.ts) */
  readonly links: LinkService
  auth: AuthState = { verdict: 'unknown', checkedAt: 0 }
  private queued: { botId: string; sessionId: string; text: string; origin: TurnFrom }[] = []
  broadcast: (f: Frame) => void = () => {}
  /** 🔴 `.bot.yml` 이 밖에서 바뀌면 **UI 로 저장한 것과 같은 길**을 탄다(AA-2) — 화면 갱신 + 스케줄 다시 걸기 */
  watcher = new FolderWatch(
    (botId) => { mark('폴더 바뀜'); this.broadcast({ ev: 'files', botId }); this.refreshNames(); this.context?.onFiles(botId); this.links?.onFiles(); this.day?.docs.kick(botId); this.day?.sync.kick(); this.alarmsSoon() },
    (botId) => { mark('설정 다시 읽기'); this.log(`설정 파일이 바뀌어 루틴·연결을 다시 읽어요 · ${this.registry.bot(botId)?.name ?? botId}`); this.afterBotsChanged(); if (botId === ORCH_ID) { this.bridges.reload(); this.ops.reload() } },
  )
  private lastNames = ''
  /** 봇 폴더의 CLAUDE.md `display_name:` 이 바뀌면 레일도 바뀌어야 한다 — 파일 신호 뒤에 표시 이름을 다시 재 본다 */
  private refreshNames(): void {
    const now = this.registry.bots().map((b) => `${b.id}=${b.displayName}`).join('|')
    if (now !== this.lastNames) { this.lastNames = now; this.afterBotsChanged() }
  }
  log: (s: string) => void = (s) => console.log(`[folderbot] ${s}`)
  /**
   * 🔴 **루트를 바꾸는 일은 «저장» 과 «다시 세우기» 둘로 갈린다.** 호스트는 저장만 하고, 다시 세우는
   *    쪽은 셸(Electron)이 맡는다 — 레지스트리·세션·루틴이 전부 루트에 매여 있어 **통째로 새로 세우는
   *    것**이 제자리에서 갈아끼우는 것보다 안전하다. 셸이 안 꽂아 주면(터미널 호스트) 저장만 되고
   *    다음 시작에 적용된다 — 그 사실을 화면이 말해 준다.
   */
  onRoot: ((root: string) => void | Promise<void>) | null = null
  /**
   * BX · 셸(Electron 호스트 모드)이 넘겨 준 업데이트 손잡이 — 원격 화면(폰·맥북)도 이 맥의 «새벽 4시에 적용» 을 걸고 풀 수 있다.
   * 터미널로 띄운 호스트에는 셸이 없다(null) — 그때 화면은 이 칸을 안 그린다.
   */
  update: ShellUpdate | null = null

  constructor(public cfg: HostConfig, version: string) {
    this.version = version
    this.registry = new Registry(absRoot(cfg))
    this.notifier = new Notifier(cfg)
    this.notifier.onEvent = (n) => this.broadcast({ ev: 'notify', n })
    this.day = new DayService({ root: this.registry.root, dataDir: dataDir(), host: () => hostname(), bots: () => this.registry.bots(), inboxRel: () => this.registry.rules.roles.inbox[0],
      broadcast: (f) => { this.broadcast(f); this.alarmsSoon() }, noteTitle: (id, t) => this.noteTodoTitle(id, t), moveTalks: (t, a, b) => this.moveTalks(t, a, b), log: (m) => this.log(m), calOwner: () => (this.ownsRoutines() ? undefined : this.routineOwner()) })
    // AL · 일정 · 시간을 잡은 할 일 · 아침 모음 — 주인 맥 하나만 울린다
    this.alarms = new Alarms({ file: join(dataDir(), 'alarms.json'), gcal: this.day.gcal, day: this.day, prefs: () => this.notifier.prefs(), owner: () => this.ownsRoutines(), log: (m) => this.log(m), habits: () => this.day.habits.alarms(),
      ring: (r) => this.notifier.emit(r.kind, ORCH_ID, r.title, r.body, undefined, { ref: r.ref, silent: r.silent, until: r.until }) })
    this.tasks = new TaskTools({ day: this.day, folders: () => this.registry.bots().filter((b) => !b.orchestrator).map((b) => ({ id: b.id, name: b.name, rel: b.rel })), said: (id, t) => this.noteTodoTitle(id, t) })
    this.note = new NoteService({ root: this.registry.root, orchId: ORCH_ID, bots: () => this.registry.bots(), events: () => this.runs.events(), hasSession: (id) => !!this.sessions.get(id), book: this.clashes, broadcast: (f) => this.broadcast(f) })
    this.focus = new FocusStore({ dataDir: dataDir(), host: () => hostname(), botAbs: (id) => this.day.recordAbs(id), log: (m) => this.log(m), cfg: () => this.focusCfg(), ended: (x) => this.day.habits.focused(x),
      onChange: (t, why, last) => {
        this.focusFrame()
        // 끝을 알린다 — 처음에는 맥 배너만(설정 › 알림 «포커스 모드»). 폰은 화면에서 남은 시간과 고르기를 본다
        const at = (id: string) => (this.registry.bot(id) ? id : ORCH_ID)
        if (why === 'end' && last) this.notifier.emit('focus', at(last.botId), `${last.min}분 집중했어요`, `${plainTitle(last.title)} · ${t?.phase === 'rest' ? `${t.restMin}분 쉬어요` : '어떻게 할지 골라 주세요'}`)
        if (why === 'ring' && t) this.notifier.emit('focus', at(t.botId), `${t.len}분이 지났어요`, `${plainTitle(t.title)} · 마치기를 누를 때까지 계속 세요`)
        if (why === 'rest-end') this.notifier.emit('focus', ORCH_ID, '쉬는 시간이 끝났어요', '다음에 집중할 일을 골라 보세요')
        if (why === 'again' && t) this.notifier.emit('focus', at(t.botId), `다시 ${t.len}분`, plainTitle(t.title))
      } })
    // FM · 집중하는 폴더의 소식과 일정 · 할 일 · 습관 · 장애는 그대로 울린다
    this.notifier.held = (kind, botId) => { const f = this.focus.get(); return f?.phase === 'focus' && (kind === 'done' || kind === 'routine') && botId !== (f.botId === INBOX_ID ? ORCH_ID : f.botId) && this.focusCfg().hold }
    this.sessions.bin = cfg.claudeBin
    void refreshPlan(cfg.claudeBin)   // BD · 첫 화면부터 실제 한도 — 모델을 부르지 않는 CLI 질문 한 번
    this.applyDefaults(cfg)
    setOauthToken(cfg.claudeOauthToken)
    // BT · 세션 토큰이 든 설정을 0600 파일로 넘긴다(argv 에 토큰을 싣지 않는다) — host/mcpAuth.ts
    this.sessions.mcpUrl = (sid, botId) => this.mcpAuth.configFile(botId, sid, cfg.port)
    this.sessions.systemPromptFor = (bot, loose) => this.systemPrompt(bot, loose)
    this.sessions.botOf = (id) => this.registry.bot(id)
    // 🔴 폴더를 옮기면 봇 줄은 레지스트리가, 세션 cwd·봇 id 는 여기서 같은 신호로 고친다(2026-11-20) — 도구 답 글이 쓸 수를 채운다
    this.registry.on('moved', (list: BotMoved[]) => {
      for (const m of list) { const r = this.sessions.rebase(m.id, m.fromAbs, m.toAbs, m.into); m.sessions = r.sessions; m.running = r.running }
      this.log(`폴더를 옮겨 봇이 따라갔어요 · ${list.map((m) => `${m.id}${m.into ? ` → ${m.into}` : ''} 세션 ${m.sessions}개`).join(' · ')}`)
    })
    this.routines = new Routines({ run: (b, r, why) => { if (why?.catchup) this.queueRun(why.catchup, b, r, why); else this.runRoutine(b, r, why ?? {}) }, log: this.log })   // RB-2 · 보충은 시작 줄(동시 2개)로
    this.routines.owner = () => this.ownsRoutines()
    this.routineNotes = new RoutineNotes({ root: this.registry.root, log: (m) => this.log(m), owner: () => this.ownsRoutines() })
    this.bridges = new BridgeHub({ root: this.registry.root, dataDir: dataDir(), hostNames: () => [hostname(), this.hostName(), this.cfg.hostName ?? ''], log: (m) => this.log(m), deliver: (peer, items) => this.deliverLetters(peer, items),
      wake: (peer, payload) => this.wakePeer(peer, payload),
      askState: (peerId, re) => this.askDesk.state(peerId, re),
      askAnswered: (peerId, re, a) => this.askDesk.answered(peerId, re, a),
      sent: (peerId, l) => this.delegs.sent(peerId, l.re, l.id),
      onStale: (peer, last) => this.peerSignal(peer, last, false),
      onAlive: (peer, last) => this.peerSignal(peer, last, true),
      onChange: () => this.bridgesChanged() })
    this.routines.file = join(dataDir(), 'routine-runs.json')   // BR-2 · 놓친 회차 판단 기준
    this.context = new ContextService(this)   // 주인 맥만 카드·작업·판을 만든다 — 아니면 볼트 판을 읽기만
    this.links = new LinkService({
      root: this.registry.root,
      folders: () => { const bots = new Map(this.registry.bots().filter((b) => !b.orchestrator).map((b) => [b.rel, b])); return this.registry.candidates().map((c) => { const b = bots.get(c.rel); return { id: c.rel, name: c.name, ...(b ? { botId: b.id, ...(b.displayName && b.displayName !== b.name ? { display: b.displayName } : {}) } : {}) } }) },
      refs: () => Object.fromEntries(this.registry.bots().map((b) => [b.id, (b.refs ?? []).map((r) => relative(this.registry.root, r).split(sep).join('/'))])),
      archiveRoots: () => this.registry.rules.roles.archive,   // 11/4 · 보관 폴더도 지도에(«지난 일»)
      outboxes: () => this.bridges.cfg.peers.map((p) => join(this.bridges.abs(p.mailbox), 'from-folderbot')),
      owner: () => this.ownsRoutines(),
      model: (job, model, prompt, system) => this.context.askModel(job, model, prompt, system),
      aiOff: () => this.context.isOff(),
      hostName: () => this.hostName(),
      dataDir: () => dataDir(),
      log: (m) => this.log(m),
    })
    this.runs = new RunLog(this.registry.root, () => this.bridges.cfg.runsCopy, () => hostname().replace(/\.local$/, ''), (m) => this.log(m))
    this.ops = new OpsWatch({ root: this.registry.root, hostNames: () => [hostname(), this.hostName(), this.cfg.hostName ?? ''], log: (m) => this.log(m),
      note: (e) => this.runs.note(e),
      alert: (text) => this.notifyOrch(text, 'ops'),
      firstDelayMs: Number(process.env.FOLDERBOT_OPS_FIRST_MS) || 30_000 })
    this.wire()
    this.links.start()   // LM · 30초 뒤 첫 지도 · 15분마다
    this.context.start()   // 꺼져 있던 사이 끝난 세션 중 카드가 없거나 뒤처진 것 — 디바운스 뒤 최신 순
    this.sessions.drainAll()   // 호스트가 다시 떴다 — 기다리던 봇 말을 내보낸다
    this.routines.reschedule(this.registry.bots())
    this.routineNotes.sync(this.registry.bots())   // RB-3 · 폴더 CLAUDE.md 루틴 구역
    // CI · 지난 프로세스가 끝을 못 적은 회차(재시작·업데이트로 끊김)를 바로 닫는다 — 감시기가 «실행 중» 으로 오래 보지 않게
    const cut = this.recoverInterrupted()
    // BR-2 · 꺼져 있던 사이 놓친 회차를 한 번 보충한다 — 세션·인증이 자리 잡은 뒤에. 끊긴 회차의 재시도가 먼저(그게 markRun 을 적어 보충이 같은 루틴을 또 돌리지 않는다)
    setTimeout(() => {
      try { this.afterInterrupted(cut) } catch (e) { this.log(`끊긴 회차 처리 실패: ${(e as Error).message}`) }
      try { this.afterCutTurns(this.sessions.cutTurns) } catch (e) { this.log(`끊긴 턴 알림 실패: ${(e as Error).message}`) }
      try { this.routines.catchUp(this.registry.bots(), Date.now(), this.sharedRan()) } catch (e) { this.log(`놓친 회차 보충 실패: ${(e as Error).message}`) }
    }, Number(process.env.FOLDERBOT_CATCHUP_MS) || 20_000).unref()   // 검사 시임 — 스모크가 줄인다
    // 봇 폴더 감시 — 세션을 거치지 않은 쓰기(Bash·Codex·Dropbox·Finder)도 트리에 온다 (host/watch.ts 머리말)
    this.watcher.log = (m) => this.log(m)
    this.watcher.onRaw = () => this.names.touch()
    this.notifier.log = (m) => this.log(m)   // CF-④ 푸시 결과도 호스트 로그로
    this.watcher.sync(this.registry.bots())
    this.bridges.reload()
    this.ops.reload()
    setInterval(() => this.runs.sweep(), 60_000).unref()
    void this.refreshAuth()
    setInterval(() => void this.refreshAuth(), 30 * 60 * 1000).unref()
    setInterval(() => this.watchInbox(), 60 * 1000).unref()
    // CS · 켜질 때 장부에 남은 일을 잇고, 그 뒤로 1분마다 — Inbox 는 봇이 없어 감시 대상이 아니다
    void this.day.docs.all().then(() => { this.day.sync.kick(); void this.alarms.kick() }); setInterval(() => { this.day.tend(); this.day.sync.kick() }, 60_000).unref()
    this.sweepClashes(); setInterval(() => this.sweepClashes(), 60 * 60 * 1000).unref()
    // BW · 지운 지 7일 지난 세션 파일 → 앱 데이터 trash(6시간마다)
    const sweepS = () => { try { const n = this.sessions.sweepDeleted(); if (n.length) this.log(`지운 세션 ${n.length}개를 휴지통(앱 데이터 trash/sessions)으로 옮겼어요`) } catch (e) { this.log(`지운 세션 정리 실패: ${(e as Error).message}`) } }
    setTimeout(sweepS, 60_000).unref(); setInterval(sweepS, 6 * 3600_000).unref()
    // CC · 자동화 영역 정리(매시간) — 루틴마다 1개(2026-10-19) · 7일 지난 자동 세션
    setInterval(() => { try { this.sweepAuto() } catch (e) { this.log(`자동화 세션 정리 실패: ${(e as Error).message}`) } }, 3600_000).unref()
  }

  /** BF · 충돌 사본 치우기 — 원본과 같아졌거나 7일 지난 것만. 사람이 고친 사본은 그 사람 것이라 두고 장부에서만 뺀다 */
  sweepClashes(): void {
    try {
      const r = sweepCopies(this.clashes, (id) => this.registry.bot(id)?.abs ?? null, (id, rel) => { const b = this.registry.bot(id); if (b) { this.registry.trashPath(relative(this.registry.root, join(b.abs, rel))); this.broadcast({ ev: 'files', botId: id }) } })
      if (r.trashed.length) this.log(`충돌 사본 ${r.trashed.length}개를 휴지통으로: ${r.trashed.join(', ')}`)
    } catch (e) { this.log(`충돌 사본 정리 실패: ${(e as Error).message}`) }
  }

  private wire(): void {
    // 🔴 **다시 짜고 나서 보낸다** (AA-1) — `reschedule` 이 각 루틴에 `lastError`·`nextRun` 을 적어 넣으므로,
    //    먼저 보내면 화면은 늘 «오류도 없고 다음 실행도 모르는» 낡은 판을 받는다.
    this.registry.on('bots', (bots: Bot[], meta?: { reorderedBy?: 'orchestrator' }) => { this.routines.reschedule(bots); this.routineNotes.sync(bots); this.broadcast({ ev: 'bots', bots, ...(meta ?? {}) }); this.watcher.sync(bots) })
    this.sessions.on('sessions', (botId: string) => this.broadcast({ ev: 'sessions', botId, sessions: this.sessions.list(botId) }))
    // OT · 대화가 옮겨 갔다 — 쓰다 만 글 · 로그인을 기다리던 말 · 그 대화를 보던 화면이 따라간다
    this.sessions.on('moved', (r: SessionRec, from: string) => {
      const draft = this.drafts.move(from, r.botId, r.id)
      for (const q of this.queued) if (q.sessionId === r.id) q.botId = r.botId
      if (draft && from !== r.botId) this.broadcast({ ev: 'draft', botId: r.botId, sid: r.id, draft, by: 'move' })
      this.broadcast({ ev: 'moved', sid: r.id, from, to: r.botId, ...(r.loose ? { loose: true } : {}) })
    })
    this.sessions.on('place', (r: SessionRec, first: string) => { void this.guessPlace(r, first).catch((e) => this.log(`프로젝트를 못 가렸어요 · ${r.id} · ${(e as Error).message}`)) })
    this.sessions.on('chat', (sessionId: string, item, replace: boolean) => this.broadcast({ ev: 'chat', sessionId, item, replace }))
    this.sessions.on('files', (botId: string) => this.broadcast({ ev: 'files', botId }))
    this.sessions.on('task', (r: SessionRec, task: BgTask) => this.broadcast({ ev: 'task', sessionId: r.id, botId: r.botId, task }))   // EA · 맡긴 일 한 줄
    this.sessions.on('activity', (r: SessionRec) => this.broadcast({ ev: 'activity', sessionId: r.id, botId: r.botId, activity: r.activity ?? '', turnStartedAt: r.turnStartedAt }))
    this.sessions.on('auth-error', () => { void this.refreshAuth(true) })
    // EB · 승인 시간 초과 — 루틴 회차면 실행 기록에 남긴다(끝을 적을 때 «실패 · 승인 시간 초과» 가 된다)
    this.sessions.on('approval-timeout', (r: SessionRec, req: PermissionRequest, minutes: number) => {
      this.log(`승인 시간 초과: ${this.registry.bot(r.botId)?.name ?? r.botId} · ${r.name} · ${req.displayName} · ${fmtWait(minutes)} 동안 답이 없어 거절`)
      if (r.routine) this.runs.approvalTimedOut(r.id, req.displayName, minutes)
    })
    this.sessions.on('chat', (sessionId: string, item) => {
      // CLI 가 인증 오류를 result/assistant 로 흘리는 경우도 잡는다
      if ((item.kind === 'result' && !item.ok && AUTH_ERROR.test(item.error ?? '')) || (item.kind === 'assistant' && AUTH_ERROR.test(item.text) && item.text.length < 200)) void this.refreshAuth(true)
    })
    this.sessions.on('permission', (r: SessionRec, req: PermissionRequest) => {
      this.broadcast({ ev: 'permission', sessionId: r.id, botId: r.botId, req })
      const bot = this.registry.bot(r.botId)
      const what = req.ask ? String((req.input.questions as { question?: string }[] | undefined)?.[0]?.question ?? '질문에 답해 주세요') : `${req.displayName}: ${summarize(req)}`
      this.notifier.emit('awaiting', r.botId, `${bot?.name ?? r.botId} · 내 답 기다림`, what, r.id)
    })
    this.sessions.on('state', (r: SessionRec, prev: SessionState, notify: boolean) => {
      this.broadcast({ ev: 'state', sessionId: r.id, botId: r.botId, state: r.state })
      this.guardTodo(r, prev)
      // BR-1 · 루틴 회차가 끝났다 — 결과 줄(`결과: ok|fail|skip`)까지 읽어 기록한다
      if (r.routine && prev === 'running' && (r.state === 'done' || r.state === 'error')) {
        const lastA = [...r.items].reverse().find((i) => i.kind === 'assistant') as { text: string } | undefined
        const res = this.runs.end(r.id, r.state === 'done', lastA?.text, r.state === 'error' ? r.lastError : undefined)
        const w = this.waitEnd.get(r.id); if (w) { this.waitEnd.delete(r.id); w() }   // RB-2 · 시작 줄의 자리를 비운다
        this.fromQueue.delete(r.id)
        // BR-2 · 실패한 회차는 10분 뒤 한 번 다시 — **기본 켬**(2026-11-16 Dave «전부 기본 켬» · `retry: false` 인 루틴만 안 돈다 · `core/routineRetry`)
        const info = this.routineRuns.get(r.id); this.routineRuns.delete(r.id); this.startQueue.kick()   // 제시각 회차가 끝났으면 줄에 자리가 났다
        if (res && !res.ok && info && info.attempt === 1) {
          const def = this.registry.bot(info.botId)?.routines.find((x) => x.name === r.routine)
          if (def && retryOn(def) && def.enabled !== false) {
            this.runs.note({ event: 'retry', botId: info.botId, routine: def.name, run: r.id, ms: this.retryDelayMs })
            const key = `${info.botId}::${def.name}`, why = res.reason
            this.dropRetry(key)
            const t = setTimeout(() => {
              this.retryTimers.delete(key)
              const b = this.registry.bot(info.botId); const d = b?.routines.find((x) => x.name === def.name)
              if (b && d && d.enabled !== false && retryOn(d)) this.runRoutine(b, d, { attempt: 2, ...(why ? { reason: why } : {}) })
            }, this.retryDelayMs)
            t.unref(); this.retryTimers.set(key, t)
          }
        }
      }
      // DA · ask 로 온 편지가 든 턴이 끝났다 — bridge_send 로 답하지 않았으면 마지막 답으로 답 편지를 쓴다(기다리는 쪽에 돌려준다)
      if (r.channel && prev === 'running' && r.state !== 'running' && r.state !== 'awaiting_input') {
        this.askTurnEnded(r)
        this.sessions.closeAsks(r, (id) => answerAfter(r.items as { kind: string; text?: string }[], id) !== null)   // DB · 화면 «묻는 중» → «답함»
      }
      // EC · 위임 결과 회수 — 넘겨받은 턴이 끝났으면 결과를 원래 채널에 · 채널이 결과를 받고도 답 편지 없이 끝났으면 done 편지를 대신
      if (prev === 'running' && r.state !== 'running' && r.state !== 'awaiting_input') {
        try {
          for (const g of this.delegs.ended(r.id, r.items as ChatLine[], r.state === 'error' ? (r.lastError ?? '세션 오류') : undefined)) this.returnDelegation(g)
          if (r.channel) for (const x of this.delegs.retEnded(r.channel, r.items as ChatLine[])) this.finishDelegation(r, x.ret.peerId, x.ret.re, x.answer || x.ret.fallback)
        } catch (e) { this.log(`⚠ 위임 결과 회수 실패 · ${(e as Error).message}`) }
      }
      // L · 턴이 끝나면 사용량 캐시를 비운다 — 다음 /api/usage 가 새 기록을 훑어 60초 안에 원격 패널이 바뀐다
      if (prev === 'running' && r.state !== 'running') { invalidateUsage(); planNow(this.sessions.bin, true); this.context.onTurnEnd(r) }   // BD · 턴을 썼으니 실제 한도도 다시(60초 문턱 안에서)
      this.broadcast({ ev: 'sessions', botId: r.botId, sessions: this.sessions.list(r.botId) })
      if (!notify || r.state === 'awaiting_input') return
      const bot = this.registry.bot(r.botId)
      const last = [...r.items].reverse().find((i) => i.kind === 'assistant') as { text: string } | undefined
      const asRoutine = !!r.routine && !r.adopted   // CC · 사람이 이어받은 루틴 세션의 답은 사람 세션처럼 알린다
      if (r.state === 'done') this.notifier.emit(asRoutine ? 'routine' : 'done', r.botId, `${bot?.name ?? ''} · ${STATE_LABEL.done}`, mdPlain(last?.text ?? r.name).slice(0, 140), r.id, { push: !asRoutine || bot?.routines.find((x) => x.name === r.routine)?.push !== false })
      if (r.state === 'error') this.notifier.emit('error', r.botId, `${bot?.name ?? ''} · ${STATE_LABEL.error}`, (r.lastError ?? '세션 오류').split('\n').pop()!.slice(0, 140), r.id)
    })
  }

  systemPrompt(bot: Bot, loose = false): string {
    const parts: string[] = []
    if (loose) return [LOOSE_RULES_MD, this.registry.todoRules() ?? TODO_RULES_PROMPT, DEVICE_RULES_MD, VISUAL_RULES_MD].join('\n\n')   // OT · 오케스트레이터 지침을 안 준다
    // BH · orch_ask — 볼트의 orchestrator.md·폴더 CLAUDE.md 가 옛 판이어도 규칙이 닿게 시스템 프롬프트로도 준다(DEVICE_RULES_MD 와 같은 이유)
    if (bot.orchestrator) { const op = this.registry.orchestratorPrompt(); parts.push(op); if (!op.includes('봇이 보낸 요청')) parts.push(ORCH_REQUEST_RULES_MD); else if (!op.includes('Dave 가 직접 한 말')) parts.push(`## 봇이 보낸 요청에 붙은 Dave 원문 (orch_ask)\n${DAVE_SAID_RULES_MD}`) }   // CS · 옛 orchestrator.md 에도 닿게
    else parts.push(`너는 Folder Bot 의 봇이다. 폴더 "${bot.rel}" 안에서 일한다. 산출물은 이 폴더에 둔다.\n${ORCH_ASK_HINT}\n${ORCH_REPORT_HINT}`)
    // BQ · 연결 편지를 받거나 보낼 수 있는 봇에게만 편지 규칙을 준다
    if (this.bridges?.cfg.peers.some((p) => p.enabled && (this.isDeliverTarget(p, bot) || p.maySend.includes(bot.id) || p.mayAsk.some((x) => askPatternHits(x, askBotOf(bot)))))) parts.push(LETTER_RULES_MD)
    parts.push(this.registry.todoRules() ?? TODO_RULES_PROMPT)   // CK-3 · 볼트 `todo-rules` 블록이 이긴다
    parts.push(DEVICE_RULES_MD)   // J-2 · 볼트 CLAUDE.md 에도 같은 글이 있지만, 옛 볼트에는 없으므로 시스템 프롬프트로도 준다
    parts.push(VISUAL_RULES_MD)   // 그림으로 답하기(2026-11-13) — 순서 · 비교 · 숫자는 블록으로. 있는 볼트의 CLAUDE.md 는 건드리지 않으므로 시스템 프롬프트로 준다
    const lc = this.links?.card(bot.rel)   // LM · «이어진 폴더» 카드 — 세션 시작 때 받는다
    if (lc) parts.push(lc)
    const ctx = todoContext(bot.abs)
    if (ctx) parts.push(ctx)
    return parts.join('\n\n')
  }

  afterBotsChanged(): void {
    // 🔴 다시 짜고 나서 보낸다 (AA-1) — 스케줄 결과(lastError·nextRun)가 같은 판에 실려 나가야 화면이 사실을 본다
    const bots = this.registry.bots()
    this.routines.reschedule(bots)
    this.routineNotes?.sync(bots)   // 최종 리뷰 · `.bot.yml` 을 손으로 고쳐도 그 폴더 CLAUDE.md 구역이 따라온다
    this.broadcast({ ev: 'bots', bots })
    void this.day?.docs.all()
  }

  /**
   * EC · **끼워 넣기** — 사람이 줄 세워 둔 말을, 턴을 멈추지 않고 그 세션의 도는 턴에 넣는다(`SessionManager.steer`).
   * 도는 턴이 없으면(누르는 사이 끝난 경주) 보통 말로 보낸다 — `sendToBot` 과 같은 길이라 로그인 대기·자동화 세션 이어받기(CC)도 그대로 탄다.
   * ⚠ 턴의 출처(`turnFrom`)는 건드리지 않는다 — 루틴·봇이 연 턴은 사람이 한마디 넣어도 그 턴이 끝날 때까지 루틴·봇의 턴이다(`SessionManager.steer` 머리말).
   * 거절(Codex · 카드가 걸림)은 이어받기 표시를 남기기 **전에** 던진다 — 말이 안 들어갔는데 세션만 «사람이 이어받음» 이 되지 않게.
   * @returns how — 'steered' 끼워 넣음 · 'sent' 보통 말로 보냄 / sessionId — 말이 들어간 세션(갈라 열렸으면 새 채팅)
   */
  steerSession(bot: Bot, sessionId: string, text: string, client?: ClientCtx): { how: 'steered' | 'sent'; sessionId: string } {
    const r = this.sessions.get(sessionId)
    if (!r || r.botId !== bot.id) throw new Error('그런 대화가 없어요')
    const v = this.sessions.steerCheck(r, bot)
    if (!v.ok && !v.sendable) throw new SteerRefused(v.text ?? '지금은 끼워 넣을 수 없어요', v.why ?? 'idle')
    const loggedOut = this.auth.verdict === 'unreadable' || this.auth.verdict === 'loggedout'
    // 턴이 없다 · 로그인이 풀렸다 → 보통 말의 길로
    if (!v.ok || loggedOut) return { how: 'sent', sessionId: this.sendToBot(bot, text, r.id, undefined, undefined, { client }) }
    // CC · 사람이 자동화 세션에 말을 넣었다 — 루틴·봇끼리는 그 세션을 채팅으로 옮기고(같은 세션에 끼워 넣는다),
    //      소통·채널은 새 채팅을 갈라 연다(그 채팅에는 도는 턴이 없으니 `steer` 가 보통 말로 보낸다)
    const t = this.sessions.takeOver(r, bot)
    return { how: this.sessions.steer(t, bot, text, client), sessionId: t.id }
  }

  /** PO · GD · 할 일을 폴더의 새 세션 입력칸에 채운다 — 보내는 것은 사람이다(`host/give`) */
  give(x: GiveIn): GiveOut {
    return giveTask({
      day: this.day, orchId: ORCH_ID, bot: (id) => this.registry.bot(id), sessions: (t) => this.sessions.ofTask(t),
      open: (id, name, task, loose) => this.sessions.create(this.registry.bot(id)!, name, { task, unsent: 'fill', loose }).id,
      blank: (id, sid) => isEmptyDraft(this.drafts.get(id, sid)), refill: (sid) => this.sessions.setUnsent(sid, 'fill'),
      // ⚠ 초안을 먼저 알리고 표시를 바꾼다 — 화면은 `ready` 를 보고 입력칸을 풀고 초점을 준다
      fill: (_id, sid, v) => { const r = this.sessions.get(sid); if (!r?.unsent) return; const id = r.botId /* OT · 짓는 사이 다른 폴더로 옮겨졌을 수 있다 */, draft = this.drafts.set(id, sid, { ...v, at: Date.now() }, 'give'); this.broadcast({ ev: 'draft', botId: id, sid, draft, by: 'give' }); this.sessions.setUnsent(sid, 'ready') },
      fail: (sid, why) => { this.log(`넘긴 할 일의 시킬 말을 못 채웠어요 · ${sid} · ${why}`); this.sessions.failStart(sid, why) },
      write: (t) => llmTodoPrompt(t)
    }, x)
  }
  /**
   * OT · 할 일이 다른 프로젝트로 갔다 — 그 할 일의 대화(지난 대화까지)를 함께 옮긴다. 인박스로 가면 프로젝트 없는 대화가 된다.
   * 오케스트레이터에게 맡긴 대화처럼 그 할 일의 폴더에 있지 않던 것은 제자리에 둔다.
   */
  private moveTalks(task: string, from: string, to: string): void {
    const at = (s: { botId: string; loose?: boolean }, place: string) => (place === INBOX_ID ? !!s.loose : s.botId === place && !s.loose)
    const bot = this.registry.bot(to === INBOX_ID ? ORCH_ID : to); if (!bot) return
    for (const s of this.sessions.ofTask(task)) if (at(s.moving ? { botId: s.moving.botId, loose: s.moving.loose } : s, from)) try { this.sessions.moveTo(s.id, bot, to === INBOX_ID) } catch (e) { this.log(`할 일은 옮겼지만 대화를 못 옮겼어요 · ${s.id} · ${(e as Error).message}`) }
  }
  /** OT · 대화가 있는 자리 — 답이 끝나면 옮기기로 한 대화는 **갈 곳**이 자리다. 할 일은 이미 거기 있다 */
  placeOf(r: SessionRec): string { const at = r.moving ?? r; return at.loose ? INBOX_ID : at.botId }
  /**
   * OT · 대화를 다른 프로젝트로. 할 일의 대화면 할 일이 함께 간다(`only` 면 대화만). `to` 는 봇 id · `inbox`(프로젝트 없음) · 오케스트레이터(되돌릴 때만).
   * 문서에 적은 할 일은 그 문서와 함께 있어야 하므로 대화만 간다.
   */
  moveSession(sid: string, to: string, only = false): { how: 'moved' | 'later' | 'same'; from: string; task: boolean } {
    const r = this.sessions.get(sid); if (!r) throw new Error('대화를 찾지 못했어요')
    const loose = to === INBOX_ID, bot = this.registry.bot(loose ? ORCH_ID : to); if (!bot) throw new Error('옮길 프로젝트를 찾지 못했어요')
    const from = this.placeOf(r), hit = !only && r.task && to !== ORCH_ID ? this.day.byTask(r.task) : null
    if (hit && !hit.rel && hit.botId === from && from !== to) { this.day.assign(hit.t.line, hit.t.title, to, from); return { how: r.moving ? 'later' : 'moved', from, task: true } }
    return { how: this.sessions.moveTo(sid, bot, loose), from, task: false }
  }
  /**
   * OT · 할 일을 알고 시작하는 대화. 제목과 내용은 첫 말 앞에 워커에게만 붙는다.
   * `after` 는 «새로 시작» — 그 대화와 같은 할 일의 새 대화가 되고 앞의 것은 지난 대화가 된다. 아직 할 일로 안 남긴 대화면 번호를 그때 붙여 둘을 잇는다.
   */
  tagTalk(x: { task?: string; after?: string }): { task?: string; name?: string; prelude?: string } {
    const old = x.after ? this.sessions.get(x.after) : undefined
    if (old && !old.task) this.sessions.setTask(old.id, newTodoId())
    const task = old?.task ?? x.task; if (!task || !/^[a-z0-9]{4,16}$/.test(task)) return {}
    const hit = this.day.byTask(task), name = hit ? plainTitle(hit.t.title) : old?.name
    const body = hit?.note.body.trim().slice(0, 4000)
    return { task, name, prelude: [
      hit ? `[앱 안내] 이 대화는 할 일 «${plainTitle(hit.t.title)}» 을 하는 대화다. 할 일은 ${hit.at} 에 있다.${hit.t.due ? ` 마감은 ${hit.t.due} 이다.` : ''}${body ? `\n할 일에 적힌 내용:\n${body}` : ''}` : '',
      old ? `[앱 안내] 사람이 같은 일을 새 대화로 다시 시작했다. 앞의 대화 «${old.name}» 의 내용은 이 대화에 들어 있지 않다.` : ''
    ].filter(Boolean).join('\n\n') }
  }
  /** OT · 대화를 할 일로 남긴다 — 그 프로젝트(없으면 인박스)의 todo.md 에 적고 번호로 잇는다. 이미 할 일이면 날짜만 바꾼다 */
  keepTalk(sid: string, day?: string | null): { task: string; folder: string; title: string; made: boolean } {
    const r = this.sessions.get(sid); if (!r) throw new Error('대화를 찾지 못했어요')
    if (r.channel || r.comm || r.routine || (r.botId === ORCH_ID && !r.loose)) throw new Error('이 대화는 할 일로 남길 수 없어요')
    const hit = r.task ? this.day.byTask(r.task) : null
    if (hit) { if (day !== undefined) this.day.plan(hit.rel ? `${hit.botId}|${hit.rel}` : hit.botId, hit.t.line, hit.t.title, day, null); return { task: r.task!, folder: hit.botId, title: hit.t.title, made: false } }
    const id = r.task ?? newTodoId(), m = this.day.make(this.placeOf(r), { title: r.name, id, ...(day ? { day } : {}) })
    this.sessions.setTask(sid, id); return { task: id, folder: m.folder, title: m.title, made: true }
  }
  /** OT · 어느 프로젝트의 일인지 첫 답 뒤에 한 번 — 문서에 적은 할 일은 그 문서와 함께 있어야 하니 묻지 않는다 */
  private async guessPlace(r: SessionRec, first: string): Promise<void> {
    if (r.task && this.day.byTask(r.task)?.rel) return
    const g = await askPlace(this.registry.bots(), first, this.sessions.bin), now = this.sessions.get(r.id)
    if (!g || !now?.loose || now.moving || now.guess?.did || !this.registry.bot(g.to)) return
    this.sessions.setGuess(r.id, g); this.guesses.write({ t: Date.now(), sid: r.id, to: g.to, c: g.c })
  }
  /** OT · 제안에 답했다 — `put` 은 그 프로젝트로, `other` 는 고른 곳으로, `left` 는 두고 다시 묻지 않는다, `undone` 은 넣었다가 되돌림 */
  answerGuess(sid: string, did: GuessDid, to?: string): { how: 'moved' | 'later' | 'same'; to?: string } {
    const r = this.sessions.get(sid), g = r?.guess; if (!r || !g?.to) throw new Error('제안이 없어요')
    const go = did === 'put' ? g.to : did === 'other' ? to : did === 'undone' ? INBOX_ID : undefined; if (did === 'other' && !go) throw new Error('옮길 프로젝트를 골라 주세요')
    const how = go ? this.moveSession(sid, go).how : 'same'
    this.sessions.setGuess(sid, { did }); this.guesses.write({ t: Date.now(), sid, to: go && did === 'other' ? go : g.to, c: g.c ?? 0, did })
    return { how, ...(go ? { to: go } : {}) }
  }
  /** BE · 봇당 4개 — 쉬는 워커가 있으면 재우고 자리를 낸다. 전부 일하는 중이면 까닭을 돌려준다 */
  private noRoom(botId: string): string | null {
    return this.sessions.liveCountFor(botId) >= 4 && !this.sessions.sleepLru(undefined, botId) ? `${this.registry.bot(botId)?.name ?? botId} 은 세션 4개가 모두 일하는 중이에요. 하나 끝나면 이어서 하세요.` : null
  }
  /** 세션 지우기 — 할 일을 맡았던 세션이면 마지막 답 한 줄을 그 할 일의 «지난 경위» 에 남긴다 */
  dropSession(id: string): void {
    const r = this.sessions.get(id)
    if (r?.task) try { const said = headSum(turnReply(r.items).answer, 1)[0]; if (said) this.day.trace(r.task, `세션 «${r.name}» — ${said}`) } catch (e) { this.log(`할 일에 세션 자취를 못 남겼어요: ${(e as Error).message}`) }
    this.sessions.remove(id)
  }
  /** PO · 오케스트레이터가 할 일을 넘긴다 — 사람이 누른 것과 같은 규칙(새 세션 · 도는 것이 있으면 그 세션) */
  sendTask(fromSid: string, to: Bot, key: string, text: string, re?: string): { sid: string; note: string } {
    const t = this.tasks.claim(key), inbox = t.botId === INBOX_ID
    if (!inbox && t.botId !== to.id) throw new Error('그 할 일은 다른 폴더에 있어요 — 할 일이 있는 폴더의 봇에게 넘겨 주세요')
    const on = this.sessions.ofTask(t.id).find((s) => s.botId === to.id && live(s))
    if (!on && inbox && !to.orchestrator) { const full = this.noRoom(to.id); if (full) throw new Error(full); this.day.assign(t.line, t.title, to.id, t.who) }
    const d = this.sendDelegated(ORCH_ID, fromSid, to, text, on ? { session: on.id, re } : { name: plainTitle(t.title), re })
    this.sessions.setTask(d.sid, t.id); return d
  }

  /** 세션에 지시 — 없으면 만든다 */
  sendToBot(bot: Bot, text: string, sessionId?: string, name?: string, from?: string, opts: { model?: string; effort?: string; permissionMode?: PermissionMode; vendor?: 'claude' | 'codex'; client?: ClientCtx; grant?: string[] } = {}): string {
    let r = sessionId ? this.sessions.get(sessionId) : undefined
    // 🔴 다른 봇의 세션에 이 봇 신분으로 말을 넣지 않는다 — 잠든 세션이면 이 봇의 MCP·시스템 프롬프트로 깨어나 신분이 섞인다(맥락 상황판 최종 검토 2)
    if (r && r.botId !== bot.id) throw Object.assign(new Error(`그 대화는 ${this.registry.bot(r.botId)?.name ?? r.botId} 봇의 대화예요 — 그 봇으로 보내 주세요`), { code: 'wrong-bot' })
    // 🔴 봇끼리 오가는 말은 받는 봇의 «🤝 소통» 세션 하나로 (2026-10-02 Dave) — 세션을 집어 보냈으면 그 세션으로(답 돌려주기)
    if (!r && from && !name) r = this.sessions.commOf(bot, from)
    if (!r) {
      const list = this.sessions.list(bot.id).filter((x) => sessArea(x) === 'chat' && !x.loose)   // 사람의 «이어서» 는 자동화 세션(소통·채널·루틴·봇끼리)으로 가지 않는다(CC)
      if (!name && list.length && !from) r = this.sessions.get(list[0].id)
      if (!r) {
        // BE · 봇당 4개도 같은 규칙 — 넘치면 그 봇의 가장 오래 안 쓴 쉬는 워커를 재운다. 전부 일하는 중일 때만 거절한다.
        //    호스트 전체 상한(15)은 워커를 띄우는 자리(`sessions.ensureWorker`)가 지킨다 — 새로 만들 때도, 잠든 세션을 깨울 때도
        const full = this.noRoom(bot.id); if (full) throw new Error(full)
        // BH · 위임으로 새로 연 세션은 출처를 남긴다 — `orch_ask` 가 이것으로 «되묻기 고리» 를 막는다
        r = this.sessions.create(bot, name ?? (from ? `위임 · ${clock(Date.now())}` : '메인'), { ...opts, ...(from ? { delegatedFrom: from } : {}) })
      }
    }
    // CC · 사람이 자동화 세션에 보낸 말 — 루틴·봇끼리는 그 세션을 채팅으로 옮기고, 소통·채널은 새 채팅을 갈라 연다
    if (!from) r = this.sessions.takeOver(r, bot)
    if (this.auth.verdict === 'unreadable' || this.auth.verdict === 'loggedout') {
      this.sessions.setUnsent(r.id, undefined)
      this.queued.push({ botId: bot.id, sessionId: r.id, text, origin: from ? 'bot' : 'human' })
      this.sessions.get(r.id)!.items.push({ id: `q${Date.now()}`, t: Date.now(), kind: 'system', text: '메인의 Claude 로그인이 필요해 대기열에 뒀어요. 복구되면 이어서 보내요.' })
      this.broadcast({ ev: 'chat', sessionId: r.id, item: r.items[r.items.length - 1] })
      return r.id
    }
    // 다른 봇이 보낸 말은 받는 세션이 일하는 중이면 큐에서 기다린다(SessionManager.sendFromBot)
    if (from) this.sessions.sendFromBot(r, bot, { text, from, fromName: this.registry.bot(from)?.name, t: Date.now(), ...(opts.grant?.length ? { grant: opts.grant } : {}) })
    else this.sessions.send(r, bot, text, opts.client)
    return r.id
  }

  /** RB-3 · 루틴 변경 기록 · 폴더 CLAUDE.md 루틴 구역 */
  routineNotes!: RoutineNotes
  /** RB-2 · 켜질 때 몰리는 실행(끊긴 회차 재시도 · 놓친 회차 보충)의 줄 — 동시 2개 · 예정 시각 이른 것부터 */
  private startQueue = new StartQueue(2, () => this.onTimeLive())
  /** RB-2 · 줄을 거쳐 시작한 회차(세션 id) — 나머지 도는 루틴은 제시각 회차다 */
  private fromQueue = new Set<string>()
  /** 최종 리뷰 · 지금 도는 제시각 회차 수 — 줄의 동시 한도에 넣는다(60분 넘은 것은 끝난 셈 · 멈춘 세션이 줄을 영영 막지 않게) */
  private onTimeLive(now = Date.now()): number {
    let n = 0
    for (const [sid, x] of this.routineRuns) if (!this.fromQueue.has(sid) && now - x.t < RUN_TIMEOUT_MS) n++
    return n
  }
  /** RB-2 · 줄에서 시작한 회차가 끝나면 부를 것(세션 id → 자리 비우기) */
  private waitEnd = new Map<string, () => void>()
  /** RB-2 · 줄에 세워 돌린다 — 회차가 끝나거나 60분(`RUN_TIMEOUT_MS`)이 지나면 다음 것이 뜬다 */
  queueRun(at: number, b: Bot, r: RoutineDef, why: { attempt?: number; catchup?: number; reason?: string } = {}): void {
    // 🔴 최종 리뷰 · 같은 루틴은 줄에 하나만 · 차례가 왔을 때 그사이 이 호스트가 이미 돌렸으면(제시각 회차·croner 의 늦은 타이머) 건너뛴다
    const t0 = Date.now(), key = `${b.id}::${r.name}`
    const queued = this.startQueue.push(at, () => new Promise<void>((res) => {
      const cur = this.registry.bot(b.id), d = cur?.routines.find((x) => x.name === r.name)
      if (!cur || !d || d.enabled === false) { res(); return }   // 줄에서 기다리는 사이 지워졌거나 꺼졌다
      const sid = this.runRoutine(cur, d, why)
      this.fromQueue.add(sid)
      const timer = setTimeout(() => { if (this.waitEnd.delete(sid)) res() }, RUN_TIMEOUT_MS); timer.unref()
      this.waitEnd.set(sid, () => { clearTimeout(timer); res() })
    }), { key, skip: () => { const done = this.routines.ranSince(b.id, r.name, t0); if (done) this.log(`줄에서 기다리던 회차를 건너뛰어요(그사이 이미 돌았어요): ${b.name} · ${r.name}`); return done } })
    if (!queued) this.log(`이미 줄에서 기다리는 루틴이라 또 넣지 않아요: ${b.name} · ${r.name}${why.catchup ? ' · 보충' : ''}${why.attempt ? ` · ${why.attempt}번째 시도` : ''}`)
  }
  /** RB-2 · 이 호스트가 루틴 주인인가 — `.claude/ops.yml` 의 `host:`(운영 감시와 같은 판정 · 없으면 어디서나) */
  ownsRoutines(): boolean {
    return ownsPeer({ host: this.routineOwner() }, [hostname(), this.hostName(), this.cfg.hostName ?? ''])
  }
  /** 루틴 주인 맥 이름 — `.claude/ops.yml` 의 `host:` · 없거나 못 읽으면 undefined(= 어디서나). 상황판 409 글도 이 이름을 쓴다 */
  routineOwner(): string | undefined {
    try { const f = join(this.registry.root, '.claude', 'ops.yml'); if (existsSync(f)) return parseOps(readFileSync(f, 'utf8')).host } catch { /* 못 읽으면 지금처럼 어디서나 */ }
    return undefined
  }
  /** RB-2 · 공유 실행 기록에 그 시각 이후 시작이 있나 — 다른 호스트가 이미 돌린 회차 */
  sharedRan(): (botId: string, name: string, t: number) => boolean {
    let m = new Map<string, number>()
    try { m = latestStarts(this.runs.events()) } catch (e) { this.log(`실행 기록을 못 읽었어요: ${(e as Error).message}`) }
    return (botId, name, t) => (m.get(`${botId}::${name}`) ?? 0) >= t
  }
  /** RB-5 · 루틴 보드 한 장 — 페이지·도구·정기보고 공용 */
  routineBoard(now = Date.now()): Board {
    let events: ReturnType<RunLog['events']> = []
    try { events = this.runs.events() } catch (e) { this.log(`실행 기록을 못 읽었어요: ${(e as Error).message}`) }
    return buildBoard(this.registry.bots(), (id, r) => this.routines.decorate(id, r), events, this.routineNotes.all(), now, (b) => !!this.routineNotes.noteFile(b))
  }
  /** RB-4 · 정기보고 «⏰ 루틴» 덩이 — 요약 한 줄 · 문제 · 그동안 바뀐 루틴 */
  routineOverview(since: number, problemsOnly = false): { summary: string; problems: unknown[]; changes: unknown[]; counts?: Board['counts'] } {
    const now = Date.now(), board = this.routineBoard(now)
    let rows: ReturnType<typeof pairRuns> = []
    try { rows = pairRuns(this.runs.events()) } catch { /* 위에서 이미 알렸다 */ }
    const problems = board.routines.filter((r) => r.state === 'fail' || r.state === 'missed' || r.state === 'unknown')
      .map((r) => ({ bot: r.bot, routine: r.name, state: r.state, when: r.when, why: r.last?.reason ?? r.error ?? null, daveTodo: r.daveTodo, last: r.last ? new Date(r.last.start).toISOString() : null }))
    const changes = this.routineNotes.all().filter((c) => c.at >= since).map((c) => ({ at: new Date(c.at).toISOString(), bot: this.registry.bot(c.botId)?.name ?? c.botId, routine: c.routine, actor: c.actor, what: c.what, why: c.why ?? null }))
    return { summary: boardSummary(rows, since, now, board.today.slots), problems, changes, ...(problemsOnly ? {} : { counts: board.counts }) }
  }
  /** RB-2 · 맥이 잠들었다 깼다 — 그 사이 놓친 회차를 같은 규칙으로 보충한다(desktop powerMonitor `resume`) */
  onWake(): void {
    this.log('깨어남 — 놓친 루틴 회차를 확인해요')
    void this.alarms.kick()
    try { this.routines.catchUp(this.registry.bots(), Date.now(), this.sharedRan()) } catch (e) { this.log(`놓친 회차 보충 실패: ${(e as Error).message}`) }
  }

  /** BR-2 · 이 호스트가 돌린 루틴 회차(세션 id → 몇 번째 시도) — 재시도 판단 */
  private routineRuns = new Map<string, { botId: string; attempt: number; t: number }>()
  /**
   * 10분 뒤 다시 돌리려고 걸어 둔 타이머(`botId::루틴`) — 그사이 같은 루틴이 어떤 길로든 다시 돌면 걷는다.
   * 🔴 안 걷으면 사람이 [지금 돌리기] · «실패 N개 다시 돌리기» 로 돌린 직후 타이머가 또 돌려 같은 일이 두 번 나간다.
   */
  private retryTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private dropRetry(key: string): void { const t = this.retryTimers.get(key); if (t) { clearTimeout(t); this.retryTimers.delete(key) } }
  /** 지금 도는 루틴 회차(`botId::루틴`) — 60분 넘은 것은 끝난 셈(`onTimeLive` 와 같은 기준) */
  private runningRoutines(now = Date.now()): Set<string> {
    const out = new Set<string>()
    for (const [sid, x] of this.routineRuns) { const name = this.sessions.get(sid)?.routine; if (name && now - x.t < RUN_TIMEOUT_MS) out.add(`${x.botId}::${name}`) }
    return out
  }
  /**
   * «실패 N개 다시 돌리기» (2026-11-16 Dave «일괄 재실행 버튼») — 마지막 회차가 실패로 끝난 루틴을 시작 줄에 세운다(동시 둘 · `StartQueue`).
   *    화면이 보낸 목록(`items`)이 있으면 그 안에서만 고른다 — 사람이 확인 창에서 본 것만 돈다. 판정은 보드와 같은 값(`rerunnable`)이다.
   * ⚠ 두 번째 시도로 적는다 — 이것마저 실패해도 10분 뒤 또 돌지 않는다(사람이 보고 돌린 회차다).
   */
  rerunFailed(items?: { botId: string; name: string }[]): { queued: { bot: string; name: string }[]; skipped: { bot: string; name: string; why: string }[] } {
    const now = Date.now(), live = this.runningRoutines(now)
    const queued: { bot: string; name: string }[] = [], skipped: { bot: string; name: string; why: string }[] = []
    const failed = rerunnable(this.routineBoard(now).routines)
    const want = items ? items.map((i) => ({ i, r: failed.find((f) => f.botId === i.botId && f.name === i.name) })) : failed.map((r) => ({ i: { botId: r.botId, name: r.name }, r }))
    for (const { i, r } of want) {
      const b = this.registry.bot(i.botId), d = b?.routines.find((x) => x.name === i.name), key = `${i.botId}::${i.name}`
      const why = !b || !d ? '루틴이 이제 없어요' : !r ? '마지막 회차가 실패가 아니에요' : live.has(key) ? '지금 돌고 있어요' : this.startQueue.has(key) ? '이미 줄에서 기다려요' : ''
      if (why || !b || !d || !r) { skipped.push({ bot: b?.name ?? i.botId, name: i.name, why }); continue }
      this.dropRetry(key)
      this.runs.note({ event: 'retry', botId: b.id, routine: d.name, ...(r.last?.run ? { run: r.last.run } : {}), by: 'person' })
      this.queueRun(now, b, d, { attempt: 2, ...(r.last?.reason ? { reason: r.last.reason } : {}) })
      queued.push({ bot: b.name, name: d.name })
    }
    if (queued.length) this.log(`실패한 루틴 ${queued.length}개를 다시 돌려요: ${queued.map((q) => `${q.bot} · ${q.name}`).join(' / ')}`)
    return { queued, skipped }
  }
  /** @returns 루틴 세션 id */
  runRoutine(bot: Bot, r: RoutineDef, why: { attempt?: number; catchup?: number; reason?: string } = {}): string {
    this.log(`루틴 실행: ${bot.name} · ${r.name}${why.attempt && why.attempt > 1 ? ` · ${why.attempt}번째 시도` : ''}${why.catchup ? ' · 놓친 회차 보충' : ''}`)
    this.dropRetry(`${bot.id}::${r.name}`)   // 어떤 길로든 다시 돌면 걸어 둔 «10분 뒤 다시» 는 필요 없다
    this.routines.markRun(bot.id, r.name)
    const run = routineRun(r, why.attempt && why.attempt > 1 ? { ...(why.reason ? { reason: why.reason } : {}) } : undefined)   // BS · 문구와 권한 모드를 같은 값에서 · 다시 도는 회차는 한 줄 더
    const s = this.sessions.create(bot, `루틴 · ${r.name}`, { permissionMode: run.mode, routine: r.name })
    this.runs.start(s.id, bot.id, bot.name, r.name, why)
    this.routineRuns.set(s.id, { botId: bot.id, attempt: why.attempt ?? 1, t: Date.now() })
    /**
     * AI · 루틴 세션은 둘까지 → CC · **루틴마다** 둘까지 + 7일 지난 자동 세션 (2026-10-12) → **루틴마다 하나** (2026-10-19). 새로 만든 뒤 걷는다 —
     * 🔴 채팅(사람이 이어받은 세션 포함)·도는 중·확인 대기·백그라운드·대기 말·30분 안 활동은 걷지 않는다(`core/autoArea`).
     */
    this.sweepAuto(bot.id)
    this.sessions.send(s, bot, run.text, undefined, 'routine')
    return s.id
  }

  /**
   * 🔴 **CI · 끊긴 루틴 회차** (2026-10-13 오케스트레이터 제보 — 12:00 SNS 게시 루틴이 12:02 업데이트 적용으로 끊겨 조용히 빠졌다).
   *    ① 켜질 때 기록을 닫고(`RunLog.recoverInterrupted` · fail · «호스트 재시작으로 중단») 그 세션에 한 줄 남긴다.
   *    ② 다시 돌릴지는 루틴의 `retry` 가 정한다(BR-2 와 같은 값 · 2026-11-16 부터 기본 켬 — `retry: false` 인 루틴만 안 돈다). 켜져 있으면 두 번째 시도로 한 번(«앞 회차가 한 일을 먼저 확인» 한 줄과 함께),
   *       꺼져 있거나 이미 두 번째였으면 오케스트레이터 소통 세션에 한 줄 — 다시 돌릴지는 사람이 정한다.
   */
  recoverInterrupted(): ReturnType<RunLog['recoverInterrupted']> {
    let cut: ReturnType<RunLog['recoverInterrupted']> = []
    try { cut = this.runs.recoverInterrupted() } catch (e) { this.log(`끊긴 회차를 못 읽었어요: ${(e as Error).message}`) }
    for (const c of cut) {
      this.log(`끊긴 루틴 회차를 닫았어요: ${c.bot} · ${c.routine} · ${c.run}`)
      this.sessions.systemNote(c.run, `이 루틴 회차는 메인이 다시 뜨면서(업데이트 적용·앱 재시작) 끊겼어요 — 실행 기록에 «실패 · ${INTERRUPTED_REASON}» 로 닫았어요.`)
    }
    return cut
  }
  /** CI ② — 끊긴 회차를 다시 돌리거나(retry) 오케스트레이터에게 알린다 · 보충 창(6시간)보다 오래된 회차는 알리기만 */
  afterInterrupted(cut: ReturnType<RunLog['recoverInterrupted']>, now = Date.now()): void {
    const told: string[] = []
    for (const c of cut) {
      const b = this.registry.bot(c.botId), d = b?.routines.find((x) => x.name === c.routine)
      const hm = new Date(c.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
      if (b && d && retryOn(d) && d.enabled !== false && c.attempt === 1 && now - c.at <= CATCHUP_WINDOW_MS) {
        this.runs.note({ event: 'retry', botId: c.botId, routine: c.routine, run: c.run, reason: INTERRUPTED_REASON })
        this.queueRun(c.at, b, d, { attempt: 2, reason: INTERRUPTED_REASON })   // RB-2 · 보충과 한 줄에 — 시작 시각이 이르니 자연히 먼저
        continue
      }
      const why = !b || !d ? '루틴이 이제 없어요' : d.enabled === false ? '루틴이 꺼져 있어요' : c.attempt > 1 ? '이미 두 번째 시도였어요' : !retryOn(d) ? '«실패하면 다시 돌리기» 가 꺼져 있어요(retry: false)' : '보충 창(6시간)이 지났어요'
      told.push(`- ${c.bot} · «${c.routine}» · ${hm} 시작 · 세션 ${c.run} — 다시 안 돌림: ${why}`)
    }
    if (told.length) this.notifyOrch(`[운영 · 끊긴 루틴 ${told.length}건] 메인이 다시 뜨면서(업데이트 적용·앱 재시작) 도중에 끊긴 루틴 회차예요. 실행 기록은 «실패 · ${INTERRUPTED_REASON}» 로 닫았어요.\n${told.join('\n')}\n다시 돌릴지는 그 봇이나 사람이 정해요(routine_run). 외부 발송이 든 루틴이면 이미 나갔는지 먼저 확인하세요.`, 'ops')
  }

  /**
   * 🔴 CI-2 · 루틴 아닌 턴이 끊겼다(세션 쪽이 켜질 때 «끊겼어요» 로 닫았다 · `core/cutTurn`). 봇·바깥 상대가 시킨 턴이면 시킨 쪽이 결과를
   *    기다리고 있으니 오케스트레이터에게 한 턴으로 알린다. 다시 돌리지는 않는다 — 외부 발송·파일 쓰기가 두 번 나갈 수 있다.
   *    사람이 시킨 턴은 그 사람이 대화에서 «끊겼어요» 줄을 본다.
   */
  afterCutTurns(cut: SessionManager['cutTurns']): void {
    const told: string[] = []
    for (const c of cut) {
      const bot = this.registry.bot(c.botId)
      this.log(`끊긴 턴을 닫았어요: ${bot?.name ?? c.botId} · ${c.name} · ${c.id}`)
      if (c.from !== 'bot' && c.from !== 'peer' && c.from !== 'routine') continue
      const hm = c.at ? new Date(c.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '시각 모름'
      told.push(`- ${bot?.name ?? c.botId} · «${c.name}» · ${hm} 시작 · 세션 ${c.id} · 시킨 쪽: ${c.from === 'peer' ? '바깥 상대(연결)' : c.from === 'routine' ? '루틴' : '봇'}`)
    }
    if (told.length) this.notifyOrch(`[운영 · 끊긴 턴 ${told.length}건] 메인이 다시 뜨면서(업데이트 적용·앱 재시작) 도중에 끊긴 턴이에요. 그 세션에 «끊겼어요» 줄을 남겼고 다시 돌리지는 않았어요.\n${told.join('\n')}\n이어서 시키려면 그 봇에게 다시 보내 주세요(같은 세션이면 끊기기 전 맥락을 이어받아요). 외부 발송이 든 일이면 이미 나갔는지 먼저 확인하세요.`, 'ops')
  }

  /**
   * CC · 자동화 영역 정리 — 루틴이 돌 때(그 봇)와 매시간(모든 봇). 지운 세션은 «지웠다» 표식 → 7일 뒤 앱 데이터 trash(되살리기 가능).
   * @returns 지운 세션 id
   */
  sweepAuto(botId?: string, now = Date.now()): string[] {
    const ids = autoToDrop(this.sessions.list(botId), now)
    for (const id of ids) { const r = this.sessions.get(id); this.log(`자동화 세션 정리: ${id}${r ? ` · ${r.name}` : ''}`); this.sessions.remove(id) }
    return ids
  }

  /** 맥락 상황판(`ContextHost`) — 앱 데이터 폴더. ⚠ 몸의 `dataDir()` 은 모듈 함수(paths.ts)다 */
  dataDir(): string { return dataDir() }
  /** 맥락 상황판(`ContextHost`) — 요금제 창 사용량(기다리지 않는다). ⚠ 몸의 `planNow` 는 모듈 함수(planUsage.ts)다 */
  planNow(): PlanUsage | null { return planNow(this.sessions.bin) }

  /** 메인(호스트) 이름 — 설정값이 없으면 맥의 컴퓨터 이름(시스템 설정 › 일반 › 정보), 그것도 없으면 hostname */
  private computerName = ''
  hostName(): string {
    if (this.cfg.hostName?.trim()) return this.cfg.hostName.trim()
    if (!this.computerName) { try { this.computerName = process.platform === 'darwin' ? execFileSync('/usr/sbin/scutil', ['--get', 'ComputerName'], { timeout: 2000 }).toString().trim() : '' } catch { /* */ } if (!this.computerName) this.computerName = hostname().replace(/\.local$/, '') || 'Host' }
    return this.computerName
  }
  /** 볼트 루트 저장 — 되세우기는 `onRoot` 를 가진 쪽 몫이다 */
  setRoot(root: string): string {
    const abs = canon(resolve(root))
    this.cfg.root = abs; saveConfig(this.cfg)
    this.log(`볼트 루트: ${abs}`)
    return abs
  }

  setNames(o: { hostName?: string; homeName?: string; deviceId?: string; deviceName?: string }): void {
    if (o.hostName !== undefined) this.cfg.hostName = o.hostName.trim() || undefined
    if (o.homeName !== undefined) this.cfg.homeName = [...o.homeName.trim()].slice(0, 12).join('') || undefined
    if (o.deviceId && o.deviceName !== undefined) { const d = this.cfg.devices.find((x) => x.id === o.deviceId); if (d && o.deviceName.trim()) d.name = o.deviceName.trim().slice(0, 40) }
    saveConfig(this.cfg)
  }
  /** 설정 → 세션 매니저. ⚠ 벤더마다 따로 — 섞으면 Codex 세션이 Claude 모델로 떠서 죽는다 */
  private applyDefaults(cfg = this.cfg): void {
    this.sessions.defaults = {
      claude: { model: cfg.defaultModel, effort: cfg.defaultEffort },
      codex: { model: cfg.defaultCodexModel, effort: cfg.defaultCodexEffort }
    }
    this.sessions.codexSandbox = cfg.codexSandbox ?? 'read-only'
    this.sessions.openaiApiKey = cfg.openaiApiKey
    this.sessions.defaultPermissionMode = cfg.defaultPermissionMode && cfg.defaultPermissionMode !== 'default' ? cfg.defaultPermissionMode : undefined
    // 절전 — 0 이면 «안 재운다» (밤새 돌리는 사람) · 아니면 그 분 뒤. 기본은 60분 (루프 4/10)
    const idle = cfg.idleMinutes === undefined ? 60 : cfg.idleMinutes
    this.sessions.idleTtlMs = idle > 0 ? idle * 60 * 1000 : Number.POSITIVE_INFINITY
    this.sessions.approvalTimeoutMin = approvalTimeoutMin(cfg.approvalTimeoutMinutes)   // EB · 비면 기본(끄기) · 0 은 끄기
  }
  /** EB · 승인 시간 초과(분) — 사람이 시작하지 않은 턴만. 이미 시계가 걸린 요청은 걸릴 때의 값으로 간다 */
  setApprovalTimeout(minutes: number): void { this.cfg.approvalTimeoutMinutes = approvalTimeoutMin(minutes); this.applyDefaults(); saveConfig(this.cfg) }
  setIdle(minutes: number): void { this.cfg.idleMinutes = Math.max(0, Math.round(minutes)); this.applyDefaults(); saveConfig(this.cfg) }
  /** 맥락 상황판 설정 — 요약 끄기 · 하루 호출 상한(설정 › 세션 · 사용량). 값 검사는 게이트웨이가 한다 */
  setContext(o: { off?: boolean; dailyCap?: number | null }): void {
    const next: { off?: boolean; dailyCap?: number } = { ...this.cfg.context }
    if (o.off !== undefined) next.off = o.off
    if (o.dailyCap === null) delete next.dailyCap   // 비움 = 기본값(500)으로
    else if (o.dailyCap !== undefined) next.dailyCap = o.dailyCap
    this.cfg.context = next; saveConfig(this.cfg)
  }
  /** 기본 모델·생각 레벨 — 저장하면 다음 세션부터. `agent` 로 어느 CLI 것인지 가른다 */
  setDefaults(model: string, effort: string, agent: 'claude' | 'codex' = 'claude', permissionMode?: string): void {
    if (agent === 'codex') { this.cfg.defaultCodexModel = model || undefined; this.cfg.defaultCodexEffort = effort || undefined }
    else {
      this.cfg.defaultModel = model || undefined; this.cfg.defaultEffort = effort || undefined
      // 새 채팅 기본 권한 — 아는 값만 받는다. `default` 는 «안 정함» 과 같아서 지운다
      if (permissionMode !== undefined) this.cfg.defaultPermissionMode = isPermMode(permissionMode) && permissionMode !== 'default' ? permissionMode : undefined
    }
    this.applyDefaults()
    saveConfig(this.cfg)
  }
  /** 조용한 시간 — `HH:MM` 둘. 종전엔 설정에 있으면서 화면이 고칠 길이 없었다(2026-09-17) */
  /** UN · 볼트 md 전부의 볼트 기준 경로 — 같은 표면 같은 배열을 돌려준다(`core/cite` 가 배열마다 한 번만 편다) */
  private docsMemo: { src: string[]; out: string[] } | null = null
  async vaultDocs(): Promise<string[]> {
    const src = await this.names.mds(this.registry.root)
    if (this.docsMemo?.src !== src) this.docsMemo = { src, out: src.map((p) => relative(this.registry.root, p)) }
    return this.docsMemo.out
  }
  /** UN · 칸 순서 — 틀린 글이면 거절한다(조용히 처음 값으로 되돌리면 사람이 고른 순서가 사라진다) */
  setCols(v: unknown): string {
    if (typeof v !== 'string' || readCols(v) !== v) throw new Error('칸 순서가 올바르지 않아요')
    this.cfg.cols = v === COL_DEFAULT ? undefined : v
    saveConfig(this.cfg); this.broadcast({ ev: 'cols', cols: v })
    return v
  }
  /** AL · 바뀐 칸만 받는다 — 모르는 값은 `readPrefs` 가 버린다. 다른 기기의 설정 화면에도 바로 보인다 */
  setNotifyPrefs(x: unknown): NotifyPrefs {
    const p = readPrefs(x, this.notifier.prefs()); this.cfg.notify = p; saveConfig(this.cfg)
    this.broadcast({ ev: 'prefs', prefs: p }); void this.alarms.kick(); return p
  }
  /** 할 일이나 일정이 바뀌면 다음 알림을 다시 센다 — 줄줄이 바뀔 때 한 번만 */
  private alarmTimer: ReturnType<typeof setTimeout> | null = null
  private alarmsSoon(): void { if (this.alarmTimer || !this.alarms) return; this.alarmTimer = setTimeout(() => { this.alarmTimer = null; void this.alarms.kick() }, 1500); this.alarmTimer.unref?.() }
  /** AL · 알림을 눌러 연 창의 단추 — 줄 번호를 믿지 않고 할 일을 다시 찾는다 */
  alarmAct(id: string, act: string): { ok: true; at?: number } {
    const ref = this.notifier.events.find((n) => n.id === id)?.ref, title = this.notifier.events.find((n) => n.id === id)?.title ?? ''
    if (!ref) throw new DayError(404, '알림을 찾지 못했어요')
    if (act === 'later') return { ok: true, at: this.alarms.later(ref, title, ref.k === 'day' ? 60 : 10) }
    if (ref.k === 'habit' && act === 'done') { this.day.habits.full(ref.key, 'hand', ref.day); return { ok: true } }
    if (ref.k === 'habit' && act === 'start') {
      if (this.focus.get()?.phase === 'focus') throw new DayError(409, '이미 집중 중이에요. 지금 것을 마치고 시작해 주세요')
      this.focusHabit(ref.key); return { ok: true }
    }
    if (ref.k !== 'task' || (act !== 'done' && act !== 'start')) throw new DayError(400, '할 수 없는 일이에요')
    const hit = this.alarms.find(ref); if (!hit) throw new DayError(409, '그사이 끝냈거나 시간을 옮긴 할 일이에요')
    const { p, t } = hit
    if (act === 'done') { this.day.done(p.rel ? `${p.id}|${p.rel}` : p.id, t.line, t.title, true); return { ok: true } }
    if (this.focus.get()?.phase === 'focus') throw new DayError(409, '이미 집중 중이에요. 지금 것을 마치고 시작해 주세요')
    this.focus.start({ botId: p.id, line: t.line, title: t.title, ...(p.rel ? { rel: p.rel } : {}) }); return { ok: true }
  }
  /** FM · 포커스 모드 — 설정은 메인에 하나. 고친 칸만 받는다 */
  focusCfg(): FocusCfg { return readFocusCfg(this.cfg.focus) }
  setFocusCfg(x: unknown): FocusCfg { const c = readFocusCfg(x, this.focusCfg()); this.cfg.focus = c; saveConfig(this.cfg); this.broadcast({ ev: 'focuscfg', cfg: c }); return c }
  focusView(): { focus: FocusTimer | null; focusLast: FocusLast | null; focusEar: string; focusCfg: FocusCfg } { return { focus: this.focus.get(), focusLast: this.focus.lastOne(), focusEar: this.focus.ear, focusCfg: this.focusCfg() } }
  private focusFrame(): void { if (this.focus) this.broadcast({ ev: 'focus', focus: this.focus.get(), last: this.focus.lastOne(), ear: this.focus.ear }) }
  /** 습관으로 집중을 시작한다 — 이어진 폴더가 있으면 그 폴더에서 */
  focusHabit(key: string, len?: number): FocusTimer {
    const h = this.day.habits.defs().find((x) => keyOfHabit(x) === key); if (!h) throw new DayError(404, '그 습관을 찾지 못했어요')
    const b = h.folder ? this.registry.bots().find((x) => habitsForFolder([h], [x.rel.split('/').pop(), x.rel, x.name, x.displayName]).length) : undefined
    const own = h.unit === 'min' && h.per === 'day' ? Math.min(120, Math.max(5, h.goal)) : undefined
    return this.focus.start({ botId: b && !b.orchestrator ? b.id : INBOX_ID, line: 0, title: h.name, habit: keyOfHabit(h), ...(len ?? own ? { len: len ?? own } : {}) })
  }
  /** 마지막으로 만진 화면 한 곳만 소리를 낸다 */
  setEar(id: string): void { if (!id || id === this.focus.ear) return; this.focus.ear = id.slice(0, 64); if (this.focus.get()) this.focusFrame() }
  /** 할 일의 완료 표시 — 줄 번호는 밀릴 수 있다. 같은 줄이 같은 제목이면 그 줄, 아니면 제목이 같은 안 끝난 줄 */
  focusDone(x: Pick<FocusLast, 'botId' | 'line' | 'rel' | 'title'>): boolean {
    const p = this.day.place(x.botId), list = this.day.items(x.botId, x.rel), it = list.find((t) => t.line === x.line && t.title === x.title && !t.done) ?? list.find((t) => t.title === x.title && !t.done)
    if (!p || !it) return false
    this.day.done(x.rel ? `${p.id}|${x.rel}` : p.id, it.line, it.title, true); return true
  }
  setQuiet(from: string, to: string, off?: boolean): void {
    const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
    if (!ok(from) || !ok(to)) throw new Error('시간은 HH:MM 이어야 해요')
    const wasOff = this.cfg.quiet?.off ?? false
    this.cfg.quiet = { from, to, ...((off ?? wasOff) ? { off: true } : {}) }   // off 를 안 보내면 켬/끔은 그대로
    saveConfig(this.cfg)
  }
  /** Codex 설정 — 샌드박스(= 권한 정책)와 API 키 */
  setCodex(o: { sandbox?: string; apiKey?: string }): void {
    if (o.sandbox === 'read-only' || o.sandbox === 'workspace-write' || o.sandbox === 'danger-full-access') this.cfg.codexSandbox = o.sandbox
    if (o.apiKey !== undefined) this.cfg.openaiApiKey = o.apiKey.trim() || undefined
    this.applyDefaults()
    saveConfig(this.cfg)
  }
  setToken(token: string): void {
    this.cfg.claudeOauthToken = token.trim() || undefined
    setOauthToken(this.cfg.claudeOauthToken)
    saveConfig(this.cfg)
    void this.refreshAuth()
  }
  async refreshAuth(fromFailure = false): Promise<AuthState> {
    const prev = this.auth.verdict
    this.auth = await checkAuth(this.cfg.claudeBin)
    // 세션이 인증 오류로 죽었는데 status 가 «로그인됨» 이라고 하면, status 가 틀린 것 — 문맥에서 못 읽는 경우다
    if (fromFailure && this.auth.verdict === 'loggedin') this.auth = { ...this.auth, verdict: 'unreadable', reason: '세션 프로세스가 자격증명을 못 읽었어요' }
    /**
     * 🔴 **어느 인증을 쓸지 여기서 한 번만 정한다** — 워커 env 가 그 결정을 따른다.
     *    키체인 로그인이 읽히면 장기 토큰을 **안 넣는다**: 토큰이 있으면 CLI 가 claude.ai 커넥터(MCP)
     *    로딩을 건너뛴다(`session.ts` 의 `cleanClaudeEnv` 머리말 · Dave 의 Akiflow 사고).
     * ⚠ `mode` 는 «실제로 무엇을 쓰고 있나» 다 — 토큰이 설정돼 있어도 키체인이 이기면 `login` 이다.
     */
    setKeychainLogin(!!this.auth.keychain)
    this.auth.mode = this.cfg.claudeOauthToken && !this.auth.keychain ? 'token' : 'login'
    this.broadcast({ ev: 'auth', auth: this.auth })
    if (this.auth.verdict === 'unreadable' && prev !== 'unreadable') this.notifier.emit('error', ORCH_ID, `${this.hostName()} 에서 Claude 로그인이 필요해요`, '메인에서 터미널 → claude → /login. 대기 중인 지시는 복구되면 이어서 해요.')
    if (this.auth.verdict === 'loggedout' && prev !== 'loggedout') this.notifier.emit('error', ORCH_ID, 'Claude 가 로그아웃됐어요', `${this.hostName()} 에서 claude → /login 을 해 주세요.`)
    if (this.auth.verdict === 'loggedin' && prev !== 'loggedin') this.sessions.drainAll()   // 로그인이 막혀 큐에만 둔 편지를 내보낸다
    if (this.auth.verdict === 'loggedin' && this.queued.length) {
      const q = this.queued; this.queued = []
      for (const it of q) { const b = this.registry.bot(it.botId); const r = this.sessions.get(it.sessionId); if (b && r) this.sessions.send(r, b, it.text, undefined, it.origin) }
    }
    return this.auth
  }

  private lastInbox = -1
  watchInbox(): void {
    const n = this.registry.inboxItems().length
    if (n !== this.lastInbox) { this.lastInbox = n; this.broadcast({ ev: 'inbox', count: n }) }
  }

  todoAdd(bot: Bot, title: string, desc: string, by: 'me' | 'bot', notify = false, section = '', meta: { due?: string; proposed?: boolean; id?: string } = {}): void {
    const items = todoAdd(bot.abs, title, desc, by, section, meta)
    this.noteTodoTitle(bot.id, title)
    this.todoSent(bot.id, items)
    if (notify && by === 'bot') this.notifier.emit('todo', bot.id, `${bot.name} · 할 일 남김`, `${title}${desc ? `: ${desc}` : ''}`)
  }
  /** todo.md 를 고친 뒤 — 화면에 알리고 캘린더도 맞춘다(CS) */
  todoSent(botId: string, items: TodoItem[]): void { this.broadcast({ ev: 'todo', botId, items }); this.day.sync.kick(); this.alarmsSoon() }
  todo(bot: Bot) { return readTodo(bot.abs) }
  /** 오른쪽 패널 «개요» 칸 — 폴더에 이미 있는 것만 모은다(모델을 부르지 않는다 · 계산은 `core/overview`) */
  overview(bot: Bot): Overview {
    const sp = join(bot.abs, 'state.md')
    let stateMd: string | null = null; let stateAt: number | undefined
    try { if (existsSync(sp)) { stateMd = readFileSync(sp, 'utf8'); stateAt = statSync(sp).mtimeMs } } catch { stateMd = null }
    const recs = this.sessions.list(bot.id).map((x) => this.sessions.get(x.id)).filter((r): r is SessionRec => !!r)
    const chips: { t: number; paths: string[] }[] = []
    for (const r of recs) for (const it of r.items) if (it.kind === 'files') chips.push({ t: it.t, paths: it.paths })
    let hasBoard = false; try { hasBoard = statSync(join(bot.abs, BOARD_REL)).isFile() } catch { /* 없으면 칸도 없다 */ }
    return buildOverview({ stateMd, stateAt, asks: recs.filter((r) => r.state === 'awaiting_input').length, todos: readTodo(bot.abs), chips, root: bot.abs, hasBoard })
  }
  /**
   * 폴더 개요 한 장(2026-11-15 Dave 카드 «파일에서 그대로») — 모델을 부르지 않고 폴더에 적힌 줄만 모은다. 계산은 `core/overviewPage`.
   * 못 읽는 파일은 «없다» 로 넘긴다(한 장은 그 덩이를 비우고 그렇게 말한다).
   */
  overviewPage(bot: Bot): OverviewPage {
    const read = (name: string): { md: string | null; at?: number } => { const p = join(bot.abs, name); try { return existsSync(p) ? { md: readFileSync(p, 'utf8'), at: statSync(p).mtimeMs } : { md: null } } catch { return { md: null } } }
    const st = read('state.md'), td = read('todo.md'), cm = read('CLAUDE.md')
    const recs = this.sessions.list(bot.id).map((x) => this.sessions.get(x.id)).filter((r): r is SessionRec => !!r)
    const chips: { t: number; paths: string[] }[] = []
    for (const r of recs) for (const it of r.items) if (it.kind === 'files') chips.push({ t: it.t, paths: it.paths })
    let around: { links: { id: string; label: string; why: string; botId?: string }[]; past: { label: string; why: string; file?: string }[] } = { links: [], past: [] }
    try { around = this.links?.around(bot.rel) ?? around } catch { /* 지도가 없어도 한 장은 선다 */ }
    return buildOverviewPage({ claudeMd: cm.md, stateMd: st.md, stateAt: st.at, todoMd: td.md, todoAt: td.at, todos: readTodo(bot.abs),
      asks: recs.filter((r) => r.state === 'awaiting_input').map((r) => ({ id: r.id, name: r.name })), chips, root: bot.abs, links: around.links, past: around.past, now: Date.now() })
  }
  /**
   * 🔴 **CK-3 · 지키게 하는 장치** — 사람이 시키지 않은 턴(봇·루틴·바깥 상대)이 `Edit` 로 todo.md 에 바로 쓴 `- [ ]` 줄은 «제안» 으로 돌린다.
   *    규칙만 적으면 도구를 안 거치는 길이 남는다(기획안 §4). 줄은 지우지 않고 `<!-- bot:proposed -->` 로 바꿔 사람이 [넣기] 할 때까지 기다린다.
   * ⚠ 호스트가 쓴 줄(화면의 + · todo_add/todo_propose)은 건드리지 않는다 — 턴 동안 그 줄들을 따로 적어 둔다(`hostWrote`).
   * ⚠ 사람이 «할 일로 적어 줘» 한 턴(`asksTodo`)은 거르지 않는다 — 그 대화가 곧 상의다(규칙 2의 예외). 사람이 시킨 턴이라도 할 일 이야기가 없으면 거른다.
   */
  private todoSnap = new Map<string, { titles: Set<string>; descs: Set<string>; n: number; human: boolean; add: boolean; at: number }>()
  /** 지금 턴이 `todo: add` 를 켠 루틴의 턴인가 — 그 루틴이 찾은 할 일은 제안을 거치지 않는다 */
  routineAdds(r: Pick<SessionRec, 'botId' | 'routine' | 'turnFrom'> | undefined): boolean { return r?.turnFrom === 'routine' && !!r.routine && this.registry.bot(r.botId)?.routines.find((x) => x.name === r.routine)?.todo === 'add' }
  private hostWrote = new Map<string, Set<string>>()
  /** CK-3 · 호스트가 쓴 줄(화면의 + · 고치기 · 도구)은 지키는 장치가 건드리지 않는다 — 최근 200개만 기억한다 */
  noteTodoTitle(botId: string, title: string): void {
    const w = this.hostWrote.get(botId) ?? new Set<string>(); w.add(title.trim().replace(/\s*:\s*$/, '')); if (w.size > 200) w.delete(w.values().next().value as string); this.hostWrote.set(botId, w)
  }
  private guardTodo(r: SessionRec, prev: SessionState): void {
    const bot = this.registry.bot(r.botId); if (!bot || bot.orchestrator) return
    const p = join(bot.abs, 'todo.md')
    // ⚠ 비교는 **제목**으로 한다 — 봇이 있던 줄의 설명을 고치는 것(규약: 못 한 이유 갱신)은 새 줄이 아니다
    const all = () => { try { return parseTodo(readFileSync(p, 'utf8')) } catch { return [] } }
    if (r.state === 'running' && prev !== 'running') {
      if (r.turnFrom && (r.turnFrom !== 'human' || !asksTodo(lastHumanText(r.items)))) {
        const xs = all()
        this.todoSnap.set(r.id, { titles: new Set(xs.map((t) => t.title)), descs: new Set(xs.map((t) => t.desc).filter(Boolean)), n: xs.length, human: r.turnFrom === 'human', add: this.routineAdds(r), at: Date.now() })
      }
      return
    }
    if (prev !== 'running' || r.state === 'running') return
    const snap = this.todoSnap.get(r.id); this.todoSnap.delete(r.id)
    if (!snap) return
    // 🔴 이 턴이 도구(Edit·Write)로 **이 todo.md 를 썼을 때만** 본다 — 그사이 사람이 패널·옵시디언에서 고친 줄을 봇 줄로 바꾸면 안 된다(리뷰 10/16)
    const same = (v: unknown) => { if (typeof v !== 'string') return false; try { return realpathSync(v).normalize('NFC') === realpathSync(p).normalize('NFC') } catch { return v.normalize('NFC') === p.normalize('NFC') } }
    const wrote = r.items.some((it) => it.kind === 'tool' && it.t >= snap.at - 1000 && ((/^(Edit|Write|MultiEdit)$/.test(it.name) && [it.input?.file_path, it.input?.path].some(same)) || (it.name === 'Bash' && /todo\.md/.test(String(it.input?.command ?? '')))))
    if (!wrote) return
    const mine = this.hostWrote.get(bot.id) ?? new Set<string>()
    let md: string; try { md = readFileSync(p, 'utf8') } catch { return }
    const items = parseTodo(md)
    // 🔴 사람이 시킨 턴은 **줄이 늘었을 때만** 본다 — 봇이 사람 줄의 제목을 고친 것(개명)을 새 봇 줄로 바꾸면 사람 줄의 주인이 봇으로 넘어간다(리뷰 10/16)
    if (snap.human && items.length <= snap.n) return
    const vanished = [...snap.titles].some((x) => !items.some((t) => t.title === x))
    let changed = 0
    for (const t of items) {
      if (t.done || t.proposed || t.ak) continue   // 옛 짝 표식(`ak:`)이 있는 줄은 사람 몫이다
      if (snap.titles.has(t.title) || mine.has(t.title)) continue
      if (vanished && t.desc && snap.descs.has(t.desc)) continue   // 제목만 바뀐 있던 줄(설명이 같다) — 새 줄이 아니다
      md = setMetaLine(md, t.line, snap.add ? { by: 'bot' } : { by: 'bot', proposed: true }); changed++   // `todo: add` 루틴이 쓴 줄은 봇 줄 표시만 붙인다
    }
    if (!changed) return
    atomicWrite(p, md)
    this.todoSent(bot.id, readTodo(bot.abs))
    console.log(`[folderbot] CK-3 · ${bot.name} — 사람이 시키지 않은 턴이 todo.md 에 바로 쓴 ${changed}줄${snap.add ? '에 봇 표시를 붙였어요' : '을 제안으로 돌렸어요'}`)
  }

  tree(dir: string, depth: number) {
    const base = join(this.registry.root, dir || '')
    if (!existsSync(base)) throw new Error('없는 폴더')
    return fileTree(base, depth).map(function flat(n): unknown { return { path: n.rel + (n.dir ? '/' : ''), children: n.children?.map(flat) } })
  }
  search(query: string, limit: number): string[] {
    const q = query.toLowerCase(); const out: { rel: string; m: number }[] = []
    const walk = (dir: string, d: number) => {
      let names: string[] = []; try { names = readdirSync(dir) } catch { return }
      for (const name of names) {
        if (name.startsWith('.') || name === 'node_modules') continue
        const abs = join(dir, name); let st; try { st = statSync(abs) } catch { continue }
        const rel = relative(this.registry.root, abs)
        if (rel.toLowerCase().includes(q)) out.push({ rel: rel + (st.isDirectory() ? '/' : ''), m: st.mtimeMs })
        if (st.isDirectory() && d > 0 && out.length < limit * 5) walk(abs, d - 1)
      }
    }
    walk(this.registry.root, 4)
    return out.sort((a, b) => b.m - a.m).slice(0, limit).map((x) => x.rel)
  }
  recentFiles(bot: Bot, limit = 12) { return recentFiles(bot.abs, limit) }
  shutdown(): void { this.alarms.close(); this.focus.dispose(); this.day.sync.close(); this.sessions.stopAll(); this.watcher.close(); this.bridges.closeAll(); this.wakeBatch.close(); this.ops.stop() }

  /** 오케스트레이터 «🤝 소통» 세션에 시스템이 한 줄 넣는다(봇의 말로 · 일하는 중이면 큐) — 로그인이 막혀 있으면 큐에만 */
  notifyOrch(text: string, from: string): void {
    this.log(text.split('\n')[0])
    const orch = this.registry.bot(ORCH_ID); if (!orch) return
    const r = this.sessions.commOf(orch, from)
    const msg: QueuedMsg = { text, from, fromName: from === 'ops' ? '🛠 운영 감시' : from, t: Date.now(), origin: 'bot' }
    if (this.auth.verdict === 'unreadable' || this.auth.verdict === 'loggedout') this.sessions.enqueue(r, msg); else this.sessions.sendFromBot(r, orch, msg)
  }

  // ── BU · orch_report — 폴더 봇의 보고를 모아 오케스트레이터에게 ─────────────────────────────
  private reportBuf: { bot: string; botId: string; kind: string; text: string; t: number }[] = []
  private reportTimer: NodeJS.Timeout | null = null
  /** 보고를 모아 두는 시간 — 그 사이 온 보고는 한 턴으로 넘어간다(장애·급함은 바로) */
  reportHoldMs = Number(process.env.FOLDERBOT_REPORT_HOLD_MS) || 5 * 60_000   // 검사 시임 — 스모크가 몇 초로 줄인다
  /** BR-2 · 실패한 루틴을 다시 돌리기까지(검사 시임 FOLDERBOT_RETRY_MS) */
  retryDelayMs = Number(process.env.FOLDERBOT_RETRY_MS) || RETRY_DELAY_MS
  /** @returns 'now'(바로 넘김) · 'held'(모아 둠) */
  orchReport(bot: Bot, kind: 'report' | 'done' | 'incident', text: string, urgent: boolean, sid = ''): 'now' | 'held' {
    const t = Date.now()
    this.reportBuf.push({ bot: bot.name, botId: bot.id, kind, text, t })
    this.runs.note({ event: 'report', botId: bot.id, bot: bot.name, kind, text: text.slice(0, 500), urgent: urgent || undefined, session: sid || undefined })
    if (urgent || kind === 'incident') { this.flushReports(); return 'now' }
    if (!this.reportTimer) { this.reportTimer = setTimeout(() => this.flushReports(), this.reportHoldMs); this.reportTimer.unref?.() }
    return 'held'
  }
  flushReports(): void {
    if (this.reportTimer) { clearTimeout(this.reportTimer); this.reportTimer = null }
    const items = this.reportBuf.splice(0); if (!items.length) return
    const orch = this.registry.bot(ORCH_ID); if (!orch) return
    const time = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
    const text = [`[보고 ← 폴더 봇 ${items.length}건]`, '(답이 필요 없는 보고다. 연결 상대에게 넘길 것만 골라 bridge_send 로 넘기고, 나머지는 기록만 한다.)', ...items.map((x) => `- [${time(x.t)} · ${x.bot} · ${x.botId} · ${x.kind}] ${x.text.replace(/\s*\n\s*/g, ' ')}`)].join('\n')
    const r = this.sessions.commOf(orch, 'reports')
    const msg: QueuedMsg = { text, from: 'reports', fromName: '📥 보고', t: Date.now(), origin: 'bot', reports: true }
    if (this.auth.verdict === 'unreadable' || this.auth.verdict === 'loggedout') this.sessions.enqueue(r, msg)
    else this.sessions.sendFromBot(r, orch, msg)
  }

  /**
   * BQ-8 · 깨울 편지 → 상대를 깨운다. 🔴 EB · 메일과 웹훅이 둘 다 적혀 있으면 **둘 다** 울린다(2026-12-04 Dave 승인).
   * 길마다 묶는다(`WakeBatcher`) — 메일은 10분 창(+1초 · `mailWake` 의 10분 문턱에 안 걸리게) · 웹훅은 30초 창. 창 안에 온 편지는 버리지 않고 창 끝에 한 번.
   * 결과는 실행 기록에 남긴다(키 값은 남기지 않는다). 묶여 기다리는 것은 `wake_held` 로.
   */
  private wakeBatch = new WakeBatcher((key, p) => { void this.wakeNow(key, p) })
  wakePeer(peer: PeerDef, payload: WakePayload): void {
    if (!peer.wake) return
    const routes: ('mail' | 'hook')[] = [...(peer.wake.mail && peer.wake.from ? ['mail' as const] : []), ...(peer.wake.env ? ['hook' as const] : [])]
    for (const via of routes) {
      if (this.wakeBatch.push(`${peer.id}:${via}`, via === 'mail' ? MAIL_GAP_MS + 1000 : HOOK_GAP_MS, payload) === 'held') this.runs.note({ event: 'wake_held', peer: peer.id, id: payload.id, via })
    }
  }
  private async wakeNow(key: string, p: HeldWake): Promise<void> {
    const [peerId, via] = key.split(':') as [string, 'mail' | 'hook']
    const peer = this.bridges.peer(peerId); if (!peer?.wake) return
    let res: { ok: boolean; status?: number; error?: string; skipped?: boolean }
    // DA · 메일 깨우기 — 받는 주소는 설정에 박힌 하나뿐(host/wake.ts mailWake) · 웹훅 — 0600 env 파일
    if (via === 'mail') res = await mailWake(peer.id, peer.wake.mail ?? '', peer.wake.from ?? '', wakeMail(peer, p))
    else try { res = await wakePeer(readWakeEnv(peer.wake.env ?? ''), p as unknown as Record<string, unknown>) } catch (e) { res = { ok: false, error: (e as Error).message } }
    this.runs.note({ event: 'wake', peer: peer.id, id: p.id, ok: res.ok, via, ...(p.more?.length ? { more: p.more.map((m) => m.id) } : {}), ...(res.skipped ? { skipped: true } : {}), ...(res.status ? { status: res.status } : {}), ...(res.error ? { error: res.error } : {}) })
    for (const id of [p.id, ...(p.more ?? []).map((m) => m.id)]) this.bridges.noteWake(id, res)
    if (!res.ok) this.log(`⚠ 연결 «${peer.name}» 깨우기 실패(${via === 'mail' ? '메일' : '웹훅'}) · ${res.error ?? res.status}`)
  }
  /**
   * BQ-8 · 상대가 조용하다 / 돌아왔다 — 실행 기록 + 오케스트레이터 소통 세션에 한 줄 + (끊김이면) `fallback_notify` 명령.
   * ⚠ 같은 일을 볼트 감시기도 한다면 둘 중 하나만 켠다(알림이 두 갈래가 된다).
   */
  peerSignal(peer: PeerDef, last: number, alive: boolean): void {
    const ago = Math.round((Date.now() - last) / 60_000)
    const at = new Date(last).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    this.runs.note({ event: alive ? 'peer_ok' : 'peer_stale', peer: peer.id, last: new Date(last).toISOString(), minutes: ago })
    const text = alive ? `[연결 회복] ${peer.icon} ${peer.name} — 다시 신호가 왔어요(${at}).` : `[연결 끊김] ${peer.icon} ${peer.name} — 마지막 신호 ${at}(${ago}분 전). 기대 주기 ${Math.round((peer.expectEveryMs ?? 0) / 60_000)}분을 넘었어요. 상대 쪽(앱·연결·루틴)을 확인해 주세요.`
    this.log(text)
    const orch = this.registry.bot(ORCH_ID)
    if (orch) { const r = this.sessions.commOf(orch, `peer:${peer.id}`); const msg: QueuedMsg = { text, from: `peer:${peer.id}`, fromName: `${peer.icon} ${peer.name}`, t: Date.now(), origin: 'bot' }; if (this.auth.verdict === 'unreadable' || this.auth.verdict === 'loggedout') this.sessions.enqueue(r, msg); else this.sessions.sendFromBot(r, orch, msg) }
    if (!alive && peer.fallbackNotify) execFile('/bin/sh', ['-c', `${peer.fallbackNotify} "$1"`, 'sh', text], { timeout: 30_000 }, (e) => { if (e) this.log(`⚠ 연결 «${peer.name}» 대체 알림 실패 · ${e.message}`) })
  }

  /**
   * BQ-9 · 연결 화면을 다시 읽으라는 신호 — 편지가 몰려도 0.5초에 한 번만 보낸다.
   * ⚠ 화면은 이 프레임만 믿지 않는다 — 다시 붙을 때와 30초마다 스스로 다시 읽는다(store 재접속 계약).
   */
  private bridgesTimer: NodeJS.Timeout | null = null
  private bridgesChanged(): void {
    if (this.bridgesTimer) return
    this.bridgesTimer = setTimeout(() => { this.bridgesTimer = null; this.broadcast({ ev: 'bridges' }) }, 500)
    this.bridgesTimer.unref?.()
  }
  /** BX · 이만큼 안에 도는(켜진) 루틴이 있나 — 셸의 «새벽 적용» 이 루틴과 겹치지 않게 30분씩 미룬다(desktop/dawn.js) */
  routineSoon(ms = 30 * 60_000): boolean {
    const now = Date.now()
    return this.registry.bots().some((b) => this.routines.decorate(b.id, b.routines).some((r) => r.enabled !== false && !!r.nextRun && r.nextRun >= now - 60_000 && r.nextRun - now <= ms))
  }
  /** BQ-9 · 그 상대의 채널 세션(받는 봇 · 채널 id 가 같은 것) — 스레드의 «채널 세션 열기» */
  channelFor(p: PeerDef): { botId: string; sid?: string } | null {
    const bot = this.registry.bots().find((b) => this.isDeliverTarget(p, b)); if (!bot) return null
    const sid = this.sessions.list(bot.id).filter((x) => x.channel === p.id).sort((a, b) => b.createdAt - a.createdAt)[0]?.id
    return { botId: bot.id, ...(sid ? { sid } : {}) }
  }
  private isDeliverTarget(p: PeerDef, bot: Bot): boolean { const q = p.deliver.bot; return q === bot.id || q === bot.name || q === bot.rel }
  /**
   * BQ-3·4 · 편지 묶음을 상대의 채널 세션에 넣는다 — 사람이 아니라 «바깥 상대» 의 턴(`turnFrom: peer`)이다.
   * 🔴 두 번 넣지 않는다 — 배달 기록을 쓰기 전에 꺼졌다 켜지면 같은 편지가 다시 오므로, 세션의 큐와 최근 대화에 그 id 가 있으면 건너뛴다.
   * 🔴 로그인이 막혀 있으면 보내지 않고 큐에만 둔다(파일로 저장된다) — 복구되면 `drainAll` 이 내보낸다.
   * @returns 세션 id · 넣을 봇이 없으면 null(기록하지 않고 다음 폴링에 다시)
   */
  deliverLetters(peer: PeerDef, items: Incoming[]): Record<string, string> | null {
    const bots = this.registry.bots()
    const home = bots.find((b) => this.isDeliverTarget(peer, b))
    // DA · 편지마다 받는 봇 — `to:` 가 받는 봇이 아닌 다른 봇이고 `may_ask` 안이면 그 봇의 채널로(파일로 온 편지도 같은 길). 밖이면 받는 봇으로
    const groups = new Map<Bot, Incoming[]>()
    for (const x of items) {
      let bot = home
      const to = x.letter.to
      if (to && to !== 'orch' && to !== peer.deliver.bot) { const t = askTarget(peer, bots.map(askBotOf), to); if ('bot' in t) bot = bots.find((b) => b.id === t.bot.id) ?? home }
      if (!bot) continue
      groups.set(bot, [...(groups.get(bot) ?? []), x])
    }
    if (!groups.size) { this.log(`⚠ 연결 «${peer.name}» 편지를 넣을 봇 «${peer.deliver.bot}» 이 없어요 — 편지는 그대로 두고 다음에 다시`); return null }
    const out: Record<string, string> = {}
    for (const [bot, list] of groups) {
      const direct = bot !== home
      const r = this.sessions.channelOf(bot, peer.id, peer.deliver.session, peer.trust, direct ? [] : peer.daveMay)
      for (const x of list) out[x.letter.id] = r.id
      const queued = new Set((r.queue ?? []).flatMap((q) => q.letters ?? []))
      const recent = r.items.slice(-400).filter((i) => i.kind === 'user').map((i) => (i as { text: string }).text)
      const fresh = list.filter((x) => !queued.has(x.letter.id) && !recent.some((t) => t.includes(`id="${x.letter.id}"`)))
      if (!fresh.length) continue
      // DA · 폴더 봇에 바로 간 편지 — 오케스트레이터가 모르는 일이 없게 소통 기록에 한 줄(턴을 쓰지 않는다)
      if (direct) { const orch = this.registry.bot(ORCH_ID); if (orch) { const c = this.sessions.commOf(orch, `peer:${peer.id}`); for (const x of fresh) this.sessions.systemNote(c.id, `직접 ask · ${peer.name} → ${bot.name} · ${x.letter.id}${x.letter.title ? ` · ${x.letter.title}` : ''}`) } }
      // CN · «Dave 말» 편지는 따로 한 턴 — 그 턴에서만 dave_may 도구가 열린다(다른 편지와 섞으면 남의 편지도 권한을 얻는다). 폴더 봇 채널에는 dave_may 가 없다
      const said = !direct && peer.daveMay.length ? fresh.filter((x) => isDaveSaid(x.letter)) : []
      const rest = fresh.filter((x) => !said.includes(x))
      for (const [group, grant] of [[rest, []], [said, peer.daveMay]] as const) {
        if (!group.length) continue
        const msg: QueuedMsg = { text: letterBatch(peer.name, group.map((x) => ({ letter: x.letter, rel: x.rel })), grant, direct ? bot.name : undefined), from: `peer:${peer.id}`, fromName: `${peer.icon} ${peer.name}`, t: Date.now(), origin: 'peer', letters: group.map((x) => x.letter.id), ...(group.some((x) => x.letter.urgent) ? { urgent: true } : {}), ...(grant.length ? { grant: [...grant] } : {}) }
        if (this.auth.verdict === 'unreadable' || this.auth.verdict === 'loggedout') this.sessions.enqueue(r, msg)
        else this.sessions.sendFromBot(r, bot, msg)
      }
    }
    return Object.keys(out).length ? out : null
  }

  /**
   * 🔴 DA · `folderbot ask` 한 통 — 받는 봇 판정(`may_ask`) → 편지 파일 → 그 봇의 채널에 바로. 기다릴 거면 대기 창구에 건다.
   * 인증·주소·상한은 gateway 가 먼저 본다. 거절은 `code` 를 단 오류로 던진다 — 'refused'(may_ask 밖 · 없는 봇) · 'not-owner'(다른 맥이 주인).
   */
  askIn(peerId: string, o: { text: string; title?: string; to?: string; re?: string; kind?: string; urgent?: boolean }, wait: boolean): { id: string; rel: string; bot: { id: string; name: string }; sid: string | null } {
    const peer = this.bridges.peer(peerId); if (!peer?.enabled) throw Object.assign(new Error('그런 연결이 없어요'), { code: 'refused' })
    const bots = this.registry.bots()
    const t = askTarget(peer, bots.map(askBotOf), o.to)
    if ('error' in t) throw Object.assign(new Error(t.error), { code: 'refused' })
    const bot = bots.find((b) => b.id === t.bot.id)!
    const out = this.bridges.askNow(peerId, { ...o, to: bot.orchestrator ? 'orch' : bot.rel })
    // 기다리면 대기 창구에 · 기다리지 않아도 급하면 건다 — 답이 날 때 긴급 메일로 알리려고(설계 2판 §2)
    if ((wait || o.urgent) && out.sid) this.askDesk.track(out.id, { peerId, botId: bot.id, sid: out.sid, urgent: !!o.urgent })
    // DB · 기다리든 안 기다리든(--no-wait 포함) 화면 맨 위에 «묻는 중» — 대기 창구와 따로 세션 기록에 단다
    if (out.sid) this.sessions.markAsk(out.sid, { id: out.id, by: peer.name, at: Date.now() })
    return { ...out, bot: { id: bot.id, name: bot.name } }
  }
  /**
   * 🔴 EC · 채널 세션의 `bot_send` — 이 턴이 다루는 상대 편지가 정해지면(하나뿐이거나 `re` 를 줬으면) 넘기는 말 끝에 위임 표지를 붙이고 표에 남긴다.
   * 받은 봇의 그 턴이 끝나면 결과가 채널로 돌아간다(`returnDelegation`). 채널이 아닌 세션(사람 · 소통)의 bot_send 는 종전 그대로.
   * @returns 받은 세션 id · 결과 글 끝에 붙일 한 줄
   */
  sendDelegated(fromBot: string, fromSid: string, to: Bot, text: string, o: { session?: string; name?: string; re?: string } = {}): { sid: string; note: string } {
    const r = this.sessions.get(fromSid)
    const peer = r?.channel ? this.bridges.peer(r.channel) : undefined
    let mark: { did: string; re: string } | undefined, note = ''
    if (r && peer) {
      const p = pickRe(r.items as ChatLine[], peer.id, o.re)
      if ('bad' in p) throw new Error(`re 는 편지 id 예요(받은 값 «${p.bad}»)`)
      if ('re' in p) mark = { did: DelegationDesk.newId(), re: p.re }
      else if ('many' in p) note = ` · 이 턴에 편지가 ${p.many.length}통이라 결과 회수를 안 걸었어요 — re 에 편지 id 를 넣으면 걸려요(${p.many.join(', ')})`
    }
    const sid = this.sendToBot(to, mark ? `${text}\n\n${delegMark(mark.did, peer!.name, mark.re)}` : text, o.session, o.name, fromBot)
    if (mark && peer) {
      this.delegs.add({ id: mark.did, peerId: peer.id, re: mark.re, fromBot, fromSid, toBot: to.id, toBotName: to.name, toSid: sid })
      this.runs.note({ event: 'deleg', peer: peer.id, re: mark.re, id: mark.did, to: to.id, sid })
      note = ` · 끝나면 결과가 이 채널로 돌아와요(위임 ${mark.did} · 편지 ${mark.re})`
    }
    return { sid, note }
  }
  /** EC · 원 편지 하나에 넘긴 일이 다 끝났다 — 결과 묶음 한 통을 그 상대의 지금 채널 세션에 넣는다(채널은 갈아탔을 수 있다) */
  private returnDelegation(g: Group): void {
    const peer = this.bridges.peer(g.peerId), bot = this.registry.bot(g.fromBot)
    const r = (bot ? this.sessions.channelNow(bot.id, g.peerId) : undefined) ?? this.sessions.get(g.fromSid)
    if (!peer || !bot || !r) { this.log(`⚠ 위임 결과를 돌려줄 채널이 없어요 · ${g.peerId} · 편지 ${g.re}`); return }
    // 바깥 상대의 일로 다룬다(턴 출처 peer) — 채널의 울타리(trust)와 «사람 지시 아님» 이 그대로 간다
    const msg: QueuedMsg = { text: resultBatch(g.gid, peer, g.re, g.results), from: `peer:${peer.id}`, fromName: `↩ 위임 결과 · ${g.results.map((x) => x.botName).join(' · ')}`, t: Date.now(), origin: 'peer' }
    this.delegs.returned(g, r.id)
    this.runs.note({ event: 'deleg_return', peer: peer.id, re: g.re, n: g.results.length, sid: r.id, ok: g.results.every((x) => x.ok) })
    if (this.auth.verdict === 'unreadable' || this.auth.verdict === 'loggedout') this.sessions.enqueue(r, msg)
    else this.sessions.sendFromBot(r, bot, msg)
  }
  /** EC · 채널이 결과를 받고도 원 편지에 답 편지를 안 썼다 — 그 턴의 마지막 답(없으면 넘긴 봇들의 결과)으로 done 편지 */
  private finishDelegation(r: SessionRec, peerId: string, re: string, text: string): void {
    try { this.bridges.send(peerId, r.botId, { kind: 'done', re, title: '위임 결과', text: text || '(결과 글이 비었어요)' }, { channel: true }) } catch (e) { this.log(`⚠ 위임 결과 done 편지를 못 썼어요 · ${re} · ${(e as Error).message}`) }
  }
  /** DA · ask 편지가 든 턴이 끝났다 — 그 턴에서 bridge_send(re) 로 답하지 않은 편지는 마지막 답으로 답 편지를 쓴다 */
  private askTurnEnded(r: SessionRec): void {
    for (const p of this.askDesk.pendingIn(r.id)) {
      const ans = answerAfter(r.items as { kind: string; text?: string }[], p.id)
      if (ans === null) continue   // 아직 큐에 있다 — 그 편지의 턴이 끝날 때
      if (r.state === 'error') this.askDesk.fail(p.id, r.lastError ?? '턴이 오류로 끝났어요')
      try { this.bridges.send(p.peerId, r.botId, { kind: 'reply', re: p.id, title: '답', text: ans || (r.state === 'error' ? `(턴이 오류로 끝났어요 — ${(r.lastError ?? '').split('\n').pop()?.slice(0, 200) ?? ''})` : '(답 없이 턴이 끝났어요)') }, { channel: true }) } catch (e) { this.log(`⚠ ask 답 편지를 못 썼어요 · ${p.id} · ${(e as Error).message}`) }
    }
  }
}

function summarize(req: PermissionRequest): string {
  const i = req.input
  const s = (k: string) => (typeof i[k] === 'string' ? (i[k] as string) : '')
  return (s('command') || s('file_path') || s('path') || s('url') || s('description') || JSON.stringify(i)).slice(0, 120)
}

/** DA · 봇 → `may_ask` 판정용 최소 꼴 */
function askBotOf(b: Bot): AskBot { return { id: b.id, name: b.name, rel: b.rel, orchestrator: b.orchestrator } }
