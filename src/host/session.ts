import { CLI_SLASH_FALLBACK, isCliSlash, withClient, type ClientCtx } from '../core/clientCtx'
import { providerBin } from './providers'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, utimesSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { homedir } from 'node:os'
import { transition, shouldNotify } from '../core/stateMachine'
import { assistantText, closeOpenItems, contextOf, itemId, modelOf, toolSummary, touchedPath, type StreamLine } from '../core/chat'
import { CodexWorker } from './codex'
import { fitsProvider, modelParts, sameModel } from '../core/agents'
import { COMPACT_TEXT, headSum, shortAnswer, SUM_FULL_MAX, turnReply, type ReplySum } from '../core/oneThread'
import { CODEX_LOCAL, parseLocalSlash } from '../core/slashLocal'
import { isAutoSessionName, titleFromText } from '../core/sessionTitle'
import { llmTitle } from './titleLLM'
import { llmTaskSum } from './taskSumLLM'
import { ORCH_ID } from './registry'
import { isModelRejected } from '../core/codexMap'
import { autoAllows, autoRejected, fallbackRules, isPermMode, mergeGrants, modeDrift, permModeLabel, rulesLabel, sessionOnly, spawnMode, type SessionGrants } from '../core/permPolicy'
import { DEFAULT_APPROVAL_TIMEOUT_MIN, approvalDenyMessage, approvalNote, approvalTimeoutApplies } from '../core/approvalTimeout'
import type { Bot, ChatItem, PermissionMode, PermissionRequest, QueuedMsg, SessionInfo, SessionState } from '../core/types'
import type { TurnFrom } from '../core/turnGuard'
import type { DocReq } from '../core/docReq'
import { channelSpawn, channelVerdict, type Trust } from '../core/bridges'
import { DOOR_HIDE } from '../core/todoDoor'
import { DOOR_SERVER } from '../core/doorApps'
import { compactReason, rotateReason } from '../core/compact'
import { autoKind, extraComms, forkHandover, migrateArea, takeoverMode } from '../core/autoArea'
import { movedPrelude, type MoveTo } from '../core/loose'
import type { TalkGuess } from '../core/placeGuess'
import { askAdd, askClose, askSeen, type AskMark } from '../core/askMark'
import { atomicWrite, dataDir, ensureDir } from './paths'
import { rewindPoint } from '../core/rewind'
import { slashCommands } from './slash'
import { cutAskNote, CUT_TURN_NOTE, cutTurnAtLoad } from '../core/cutTurn'
import { mark } from './slow'
import { askEcho, askResultText, type AskAnnotation } from '../core/askPreview'
import { agentIdIn, applyTaskLine, bgRunCount, closeRunningTasks, startAgentTask, upsertTask, type BgTask } from '../core/bgTasks'
import { steerVerdict, type SteerVerdict } from '../core/steer'

/** EA · 서브에이전트의 마지막 결과는 이만큼까지 든다 — 종전에는 다른 도구 결과와 같이 2000자에서 잘랐다(카드는 300자) */
export const SUB_RESULT_MAX = 20_000

/**
 * 워커 env — 중첩 마커를 지우고, **필요할 때만** 장기 토큰을 넣는다.
 *
 * 🔴 **키체인 로그인이 있으면 토큰을 안 넣는다** (2026-09-13 Dave 보고 — Akiflow MCP 가 안 뜸).
 *    `CLAUDE_CODE_OAUTH_TOKEN` 이 있으면 CLI 는 «다른 인증 소스가 우선» 으로 판정해
 *    **claude.ai 커넥터(MCP) 로딩을 통째로 건너뛴다**. 게다가 `claude setup-token` 토큰의 스코프는
 *    `user:inference user:profile` 뿐이라 `user:mcp_servers` 가 없어, 그 단계를 넘어도 못 쓴다.
 *    → GUI 앱(Folder Bot.app)은 키체인을 읽을 수 있으므로, 읽히면 **그쪽이 낫다**.
 * ⚠ 토큰은 «키체인을 못 읽는 자리»(SSH·launchd 로 띄운 미니)를 위한 **보험**으로 남는다 —
 *    그 자리에서는 `keychain` 이 거짓이라 자동으로 토큰이 다시 들어간다.
 * ⛔ 이 판정을 워커마다 다시 계산하지 마라 — `host.refreshAuth()` 한 곳이 정하고 여기에 알려 준다.
 *    두 곳이 각자 물어보면 «어떤 세션은 커넥터가 뜨고 어떤 세션은 안 뜨는» 상태가 된다.
 */
let oauthToken = ''
let keychainOk = false

/**
 * 세션에 `--add-dir` 로 붙이는 폴더 (BC · 2026-09-27) — 참조 폴더(`refs`)는 **읽으려고** 붙이고, 코드 리포(`repo`)가 있으면
 * 작업 폴더가 리포로 가므로 봇 폴더를 붙인다. 🔴 참조 폴더는 작업 폴더(cwd)를 바꾸지 않는다.
 */
export function extraDirs(bot: Pick<Bot, 'abs' | 'repo' | 'refs'>): string[] | undefined {
  const dirs = [...(bot.refs ?? []), ...(bot.repo ? [bot.abs] : [])]
  return dirs.length ? dirs : undefined
}

export function setOauthToken(t: string | undefined): void { oauthToken = (t ?? '').trim() }
export function setKeychainLogin(ok: boolean): void { keychainOk = ok }
export function cleanClaudeEnv(opts: { noToken?: boolean } = {}): Record<string, string> {
  const env = { ...process.env } as Record<string, string>
  for (const k of Object.keys(env)) if (/^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_EFFORT)/.test(k)) delete env[k]
  if (oauthToken && !keychainOk && !opts.noToken) env.CLAUDE_CODE_OAUTH_TOKEN = oauthToken
  // GUI 앱(Electron)에서 띄우면 셸 PATH 가 없다 — claude 가 부르는 node·git 이 보이게
  env.PATH = [env.PATH, '/opt/homebrew/bin', '/usr/local/bin', `${process.env.HOME ?? ''}/.local/bin`].filter(Boolean).join(':')
  return env
}
export const AUTH_ERROR = /Failed to authenticate|Not logged in|Please run \/login|Login expired|OAuth session expired|Invalid authentication|authentication_error/i

/**
 * 🔴 **AT · 턴을 띄우는 claude 는 목록을 만든 claude 와 같다** (2026-09-25 Dave: *«무조건 모델이나 실행환경에서의
 *    claude 버전만 확인하면 되는거 아니야?»*).
 * 종전에는 여기에 **따로** 「먼저 있는 경로」(`~/.local` → brew → `/usr/local`) 훑기가 있었다. AL 에서 목록 쪽
 * (`providers`)만 「가장 새 판」으로 고쳐서, **목록은 새 판(2.1.281)을 보고 Opus 5.5 를 내주는데 턴은 낡은
 * 판(2.1.278)으로 띄우는** 갈림이 생겼다 — 미니에서 난 `400 · does not support this model` 의 정체다.
 * ⇒ 고르는 곳은 `providers` 하나다. 여기서 다시 고르지 않는다. 사람이 정해 준 경로(환경변수·설정)만 먼저 이긴다.
 */
export function claudeBin(override?: string): string {
  if (process.env.FOLDERBOT_CLI_BIN) return process.env.FOLDERBOT_CLI_BIN
  if (override) return override
  return providerBin('claude') ?? 'claude'
}

/** `~/.claude/projects/<slug>/<sid>.jsonl` 이 있는가 — 없으면 --resume 을 붙이지 않는다(무한 재시도 사고 방지) */
export function transcriptExists(cwd: string, sid: string): boolean { return transcriptPath(cwd, sid) !== null }
/** CLI 기록 파일(jsonl) 자리 — 없으면 null */
export function transcriptPath(cwd: string, sid: string): string | null {
  const roots = [process.env.CLAUDE_CONFIG_DIR ? join(process.env.CLAUDE_CONFIG_DIR, 'projects') : join(homedir(), '.claude', 'projects')]
  for (const base of roots) {
    if (!existsSync(base)) continue
    const slugs = new Set<string>()
    for (const form of [cwd, cwd.normalize('NFC'), cwd.normalize('NFD')]) slugs.add(form.replace(/[^a-zA-Z0-9]/g, '-'))
    for (const s of slugs) { const f = join(base, s, `${sid}.jsonl`); if (existsSync(f)) return f }
    // 교차 디렉터리 조회(신형 CLI) — 전체 훑기
    try {
      for (const d of readdirSync(base)) { const f = join(base, d, `${sid}.jsonl`); if (existsSync(f)) return f }
    } catch { /* skip */ }
  }
  return null
}

/** `long` 이 `short` 의 내용으로 시작하나 — 이어 쓴 기록인지 본다 */
const startsWithFile = (long: string, short: string): boolean => { const a = readFileSync(short), b = readFileSync(long); return a.length <= b.length && a.equals(b.subarray(0, a.length)) }
/**
 * 🔴 폴더를 옮긴 세션의 CLI 기록을 새 경로 자리에도 둔다 (2026-11-20). CLI 는 기록을 «cwd 를 바꾼 이름» 폴더에 두는데,
 *    폴더를 옮기면 새 cwd 의 자리에는 기록이 없다. 다른 자리의 기록으로 `--resume` 하는지는 CLI 판마다 다를 수 있어,
 *    워커를 띄우기 직전에 찾은 기록(서브에이전트 폴더 포함)을 복사한다. 옛 파일은 지우지 않는다.
 * 🔴 OT · **가장 새 기록을 가져온다** (2027-01-02). 대화를 다른 프로젝트로 옮겼다가 되돌리면 새 자리에 이미 옛 기록이 있다.
 *    종전에는 «있으면 그대로» 라 그사이 한 말을 통째로 잊었다(실측). 있어도 다른 자리 것이 더 새것이면 덮는다 —
 *    같은 세션 id 의 기록은 이어 쓰기만 하므로 새것이 옛것을 품는다. 품지 않으면(터미널에서 옛 자리의 대화를 따로 이은 때)
 *    덮기 전에 사본을 옆에 남긴다. 쓰다 멈춘 파일이 «더 새것» 으로 남지 않게 다 쓴 뒤에 이름을 바꾼다.
 * ⚠ 띄우기 직전에만 한다 — 옮길 때 복사하면 그때 돌던 턴이 옛 자리에 마저 쓴 내용이 빠진다.
 * @returns 복사했으면 true
 */
export function carryTranscript(cwd: string, sid: string): boolean {
  const base = process.env.CLAUDE_CONFIG_DIR ? join(process.env.CLAUDE_CONFIG_DIR, 'projects') : join(homedir(), '.claude', 'projects')
  const slugs = [cwd.normalize('NFC'), cwd, cwd.normalize('NFD')].map((c) => c.replace(/[^a-zA-Z0-9]/g, '-'))
  const at = (d: string) => { const f = join(base, d, `${sid}.jsonl`); try { const st = statSync(f); return { f, d, t: st.mtimeMs, size: st.size } } catch { return null } }
  try {
    const have = slugs.map(at).find((x) => x)
    const src = readdirSync(base).map(at).filter((x) => x !== null).sort((a, b) => b.t - a.t || b.size - a.size)[0]
    if (!src || (have && (src.f === have.f || src.t <= have.t || slugs.includes(src.d)))) return false
    const dest = join(base, have?.d ?? slugs[0])
    mkdirSync(dest, { recursive: true })
    const to = join(dest, `${sid}.jsonl`), half = `${to}.half`
    if (have && !startsWithFile(src.f, have.f)) copyFileSync(have.f, join(dest, `${sid}.before-${Math.round(have.t)}`))
    copyFileSync(src.f, half); utimesSync(half, new Date(), new Date(src.t)); renameSync(half, to)   // 시각도 같게 — 다시 띄울 때 또 덮지 않는다
    const sub = join(base, src.d, sid)
    if (existsSync(sub)) cpSync(sub, join(dest, sid), { recursive: true })
    return true
  } catch { return false }
}

export interface SpawnSpec {
  cwd: string
  resume?: string | null
  permissionMode?: PermissionMode
  addDirs?: string[]
  mcpConfig?: string
  model?: string
  effort?: string
  name?: string
  appendSystemPrompt?: string
  bin?: string
  /** BQ-5 · 채널 세션 울타리(core/bridges.channelSpawn) — `default` 도 명시해 사용자 설정의 auto/bypass 를 안 따라가게 */
  explicitMode?: boolean
  strictMcp?: boolean
  disallowed?: string[]
  /** 묻지 않고 쓰게 할 도구 — 채널 세션 허용 목록(core/bridges.CHANNEL_ALLOW) */
  allowed?: string[]
  /** SG · 이 세션에서 «항상 허용» 한 것 — 다시 뜬 워커도 기억하게 `--settings` 로 싣는다(파일에는 안 쓴다) */
  grants?: SessionGrants
  /** CL-1 B · 되감기 — 이 답 uuid 직후로 갈라 새 세션으로 이어간다(`--resume-session-at` · `--fork-session`) */
  resumeAt?: string
}

/** Claude Code 상주 워커 (stream-json, 다중 턴, stdio 권한) */
export class ClaudeWorker extends EventEmitter {
  proc: ChildProcessWithoutNullStreams
  cliSessionId: string | null
  lastError = ''
  pending = new Map<string, PermissionRequest>()
  private deferredAsks = new Set<string>()
  private stderrBuf = ''
  /** EA · 답을 기다리는 제어 요청(`control`) — request_id → 답을 받을 함수 */
  private ctl = new Map<string, (r: ControlResult) => void>()
  /**
   * EB · 이 워커에 **요청한** 권한 모드 — 인자로 넘겼거나(`--permission-mode`) 도는 중에 바꾼(`setMode`) 값. 안 넘겼으면 undefined
   * (그때 CLI 는 그 맥의 Claude Code 설정 `permissions.defaultMode` 를 따른다 — 세션 워커는 늘 넘긴다 · `SessionManager.modeFor`).
   */
  askedMode?: PermissionMode
  /** EB · CLI 가 말해 준 **실제** 모드(`system/init` · `system/status` 의 `permissionMode` · 2.1.322 실측). 아직 못 들었으면 undefined */
  liveMode?: string
  /** EB · 지금 바꾸는 중인 모드 — 답(control_response)보다 상태 줄이 먼저 와도 «요청과 다르다» 로 보지 않게 */
  private switchingTo?: PermissionMode
  /** EB · 갈아 끼우려고 버린 워커 — 종료를 «턴이 끝났다» 로 세지 않는다(자동 모드를 못 켜 수동으로 다시 띄울 때) */
  dropped = false

  constructor(spec: SpawnSpec) {
    super()
    this.cliSessionId = spec.resumeAt ? null : spec.resume ?? null   // 되감으면 새 id 가 init 으로 온다 — 옛 id 로 되돌아가지 않게
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-prompt-tool', 'stdio']
    if (spec.permissionMode && (spec.permissionMode !== 'default' || spec.explicitMode)) { args.push('--permission-mode', spec.permissionMode); this.askedMode = spec.permissionMode }
    for (const d of spec.addDirs ?? []) args.push('--add-dir', d)
    if (spec.mcpConfig) args.push('--mcp-config', spec.mcpConfig)
    if (spec.strictMcp) args.push('--strict-mcp-config')
    args.push('--disallowedTools', [...(spec.disallowed ?? []), DOOR_HIDE].join(' '))   // TK-2 · 바깥 에이전트용 할 일 창구는 어느 봇 세션에서도 숨긴다
    if (spec.allowed?.length) args.push('--allowedTools', spec.allowed.join(' '))
    if (spec.model) args.push('--model', spec.model)
    if (spec.effort) args.push('--effort', spec.effort)
    if (spec.name) args.push('--name', spec.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60))
    if (spec.appendSystemPrompt) args.push('--append-system-prompt', spec.appendSystemPrompt)
    // TK-3 · 앱 연결로 Claude Code 에 넣은 다리는 봇 세션에서 띄우지도 않는다 — 도구는 어차피 숨는데(TK-2) 세션마다 프로세스가 하나씩 붙는다(2.1.358 실측: 막으면 0번 뜬다)
    args.push('--settings', JSON.stringify({ crossSessionInbound: 'accept', deniedMcpServers: [{ serverName: DOOR_SERVER }], ...(spec.grants ? { permissions: spec.grants } : {}) }))
    if (spec.resume && transcriptExists(spec.cwd, spec.resume)) { args.push('--resume', spec.resume); if (spec.resumeAt) args.push('--resume-session-at', spec.resumeAt, '--fork-session') }
    this.proc = spawn(claudeBin(spec.bin), args, { cwd: spec.cwd, env: cleanClaudeEnv() })
    this.proc.stderr.on('data', (d: Buffer) => { this.stderrBuf = (this.stderrBuf + d.toString()).slice(-4000); this.lastError = this.stderrBuf })
    this.proc.stdin.on('error', (e: Error) => { this.lastError = e.message })
    const rl = createInterface({ input: this.proc.stdout })
    rl.on('line', (raw) => this.onLine(raw))
    this.proc.on('exit', (code, signal) => { this.failControls('세션이 끝났어요'); this.emit('exit', code, signal, this.lastError) })
    this.proc.on('error', (err) => { this.lastError = err.message; this.failControls(err.message); this.emit('exit', 1, null, err.message) })
  }
  private failControls(why: string): void { for (const cb of [...this.ctl.values()]) cb({ ok: false, error: why }) }
  /**
   * EA · 제어 요청을 보내고 CLI 의 답(`control_response`)을 기다린다 — `stop_task` 처럼 «됐는지» 를 사람에게 말해야 하는 요청에 쓴다.
   * 답이 없으면 `timeoutMs` 뒤 실패로 푼다(옛 CLI 는 모르는 요청에 답을 안 할 수 있다). 권한 답(`respondPermission`)과는 다른 길이다.
   */
  control(request: Record<string, unknown>, timeoutMs = 6000): Promise<ControlResult> {
    const id = randomUUID()
    return new Promise((res) => {
      let timer: NodeJS.Timeout | undefined
      const done = (v: ControlResult) => { if (!this.ctl.delete(id)) return; if (timer) clearTimeout(timer); res(v) }
      this.ctl.set(id, done)
      timer = setTimeout(() => done({ ok: false, error: 'Claude Code 가 답하지 않았어요' }), timeoutMs); timer.unref()
      if (!this.write({ type: 'control_request', request_id: id, request })) done({ ok: false, error: '대화가 내려가 있어요' })
    })
  }
  /**
   * 🔴 **EB · 도는 워커의 권한 모드를 바로 바꾼다** — 제어 요청 `set_permission_mode {mode}` (CLI 2.1.322 실측 11/11:
   *    `control_response {subtype:success, response:{mode}}` 뒤에 `system/status {permissionMode}` 가 오고, 다음 턴의 init 도 새 모드다).
   *    종전에는 모드가 스폰 인자뿐이라 턴이 끝나야 새 모드로 떴다. 못 바꾸면(옛 CLI 는 답이 없다 · `bypassPermissions` 는
   *    `--dangerously-skip-permissions` 없이 뜬 워커에서 `bypass_not_launched` 로 거절된다) 부르는 쪽이 종전 방식(호스트가 대신 답하기)으로 떨어진다.
   */
  async setMode(mode: PermissionMode, timeoutMs = 2500): Promise<ControlResult> {
    this.switchingTo = mode
    const res = await this.control({ subtype: 'set_permission_mode', mode }, timeoutMs)
    if (this.switchingTo === mode) this.switchingTo = undefined
    if (res.ok) { this.askedMode = mode; this.liveMode = mode }
    return res
  }
  private onLine(raw: string): void {
    if (this.dropped) return
    let line: StreamLine & { request_id?: string; request?: Record<string, unknown>; response?: Record<string, unknown> }
    try { line = JSON.parse(raw) } catch { return }
    if (line.type === 'control_request') {
      const req = (line.request ?? {}) as Record<string, unknown>
      if (req.subtype === 'can_use_tool' && line.request_id) {
        const p: PermissionRequest = { requestId: line.request_id, toolName: String(req.tool_name ?? 'tool'), displayName: String(req.display_name ?? req.tool_name ?? 'tool'), description: String(req.description ?? ''), input: (req.input ?? {}) as Record<string, unknown>, suggestions: [], ask: req.tool_name === 'AskUserQuestion' }
        // CLI 제안이 비면(복합 Bash) 호스트가 만든다 — «이 세션에서 항상 허용» 이 항상 있어야 한다(core/permPolicy)
        const sugg = (req.permission_suggestions as unknown[] | undefined) ?? []
        p.suggestions = sugg.length ? sugg : fallbackRules(p.toolName, p.input)
        this.pending.set(p.requestId, p)
        this.emit('permission', p)
      }
      return
    }
    if (line.type === 'control_response') {
      const resp = (line.response ?? {}) as { subtype?: string; request_id?: string; error?: unknown; error_code?: unknown }
      const cb = this.ctl.get(String(resp.request_id ?? ''))
      if (cb) cb(resp.subtype === 'error' ? { ok: false, error: String(resp.error ?? '거절됐어요').slice(0, 200), ...(typeof resp.error_code === 'string' ? { code: resp.error_code } : {}) } : { ok: true })
      return
    }
    if (line.session_id) this.cliSessionId = line.session_id
    // EB · 워커가 실제로 도는 모드 — init(턴마다) · status(모드가 바뀔 때). 바뀌었으면 알린다(세션 층이 요청과 견준다)
    if (line.type === 'system' && (line.subtype === 'init' || line.subtype === 'status') && typeof line.permissionMode === 'string' && line.permissionMode !== this.liveMode) {
      this.liveMode = line.permissionMode
      if (this.switchingTo === line.permissionMode) this.askedMode = this.switchingTo
      this.emit('mode', line.permissionMode)
      if (this.dropped) return   // 세션 층이 이 워커를 버렸다(자동을 못 켜 수동으로 다시 띄운다) — 뒤따르는 줄을 대화에 싣지 않는다
    }
    // CQ · 미뤄진 질문을 기다리는 동안 새 턴이 돌면(본 대화의 답 · 턴 끝) 그 질문은 CLI 가 이미 버렸다
    if ((line.type === 'assistant' || line.type === 'result') && !line.parent_tool_use_id) this.dropDeferred()
    if (line.type === 'result' && line.stop_reason === 'tool_deferred' && line.deferred_tool_use?.name === 'AskUserQuestion' && line.deferred_tool_use.id) {
      const d = line.deferred_tool_use
      const p: PermissionRequest = { requestId: d.id!, toolName: 'AskUserQuestion', displayName: 'AskUserQuestion', description: '', input: d.input ?? {}, suggestions: [], ask: true, deferred: true }
      this.deferredAsks.add(p.requestId); this.pending.set(p.requestId, p)
      this.emit('permission', p)
      return
    }
    this.emit('line', line)
  }
  private write(o: unknown): boolean {
    if (this.proc.exitCode !== null || this.proc.signalCode !== null || !this.proc.stdin.writable) return false
    try { this.proc.stdin.write(JSON.stringify(o) + '\n'); return true } catch { return false }
  }
  send(text: string): boolean {
    return this.write({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })
  }
  /**
   * 🔴 **EC · 끼워 넣기** — 도는 턴을 멈추지 않고 사람 말을 넣는다. 보통 말(`send`)과 같은 줄에 `priority: "next"` 하나가 더 붙는다.
   *    CLI 2.1.322 실측(11/11 · `07_검증/…_끼워넣기-호스트모양.py`): 이 모양 그대로 넣으면 도는 도구가 끝난 직후 **같은 턴 안에서** 모델이 따른다
   *    (result 한 번 · init 한 번). `priority: "now"` 는 턴을 닫고 새 턴을 열므로 쓰지 않는다 — 그건 «멈추고 보내기» 가 이미 한다.
   * @returns stdin 에 썼으면 true(워커가 내려가 있으면 false — 부르는 쪽이 보통 말로 보낸다)
   */
  steer(text: string): boolean {
    return this.write({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, priority: 'next' })
  }
  /**
   * 🔴 **미뤄진 질문에 사람이 카드 대신 채팅으로 답했다** (2026-10-02 Dave: *«AskUserQuestion 을 두번씩 동일한
   *    내용을 보낼때가 있어»*). 미뤄진 질문(`tool_deferred`)은 카드에서 답할 때만 닫혔다 — 채팅으로 답하면 카드가
   *    남고, 모델은 답을 못 받은 줄 알고 **같은 질문을 새 id 로 다시 해서** 카드가 둘이 됐다(화면 중복 제거는 id 기준이라
   *    못 거른다). 그래서 채팅을 보낼 때 남은 질문을 «채팅으로 답했다» 결과로 닫는다 — 기록에도 닫혀 `--resume` 이
   *    다시 꺼내지 않는다.
   * ⚠ 결과와 글을 **한 메시지**로 보낸다 — 따로 보내면 «취소» 에 대한 헛턴이 먼저 돈다.
   * @returns 닫은 질문 id(화면의 도구 줄을 닫으라고)
   */
  sendClosingAsks(text: string): string[] {
    const ids = [...this.deferredAsks]
    if (!ids.length) { this.send(text); return [] }
    for (const id of ids) this.pending.delete(id)
    this.deferredAsks.clear()
    const results = ids.map((id) => ({ type: 'tool_result', tool_use_id: id, is_error: true, content: '사용자가 질문 카드 대신 채팅으로 답했습니다. 같은 질문을 다시 하지 말고, 이어지는 사용자 글을 답으로 보세요.' }))
    this.write({ type: 'user', message: { role: 'user', content: [...results, { type: 'text', text }] } })
    return ids
  }
  /**
   * 🔴 **CQ · 새 턴이 돌면 앞의 미뤄진 질문 카드는 모두 걷는다** (2026-10-17 Dave: *«똑같은 질문 왜 두번씩해?»* · 스크린샷_2346).
   *    미뤄진 질문(`tool_deferred`)은 턴을 끊고 답을 기다린다. 그 사이 사람 답이 아닌 것이 먼저 들어오면(백그라운드 하위
   *    에이전트의 결과 보고 등) CLI 는 그 질문을 «결과 없음» 으로 닫고 새 턴을 돌린다 — 모델은 답을 못 받은 줄 알고 **문구를
   *    조금 바꿔 새 id 로 다시 묻는다.** 종전에는 글자까지 같은 질문만 걷어(10/2) 옛 카드가 남았고, 사람이 옛 카드에 답하면
   *    그 답이 죽은 질문 앞으로 가서 **지금 걸린 질문까지 끊었다**(연쇄 · 유미MCP 세션에서 두 번).
   *    그래서 본 대화의 새 줄(`assistant`)이나 턴 끝(`result`)이 오면 그 전의 미뤄진 질문은 모두 죽은 것으로 본다.
   * ⚠ 미뤄진 것만 걷는다 — `control_request` 로 온 질문은 CLI 가 답을 기다리는 중이라 말없이 버리면 멈춘다.
   * ⚠ 하위 에이전트 줄(`parent_tool_use_id`)은 새 턴이 아니다 — 백그라운드 작업이 기다리는 동안에도 흘러나올 수 있다.
   */
  private dropDeferred(): void {
    if (!this.deferredAsks.size) return
    const ids = [...this.deferredAsks]
    for (const id of ids) this.pending.delete(id)
    this.deferredAsks.clear()
    this.emit('asks-dropped', ids)
  }
  /** @returns 미뤄진 질문에 **우리가 직접** 결과를 넣었으면 true — claude 가 되돌려 주지 않으니 화면 줄은 우리가 닫아야 한다(AX) */
  respondPermission(requestId: string, allow: boolean, always = false, why?: string): boolean {
    const p = this.pending.get(requestId); this.pending.delete(requestId)
    if (this.deferredAsks.delete(requestId)) {
      this.write({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: requestId, is_error: true, content: why ?? '사용자가 질문을 취소했습니다. 반복하지 말고 진행하세요.' }] } })
      return true
    }
    const inner = allow ? { behavior: 'allow', updatedInput: p?.input ?? {}, ...(always && p && p.suggestions.length ? { updatedPermissions: sessionOnly(p.suggestions) } : {}) } : { behavior: 'deny', message: why ?? '사용자가 Folder Bot 에서 거부했습니다' }
    this.write({ type: 'control_response', response: { subtype: 'success', request_id: requestId, response: inner } })
    return false
  }
  /** @returns 미뤄진 질문에 우리가 직접 답을 넣었으면 true(AX) */
  /** DL · `annotations` = 사람이 미리보기 블록에서 고친 글 — 보통 질문은 CLI 가 «selected preview» 로, 미뤄진 질문은 우리가 같은 모양으로 넘긴다 */
  respondAsk(requestId: string, answers: Record<string, string>, annotations?: Record<string, AskAnnotation>): boolean {
    const p = this.pending.get(requestId); this.pending.delete(requestId)
    if (this.deferredAsks.delete(requestId)) {
      this.write({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: requestId, content: askResultText(answers, annotations) }] } })
      return true
    }
    this.write({ type: 'control_response', response: { subtype: 'success', request_id: requestId, response: { behavior: 'allow', updatedInput: { ...(p?.input ?? {}), answers, ...(annotations ? { annotations } : {}) } } } })
    return false
  }
  interrupt(): void { this.write({ type: 'control_request', request_id: randomUUID(), request: { subtype: 'interrupt' } }) }
  kill(): void { try { this.proc.kill('SIGTERM') } catch { /* */ } setTimeout(() => { try { this.proc.kill('SIGKILL') } catch { /* */ } }, 4000).unref() }
  get alive(): boolean { return this.proc.exitCode === null && this.proc.signalCode === null }
}

/** EC · 끼워 넣기를 거절했다 — `why` 는 `core/steer.SteerBlock`. 게이트웨이가 409 로 돌려주고 화면은 그 말을 대기 줄 맨 앞에 되돌린다 */
export class SteerRefused extends Error { constructor(message: string, readonly why: string) { super(message) } }

/** EA · 제어 요청의 답 — `code` 는 CLI 가 준 오류 코드(`bypass_not_launched` · `invalid_mode` …) */
export interface ControlResult { ok: boolean; error?: string; code?: string }

/** 워커 — Claude 든 Codex 든 세션 층이 쓰는 것은 이만큼뿐이다 */
export type Worker = ClaudeWorker | CodexWorker

/** 세션 하나의 정본 (호스트가 소유) */
export interface SessionRec {
  /** BH · 오케스트레이터의 `bot_send` 로 새로 열린 세션이면 보낸 봇 id — 이 세션은 `orch_ask` 로 되묻지 못한다(고리 막기) */
  delegatedFrom?: string
  /** J · 마지막 메시지가 온 기기 — rondo_open/reveal 이 그 기기에만 간다 */
  lastClient?: ClientCtx
  /** J-4 · 마지막 rondo_open/reveal — 신호를 놓친 화면이 돌아와서 연다(`core/docReq`) */
  docReq?: DocReq
  /** 봇의 «🤝 소통» 세션(봇마다 하나) — 봇끼리 오가는 말을 모두 받는다. 이 세션도 `orch_ask` 를 못 쓴다(고리 막기) */
  comm?: boolean
  /** 호스트 대기열 — 다른 봇이 보낸 말이 일하는 중에 오면 여기서 기다렸다가 턴이 끝나면 차례로 나간다 */
  queue?: QueuedMsg[]
  /** 마지막 자동 압축 시각 — 압축 뒤 측정값이 늦게 와도 고리가 안 생기게(core/compact) */
  compactedAt?: number
  /** CW · 기본 무게(지침·도구 목록) — 세션이나 압축 뒤의 첫 호출 크기. 압축·갈아타기는 여기서 늘어난 만큼만 센다(core/compact) */
  ctxBase?: number
  /** CW · 다음에 재는 값이 기본 무게다 — 새 세션과 압축 직후에 선다 */
  ctxFresh?: boolean
  /**
   * BQ-4 · 연결(Bridge) 채널 세션이면 상대 id — 그 상대의 편지가 이 세션 하나로 온다(봇마다 상대마다 하나).
   * `trust` 는 그 상대의 신뢰 수준이고, 워커를 띄울 때 CLI 인자로 집행된다(core/bridges.channelSpawn).
   */
  channel?: string
  trust?: Trust
  /** CC · 사람이 이어받아 채팅으로 옮긴 자동 세션 · 갈아탄 옛 채널 · 봇마다 하나만 남긴 소통의 나머지 (`core/autoArea`) */
  adopted?: boolean
  exChannel?: boolean
  exComm?: boolean
  /** OT · 프로젝트 없는 대화 — 기록은 오케스트레이터 자리에 있지만 오케스트레이터가 아니다(도구 · 지침을 안 받는다 · `core/loose`) */
  loose?: boolean
  /** OT · 답이 끝나면 옮길 자리 — 도는 턴과 뒤에서 도는 일은 끊지 않는다 */
  moving?: MoveTo
  /** OT · 옮긴 뒤 아직 말을 안 보냈다 — 첫 말 앞에 «어디서 어디로 옮겼다» 를 워커에게만 한 번 알린다 */
  movedFrom?: { botId: string; loose?: boolean; name: string; abs: string }
  /** CC · 갈라 연 채팅의 첫 턴에 워커에게만 앞세우는 맥락 — 화면의 사람 말과 자동 제목에는 안 붙는다 */
  prelude?: string
  /** BV-2 · 갈아타기 중(인수인계를 쓰는 턴) · 새 채널이 받은 인수인계 — 다음에 보내는 말 앞에 한 번 붙는다 */
  rotating?: boolean
  handover?: string
  /** BS · 지금(마지막) 턴을 누가 시작했나 — 사람만 시킬 수 있는 도구를 MCP 가 이것으로 거른다(core/turnGuard) */
  turnFrom?: TurnFrom
  /** CN · 지금 턴을 연 «Dave 말» 편지가 연 도구 — MCP 가 turnFrom 과 함께 본다 */
  turnGrant?: string[]
  /** CN · 이 채널의 상대가 «Dave 말» 에 여는 도구(bridges.yml `dave_may`) — 워커 인자와 자동 허용에 쓴다 */
  daveMay?: string[]
  /**
   * 🔴 CL-1 · 사람이 멈췄다 — 대기 말(화면·호스트 둘 다)을 붙잡아 둔다. 사람이 [이어 보내기] 하거나 새 말을 보내면 풀린다(2026-10-16 Dave «추천대로»).
   *    종전에는 멈추자마자 대기열 첫 말이 나가서 «멈추고 생각하려던» 순간에 다음 말이 나갔다.
   */
  held?: boolean
  /** CL-1 · 사람이 멈춘 턴 — 화면 끝에 «응답을 멈췄어요 — [프롬프트 고치기] [다시 시도]» 를 세운다. 다음 사람 말이 지운다 */
  stopped?: { at: number }
  /** CL-1 · 사람이 멈춤을 보냈고 그 턴의 끝(result)을 아직 못 받았다 — 끝이 오류 꼴이어도 오류로 두지 않는다 */
  stopping?: boolean
  /** CL-1 B · 다음에 띄울 워커가 되감을 자리(답 uuid) — 갈라진 새 세션 id 가 오면 지운다 */
  rewindAt?: string
  /** CI-2 · 호스트가 내려가며 끊은 턴 — 다음에 뜰 때 «끊겼어요» 로 닫는다(`core/cutTurn`) */
  cut?: { at: number }
  /** DB · `folderbot ask` 로 온 편지 — 묻는 중·답함을 화면 맨 위에 올린다(`core/askMark`) */
  asks?: AskMark[]
  /** EA · 맡긴 일 — 서브에이전트와 뒤에서 도는 셸. 도는 것 전부 + 끝난 것 30개(`core/bgTasks`) */
  tasks?: BgTask[]
  id: string
  botId: string
  name: string
  cwd: string
  cliSessionId: string | null
  state: SessionState
  createdAt: number
  lastActivity: number
  items: ChatItem[]
  lastError?: string
  routine?: string
  /** PO · 맡은 할 일의 번호 */
  task?: string
  /** OT · 어느 프로젝트의 일 같은지 — 첫 답 뒤 한 번 가린다. `asked` 만 있으면 가렸지만 권할 곳이 없었다 */
  guess?: TalkGuess
  /** GD · 할 일을 넘겨 열었지만 아직 안 보냈다(`SessionInfo.unsent`) — 첫 말이 가면 지운다 */
  unsent?: 'fill' | 'ready'
  permissionMode?: PermissionMode
  /**
   * EB · 이 세션의 모드를 **누가 골랐다**(입력창에서 사람이 · 만들 때 값을 줘서 · 자동을 못 켜 수동으로 내려서) — `default`(수동)도 인자로 넘긴다.
   * 없으면(ED · 11/11) 값이 `default`·빈 세션은 설정의 «새 채팅 기본 권한» 을 따른다 — `spawnMode`. 호스트는 어느 쪽이든 늘 모드를 인자로 넘긴다.
   */
  modeExplicit?: boolean
  /** SG · 이 세션에서 «항상 허용» 한 것 — 워커가 쉬다 다시 떠도 같은 것을 또 묻지 않게. 이 대화에만 있고 폴더 설정에는 안 남는다 */
  grants?: SessionGrants
  /** EB · 도는 중에 모드를 바꿨다 — `now` 워커에 바로 적용 · `next` 이 턴은 호스트가 대신 답하고 다음 워커부터. 턴이 끝나면 지운다 */
  modeApplied?: 'now' | 'next'
  /** 이 세션을 도는 에이전트 — 없으면 봇의 것. 벤더는 폴더가 아니라 세션의 성질이다 */
  vendor?: 'claude' | 'codex'
  model?: string
  effort?: string
  activity?: string
  /** AB · 지금 돌고 있는 도구 한 개 — 「남을 기다리는 중」 판정의 단서 (판정은 `core/waiting`) */
  inflight?: { name: string; summary?: string; since: number }
  /** 사람의 답을 기다리기 시작한 시각 — 채널 세션이 서 있으면 `/api/health` 가 이것으로 잰다 */
  awaitingSince?: number
  turnStartedAt?: number
  ctx?: { used: number; window: number }
  restartPending?: boolean
  /** 이 턴에 파일을 썼나 — 턴 끝에 «파일 바뀜» 을 한 번 더 알리는 안전망용 */
  wroteThisTurn?: boolean
  /** 모델 거절로 한 번 다시 보냈나 — 두 번은 안 한다 */
  modelRetried?: boolean
  /** CLI init 이 알려준 슬래시 명령 이름들 */
  slash?: string[]
  /** 사람이 직접 지은 이름인가 — 그렇다면 자동 제목이 덮지 않는다 */
  named?: boolean
  /** DC · 앱이 지은 마지막 제목 — 이름이 이것과 같을 때만 Haiku 제목이 덮는다 */
  autoName?: string
  /** DC · Haiku 에게 제목을 한 번 물었다(다시 안 묻는다) */
  llmTitled?: boolean
  /** OS · 이 턴을 연 봇(큐 말의 `from`) — 오케스트레이터가 맡긴 턴이면 끝날 때 답 요약을 짓는다 */
  turnBy?: string
  /** OS · 오케스트레이터가 맡긴 마지막 턴의 답 요약 — 작업 카드 밑에 선다 */
  replySum?: ReplySum
  /** S · 마지막으로 봇이 낸 말의 시각 (`core/unread`) */
  lastReplyAt?: number
  /** S · 사람이 맨 아래까지 봤다고 적은 시각 — 볼트에 남아 폰·맥이 같은 값을 본다 */
  readAt?: number
}

export interface ManagerEvents {
  state: (s: SessionRec, prev: SessionState, notify: boolean) => void
  chat: (sessionId: string, item: ChatItem, replace: boolean) => void
  activity: (s: SessionRec) => void
  permission: (s: SessionRec, req: PermissionRequest) => void
  sessions: (botId: string) => void
  /** OT · 대화가 다른 봇으로 옮겨 갔다 — 초안 · 보류된 말 · 화면 주소가 따라간다 */
  moved: (s: SessionRec, fromBot: string) => void
  /** OT · 프로젝트 없는 대화의 첫 답이 끝났다 — 어느 프로젝트의 일인지 한 번 가린다 */
  place: (s: SessionRec, first: string) => void
  files: (botId: string) => void
  /** EA · 맡긴 일 한 줄이 생기거나 바뀌었다 */
  task: (s: SessionRec, t: BgTask) => void
  /** EB · 사람이 시작하지 않은 턴의 승인 요청이 시간 안에 답을 못 받아 거절됐다 */
  'approval-timeout': (s: SessionRec, req: PermissionRequest, minutes: number) => void
}

export class SessionManager extends EventEmitter {
  private recs = new Map<string, SessionRec>()
  private workers = new Map<string, Worker>()
  private streaming = new Map<string, ChatItem & { kind: 'assistant' }>()
  /**
   * 「파일 전후 diff」(루프 6/10) — 도구가 파일을 **건드리기 전** 의 글을 세션마다 붙잡아 둔다.
   * 🔴 **«전» 은 봇이 마지막으로 본 내용이다** — `tool_use` 가 도착한 순간에 디스크를 읽으면 늦을 수 있다.
   *    CLI 는 줄을 흘리고 **곧바로** 도구를 돌리므로(스텁은 같은 틱에 쓴다 · 실측: 전 = 후) 경주가 된다.
   *    대신 Claude Code 의 규칙을 탄다 — **있는 파일은 Read 한 뒤에만 Write·Edit 할 수 있다.** 그래서
   *    Read 가 도착할 때 디스크를 읽어 `seen` 에 두고(그때는 아무도 안 고친다), 고치는 도구가 오면 그걸 «전» 으로 삼는다.
   *    `seen` 에 없는 파일에 Write 가 오면 **새 파일**(null)이다 — 디스크를 읽지 않는다(읽으면 경주에 진다).
   *    고친 뒤(tool_result)에는 디스크를 다시 읽어 `seen` 을 갱신한다 — 다음 턴의 «전» 이다.
   * ⚠ 한 턴 안에서는 첫 손댐만 «전» 이다 — Edit 를 다섯 번 해도 사람이 보고 싶은 것은 «턴 전 ↔ 지금» 이다.
   * ⚠ 메모리에만 산다(세션당 60개 · 2MB 넘는 파일은 안 잡는다) — 호스트를 다시 켜면 «전을 모른다» 고 답한다.
   */
  private befores = new Map<string, Map<string, { text: string | null; turn: number }>>()
  private seen = new Map<string, Map<string, string | null>>()
  private turnAt = new Map<string, number>()
  private dir = ensureDir(join(dataDir(), 'sessions'))
  /**
   * CF-2 · 마지막으로 받은 CLI 명령 목록 — 실 CLI 는 init 을 **첫 사람 말 뒤에야** 낸다. 그래서 새 채팅·잠든 세션은
   *   목록이 비어 /goal·/loop 이 메뉴에 안 떴다. 호스트 전체에서 마지막 init 을 디스크에 두고 그걸로 메운다.
   */
  private slashFile = join(dataDir(), 'cli-slash.json')
  private lastSlash: string[] = (() => { try { const v = JSON.parse(readFileSync(join(dataDir(), 'cli-slash.json'), 'utf8')); return Array.isArray(v) ? v.map(String) : [] } catch { return [] } })()
  idleTtlMs = 60 * 60 * 1000
  /**
   * 동시에 살려 두는 워커 상한 (BE · 2026-09-27 Dave) — 넘치면 **가장 오래 안 쓴** 쉬는 워커부터 재운다(LRU 절전).
   * 재운 세션은 기록·id 가 그대로라 다음 메시지에 `--resume` 으로 이어진다. 종전엔 새 세션 «만들 때» 만 12 로 막아
   * 잠든 세션을 깨울 때는 안 걸렸다(실측 13개 · 워커 평균 207MB · 맥미니 메모리 압박 «경고»).
   */
  maxLive = 15
  mcpUrl: (sid: string, botId: string) => string | undefined = () => undefined
  systemPromptFor: (bot: Bot, loose?: boolean) => string = () => ''
  bin?: string
  /** 새 세션이 물려받는 기본값 — 기존 세션은 만들 때의 값을 유지한다 */
  /**
   * 새 세션의 기본값 — 🔴 **벤더마다 따로 둔다.** 하나로 두면 Codex 세션이 `claude-opus-5` 로 떠서
   *    그 자리에서 죽는다(이름 체계가 다르다 · core/agents.ts).
   */
  defaults: Record<'claude' | 'codex', { model?: string; effort?: string }> = { claude: {}, codex: {} }
  /** Codex 는 우리가 승인 화면을 못 띄운다 — 이 값이 곧 권한 정책이다(codex.ts 머리말) */
  codexSandbox: 'read-only' | 'workspace-write' | 'danger-full-access' = 'read-only'
  openaiApiKey?: string
  /** Claude 새 세션의 기본 권한 모드 — 만들 때 값을 안 주면 이걸 쓴다(설정 › Claude). Codex 는 샌드박스가 그 자리다 */
  defaultPermissionMode?: PermissionMode
  /**
   * 🔴 EB · 이 세션의 워커를 띄울 모드 — 모드를 안 정한 세션은 지금의 «새 채팅 기본 권한» 을 따른다(`core/permPolicy.spawnMode` · 2026-11-11 Dave 결정).
   *    호스트는 늘 `--permission-mode` 를 넘긴다 — 안 넘기면 CLI 가 그 맥의 Claude Code 설정(`permissions.defaultMode`)을 따라 뜬다.
   */
  private modeFor(r: SessionRec): PermissionMode { return spawnMode(r.permissionMode, !!r.modeExplicit, this.defaultPermissionMode) }
  /** EB · 승인 시간 초과(분) — 사람이 시작하지 않은 턴만. 0 이면 끈다(`core/approvalTimeout`) */
  approvalTimeoutMin = DEFAULT_APPROVAL_TIMEOUT_MIN
  private approvalTimers = new Map<string, NodeJS.Timeout>()

  /** CI-2 · 이번에 켜질 때 닫은 끊긴 턴 — 호스트가 오케스트레이터에게 알릴지 정한다(`Host.afterCutTurns`) */
  cutTurns: { id: string; botId: string; name: string; from?: TurnFrom; at: number }[] = []
  constructor() {
    super()
    for (const f of readdirSync(this.dir).filter((f) => f.endsWith('.json'))) {
      try {
        const r = JSON.parse(readFileSync(join(this.dir, f), 'utf8')) as SessionRec & { deleted?: boolean }
        // 🔴 지운 세션은 되살리지 않는다 — remove() 가 «지웠다» 표식을 남기는데 종전에는 그걸 안 읽어
        //    호스트를 다시 띄우면 삭제한 세션이 목록에 그대로 돌아왔다 (2026-09-13)
        if (r.deleted) continue
        // 🔴 CI-2 · 끝을 못 본 턴을 닫는다 — 종전에는 상태만 «쉬는 중» 으로 돌려 «시작하는 중» 글씨와 턴 시각이 그대로 남았다(10/16 오사카 소통 세션)
        const cut = cutTurnAtLoad(r, Date.now())
        if (r.state === 'running' || r.state === 'awaiting_input') r.state = 'idle' // 호스트가 다시 뜨면 워커는 없다
        if (r.unsent === 'fill') r.unsent = 'ready' // GD · 짓던 중에 꺼졌다 — 빈 입력칸으로 풀린다(다시 넘기면 채운다)
        let dirty = closeOpenItems(r.items, 'restore').length > 0   // 스피너로 남은 항목도 함께 마감
        // EA · 워커가 없으면 그 작업도 없다 — «도는 중» 으로 남은 맡긴 일을 닫는다(안 닫으면 다시 켠 뒤 영영 도는 중이다)
        if (r.tasks?.length) { const c = closeRunningTasks(r.tasks, Date.now(), '메인이 다시 떠서 중단됨'); if (c.changed.length) { r.tasks = c.tasks; dirty = true } }
        if (cut) {
          if (cut === 'note') {
            r.items.push({ id: itemId('s'), t: Date.now(), kind: 'system', text: CUT_TURN_NOTE })
            this.cutTurns.push({ id: r.id, botId: r.botId, name: r.name, from: r.turnFrom, at: r.turnStartedAt ?? r.cut?.at ?? 0 })
          }
          r.activity = undefined; r.inflight = undefined; r.cut = undefined; dirty = true
        }
        if (dirty) atomicWrite(join(this.dir, f), JSON.stringify({ ...r, items: r.items.slice(-1500) }))   // 다시 켜도 두 번 닫지 않게 바로 쓴다
        if (migrateArea(r)) atomicWrite(join(this.dir, f), JSON.stringify(r))
        this.recs.set(r.id, r)
      } catch { /* skip */ }
    }
    // CC · 소통 세션은 봇마다 하나 — 둘 이상이면 가장 최근 것만 남기고 나머지는 «옛 소통» 으로 내린다
    for (const id of extraComms([...this.recs.values()])) { const r = this.recs.get(id)!; r.comm = undefined; r.exComm = true; this.persist(r) }
    setInterval(() => this.reclaim(), 60_000).unref()
  }

  list(botId?: string): SessionInfo[] {
    return [...this.recs.values()].filter((r) => !botId || r.botId === botId).sort((a, b) => b.lastActivity - a.lastActivity).map((r) => this.info(r))
  }
  info(r: SessionRec): SessionInfo {
    const w = this.workers.get(r.id)
    return { id: r.id, botId: r.botId, name: r.name, vendor: r.vendor, state: r.state, cliSessionId: r.cliSessionId, createdAt: r.createdAt, lastActivity: r.lastActivity, inflight: r.inflight, lastReplyAt: r.lastReplyAt, readAt: r.readAt, alive: !!w?.alive, hibernated: !w && !!r.cliSessionId, bg: bgRunCount(r.tasks, r.items), pending: w ? [...w.pending.values()] : [], lastError: r.lastError, routine: r.routine, ...(r.comm ? { comm: true } : {}), ...(r.loose ? { loose: true } : {}), ...(r.moving ? { moving: r.moving } : {}), ...(r.task ? { task: r.task } : {}), ...(r.guess?.to && !r.guess.did ? { guess: { to: r.guess.to, why: r.guess.why ?? '' } } : {}), ...(r.unsent ? { unsent: r.unsent } : {}), ...(r.channel ? { channel: r.channel } : {}), ...(r.delegatedFrom && !r.comm ? { delegated: true } : {}), ...(r.delegatedFrom ? { delegatedFrom: r.delegatedFrom } : {}), ...(r.adopted ? { adopted: true } : {}), ...(r.exChannel ? { exChannel: true } : {}), ...(r.exComm ? { exComm: true } : {}), ...(r.queue?.length ? { queue: r.queue } : {}), ...(r.held ? { held: true } : {}), ...(r.stopped ? { stopped: r.stopped } : {}), activity: r.activity, turnStartedAt: r.turnStartedAt, ...(r.docReq ? { docReq: r.docReq } : {}), model: r.model, effort: r.effort, permissionMode: r.permissionMode, ...(this.liveModeOf(r, w) ? { liveMode: this.liveModeOf(r, w) } : {}), ...(r.modeApplied ? { modeApplied: r.modeApplied } : {}), ctx: r.ctx, restartPending: r.restartPending, ...(r.slash?.length ? { slashN: r.slash.length } : {}), ...(r.asks?.length ? { asks: r.asks } : {}), ...(r.replySum ? { replySum: r.replySum } : {}) }
  }
  /**
   * EB · 이 세션이 **실제로** 도는(돌) 모드 — 살아 있는 워커가 말한 값이 정본이다. 워커가 없거나 아직 말해 주지 않았으면,
   * 모드를 안 정한 세션에 한해 «다음에 뜰 모드»(`modeFor` — 지금의 «새 채팅 기본 권한»)를 쓴다. Codex 는 샌드박스가 그 자리라 없다.
   */
  private liveModeOf(r: SessionRec, w: Worker | undefined): PermissionMode | undefined {
    if (r.vendor === 'codex') return undefined
    const rep = w instanceof ClaudeWorker && w.alive ? w.liveMode : undefined
    if (isPermMode(rep)) return rep
    if (!r.modeExplicit && !r.channel && (r.permissionMode ?? 'default') === 'default') return this.modeFor(r)
    return undefined
  }
  get(id: string): SessionRec | undefined { return this.recs.get(id) }
  /** 볼트 전체의 세션 기록 — 「지난 대화 찾기」 가 훑는다(읽기만) */
  all(): SessionRec[] { return [...this.recs.values()] }
  /** 「전」 — `undefined` = 모른다(호스트 재시작·상한 밖) · `null` = 그때는 파일이 없었다 */
  before(sid: string, abs: string): string | null | undefined { return this.befores.get(sid)?.get(abs)?.text }
  private seenOf(r: SessionRec): Map<string, string | null> { let m = this.seen.get(r.id); if (!m) { m = new Map(); this.seen.set(r.id, m) } return m }
  private diskText(abs: string): string | null {
    try { if (!existsSync(abs)) return null; const st = statSync(abs); return st.size > 2_000_000 ? null : readFileSync(abs, 'utf8') } catch { return null }
  }
  private captureBefore(r: SessionRec, abs: string, tool: string): void {
    const turn = this.turnAt.get(r.id) ?? 0
    let m = this.befores.get(r.id); if (!m) { m = new Map(); this.befores.set(r.id, m) }
    const had = m.get(abs); if (had && had.turn === turn) return
    if (!had && m.size >= 60) return
    const seen = this.seenOf(r)
    // Write 를 Read 없이 한다 = 새 파일(규칙) · Edit 을 Read 없이 한다 = 호스트가 다시 켜진 뒤(디스크가 최선)
    const text = seen.has(abs) ? seen.get(abs) ?? null : tool === 'Write' ? null : this.diskText(abs)
    m.set(abs, { text, turn })
  }
  items(id: string): ChatItem[] { return this.recs.get(id)?.items ?? [] }

  /**
   * BO · 화면이 정한 id 를 받아도 되나 — `ok` 면 새로 만들고, `same` 이면 **같은 봇에 이미 있는 그 세션**이다
   * (만들기 요청이 두 번 가도 세션은 하나 — 느린 줄에서 다시 보내기). `bad` 는 형식이 틀렸거나 남의 것·지운 것이다.
   */
  acceptId(id: string, botId: string): 'ok' | 'same' | 'bad' {
    if (!/^s_[a-z0-9]{6,24}$/.test(id)) return 'bad'
    const r = this.recs.get(id)
    if (r) return r.botId === botId ? 'same' : 'bad'
    return existsSync(join(this.dir, `${id}.json`)) ? 'bad' : 'ok'
  }
  /**
   * BO · `id` 는 화면이 미리 정한 새 세션 id 다 — 화면이 호스트 답을 기다리지 않고 그 세션으로 먼저 간다(2026-10-08).
   * ⚠ 형식이 틀리거나 이미 쓰인 id(지운 기록 파일 포함)는 받지 않는다 — 부르는 쪽(`gateway`)이 먼저 거른다(`acceptId`).
   */
  create(bot: Bot, name: string, opts: { permissionMode?: PermissionMode; model?: string; effort?: string; routine?: string; vendor?: 'claude' | 'codex'; delegatedFrom?: string; comm?: boolean; id?: string; channel?: string; trust?: Trust; task?: string; unsent?: 'fill'; loose?: boolean } = {}): SessionRec {
    const id = opts.id ?? `s_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const r: SessionRec = { id, botId: bot.id, name, cwd: bot.repo ?? bot.abs, cliSessionId: null, state: 'idle', createdAt: Date.now(), lastActivity: Date.now(), items: [], ctxFresh: true, routine: opts.routine, ...(opts.loose ? { loose: true } : {}), ...(opts.task ? { task: opts.task, named: true } : {}), ...(opts.unsent ? { unsent: opts.unsent } : {}), ...(opts.delegatedFrom ? { delegatedFrom: opts.delegatedFrom } : {}), ...(opts.comm ? { comm: true } : {}), ...(opts.channel ? { channel: opts.channel, trust: opts.trust ?? 'propose', named: true } : {}), permissionMode: (opts.vendor ?? bot.vendor) === 'codex' ? undefined : opts.permissionMode ?? this.defaultPermissionMode, ...(opts.permissionMode && (opts.vendor ?? bot.vendor) !== 'codex' ? { modeExplicit: true } : {}), vendor: opts.vendor ?? bot.vendor, model: opts.model ?? this.defaults[opts.vendor ?? bot.vendor].model, effort: opts.effort ?? this.defaults[opts.vendor ?? bot.vendor].effort }
    this.recs.set(id, r)
    this.persist(r)
    this.emit('sessions', bot.id)
    return r
  }
  /**
   * 지운 세션 되살리기 — 세션 정리의 «되돌리기» (2026-10-02). `remove` 는 파일에 «지웠다» 표식만 남기므로 그걸 걷는다.
   * ⚠ 워커는 없다 — 다음 말이 오면 `--resume` 으로 이어진다. @returns 되살린 id
   */
  restore(ids: string[]): string[] {
    const back: string[] = []
    for (const id of ids) {
      if (this.recs.has(id) || !/^s_[a-z0-9]+$/.test(id)) continue
      const f = join(this.dir, `${id}.json`)
      try {
        const r = JSON.parse(readFileSync(f, 'utf8')) as SessionRec & { deleted?: boolean }
        if (!r.deleted) continue
        delete r.deleted
        if (r.state === 'running' || r.state === 'awaiting_input') r.state = 'idle'
        if (r.tasks?.length) r.tasks = closeRunningTasks(r.tasks, Date.now(), '세션이 끝나 중단됨').tasks
        this.recs.set(id, r); this.persist(r); back.push(id)
        this.emit('sessions', r.botId)
      } catch { /* 없는 파일 */ }
    }
    return back
  }
  remove(id: string): void {
    this.workers.get(id)?.kill(); this.workers.delete(id); this.clearApprovals(id)
    const r = this.recs.get(id); this.recs.delete(id)
    try { const f = join(this.dir, `${id}.json`); if (existsSync(f)) atomicWrite(f, JSON.stringify({ ...r, deleted: true, deletedAt: Date.now() })) } catch { /* */ }
    if (r) this.emit('sessions', r.botId)
  }
  /**
   * 🔴 폴더를 옮겼다 — 그 봇 세션들의 cwd 를 새 경로로 고친다(2026-11-20 · `Registry.follow`/`reattach` 의 `moved`).
   *    `into` 가 있으면(끊긴 봇 되붙이기 · 새 경로에 이미 봇이 있었다) 세션을 그 봇으로 옮긴다 — 지우지 않는다.
   *    쉬는 워커는 재운다(다음 말에 새 경로에서 `--resume`). 도는 턴은 끊지 않고 끝나면 내려가게 표시한다(`restartPending`).
   *    지운 표시만 남은 세션 파일도 같이 고친다 — 되살렸을 때 옛 경로·옛 봇으로 돌아오지 않게.
   * @returns 고친 세션 수 · 도는 중이라 턴 끝에 다시 뜰 세션 수
   */
  rebase(fromBot: string, fromAbs: string, toAbs: string, intoBot?: string): { sessions: number; running: number } {
    let sessions = 0, running = 0
    // 합칠 봇에 이미 소통 세션이 있으면 그것을 남긴다 — 옮겨 온 옛 소통은 «옛 소통»(지우지 않음). 시각 비교에 맡기면 같은 ms·옛 것이 더 최근일 때 새 봇 소통이 밀린다
    const intoHasComm = !!intoBot && [...this.recs.values()].some((r) => r.botId === intoBot && r.comm)
    const fix = (r: { botId: string; cwd: string; comm?: boolean; exComm?: boolean }): boolean => {
      if (r.botId !== fromBot) return false
      const under = r.cwd === fromAbs || r.cwd.startsWith(fromAbs + sep)
      if (!under && !intoBot) return false
      if (under) r.cwd = toAbs + r.cwd.slice(fromAbs.length)
      if (intoBot) r.botId = intoBot
      if (intoHasComm && r.comm) { r.comm = undefined; r.exComm = true }
      return true
    }
    for (const r of this.recs.values()) {
      if (!fix(r)) continue
      sessions++
      const w = this.workers.get(r.id)
      if (w) {
        if (r.state === 'running' || r.state === 'awaiting_input' || w.pending.size) { r.restartPending = true; running++ }
        else { w.kill(); this.workers.delete(r.id); this.clearApprovals(r.id) }
      }
      this.persist(r)
    }
    try {
      for (const f of readdirSync(this.dir).filter((n) => n.endsWith('.json'))) {
        if (this.recs.has(f.slice(0, -5))) continue
        const p = join(this.dir, f), raw = readFileSync(p, 'utf8')
        if (!raw.includes(fromBot)) continue   // 큰 파일을 다 파싱하지 않는다
        const j = JSON.parse(raw) as SessionRec & { deleted?: boolean }
        if (j.deleted && fix(j)) atomicWrite(p, JSON.stringify(j))
      }
    } catch { /* 못 읽은 파일은 그대로 — 되살릴 때 옛 경로다 */ }
    // 합쳤으면 소통 세션이 둘일 수 있다 — 가장 최근 것만 남기고 나머지는 «옛 소통» 으로(지우지 않는다)
    if (intoBot) for (const id of extraComms([...this.recs.values()])) { const r = this.recs.get(id)!; r.comm = undefined; r.exComm = true; this.persist(r) }
    this.emit('sessions', fromBot); if (intoBot) this.emit('sessions', intoBot)
    return { sessions, running }
  }
  /** OT · 지금 옮기면 하던 일이 끊기나 — 도는 턴 · 걸린 질문 · 뒤에서 도는 일 */
  private midWork(r: SessionRec): boolean { return r.state === 'running' || r.state === 'awaiting_input' || !!this.workers.get(r.id)?.pending.size || !!r.rotating || bgRunCount(r.tasks, r.items) > 0 }
  /**
   * 🔴 OT · **대화 하나를 다른 프로젝트로 옮긴다** (2027-01-02 Dave «할 일 하나에 대화 하나»). 대화 id · 기록 · 모델은 그대로이고
   *    자리(cwd)와 봇(지침 · 도구)이 바뀐다. 쉬는 워커는 재우고, 다음 말에 새 자리에서 `--resume` 한다(`carryTranscript`).
   *    일하는 중이면 끊지 않고 `moving` 으로 적어 뒀다가 끝나면 옮긴다(`settleMove`).
   *    «항상 허용» 은 옛 폴더에서 한 약속이라 가져가지 않는다.
   * @returns moved 옮겼다 · later 끝나면 옮긴다 · same 이미 거기 있다
   */
  moveTo(id: string, to: Bot, loose = false): 'moved' | 'later' | 'same' {
    const r = this.recs.get(id); if (!r) throw new Error('대화를 찾지 못했어요')
    if (r.comm || r.channel || autoKind(this.info(r))) throw new Error('자동으로 도는 대화는 옮길 수 없어요')
    if (r.botId === to.id && !!r.loose === loose) { if (r.moving) { r.moving = undefined; this.persist(r); this.emit('sessions', r.botId) } return 'same' }
    if (this.midWork(r)) { r.moving = { botId: to.id, ...(loose ? { loose: true } : {}) }; this.persist(r); this.emit('sessions', r.botId); return 'later' }
    const fromBot = r.botId, from = r.movedFrom ?? { botId: r.botId, ...(r.loose ? { loose: true } : {}), name: this.placeName(r.botId, r.loose), abs: r.cwd }
    const w = this.workers.get(r.id); if (w) { w.kill(); this.workers.delete(r.id); this.clearApprovals(r.id) }
    const back = from.botId === to.id && !!from.loose === loose
    Object.assign(r, { botId: to.id, cwd: to.repo ?? to.abs, loose: loose || undefined, moving: undefined, grants: undefined, docReq: undefined, restartPending: false, movedFrom: back || !r.cliSessionId ? undefined : from })
    // 옮긴 자취는 한 줄 — 말 없이 잇달아 옮기면 그 줄을 고친다
    if (r.items.length) { const last = r.items[r.items.length - 1], text = `${back ? '다시 ' : ''}«${this.placeName(to.id, loose)}» 로 옮겼어요`, again = last.kind === 'system' && / 로 옮겼어요$/.test(last.text); this.push(r, { id: again ? last.id : itemId('s'), t: Date.now(), kind: 'system', text }, again) }
    this.persist(r); this.emit('moved', r, fromBot)
    this.emit('sessions', fromBot); if (fromBot !== to.id) this.emit('sessions', to.id)
    return 'moved'
  }
  /** 사람이 읽는 자리 이름 */
  private placeName(botId: string, loose?: boolean): string { const b = this.botOf(botId); return loose ? '프로젝트 없음' : b ? b.displayName || b.name : botId }
  /** OT · 끝나기를 기다리던 옮기기 — 일이 끝났으면 지금 옮긴다. 그사이 갈 곳이 없어졌으면 그만둔다 */
  settleMove(r: SessionRec): boolean {
    if (!r.moving || !this.recs.has(r.id) || this.midWork(r)) return false   // 기다리는 사이 지운 대화면 옮길 것이 없다
    const m = r.moving, to = this.botOf(m.botId); r.moving = undefined
    if (!to) { this.persist(r); this.emit('sessions', r.botId); return false }
    return this.moveTo(r.id, to, !!m.loose) === 'moved'
  }
  /**
   * BW · 지운 지 7일 지난 세션 파일을 휴지통으로 (2026-10-09 · 맥미니 실측 317개 중 154개가 지운 표시만 남아 있었다).
   * 볼트의 `.folderbot/trash` 가 아니라 **앱 데이터의** `trash/sessions/` 로 옮긴다 — 대화 기록을 Dropbox 로 보내지 않는다.
   * 지우지 않고 옮기므로 되돌릴 수 있다(파일을 sessions/ 로 되돌려 놓고 «되살리기»). 지운 시각이 없는 옛 파일은 수정 시각으로 본다.
   * @returns 옮긴 세션 id
   */
  sweepDeleted(maxAgeMs = 7 * 24 * 3600_000, now = Date.now()): string[] {
    const out: string[] = []
    const trash = join(dirname(this.dir), 'trash', 'sessions')
    for (const f of readdirSync(this.dir).filter((n) => n.endsWith('.json'))) {
      if (this.recs.has(f.slice(0, -5))) continue   // 살아 있는 세션은 읽지도 않는다 — 큰 파일을 다 파싱하면 호스트가 멈춘다
      const p = join(this.dir, f)
      try {
        const j = JSON.parse(readFileSync(p, 'utf8')) as { deleted?: boolean; deletedAt?: number }
        if (!j.deleted) continue
        const at = j.deletedAt ?? statSync(p).mtimeMs
        if (now - at < maxAgeMs) continue
        mkdirSync(trash, { recursive: true }); renameSync(p, join(trash, f)); out.push(f.replace(/\.json$/, ''))
      } catch { /* 깨진 파일은 건너뛴다 */ }
    }
    return out
  }
  /** ⚠ 사람이 지은 이름은 **표시를 남긴다** — 그래야 첫 말 자동 제목이 이걸 안 덮는다 */
  /**
   * S · 여기까지 읽었다 — 화면이 **맨 아래에 닿고 턴이 끝났을 때** 부른다(`core/unread.shouldMarkRead`).
   * ⚠ 읽은 지점은 «지금» 이 아니라 **그 세션의 마지막 답 시각**으로 적는다. «지금» 으로 적으면 읽는 사이에 온 답까지
   *   읽은 것이 돼 버린다(시계가 아니라 내용을 가리켜야 한다).
   */
  markRead(id: string, at?: number): SessionRec | undefined {
    const r = this.recs.get(id); if (!r) return undefined
    const next = at ?? r.lastReplyAt ?? Date.now()
    if ((r.readAt ?? 0) >= next) return r
    r.readAt = next; this.persist(r); this.emit('sessions', r.botId)
    return r
  }
  /** DB · ask 편지가 이 세션에 들어갔다 — 화면 맨 위 «묻는 중» */
  markAsk(id: string, m: { id: string; by: string; at: number }): void {
    const r = this.recs.get(id); if (!r) return
    const next = askAdd(r.asks, m); if (next === r.asks) return
    r.asks = next; this.persist(r); this.emit('sessions', r.botId)
  }
  /** DB · 턴이 끝났다 — 이미 들어간 편지(`entered`)의 «묻는 중» 을 «답함» 으로 */
  closeAsks(r: SessionRec, entered: (letterId: string) => boolean): void {
    if (!r.asks?.length) return
    if (askClose(r.asks, entered, { now: Date.now(), err: r.state === 'error' })) this.persist(r)   // 목록 알림은 부르는 쪽(턴 끝 broadcast)이 한다
  }
  /** DB · Dave 가 그 세션을 열었다 — «답함» 을 내리고 원래 자리로 */
  seenAsks(id: string): void {
    const r = this.recs.get(id); if (!r) return
    if (askSeen(r.asks)) { this.persist(r); this.emit('sessions', r.botId) }
  }
  /**
   * 🔴 **AV · 이 봇의 모든 세션을 읽음으로** (2026-09-25 Dave 승인: 「모두 읽음」 단추).
   *    봇 줄의 더블링은 **세션 하나라도** 안 읽었으면 켜지는데, 어느 세션인지 찾아 끝까지 내려야만 풀렸다.
   * ⚠ 읽은 지점은 각 세션의 **마지막 답 시각**으로 적는다(`markRead` 와 같은 원칙) — 누르는 사이 온 답까지 삼키지 않는다.
   * @returns 새로 읽음이 된 세션 수
   */
  readAll(botId: string): number {
    let n = 0
    for (const r of this.recs.values()) {
      if (r.botId !== botId || !r.lastReplyAt || (r.readAt ?? 0) >= r.lastReplyAt) continue
      r.readAt = r.lastReplyAt; this.persist(r); n++
    }
    if (n) this.emit('sessions', botId)
    return n
  }
  /**
   * 🔴 **BL · 모든 봇의 세션을 한 번에 읽음으로** (2026-10-07 Dave: «한번에 전체 읽음 표시 하고 싶어» → 🔔 「모두 읽음」 을 넓히기로 고름).
   *    종전 🔔 「모두 읽음」 은 알림만 닫아서 레일의 링이 그대로 남았다. 읽은 지점 원칙은 `readAll` 과 같다.
   * @returns 새로 읽음이 된 세션 수
   */
  readEverything(): number {
    let n = 0
    for (const botId of new Set([...this.recs.values()].map((r) => r.botId))) n += this.readAll(botId)
    return n
  }
  /** PO · 이 할 일을 맡은 세션들 */
  ofTask(task: string): SessionInfo[] { return [...this.recs.values()].filter((r) => r.task === task).map((r) => this.info(r)) }
  setTask(id: string, task: string): void { const r = this.recs.get(id); if (!r || r.task === task) return; r.task = task; this.persist(r); this.emit('sessions', r.botId) }
  /** 시작도 못 한 세션 — 까닭을 대화에 남기고 «문제 있어요» 로 둔다 */
  /** GD · 안 보낸 세션의 표시 — 짓는 중 · 채웠음 · 보냈음(undefined) */
  setUnsent(id: string, v: 'fill' | 'ready' | undefined): void { const r = this.recs.get(id); if (!r || r.unsent === v) return; r.unsent = v; this.persist(r); this.emit('sessions', r.botId) }
  failStart(id: string, why: string): void { const r = this.recs.get(id); if (!r) return; r.unsent = undefined; r.state = 'error'; r.lastError = why; this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `시작하지 못했어요 — ${why}` }); this.persist(r); this.emit('sessions', r.botId) }
  rename(id: string, name: string): void { const r = this.recs.get(id); if (!r) return; r.name = name; r.named = true; this.persist(r); this.emit('sessions', r.botId) }
  /**
   * 🔴 **첫 말이 제목이 된다** (2026-09-15 Dave: «첫 채팅이 진행되면 그에 맞는 채팅 제목을 자동으로»).
   *    목록에 「세션 1 · 세션 2 · 세션 3」 만 서 있으면 **어느 것이 무엇이었는지** 를 알 길이 없다.
   * ⚠ 바꾸는 때는 **첫 사용자 메시지 한 번뿐**이다 — 대화가 흐를 때마다 이름이 바뀌면 목록이 출렁이고,
   *   사람이 찾아 둔 세션이 눈앞에서 다른 이름이 된다.
   * ⚠ 덮는 대상은 **앱이 붙인 이름**(`세션 3` 류)뿐 — 사람이 지었거나(`named`) 루틴이 지은 이름은 그대로 둔다.
   * ⚠ 호스트에서 한다 — 화면·MCP·루틴 어디로 들어온 첫 말이든 같은 규칙을 받는다(클라이언트마다 다시 짜지 않는다).
   */
  private autoTitle(r: SessionRec, text: string): void {
    if (r.named || r.routine) return
    if (!isAutoSessionName(r.name)) return
    if (r.items.some((i) => i.kind === 'user')) return
    const t = titleFromText(text)
    if (!t || t === r.name) return
    r.name = t; r.autoName = t
    this.emit('sessions', r.botId)
  }
  /**
   * DC · 첫 답이 끝나면 Haiku 가 제목을 다시 짓는다(`titleLLM.ts` 머리말). 한 세션에 한 번.
   * ⚠ 그사이 사람이 이름을 바꿨으면(`named` · 이름이 첫 말 제목과 다름) 덮지 않는다 — 답이 오는 동안에도 다시 본다.
   */
  private llmRetitle(r: SessionRec): void {
    if (r.llmTitled || r.named || r.routine || r.channel || !r.autoName || r.name !== r.autoName) return
    const q = r.items.find((i) => i.kind === 'user') as { text?: string } | undefined
    const a = r.items.find((i) => i.kind === 'assistant' && i.text) as { text?: string } | undefined
    if (!q?.text || !a?.text) return
    r.llmTitled = true
    void llmTitle(q.text, a.text, this.bin).then((t) => {
      if (this.recs.get(r.id) !== r) return   // 답을 기다리는 사이 지운 세션 — 다시 쓰면 지운 세션이 되살아난다
      if (!t || r.named || r.name !== r.autoName || t === r.name) return
      r.name = t; r.autoName = t
      this.persist(r); this.emit('sessions', r.botId)
    }).catch(() => {})
  }

  /** OT · 한 대화에 한 번. 사람의 첫마디로 가린다 — 답을 지우거나 옮긴 뒤에는 다시 묻지 않는다 */
  private askPlace(r: SessionRec): void {
    if (!r.loose || r.moving || r.guess || r.routine || r.channel || r.comm) return
    // 사람 말의 `from` 은 «보낸 기기» 다 — 봇이 보낸 표시가 아니니 거르지 않는다
    const q = r.items.find((i) => i.kind === 'user') as { text?: string } | undefined; if (!q?.text) return
    r.guess = { asked: Date.now() }; this.persist(r); this.emit('place', r, q.text)
  }
  /** OT · 권할 곳이 나왔다(`to`) · 사람이 눌렀다(`did`) */
  setGuess(id: string, x: Partial<TalkGuess>): void { const r = this.recs.get(id); if (!r) return; r.guess = { asked: Date.now(), ...r.guess, ...x }; this.persist(r); this.emit('sessions', r.botId) }
  /** OT · 첫 말 앞에 워커에게만 붙일 글 */
  setPrelude(id: string, text: string): void { const r = this.recs.get(id); if (r) { r.prelude = text; this.persist(r) } }

  /**
   * OS · 오케스트레이터가 맡긴 턴이 끝나면 답 요약 — 앞 세 줄을 바로 세우고(`wait`) Haiku 가 줄이면 바꾼다(`llm`), 실패면 앞 세 줄(`head`).
   * 짧은 답은 Haiku 를 부르지 않는다. 그사이 같은 세션에 새 턴이 끝나 새 요약이 섰으면 옛 Haiku 답은 버린다.
   */
  private taskSum(r: SessionRec): void {
    if (r.turnFrom !== 'bot' || r.turnBy !== ORCH_ID || r.botId === ORCH_ID) return
    const { request, answer } = turnReply(r.items)
    if (!answer) return
    const at = Date.now()
    const short = shortAnswer(answer)
    const rec: ReplySum = { at, lines: headSum(answer), via: short ? 'head' : 'wait', full: answer.length > SUM_FULL_MAX ? answer.slice(0, SUM_FULL_MAX) + '…' : answer }
    r.replySum = rec
    this.persist(r); this.emit('sessions', r.botId)
    if (short) return
    void llmTaskSum(request, answer, this.bin).then((lines) => {
      if (this.recs.get(r.id) !== r || r.replySum !== rec) return
      r.replySum = { ...rec, lines: lines ?? rec.lines, via: lines ? 'llm' : 'head' }
      this.persist(r); this.emit('sessions', r.botId)
    }).catch(() => { if (r.replySum === rec) { r.replySum = { ...rec, via: 'head' }; this.persist(r); this.emit('sessions', r.botId) } })
  }

  /**
   * 세션의 모델·노력·모드. 모델·노력은 스폰 인자라 워커를 내리고 같은 id 로 이어서 띄운다(턴이 도는 중이면 끝난 뒤에).
   *
   * 🔴 **EB · 모드는 도는 워커에 바로 넣는다** (2026-11-11). 워커가 살아 있으면 `set_permission_mode` 로 바꾸고(`ClaudeWorker.setMode`),
   *    답이 없거나 거절되면 종전 방식으로 떨어진다 — 그 턴은 호스트가 새 모드를 대신 집행하고(`autoAllow`) 턴이 끝나면 새 모드로 다시 띄운다.
   *    어느 쪽이었는지는 `modeApplied`(`now` · `next`)와 대화의 시스템 줄로 남는다.
   * ⚠ 사람이 고른 모드는 `modeExplicit` 로 남긴다 — «수동»(`default`)을 골랐는데 «새 채팅 기본 권한» 을 따라 다른 모드로 뜨면 안 된다(`modeFor`).
   * ⚠ 저장값이 같아도 워커의 실제 모드가 다르면(기본 권한을 따라 도는 세션) 바꾼다.
   * ⚠ Codex 세션에는 이 모드가 없다(샌드박스가 그 자리다) — 값이 와도 버린다.
   */
  async configure(r: SessionRec, o: { model?: string; effort?: string; permissionMode?: PermissionMode }): Promise<void> {
    let changed = false, restart = false
    if (o.model !== undefined && o.model !== r.model) { r.model = o.model || undefined; changed = restart = true }
    if (o.effort !== undefined && o.effort !== r.effort) { r.effort = o.effort || undefined; changed = restart = true }
    const w = this.workers.get(r.id)
    const want = r.vendor === 'codex' ? undefined : o.permissionMode
    let modeDirty = false
    if (want !== undefined) {
      const cw = w instanceof ClaudeWorker && w.alive ? w : undefined
      const stored = want === r.permissionMode && (!!r.modeExplicit || want !== 'default')
      // 워커에 반영할 것이 있나 — 실제 모드를 들었으면 그것과, 못 들었으면 저장값과 견준다
      modeDirty = !!cw && (cw.liveMode !== undefined ? cw.liveMode !== want : !stored)
      if (!stored || modeDirty) changed = true
      r.permissionMode = want; r.modeExplicit = true
      if (!cw && w?.alive && !stored) restart = true   // Claude 가 아닌 워커 — 종전대로 다시 띄운다
    }
    if (!changed) return
    r.modeApplied = undefined
    if (w?.alive) {
      // 새 모드가 대신 답해도 되는 물음은 지금 바로 닫는다 — 화면에 남은 카드를 하나하나 누르게 두지 않는다
      let answered = false
      for (const p of [...w.pending.values()]) if (this.autoAllow(r, w, p)) answered = true
      if (answered && !w.pending.size) this.setState(r, { kind: 'input_provided' })
      if (modeDirty && want !== undefined && w instanceof ClaudeWorker) {
        const busy0 = r.state === 'running' || r.state === 'awaiting_input'
        const res = await w.setMode(want)
        // 기다리는 사이 워커가 바뀌었거나 사람이 다른 모드를 또 골랐으면 그쪽이 이긴다
        if (this.workers.get(r.id) !== w || !w.alive || r.permissionMode !== want) { this.persist(r); this.emit('sessions', r.botId); return }
        const busy = r.state === 'running' || r.state === 'awaiting_input'
        if (res.ok) {
          if (busy) { r.modeApplied = 'now'; this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `권한 모드 → «${permModeLabel(want)}» · 지금 턴에 바로 적용했어요` }) }
        } else {
          restart = true
          if (busy || busy0) { r.modeApplied = 'next'; this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `권한 모드 → «${permModeLabel(want)}» · 다음 턴부터 적용돼요 — 그때까지 물어 오는 것은 Folder Bot 이 새 모드대로 답해요 (${modeWhy(res)})` }) }
        }
      }
      if (restart) { if (r.state === 'running' || r.state === 'awaiting_input' || w.pending.size) r.restartPending = true; else { w.kill(); this.workers.delete(r.id) } }
    }
    this.persist(r); this.emit('sessions', r.botId)
  }
  /** 새 모드가 허락하는 물음이면 호스트가 «허용» 을 누른다 — 기록은 남긴다(조용히 넘어가지 않는다) */
  private autoAllow(r: SessionRec, w: Worker, p: PermissionRequest): boolean {
    if (!autoAllows(r.permissionMode, p.toolName) || !w.pending.has(p.requestId)) return false
    w.respondPermission(p.requestId, true)
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `자동 허용 · ${p.displayName} (${permModeLabel(r.permissionMode)} 모드)` })
    return true
  }
  /**
   * EB · 워커가 실제 모드를 말했다. ① «자동» 을 요청했는데(고른 모드든 «새 채팅 기본 권한» 이든) 다른 모드로 떴으면 수동으로 내린다(`autoFallback`)
   * ② 그 밖에는 화면이 실제 모드를 보이도록 알리기만 한다.
   */
  private onWorkerMode(r: SessionRec, bot: Bot, w: ClaudeWorker, reported: string): void {
    if (modeDrift(w.askedMode, w.askedMode !== undefined, reported) === 'auto-denied' && this.modeFor(r) === 'auto') {
      this.autoFallback(r, bot, w, `Claude Code 가 «${permModeLabel(reported)}» 모드로 떴어요`, reported)
      return
    }
    this.emit('sessions', r.botId)
  }
  /**
   * 🔴 **EB · «자동»(Auto)을 못 켰다 — 수동으로 내린다** (옛 CLI · 계정 조건). 턴이 죽지 않게 하고, 대화에 한 줄로 알리고,
   *    기록의 모드를 `default`(명시)로 바꿔 화면이 실제 모드를 보이게 한다. ⚠ 권한을 조이는 쪽이라 묻지 않고 한다(푸는 쪽은 절대 안 한다).
   *  - 워커가 이미 수동(`default`)으로 떠 있으면 그대로 둔다 — 턴이 이어진다.
   *  - 다른 모드로 떴거나(그 맥의 설정을 따라 더 느슨할 수 있다) 죽었으면, 수동을 명시해 다시 띄우고 하던 말을 다시 보낸다.
   */
  private autoFallback(r: SessionRec, bot: Bot, w: ClaudeWorker | null, why: string, reported?: string): void {
    r.permissionMode = 'default'; r.modeExplicit = true; r.modeApplied = undefined; r.restartPending = false
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `«자동» 모드를 못 켜 «수동» 으로 돌려요(바꾸기 전에 물어봄) — ${why}. 다시 쓰려면 입력창의 모드에서 «자동» 을 고르세요.` })   // ⚠ 결론이 앞에 온다 — 시스템 줄은 폰에서 한 줄로 접힌다
    if (w && reported === 'default') { w.askedMode = 'default'; this.persist(r); this.emit('sessions', r.botId); return }
    if (w) { w.dropped = true; w.kill(); if (this.workers.get(r.id) === w) this.workers.delete(r.id); this.clearApprovals(r.id) }
    this.persist(r); this.emit('sessions', r.botId)
    const lastUser = [...r.items].reverse().find((it) => it.kind === 'user') as { text: string } | undefined
    const live = r.state === 'running' || r.state === 'awaiting_input'
    if (!lastUser?.text || !live) { if (live) this.setState(r, { kind: 'process_exited', code: 0 }); return }
    const again = r.turnFrom, grantAgain = r.turnGrant
    setTimeout(() => { try { if (this.recs.get(r.id) === r) this.send(r, bot, lastUser.text, undefined, again, grantAgain, true) } catch (e) { this.push(r, { id: itemId('e'), t: Date.now(), kind: 'system', text: `다시 보내지 못했어요 · ${(e as Error).message}` }); this.setState(r, { kind: 'process_exited', code: 1 }) } }, 50)
  }

  // ── EB · 승인 시간 초과 (core/approvalTimeout) ─────────────────────────────────────────────
  /** 사람이 시작하지 않은 턴의 권한 요청에 시계를 건다 — 시간 안에 답이 없으면 거절한다. 사람이 보낸 턴·질문 카드에는 안 건다 */
  private armApproval(r: SessionRec, w: Worker, p: PermissionRequest): void {
    const min = this.approvalTimeoutMin
    if (!approvalTimeoutApplies(r.turnFrom, p, min)) return
    const key = `${r.id}:${p.requestId}`
    const t = setTimeout(() => { this.approvalTimers.delete(key); this.approvalExpired(r, w, p, min) }, Math.max(50, Math.round(min * 60_000)))
    t.unref()
    this.approvalTimers.set(key, t)
  }
  private approvalExpired(r: SessionRec, w: Worker, p: PermissionRequest, min: number): void {
    // 이미 답했거나(사람·모드 전환) 워커가 바뀌었으면 아무 일도 안 한다 · 그사이 사람이 턴을 이어받았으면 기다린다
    if (this.recs.get(r.id) !== r || this.workers.get(r.id) !== w || !w.alive || !w.pending.has(p.requestId)) return
    if (!approvalTimeoutApplies(r.turnFrom, p, min)) return
    if (w.respondPermission(p.requestId, false, false, approvalDenyMessage(min))) this.closeTool(r, p.requestId, '승인 시간 초과로 거절했어요', true)
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: approvalNote(min, p.displayName, r.turnFrom) })
    this.emit('approval-timeout', r, p, min)
    if (!w.pending.size) this.setState(r, { kind: 'input_provided' })
    this.persist(r); this.emit('sessions', r.botId)
  }
  private clearApprovals(sid: string): void {
    for (const [k, t] of this.approvalTimers) if (k.startsWith(`${sid}:`)) { clearTimeout(t); this.approvalTimers.delete(k) }
  }
  /** 검사·진단 — 지금 시계가 걸린 승인 요청 수(호스트가 다시 뜨면 0 이다 · 워커가 없으면 요청도 없다) */
  approvalClocks(): number { return this.approvalTimers.size }

  /**
   * 🔴 **채널 세션의 물음은 호스트가 그 자리에서 답한다** — 사람이 없는 세션이라 기다리면 편지가 쌓인다
   * (2026-10-11 맥미니 실측: `bridge_send` 7시간 43분 · `todo_add` 4시간+ 승인 대기). 판정은 core/bridges.channelVerdict.
   * 거절은 사유를 모델에게 돌려줘 «제안으로 남기기» 로 넘어가게 한다. 기록은 남긴다(조용히 넘어가지 않는다).
   */
  private channelAnswer(r: SessionRec, w: Worker, p: PermissionRequest): boolean {
    if (!w.pending.has(p.requestId)) return false
    const trust = r.trust ?? 'propose'
    const v = channelVerdict(trust, p.toolName, r.daveMay)
    if (v.allow) {
      w.respondPermission(p.requestId, true)
      this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `자동 허용 · ${p.displayName} (연결 채널 · ${trust})` })
    } else {
      if (w.respondPermission(p.requestId, false, false, v.message)) this.closeTool(r, p.requestId, '연결 채널이라 묻지 않고 넘겼어요', true)
      this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `자동 거절 · ${p.displayName} — 연결 채널(${trust})은 승인할 사람이 없어 허용 목록 밖은 바로 거절해요` })
    }
    return true
  }
  /** ③ 승인을 기다리는 채널 세션 — 이제 생기면 안 되지만, 생기면 `/api/health` 와 로그로 드러낸다 */
  channelWaits(): { n: number; oldestMs: number } {
    const now = Date.now(); let n = 0, oldestMs = 0
    for (const r of this.recs.values()) {
      if (!r.channel || r.state !== 'awaiting_input') continue
      n++; oldestMs = Math.max(oldestMs, now - (r.awaitingSince ?? r.lastActivity))
    }
    return { n, oldestMs }
  }
  slashOf(id: string): string[] { return this.recs.get(id)?.slash ?? [] }
  /** CF-2 · 메뉴가 쓸 CLI 목록 — 그 세션의 init 이 있으면 그것, 없으면 호스트가 마지막으로 본 목록 */
  slashList(id?: string): string[] { const own = id ? this.recs.get(id)?.slash : undefined; return own?.length ? own : this.lastSlash }
  /** CF-2 · 이 세션에 보낸 글이 CLI 슬래시 명령인지 가를 때 쓰는 이름들 */
  private knownSlash(r: SessionRec, bot: Bot): string[] {
    if (r.slash?.length) return r.slash
    // init 전 — 호스트가 본 마지막 목록 + 이 폴더·사용자 명령 파일 (폴더마다 스킬이 다르다)
    let files: string[] = []; try { files = slashCommands(bot.abs, homedir()).map((c) => c.name) } catch { /* 못 읽으면 목록만 */ }
    return [...(this.lastSlash.length ? this.lastSlash : CLI_SLASH_FALLBACK), ...files]
  }

  private persist(r: SessionRec): void {
    const t = this.soon.get(r.id); if (t) { clearTimeout(t); this.soon.delete(r.id) }
    mark('세션 저장')
    const slim = { ...r, items: r.items.slice(-1500) }
    atomicWrite(join(this.dir, `${r.id}.json`), JSON.stringify(slim))
  }
  /**
   * 🔴 CI-2 · 턴 도중에도 저장한다 — 종전에는 상태가 바뀔 때만 써서, 턴 중간에 호스트가 내려가면 그 턴의 답·도구 줄이 하나도 안 남았다
   *    (10/16 오사카 소통 세션 — 7분 일했는데 파일에는 사람 말 하나뿐). 새 줄이 생기면 몇 초 안에 한 번 쓴다(스트리밍 글자마다는 아니다).
   */
  private soon = new Map<string, NodeJS.Timeout>()
  persistSoonMs = Number(process.env.FOLDERBOT_PERSIST_SOON_MS) || 3000   // 검사 시임 — 스모크가 줄인다
  private persistSoon(r: SessionRec): void {
    if (this.soon.has(r.id)) return
    this.soon.set(r.id, setTimeout(() => { this.soon.delete(r.id); if (this.recs.has(r.id)) this.persist(r) }, this.persistSoonMs).unref())
  }
  private push(r: SessionRec, item: ChatItem, replace = false): void {
    if (replace) {
      const i = r.items.findIndex((x) => x.id === item.id)
      if (i >= 0) r.items[i] = item; else r.items.push(item)
    } else r.items.push(item)
    // S · «봇이 낸 말» 만 안 읽음을 만든다 — 내 말·도구 줄은 아니다(내가 친 것을 내가 안 읽었을 리 없다)
    if (item.kind === 'assistant') r.lastReplyAt = Date.now()
    r.lastActivity = Date.now()
    this.emit('chat', r.id, item, replace)
    this.persistSoon(r)
  }
  private setState(r: SessionRec, ev: Parameters<typeof transition>[1]): void {
    const prev = r.state
    const next = transition(prev, ev)
    if (next === prev) return
    r.state = next
    if (next === 'awaiting_input') r.awaitingSince = Date.now(); else delete r.awaitingSince
    this.persist(r)
    this.emit('state', r, prev, shouldNotify(prev, next))
    // 턴이 끝났다 — 기다리던 말을 내보내거나, 컨텍스트가 크면 압축한다. 상태 알림이 다 나간 뒤에 한다
    if (next !== 'running' && next !== 'awaiting_input') queueMicrotask(() => this.afterTurn(r))
  }

  // ── 소통 세션 · 호스트 대기열 · 자동 압축 (2026-10-02 Dave) ─────────────────────────────────
  /**
   * 🔴 **봇마다 소통 세션은 하나다** (2026-10-02 Dave: *«각 폴더봇도 소통용 세션이 하나만 되어도 되지 않나»*).
   * 종전에는 `bot_send`·`orch_ask` 가 올 때마다 «위임 · HH:MM» · «요청 ← 봇» 세션을 새로 열어 폴더마다 세션이 쌓였다.
   * 이제 봇끼리 오가는 말은 받는 봇의 «🤝 소통» 세션 하나로 온다. 답은 요청 줄 머리(`[요청 ← 이름 · botId · sid]`)가
   * 가리키는 **물어본 작업 세션**으로 돌아가므로, 여러 봇의 요청이 한 세션에 섞여도 엉키지 않는다.
   */
  commOf(bot: Bot, from: string): SessionRec {
    const have = [...this.recs.values()].filter((r) => r.botId === bot.id && r.comm).sort((a, b) => b.lastActivity - a.lastActivity)[0]
    return have ?? this.create(bot, '🤝 소통', { delegatedFrom: from, comm: true })
  }
  /**
   * CC · **사람이 자동화 세션에 말을 보냈다** (2026-10-12 Dave). 자동화 쪽 정리가 사람이 쓰던 대화를 지우지 않게 —
   * 루틴·봇끼리·옛 채널은 그 세션을 채팅으로 옮기고(하던 일·백그라운드 작업이 그대로 이어진다),
   * 🤝 소통·연결 채널은 봇마다 하나여야 하니 최근 대화를 물려받은 새 채팅을 갈라 연다.
   * @returns 사람의 말이 들어갈 세션
   */
  takeOver(r: SessionRec, bot: Bot): SessionRec {
    const mode = takeoverMode(this.info(r))   // ⚠ 기록(`delegatedFrom`)이 아니라 화면이 보는 사실(`delegated`)로 — 같은 판정을 쓴다
    if (mode === 'none') return r
    if (mode === 'adopt') {
      r.adopted = true
      this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: '사람이 이어받았어요 — 이제 자동 정리에서 빠져요.' })
      this.persist(r); this.emit('sessions', r.botId)
      return r
    }
    const nr = this.create(bot, '새 대화', { vendor: r.vendor })
    nr.prelude = forkHandover(r.name, r.id, r.items as { kind: string; text?: string }[])
    this.push(nr, { id: itemId('s'), t: Date.now(), kind: 'system', text: `자동화 대화 «${r.name}» 에서 갈라 연 대화예요 — 그 대화의 최근 내용을 이어받았어요.` })
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `사람이 보낸 말은 새 대화(${nr.id})으로 갈라 열었어요 — 이 대화는 자동화 채널로 남아요.` })
    this.persist(r); this.persist(nr); this.emit('sessions', bot.id)
    return nr
  }
  /** 지금 말을 넣으면 안 되나 — 일하는 중이거나, CLI 가 답을 기다리는 질문이 걸려 있다(미뤄진 질문만이면 넣어도 된다 · 그 말이 질문을 닫는다) */
  mustWait(r: SessionRec): boolean {
    if (r.state === 'running') return true
    if (r.state !== 'awaiting_input') return false
    const p = this.pendingOf(r.id)
    return !(p.length && p.every((x) => x.deferred))
  }
  /**
   * 다른 봇이 보낸 말 — 🔴 **일하는 중이면 큐에서 기다린다** (2026-10-02 Dave: *«기다리는 작업은 현재처럼 큐로 잡아줘»*).
   * 종전에는 일하는 중에도 CLI 에 바로 밀어 넣어 턴 한가운데 끼어들었다. 이제 턴이 끝나면 들어온 차례대로 나간다(`afterTurn`).
   * 소통 세션을 오래 쉬었다 다시 쓰면 먼저 압축하고 그 말은 큐에 둔다(`core/compact`).
   * @returns 'sent' · 'queued'
   */
  sendFromBot(r: SessionRec, bot: Bot, msg: QueuedMsg): 'sent' | 'queued' {
    if (this.mustWait(r) || r.queue?.length || r.held) { this.enqueue(r, msg); return 'queued' }   // CL-1 · 사람이 멈춰 둔 세션에는 봇 말도 줄을 선다
    const why = r.comm || r.channel ? compactReason({ ...r, comm: true }, 'before') : null
    if (why) { this.enqueue(r, msg); this.compact(r, bot, why); return 'queued' }
    this.send(r, bot, msg.text, undefined, msg.origin ?? 'bot', msg.grant)
    r.turnBy = msg.from
    return 'sent'
  }
  /** 큐에 넣는다 — 급한 편지(`urgent`)는 앞서 온 급한 것들 바로 뒤로(끼어들기가 아니라 큐 맨 앞 · 검토 §2-⑨) */
  enqueue(r: SessionRec, msg: QueuedMsg): void {
    const q = [...(r.queue ?? [])]
    if (msg.urgent) { let i = 0; while (i < q.length && q[i].urgent) i++; q.splice(i, 0, msg) } else q.push(msg)
    r.queue = q
    this.persist(r); this.emit('sessions', r.botId)
  }
  /**
   * BQ-4 · 상대의 채널 세션 — 봇마다 상대마다 하나(가장 최근 것). 없으면 이름 고정으로 만든다.
   * trust 가 바뀌었으면 기록을 고치고, 쉬는 워커는 내려서 다음 턴에 새 울타리로 뜨게 한다.
   */
  channelOf(bot: Bot, peer: string, name: string, trust: Trust, daveMay: string[] = []): SessionRec {
    const have = [...this.recs.values()].filter((r) => r.botId === bot.id && r.channel === peer).sort((a, b) => b.createdAt - a.createdAt)[0]
    if (!have) { const r = this.create(bot, name, { channel: peer, trust, vendor: 'claude', permissionMode: channelSpawn(trust).permissionMode }); if (daveMay.length) { r.daveMay = daveMay; this.persist(r) } return r }
    const sameMay = (have.daveMay ?? []).join() === daveMay.join()
    if (have.trust !== trust || !sameMay) {
      have.trust = trust; have.permissionMode = channelSpawn(trust).permissionMode; have.daveMay = daveMay.length ? daveMay : undefined
      const w = this.workers.get(have.id)
      if (w && have.state !== 'running' && have.state !== 'awaiting_input') { w.kill(); this.workers.delete(have.id) }
      this.persist(have); this.emit('sessions', have.botId)
    }
    return have
  }
  /** EC · 그 봇의 그 상대 채널 세션 가운데 지금 것(갈아탔으면 새 것) — 없으면 undefined. 만들지 않는다 */
  channelNow(botId: string, peer: string): SessionRec | undefined {
    return [...this.recs.values()].filter((r) => r.botId === botId && r.channel === peer).sort((a, b) => b.createdAt - a.createdAt)[0]
  }
  /** 사람이 대기 말을 고치거나 뺀다 — 빈 글이면 뺀다. @returns 남은 대기열 */
  editQueue(r: SessionRec, i: number, text: string): QueuedMsg[] {
    const q = [...(r.queue ?? [])]
    if (i < 0 || i >= q.length) throw new Error('없는 대기 말이에요')
    if (text.trim()) q[i] = { ...q[i], text }; else q.splice(i, 1)
    r.queue = q.length ? q : undefined
    this.persist(r); this.emit('sessions', r.botId)
    return q
  }
  /**
   * CL-2 · 호스트 대기 말(다른 봇이 보낸 말)의 [⚡ 지금] — 그 말을 맨 앞으로 당기고, 일하는 중이면 멈춘다. 멈춘 턴이 끝나면 그 말이 먼저 나간다.
   * 사람이 멈춰 둔 세션이었으면 멈춤도 푼다 — 사람이 «지금 보내라» 한 것이다.
   */
  nowQueue(r: SessionRec, i: number): void {
    const q = [...(r.queue ?? [])]
    if (i < 0 || i >= q.length) throw new Error('없는 대기 말이에요')
    const [m] = q.splice(i, 1); r.queue = [m, ...q]; r.held = undefined; r.stopped = undefined
    this.persist(r); this.emit('sessions', r.botId)
    if (this.mustWait(r)) { r.stopping = true; this.workers.get(r.id)?.interrupt(); return }
    // 미뤄진 질문만 걸린 대기 — 턴은 이미 끝났다(멈춰도 result 가 다시 안 온다). 바로 보낸다 · 그 말이 질문을 닫는다(리뷰 10/16)
    if (r.state === 'awaiting_input') {
      const bot = this.botOf(r.botId); const head = r.queue?.[0]; if (!bot || !head) return
      r.queue = r.queue!.length > 1 ? r.queue!.slice(1) : undefined; this.persist(r)
      this.send(r, bot, head.text, undefined, head.origin ?? 'bot', head.grant); return
    }
    this.afterTurn(r)
  }
  /**
   * 🔴 **EC · 끼워 넣기** (2026-11-11) — 사람이 줄 세워 둔 말을, 턴을 멈추지 않고 도는 워커에 바로 넣는다(`ClaudeWorker.steer` · `priority: "next"`).
   *    대화에는 사람 말로 서고(`steer` 표시) 기록에 남는다. 턴의 출처(`turnFrom`)는 **바꾸지 않는다** — 루틴·봇이 연 턴에 사람이 한마디 넣었다고
   *    그 턴이 «사람의 턴» 이 되면, 사람만 시킬 수 있는 도구(core/turnGuard)가 남의 턴에서 열린다.
   * 넣어도 되는지는 `core/steer.steerVerdict` 가 정한다(화면의 단추와 같은 판정):
   *   · Codex · 승인/질문 카드가 걸림 → 거절(`SteerRefused` · 화면이 그 말을 줄 맨 앞에 되돌린다)
   *   · 도는 턴이 없음(누르는 사이 턴이 끝난 경주 · 미뤄진 질문만 걸림) → **보통 말로 바로 보낸다**(말을 잃지 않는다 · 한 번만 나간다)
   * @returns 'steered' 끼워 넣었다 · 'sent' 턴이 없어 보통 말로 보냈다
   */
  steerCheck(r: SessionRec, bot: Bot): SteerVerdict { return steerVerdict({ vendor: r.vendor ?? bot.vendor, state: r.state, pending: this.pendingOf(r.id) }) }
  steer(r: SessionRec, bot: Bot, text: string, client?: ClientCtx): 'steered' | 'sent' {
    const v = this.steerCheck(r, bot)
    const w = this.workers.get(r.id)
    if (!v.ok && !v.sendable) throw new SteerRefused(v.text ?? '지금은 끼워 넣을 수 없어요', v.why ?? 'idle')
    // 도는 턴이 없거나(경주) 워커가 내려가 있으면 — 보통 말로. `send` 가 워커를 띄우고 사람 말을 한 번 세운다
    if (!v.ok || !(w instanceof ClaudeWorker) || !w.alive) { this.send(r, bot, text, client, 'human'); return 'sent' }
    if (client) r.lastClient = client
    const from = client ? { device: client.device, main: client.origin === 'host', tier: client.tier } : undefined
    // ⚠ stdin 에 못 썼으면(막 내려간 워커) 사람 말을 세우기 전에 보통 말로 돌린다 — 대화에 같은 말이 두 번 서지 않게
    if (!w.steer(withClient(text, client))) { this.send(r, bot, text, client, 'human'); return 'sent' }
    this.push(r, { id: itemId('u'), t: Date.now(), kind: 'user', text, steer: true, ...(from ? { from } : {}) })
    this.persist(r)
    return 'steered'
  }
  /** 이 세션의 봇을 찾는 길 — 호스트가 꽂는다(대기열을 내보낼 때 워커를 띄우려면 봇이 필요하다) */
  botOf: (botId: string) => Bot | undefined = () => undefined
  /** 턴이 끝났다 — ① 대기 말이 있으면 하나 내보낸다 ② 없으면 컨텍스트가 클 때 압축한다 */
  afterTurn(r: SessionRec): void {
    if (!this.recs.has(r.id) || r.state === 'running' || r.state === 'awaiting_input') return
    this.settleMove(r)   // OT · 기다리던 옮기기가 먼저다 — 대기 말은 새 자리에서 나간다
    const bot = this.botOf(r.botId); if (!bot) return
    if (r.rotating) { this.finishRotate(r, bot); return }
    if (r.held) return   // CL-1 · 사람이 멈췄다 — 대기 말도 압축도 사람이 [이어 보내기] 할 때까지
    if (r.queue?.length) {
      // BQ-4 · 편지는 묶어서 한 턴에 — 큐에 쌓인 편지 묶음을 모두 모아 한 번에 보낸다(봇 말은 종전대로 하나씩)
      const head = r.queue[0]
      // CN · «Dave 말» 묶음(grant)은 다른 편지와 섞지 않는다 — 섞이면 남의 편지까지 그 턴의 권한을 얻는다
      const g = (x: QueuedMsg) => (x.grant ?? []).join()
      const take = head.letters ? r.queue.filter((x) => x.letters && g(x) === g(head)) : head.reports ? r.queue.filter((x) => x.reports) : [head]
      const rest = r.queue.filter((x) => !take.includes(x))
      r.queue = rest.length ? rest : undefined
      this.persist(r)
      this.send(r, bot, take.map((x) => x.text).join('\n\n'), undefined, head.origin ?? 'bot', head.grant)
      r.turnBy = head.from
      return
    }
    // BV-2 · 채널 세션은 압축 대신 갈아탄다(요약의 요약이 되지 않게) — 살아 있는 워커가 막 턴을 끝냈을 때만
    if (r.channel && this.workers.get(r.id)?.alive) { const rot = rotateReason(r); if (rot) { this.startRotate(r, bot, rot); return } }
    // ⚠ 잠든 세션은 압축하려고 깨우지 않는다 — 살아 있는 워커가 막 턴을 끝냈을 때만
    const why = this.workers.get(r.id)?.alive ? compactReason(r, 'after') : null
    if (why) this.compact(r, bot, why)
  }
  /**
   * 🔴 **BV-2 · 채널 갈아타기** (2026-10-09). 대화가 10만 토큰 쌓이거나(CW) 7일이 지난 채널은 ① 인수인계를 한 턴 쓰고 ② 같은 이름의 새 채널을 열고
   *    ③ 큐를 옮긴 뒤 ④ 새 채널의 첫 말 앞에 인수인계를 붙인다. 옛 세션은 이름 끝에 날짜를 달고 남는다(지우지 않는다).
   */
  startRotate(r: SessionRec, bot: Bot, why: string): void {
    r.rotating = true
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `채널 갈아타기 — ${why}. 인수인계를 쓰고 같은 이름의 새 대화로 넘어가요.` })
    this.send(r, bot, ROTATE_PROMPT, undefined, 'bot')
  }
  private finishRotate(r: SessionRec, bot: Bot): void {
    const last = [...r.items].reverse().find((i) => i.kind === 'assistant') as { text: string } | undefined
    const summary = (r.state === 'done' && last?.text?.trim()) || `(인수인계를 못 받았어요 — 이전 세션 ${r.id} 의 대화를 bot_sessions 로 읽어 이어받으세요)`
    const nr = this.create(bot, r.name, { channel: r.channel, trust: r.trust ?? 'propose', vendor: 'claude', permissionMode: r.permissionMode })
    nr.handover = `${summary.slice(0, 6000)}\n(이전 채널 세션: ${r.id})`
    const d = new Date()
    r.rotating = false; r.channel = undefined; r.exChannel = true; r.named = true; r.name = `${r.name} · ~${d.getMonth() + 1}/${d.getDate()}`
    if (r.queue?.length) { nr.queue = r.queue; r.queue = undefined }
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `새 채널 대화로 넘겼어요 · ${nr.id}` })
    this.persist(r); this.persist(nr); this.emit('sessions', bot.id)
    if (nr.queue?.length) this.afterTurn(nr)
  }
  /** 호스트가 다시 뜬 뒤 — 남아 있던 대기열을 내보낸다 */
  drainAll(): void { for (const r of this.recs.values()) if (r.queue?.length || r.moving) this.afterTurn(r) }
  /**
   * 자동 압축 — `/compact` 를 사람 말 대신 **시스템 줄**로 적고 보낸다(대화에 사람이 안 한 말이 서지 않게).
   * 압축 뒤 컨텍스트 측정값은 다음 턴에 새로 온다 — 그때까지 옛 값으로 또 압축하지 않게 지운다.
   */
  compact(r: SessionRec, bot: Bot, why: string): void {
    const w = this.ensureWorker(r, bot)
    r.compactedAt = Date.now(); r.ctx = undefined
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `자동 압축 — ${why}. 지난 내용을 요약해 토큰을 줄여요.` })
    this.turnAt.set(r.id, Date.now())
    w.send('/compact')
    r.turnStartedAt = Date.now()
    this.setActivity(r, '압축하는 중', true)
    this.setState(r, { kind: 'user_sent' })
    this.persist(r)
  }

  /**
   * 워커 확보 — 없으면 (같은 cli 세션 id 로) 띄운다.
   * 봇의 `vendor` 가 워커의 종류를 고른다 — 여기서 갈리고, 아래는 어느 CLI 인지 모른다
   * (둘 다 `line`·`exit` 만 내보내고 `send`·`kill` 만 받는다).
   */
  ensureWorker(r: SessionRec, bot: Bot): Worker {
    const existing = this.workers.get(r.id)
    if (existing?.alive) return existing
    this.makeRoom(r.id)   // BE · 상한(15)이 차 있으면 가장 오래 안 쓴 쉬는 워커를 먼저 재운다 — 새로 만들든 깨우든 같은 길
    if ((r.vendor ?? bot.vendor) !== 'codex' && r.cliSessionId) carryTranscript(r.cwd, r.cliSessionId)   // 폴더를 옮긴 세션 — 새 자리에도 기록을
    // 🔴 **세션이 벤더를 정한다** — 봇의 값은 «안 고른 세션» 의 폴백일 뿐이다(한 폴더에 둘이 섞인다)
    const w: Worker = (r.vendor ?? bot.vendor) === 'codex'
      // ⚠ 모델 이름은 CLI 마다 다르다 — Claude 이름(claude-opus-5)을 Codex 에 넘기면 그 자리에서 죽는다.
      //    Codex 것처럼 보이는 이름만 넘기고 아니면 CLI 의 기본값에 맡긴다.
      ? new CodexWorker({ cwd: r.cwd, resume: r.cliSessionId, model: fitsProvider('codex', r.model) ? r.model : undefined, effort: r.effort, sandbox: this.codexSandbox, apiKey: this.openaiApiKey, addDirs: extraDirs(bot) })
      : new ClaudeWorker({ cwd: r.cwd, resume: r.cliSessionId, ...(r.rewindAt ? { resumeAt: r.rewindAt } : {}), permissionMode: this.modeFor(r), explicitMode: true /* 🔴 늘 넘긴다 — 안 넘기면 CLI 가 그 맥의 설정(맥미니는 auto)을 따른다 */, addDirs: extraDirs(bot), mcpConfig: this.mcpUrl(r.id, bot.id), model: r.model, effort: r.effort, grants: r.channel ? undefined : r.grants, name: `${r.loose ? '프로젝트 없음' : bot.name}-${r.name}`, appendSystemPrompt: this.systemPromptFor(bot, r.loose) || undefined, bin: this.bin, ...(r.channel ? channelWorkerSpec(r.trust ?? 'propose', r.daveMay) : {}) })
    this.workers.set(r.id, w)
    /**
     * 🔴 CL-1 B · 갈아 끼운 옛 워커(되감기가 죽인 것)의 줄·종료는 버린다 — 늦게 온 `exit` 가 새 워커를 띄운 뒤
     *    `cliSessionId` 를 옛 id 로 되돌리고 흐르던 글을 비우던 경쟁(리뷰 10/16). 맵에서 빠지기만 한 워커는 그대로 받는다.
     */
    const replaced = () => { const cur = this.workers.get(r.id); return !!cur && cur !== w }
    w.on('line', (line: StreamLine) => { if (!replaced()) this.onLine(r, line) })
    w.on('permission', (p: PermissionRequest) => {
      /**
       * 🔴 **모드는 스폰 인자다 — 바꾼 뒤 이 턴이 끝날 때까지 워커는 옛 모드로 묻는다** (2026-09-18 Dave:
       *    «중간에 권한을 바꿨는데 그 이후에도 계속 실행하기 전에 물어보네»). 그 사이는 호스트가 새 모드를
       *    대신 집행한다 — 워커를 턴 중간에 죽이면 하던 일이 끊기므로 답만 대신한다. 정책은 core/permPolicy.
       */
      if (r.channel && this.channelAnswer(r, w, p)) return
      if (this.autoAllow(r, w, p)) return
      this.setState(r, { kind: 'permission_requested' }); this.emit('permission', r, p)
      this.armApproval(r, w, p)   // EB · 사람이 시작하지 않은 턴이면 정한 시간 뒤 거절한다
    })
    // EB · 워커가 실제 모드를 말했다(init · status) — 요청과 견준다
    w.on('mode', (reported: string) => { if (!replaced() && w instanceof ClaudeWorker) this.onWorkerMode(r, bot, w, reported) })
    // CQ · CLI 가 버린 미뤄진 질문 — 카드를 걷고(세션 목록의 pending) 도구 줄을 닫는다
    w.on('asks-dropped', (ids: string[]) => {
      if (replaced()) return
      for (const id of ids) this.closeTool(r, id, '끊긴 질문이에요 — 답하지 않아도 돼요', true)
      // 걸린 질문이 다 걷혔으면 «답 기다림» 에서 풀어 준다 — 카드 없이 채팅만 막히는 일이 없게(configure 와 같다)
      if (!w.pending.size && r.state === 'awaiting_input') this.setState(r, { kind: 'input_provided' })
      this.emit('sessions', r.botId)
    })
    w.on('exit', (code: number | null, _sig: string | null, err: string) => {
      if (replaced() || (w instanceof ClaudeWorker && w.dropped)) return
      if (this.closing) return   // CI-2 · 호스트가 내려가는 중 — 끊김 표식(stopAll)을 «끝남» 으로 덮지 않는다
      if (this.workers.get(r.id) === w) this.workers.delete(r.id)
      this.clearApprovals(r.id)   // EB · 워커가 없으면 기다리는 요청도 없다
      if (r.modeApplied) r.modeApplied = undefined
      if (w.cliSessionId) r.cliSessionId = w.cliSessionId
      // AO · 카드가 걸린 채 끝났다 — 카드는 워커와 함께 사라지니 무엇을 물었는지 글로 남긴다
      const cutAsks = r.state === 'awaiting_input' && w instanceof ClaudeWorker ? [...w.pending.values()] : []
      for (const it of closeOpenItems(r.items, 'exit')) this.push(r, it, true)
      if (cutAsks.length) this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: cutAskNote(cutAsks) })
      r.activity = undefined; r.inflight = undefined; r.stopping = undefined   // 워커가 없으면 하던 일도 멈추는 중도 없다
      { const c = closeRunningTasks(r.tasks ?? [], Date.now(), '세션이 끝나 중단됨'); this.tasksChanged(r, c.tasks, c.changed) }   // EA · 워커와 함께 끝난 맡긴 일
      this.streaming.delete(r.id); this.thinking.delete(r.id); this.thinkSent.delete(r.id); this.thinkShown.delete(r.id)
      if (code !== 0 && code !== 143 && code !== 137 && code !== null) {
        r.lastError = (err || `exit ${code}`).trim().slice(-600)
        const authErr = AUTH_ERROR.test(r.lastError)
        /**
         * 🔴 **고른 모델을 계정이 안 받아 주면, 모델 없이 한 번 더** (2026-09-14).
         *    Codex 에서 먼저 겪은 일(«이 계정에서는 그 모델을 못 쓴다»)은 Claude 에서도 난다 —
         *    요금제마다 쓸 수 있는 모델이 다르고, 긴 문맥(1M) 같은 것은 특히 그렇다.
         *    모델 하나 때문에 **턴이 통째로 죽는 것**이 제일 나쁘다 — CLI 의 기본값에 맡기고 이어간다.
         * ⚠ **한 번만** 다시 보낸다(`modelRetried`) — 다른 이유로 또 죽으면 그때는 사람에게 말해야 한다.
         * ⚠ 세션의 모델 설정을 **지운다** — 다음 턴부터도 기본값으로 간다(매 턴 죽지 않게).
         */
        const lastUser = [...r.items].reverse().find((it) => it.kind === 'user') as { text: string } | undefined
        if (!authErr && r.model && !r.modelRetried && isModelRejected(r.lastError) && lastUser?.text) {
          r.modelRetried = true
          const was = r.model
          r.model = undefined
          this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: `${was} 는 이 계정에서 못 써요 — 기본 모델로 다시 보내요` })
          this.persist(r)
          const bot2 = bot
          const again = r.turnFrom; const grantAgain = r.turnGrant
          setTimeout(() => { try { this.send(r, bot2, lastUser.text, undefined, again, grantAgain) } catch { /* 두 번은 안 한다 */ } }, 50)
          this.emit('sessions', r.botId)
          return
        }
        /**
         * 🔴 **EB · «자동» 을 CLI 가 받지 않고 죽었다** (옛 판 · 계정 조건). 모델 거절과 같은 길 — 턴이 통째로 죽지 않게
         *    «수동» 을 명시해 한 번 더 보낸다. 모드 기록이 `default` 로 바뀌므로 두 번 돌지 않는다.
         */
        if (!authErr && w instanceof ClaudeWorker && w.askedMode === 'auto' && this.modeFor(r) === 'auto' && autoRejected(r.lastError)) {
          this.autoFallback(r, bot, null, `이 Claude Code 가 받지 않아요 · ${r.lastError.split('\n').pop()?.slice(0, 160) ?? ''}`)
          return
        }
        this.push(r, { id: itemId('e'), t: Date.now(), kind: 'system', text: authErr ? 'Claude 로그인이 필요해요 — 미니에서 claude → /login, 또는 설정 › Claude 토큰' : `대화를 못 띄웠어요 · ${r.lastError.split('\n').pop() ?? ''}` })
        if (authErr) this.emit('auth-error', r)
      }
      this.setState(r, { kind: 'process_exited', code })
      this.emit('sessions', r.botId)
    })
    this.emit('sessions', r.botId)
    return w
  }
  private thinking = new Map<string, ChatItem & { kind: 'thinking' }>()
  /** 생각 스트림을 렌더러로 보낸 마지막 시각 — 길이 나머지(%40)로 던지면 큰 청크가 오는 모델에서 한 번도 안 맞아 화면이 비어 있었다 */
  private thinkSent = new Map<string, number>()
  /** 생각 항목을 채팅에 넣었나 — 본문이 생기기 전엔 넣지 않는다. 실측(CLI 2.1.269 `-p`, Opus 5·Sonnet 5·Haiku 4.5 전부):
   *  thinking 블록과 delta 가 오지만 `thinking` 은 빈 문자열이고 서명만 있다. 즉 headless 출력은 생각 내용을 주지 않는다.
   *  그러니 빈 «생각 · (내용 없음)» 행을 도구마다 남기지 말고, 생각 중임은 상태줄(activity)로만 보인다. */
  private thinkShown = new Set<string>()
  /** 생각 블록 마감 — 본문이 있으면 채팅에 남기고(이미 보였으면 교체), 없으면 조용히 버린다 */
  private endThinking(r: SessionRec, extra: string[] = []): void {
    const th = this.thinking.get(r.id)
    if (!th) { for (const t of extra) this.push(r, { id: itemId('th'), t: Date.now(), kind: 'thinking', text: t }); return }
    this.thinking.delete(r.id); this.thinkSent.delete(r.id)
    if (!th.text.trim() && extra.length) th.text = extra.join('\n\n')
    th.streaming = false
    const shown = this.thinkShown.delete(r.id)
    if (!th.text.trim()) return
    if (shown) this.push(r, th, true); else this.push(r, th)
  }
  private activityAt = new Map<string, number>()
  /** «지금 하는 일» 한 줄 — 0.4초에 한 번만 밖으로 (토큰마다 쏘지 않는다) */
  private setActivity(r: SessionRec, text: string, force = false): void {
    r.activity = text
    const last = this.activityAt.get(r.id) ?? 0
    if (!force && Date.now() - last < 400) return
    this.activityAt.set(r.id, Date.now())
    this.emit('activity', r)
  }
  /**
   * 백그라운드 Agent 의 생애 — CLI 2.1.269 실측 (2026-09-13):
   *   tool_use Agent{run_in_background} → system/task_started{task_id, tool_use_id, is_backgrounded}
   *   → tool_result «Async agent launched…»(즉시) → result(턴 끝) → …(부모 id 단 줄들)… → system/task_notification{tool_use_id, status, summary}
   *   → CLI 가 스스로 새 턴을 열어 이어 간다(system/init → assistant → result).
   * 종전엔 즉시 오는 tool_result 로 «끝남» 을 찍어 실제로는 돌고 있는데 끝난 것처럼 보였고, 반대로 호스트가 재시작되면 영원히 «실행 중» 이었다.
   */
  private onTask(r: SessionRec, line: StreamLine): void {
    // EA · 먼저 맡긴 일 목록에 적는다 — 셸처럼 대화 카드가 없는 작업도 여기에는 남는다
    const res = applyTaskLine(r.tasks ?? [], line, Date.now(), r.cliSessionId)
    this.tasksChanged(r, res.tasks, res.changed)
    if (line.subtype === 'background_tasks_changed') {
      // «지금 뒤에서 도는 것 전체» — 목록에서 빠져 닫힌 줄의 카드도 닫는다(끝 알림을 놓쳐도 카드가 영영 돌지 않게)
      let closed = false
      for (const t of res.changed) {
        const it = this.subItemOf(r, t); if (!it) continue
        if (t.bg && !it.bg) { it.bg = true; this.push(r, it, true) }
        if (t.status !== 'run' && it.status === 'run') { it.status = t.status === 'done' ? 'done' : 'error'; if (t.status === 'stopped') it.stopped = true; this.push(r, it, true); closed = true }
      }
      if (res.changed.length) this.emit('sessions', r.botId)
      if (closed) this.persist(r)
      return
    }
    const byTool = line.tool_use_id ? r.items.find((it) => it.id === `t_${line.tool_use_id}`) : undefined
    const it = (byTool ?? (line.task_id ? r.items.find((x) => x.kind === 'subagent' && x.taskId === line.task_id) : undefined)) as (ChatItem & { kind: 'subagent' }) | undefined
    if (!it || it.kind !== 'subagent') { if (line.subtype !== 'task_started' && res.changed.length) this.emit('sessions', r.botId); return }
    if (line.subtype === 'task_started') { it.taskId = line.task_id; if (line.is_backgrounded) it.bg = true; this.push(r, it, true); return }
    if (line.subtype === 'task_updated') {
      const st = line.patch?.status
      if (line.patch?.is_backgrounded && !it.bg) { it.bg = true; this.push(r, it, true) }
      if (st === 'failed' || st === 'killed' || st === 'cancelled') {
        it.status = 'error'
        if (st !== 'failed') it.stopped = true   // EA · 사람이 하나만 멈춘 것(`stop_task` → killed)은 실패가 아니다
        it.result = it.result || (st === 'failed' ? '백그라운드 작업 failed' : '멈췄어요')
        this.push(r, it, true); this.emit('sessions', r.botId)
      }
      return
    }
    // task_notification — 진짜 끝
    it.status = line.status === 'completed' ? 'done' : 'error'
    if (line.status === 'stopped' || line.status === 'killed' || line.status === 'cancelled') it.stopped = true
    if (line.summary) it.result = String(line.summary).slice(0, 2000)
    this.push(r, it, true)
    this.setActivity(r, `${it.name} ${it.stopped ? '멈춤' : '끝남'}`, true); this.emit('sessions', r.botId)
  }
  /** EA · 맡긴 일 목록을 바꾸고 바뀐 줄만 화면에 알린다(`task` 프레임). 목록 자체는 세션 파일에 함께 남는다 */
  private tasksChanged(r: SessionRec, tasks: BgTask[], changed: BgTask[]): void {
    if (!changed.length) return
    const before = bgRunCount(r.tasks, r.items)
    r.tasks = tasks
    for (const t of changed) this.emit('task', r, t)
    // BG · 턴 밖에서 도는 수가 바뀌면 세션 정보(`bg`)도 다시 보낸다 — 종전에는 다음 상태 변화까지 «진행 중» 띠·탭이 몰랐다
    if (bgRunCount(r.tasks, r.items) !== before) this.emit('sessions', r.botId)
    if (r.moving) queueMicrotask(() => this.settleMove(r))   // OT · 뒤에서 돌던 일이 턴 없이 끝났을 때
    this.persistSoon(r)
  }
  /** EA · 맡긴 일 한 줄을 고친다 — 열쇠는 도구 호출 id. 없는 줄이면 아무 일도 안 한다 */
  private patchTask(r: SessionRec, toolUseId: string, patch: (t: BgTask) => Partial<BgTask> | null): void {
    const t = r.tasks?.find((x) => x.id === toolUseId); if (!t) return
    const p = patch(t); if (!p) return
    const next = { ...t, ...p }
    this.tasksChanged(r, upsertTask(r.tasks ?? [], next), [next])
  }
  private subItemOf(r: SessionRec, t: BgTask): (ChatItem & { kind: 'subagent' }) | undefined {
    for (let i = r.items.length - 1; i >= 0; i--) {
      const it = r.items[i]
      if (it.kind === 'subagent' && ((t.toolUseId && it.id === `t_${t.toolUseId}`) || (t.taskId && it.taskId === t.taskId))) return it
    }
    return undefined
  }
  /** EA · 이 세션의 맡긴 일 — 화면이 대화를 받을 때 함께 받는다 */
  tasksOf(id: string): BgTask[] { return this.recs.get(id)?.tasks ?? [] }
  /**
   * 🔴 **EA · 맡긴 일 하나만 멈춘다** (2026-11-11 Dave 승인). 종전의 멈추기는 턴 전체뿐이었고, 턴이 끝난 뒤 뒤에서 도는 작업은
   *    멈출 길이 아예 없었다. CLI 2.1.322 의 제어 요청 `stop_task {task_id}` 를 쓴다 — CLI 가 `task_updated{killed}` ·
   *    `task_notification{stopped}` 로 답하고 그 줄이 목록을 닫는다(여기서 미리 닫지 않는다 · 정본은 CLI 다).
   * ⚠ 워커가 살아 있을 때만 된다. 턴이 돌든 끝났든 상관없다. 못 하면 이유를 그대로 던진다(화면이 그 말을 보여 준다).
   */
  async stopTask(r: SessionRec, taskId: string): Promise<BgTask> {
    const t = (r.tasks ?? []).find((x) => x.taskId === taskId)
    if (!t) throw new Error('그런 작업이 없어요')
    if (t.status !== 'run') throw new Error('이미 끝난 작업이에요')
    const w = this.workers.get(r.id)
    if (!w?.alive) {
      // 워커가 없는데 «도는 중» 으로 남은 줄 — 있을 수 없는 상태라 그 자리에서 닫는다
      const c = closeRunningTasks(r.tasks ?? [], Date.now(), '세션이 끝나 중단됨'); this.tasksChanged(r, c.tasks, c.changed)
      throw new Error('대화가 쉬고 있어 멈출 작업이 없어요')
    }
    if (!(w instanceof ClaudeWorker)) throw new Error('이 대화는 작업 하나만 멈출 수 없어요')
    const res = await w.control({ subtype: 'stop_task', task_id: taskId })
    if (!res.ok) throw new Error(`못 멈췄어요 — ${res.error ?? '이유를 모르겠어요'}`)
    return (r.tasks ?? []).find((x) => x.taskId === taskId) ?? t
  }
  private subOf(r: SessionRec, parentId: string | null | undefined): (ChatItem & { kind: 'subagent' }) | undefined {
    if (!parentId) return undefined
    // 같은 id 가 두 번 올 수 있으니(재시도·스텁) 뒤에서부터 찾는다
    for (let i = r.items.length - 1; i >= 0; i--) { const it = r.items[i]; if (it.id === `t_${parentId}`) return it.kind === 'subagent' ? it : undefined }
    return undefined
  }
  /**
   * 🔴 **지금 도는 모델은 CLI 가 말해 준다** (2026-09-15 Dave: *«모델이 바뀌었지만 하단에 반영이 안되네»*
   *    — 대화에서 `/model claude-opus-4-8` 을 치면 CLI 는 바꿔 주는데 우리 칩은 고른 적 없는
   *    옛 이름을 계속 들고 있었다). 답에 찍혀 오는 이름이 정본이다.
   * ⚠ 날짜 꼬리표만 다른 것은 **같은 모델**이다(`sameModel`) — 아니면 사람이 고른 이름이 매 턴 덮인다.
   * ⚠ 서브에이전트 줄은 제 모델이라 세지 않는다.
   */
  private noteModel(r: SessionRec, line: StreamLine): void {
    if (line.parent_tool_use_id) return
    const m = modelOf(line)
    /**
     * 🔴 **모델 이름이 아닌 것은 안 받는다** (AI · 2026-09-24 Dave 스크린샷). 오류 턴에서 CLI 가
     *    `"model":"<synthetic>"` 을 보내는데, 그걸 그대로 받아 **칩에 «<synthetic>» 이 박혔다.**
     *    모양이 `claude-<종류>-<판>` 이 아니면 그건 기계가 쓴 표식이지 사람이 고를 모델이 아니다.
     */
    if (!m || !modelParts(m) || sameModel(m, r.model)) return
    r.model = m
    this.persist(r); this.emit('sessions', r.botId)
  }

  private onLine(r: SessionRec, line: StreamLine): void {
    mark(`스트림 ${line.type}`)
    // CL-1 B · 되감은 워커는 새 id 를 받아야 비로소 되감긴 것이다 — 그 전에 죽으면 다음 워커가 다시 가른다(리뷰 10/16)
    if (line.session_id && r.cliSessionId !== line.session_id) { r.cliSessionId = line.session_id; r.rewindAt = undefined; this.persist(r) }
    if (line.type === 'system' && (line.subtype === 'task_started' || line.subtype === 'task_notification' || line.subtype === 'task_updated' || line.subtype === 'background_tasks_changed')) { this.onTask(r, line); return }
    /* ON · 압축 경계 — CLI 가 앞 대화를 요약했다(스스로 한 자동 압축 · 사람이 친 /compact). 줄기에 구분선 한 줄을 남긴다.
       호스트가 시킨 압축(`compact()`)은 이미 «자동 압축 —» 줄을 남겼으니 두 번 긋지 않는다 */
    if (line.type === 'system' && line.subtype === 'compact_boundary') {
      if (!r.compactedAt || Date.now() - r.compactedAt > 10 * 60_000) this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: COMPACT_TEXT })
      r.ctx = undefined; r.ctxBase = undefined; r.ctxFresh = true; this.persist(r); this.emit('sessions', r.botId)
      return
    }
    this.noteModel(r, line)
    if (line.type === 'system' && line.subtype === 'init') {
      if (Array.isArray(line.slash_commands)) {
        r.slash = line.slash_commands.map(String)
        if (r.slash.join('\n') !== this.lastSlash.join('\n')) { this.lastSlash = r.slash; try { atomicWrite(this.slashFile, JSON.stringify(r.slash)) } catch { /* 다음 init 에 다시 */ } }
        this.persist(r); this.emit('sessions', r.botId)
      }
      return
    }
    const parent = line.parent_tool_use_id ?? null
    if (line.type === 'stream_event') {
      const ev = line.event as { type?: string; delta?: { type?: string; text?: string; thinking?: string }; index?: number } | undefined
      if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && !parent) {
        let cur = this.streaming.get(r.id)
        if (!cur) { cur = { id: itemId('a'), t: Date.now(), kind: 'assistant', text: '', streaming: true }; this.streaming.set(r.id, cur); r.items.push(cur) }
        cur.text += ev.delta.text ?? ''
        this.emit('chat', r.id, cur, true)
        r.inflight = undefined                      // 답이 오기 시작하면 공은 다시 우리 손에 있다 (AB)
        this.setActivity(r, '답 쓰는 중')
      } else if (ev?.type === 'content_block_delta' && ev.delta?.type === 'thinking_delta' && !parent) {
        let th = this.thinking.get(r.id)
        if (!th) { th = { id: itemId('th'), t: Date.now(), kind: 'thinking', text: '', streaming: true }; this.thinking.set(r.id, th) }
        th.text += ev.delta.thinking ?? ''
        if (th.text.trim() && !this.thinkShown.has(r.id)) { this.thinkShown.add(r.id); r.items.push(th) }
        const now = Date.now(); if (this.thinkShown.has(r.id) && now - (this.thinkSent.get(r.id) ?? 0) > 150) { this.thinkSent.set(r.id, now); this.emit('chat', r.id, th, true) }
        r.inflight = undefined                      // 생각하고 있다 = 내가 들고 있다 (AB)
        this.setActivity(r, th.text.trim() ? `생각 중 · ${th.text.slice(-90).replace(/\s+/g, ' ')}` : '생각 중')
      }
      this.setState(r, { kind: 'stream_activity' })
      return
    }
    if (line.type === 'assistant') {
      const sub = this.subOf(r, parent)
      const text = assistantText(line)
      // ⚠ 컨텍스트는 **이 줄의 usage** 로 잰다 — result 의 합계가 아니라(`core/chat.ts` 의 `contextOf`).
      //   서브에이전트 줄은 제 작은 문맥이라 세지 않는다.
      if (!parent) { const c = contextOf(line, r.ctx, r.model); if (c) { if (r.ctxFresh) { r.ctxBase = c.used; r.ctxFresh = undefined } r.ctx = c; this.emit('sessions', r.botId) } }
      if (!parent) {
        this.endThinking(r, (line.message?.content ?? []).filter((b) => b.type === 'thinking' && typeof b.thinking === 'string').map((b) => String(b.thinking)).filter((t) => t.trim()))
        const cur = this.streaming.get(r.id)
        if (text) {
          if (cur) { cur.text = text; cur.streaming = false; this.streaming.delete(r.id); this.push(r, cur, true) }
          else this.push(r, { id: itemId('a'), t: Date.now(), kind: 'assistant', text })
        }
      } else if (sub && text) { sub.last = text.slice(0, 80).replace(/\s+/g, ' '); this.push(r, sub, true); const s2 = sub; this.patchTask(r, s2.id.slice(2), () => ({ last: s2.last })) }
      const touched: string[] = []
      for (const b of line.message?.content ?? []) {
        if (b.type !== 'tool_use') continue
        const name = String(b.name ?? 'tool'); const input = (b.input ?? {}) as Record<string, unknown>; const id = `t_${String(b.id ?? itemId('t'))}`
        if (name === 'TodoWrite' && !parent) {
          const todos = Array.isArray(input.todos) ? (input.todos as { content?: string; status?: string; activeForm?: string }[]) : []
          this.push(r, { id: `todos_${r.id}`, t: Date.now(), kind: 'todos', items: todos.map((x) => ({ content: String(x.content ?? ''), status: (x.status === 'completed' || x.status === 'in_progress' ? x.status : 'pending'), activeForm: x.activeForm ? String(x.activeForm) : undefined })) }, true)
          continue
        }
        if ((name === 'Task' || name === 'Agent') && !parent) {
          this.push(r, { id, t: Date.now(), kind: 'subagent', name: toolSummary(name, input) || '서브에이전트', prompt: typeof input.prompt === 'string' ? input.prompt : '', tools: 0, last: '', status: 'run' })
          // EA · 맡긴 일 목록에도 바로 세운다 — CLI 의 시작 신호(task_started)가 오면 task_id 가 붙는다
          { const st = startAgentTask(r.tasks ?? [], { toolUseId: id.slice(2), name: toolSummary(name, input) || '서브에이전트', subagentType: typeof input.subagent_type === 'string' ? input.subagent_type : undefined, bg: input.run_in_background === true, cliSid: r.cliSessionId }, Date.now()); if (st.task) this.tasksChanged(r, st.tasks, [st.task]) }
          r.inflight = { name, summary: toolSummary(name, input) || '서브에이전트', since: Date.now() }
          this.setActivity(r, `에이전트 · ${toolSummary(name, input)}`, true)
          continue
        }
        this.push(r, { id, t: Date.now(), kind: 'tool', name, summary: toolSummary(name, input), input, parentId: sub ? sub.id : undefined })
        if (sub) { sub.tools += 1; sub.last = `${name} ${toolSummary(name, input)}`.slice(0, 80); this.push(r, sub, true); const s2 = sub; this.patchTask(r, s2.id.slice(2), () => ({ tools: s2.tools, last: s2.last })) }
        r.inflight = { name, summary: toolSummary(name, input), since: Date.now() }
        this.setActivity(r, `${sub ? `${sub.name} › ` : ''}${name} · ${toolSummary(name, input)}`.slice(0, 120), true)
        const tp = touchedPath(name, input); if (tp) { touched.push(tp); this.captureBefore(r, tp, name) }
        else if (name === 'Read' && typeof input.file_path === 'string') this.seenOf(r).set(input.file_path, this.diskText(input.file_path))
      }
      // ⚠ 칩만 만든다 — «파일 바뀜»(files 프레임)은 여기서 쏘지 않는다. 이 줄은 도구를 *부르는* 줄이라 파일은
      //    아직 없다(권한 확인 → 실행이 뒤따른다). 신호는 tool_result 가 성공으로 돌아왔을 때(아래) 나간다.
      //    2026-09-18 실측: 여기서 쏘면 화면이 빈 폴더를 읽고 끝나 트리가 낡은 채로 남았다.
      if (touched.length) this.push(r, { id: itemId('f'), t: Date.now(), kind: 'files', paths: touched })
      this.setState(r, { kind: 'stream_activity' })
      return
    }
    if (line.type === 'user') {
      for (const b of line.message?.content ?? []) {
        if (b.type !== 'tool_result') continue
        const id = `t_${String(b.tool_use_id ?? '')}`
        let it: ChatItem | undefined; for (let i = r.items.length - 1; i >= 0; i--) if (r.items[i].id === id) { it = r.items[i]; break }
        const c = b.content
        const fullText = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (x as { text?: string }).text ?? '').join('\n') : ''
        const resText = fullText.slice(0, 2000)
        if (it && it.kind === 'tool') {
          it.result = resText; it.isError = !!b.is_error; this.push(r, it, true)
          // 고친 뒤의 디스크가 다음 턴의 «전» 이다
          const tp = touchedPath(it.name, it.input ?? {}); if (tp && !b.is_error) { this.seenOf(r).set(tp, this.diskText(tp)); r.wroteThisTurn = true; this.emit('files', r.botId) }
        }
        else if (it && it.kind === 'subagent') {
          // EA · 시작 신호를 못 받은 경로의 보험 — 결과 꼬리의 `agentId:` 로 기록 파일을 찾을 수 있게
          if (!it.taskId) { const aid = agentIdIn(fullText); if (aid) it.taskId = aid }
          const sa = it
          if (it.bg || /^Async agent launched/i.test(resText)) { it.bg = true; this.push(r, it, true); this.patchTask(r, id.slice(2), (t) => { const p: Partial<BgTask> = {}; if (!t.bg) p.bg = true; if (!t.taskId && sa.taskId) p.taskId = sa.taskId; return Object.keys(p).length ? p : null }) }
          else {
            // 🔴 EA · 서브에이전트의 마지막 결과는 2000자에서 자르지 않는다 — 열어 보는 화면이 전문을 보여 준다(상한 `SUB_RESULT_MAX`)
            it.status = b.is_error ? 'error' : 'done'; it.result = fullText.length > SUB_RESULT_MAX ? `${fullText.slice(0, SUB_RESULT_MAX)}\n\n…(여기까지만 담았어요 — 전체는 «서브에이전트가 쓴 글 보기»)` : fullText; this.push(r, it, true)
            this.patchTask(r, id.slice(2), (t) => (t.status !== 'run' ? null : { status: b.is_error ? 'error' : 'done', endedAt: Date.now(), summary: fullText.slice(0, 2000), ...(!t.taskId && sa.taskId ? { taskId: sa.taskId } : {}) }))
          }
        }
      }
      return
    }
    if (line.type === 'result') {
      if (parent) return
      const cur = this.streaming.get(r.id); if (cur) { cur.streaming = false; this.streaming.delete(r.id); this.push(r, cur, true) }
      this.endThinking(r)
      for (const it of closeOpenItems(r.items, 'result')) this.push(r, it, true)
      // EA · 턴이 끝났다 — 앞에서 돌던 맡긴 일(백그라운드가 아닌 것)은 턴과 함께 끝난 것이다. 뒤에서 도는 것은 남는다
      { const now = Date.now(); const stop = !!r.stopping && !!line.is_error; const fg = (r.tasks ?? []).filter((t) => t.status === 'run' && !t.bg).map((t) => ({ ...t, status: stop ? 'stopped' as const : 'done' as const, endedAt: now }))
        if (fg.length) this.tasksChanged(r, (r.tasks ?? []).map((t) => fg.find((x) => x.id === t.id) ?? t), fg) }
      /**
       * CL-1 · 사람이 멈춘 턴의 끝 — 실 CLI(2.1.288)는 `error_during_execution`·`is_error` 로 끝낸다(10/16 실측). 그건 오류가 아니라 사람의 뜻이므로
       * 빨간 오류 줄·오류 상태로 두지 않는다. 화면 끝의 «응답을 멈췄어요» 줄이 그 자리를 말한다.
       */
      const humanStop = !!r.stopping && !!line.is_error; r.stopping = undefined
      if (!humanStop) this.push(r, { id: itemId('r'), t: Date.now(), kind: 'result', ok: !line.is_error, durationMs: line.duration_ms ?? 0, costUsd: line.total_cost_usd, error: line.is_error ? String(line.error ?? line.result ?? '') : undefined })
      const ctx = contextOf(line, r.ctx, r.model); if (ctx) r.ctx = ctx
      r.inflight = undefined                        // 턴이 끝났으면 아무도 안 들고 있다 (AB)
      this.setActivity(r, '', true)
      this.setState(r, { kind: 'result_received', isError: !!line.is_error && !humanStop })
      // 안전망 — 이 턴에 파일을 썼으면 턴이 끝날 때 한 번 더 알린다(중간 신호를 놓친 화면도 여기서 따라잡는다)
      if (r.wroteThisTurn) { r.wroteThisTurn = false; this.emit('files', r.botId) }
      if (r.restartPending) { const w = this.workers.get(r.id); if (!w || !w.pending.size) { r.restartPending = false; if (w) { w.kill(); this.workers.delete(r.id) } } }
      r.modeApplied = undefined   // EB · «바로 적용 · 다음 턴부터» 표시는 그 턴까지만
      this.persist(r); this.emit('sessions', r.botId)
      if (!line.is_error) this.llmRetitle(r)
      if (!line.is_error && !humanStop) this.taskSum(r)
      if (!line.is_error && !humanStop) this.askPlace(r)
    }
  }

  /** `resend` — 같은 말을 새 워커에 다시 보낸다(EB · 자동 모드를 못 켜 수동으로 다시 띄울 때). 대화에 사람 말을 한 번 더 세우지 않는다 */
  send(r: SessionRec, bot: Bot, text: string, client?: ClientCtx, origin: TurnFrom = 'human', grant?: string[], resend = false): void {
    r.turnFrom = origin
    r.unsent = undefined   // GD · 첫 말이 갔다
    r.turnBy = undefined   // OS · 봇 말이면 부른 쪽(sendFromBot · afterTurn)이 바로 뒤에 채운다
    r.turnGrant = (origin === 'peer' || origin === 'bot') && grant?.length ? grant : undefined   // CS · 봇의 턴은 Dave 원문이 붙은 orch_ask 만 grant 를 싣는다
    // CL-1 · 사람이 새 말을 보내면 멈춤이 풀린다 — 붙잡아 둔 대기 말은 이 턴 뒤에 차례로 나간다
    if (origin === 'human' && (r.held || r.stopped)) { r.held = undefined; r.stopped = undefined }
    r.stopping = undefined   // 멈춘 턴의 끝이 안 왔어도 새 턴의 진짜 오류를 숨기지 않게
    // BV-2 · 갈아탄 채널의 첫 말 앞에 인수인계를 한 번 붙인다
    // 🔴 CF-2 · 슬래시 명령은 맨 앞이 `/` 여야 CLI 가 명령으로 받는다 — 인수인계·기기 블록은 다음 일반 말로 미룬다
    const slash = r.vendor !== 'codex' && isCliSlash(text, this.knownSlash(r, bot))
    if (r.handover && !slash) { text = `[이전 채널 인수인계]\n${r.handover}\n\n---\n\n${text}`; r.handover = undefined }
    if (!resend) this.autoTitle(r, text)
    if (client) r.lastClient = client
    const from = client ? { device: client.device, main: client.origin === 'host', tier: client.tier } : undefined
    this.turnAt.set(r.id, Date.now())
    /**
     * 🔴 **Codex 의 슬래시 명령은 우리가 처리한다** (2026-09-13 Dave: «codex 에서는 /clear 와 같은
     *    메시지도 동작을 안해»). `codex exec` 는 한 턴짜리 명령이라 «세션 명령» 이 없다 —
     *    `/clear` 를 보내면 **그 글자를 프롬프트로** 받아 엉뚱한 답을 한다.
     * ⚠ `/clear` 의 진짜 뜻은 «이어가기를 끊는다» 다 — 다음 턴이 `resume` 없이 새로 시작한다.
     *    대화 기록은 **지우지 않는다**: 사람이 쓴 말은 사람 것이고, 지우려면 «세션 삭제» 가 따로 있다.
     */
    if (r.vendor === 'codex') {
      const hit = parseLocalSlash(text, CODEX_LOCAL)
      if (hit) {
        this.push(r, { id: itemId('u'), t: Date.now(), kind: 'user', text })
        if (hit.name === 'clear' || hit.name === 'new') {
          const w0 = this.workers.get(r.id)
          if (w0) { w0.kill(); this.workers.delete(r.id) }
          r.cliSessionId = null
          this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: '맥락을 비웠어요 — 여기까지의 맥락을 끊었어요. 다음 메시지는 처음부터 시작해요.' })
        }
        // ⚠ 명령 뒤에 글이 붙어 있으면(«/clear 그리고 …») 그 글은 **새 대화의 첫 말**로 보낸다
        if (hit.rest) { const w2 = this.ensureWorker(r, bot); w2.send(hit.rest); this.setActivity(r, '시작하는 중', true); this.setState(r, { kind: 'user_sent' }) }
        else this.setState(r, { kind: 'result_received', isError: false })   // ⚠ 턴이 없었으니 곧바로 «끝남» 으로 되돌린다
        this.persist(r)
        this.emit('sessions', r.botId)
        return
      }
    }
    const w = this.ensureWorker(r, bot)
    if (!resend) this.push(r, { id: itemId('u'), t: Date.now(), kind: 'user', text, ...(from ? { from } : {}) })
    // J-1 · 워커에게만 기기 블록을 앞세운다 — 채팅에는 사람의 글 그대로
    // 🔴 남아 있던 미뤄진 질문은 이 글로 닫는다 — 안 닫으면 같은 질문 카드가 둘 선다(ClaudeWorker.sendClosingAsks)
    const pre = slash ? undefined : [r.movedFrom ? movedPrelude(r.movedFrom, { name: this.placeName(r.botId, r.loose), abs: r.cwd }) : '', r.prelude].filter(Boolean).join('\n\n'); if (!slash) { r.prelude = undefined; r.movedFrom = undefined }
    const wtext = slash ? text.trim() : withClient(pre ? `${pre}\n\n---\n\n${text}` : text, client)
    const closed = w instanceof ClaudeWorker ? w.sendClosingAsks(wtext) : (w.send(wtext), [])
    for (const id of closed) this.closeTool(r, id, '글로 답했어요', true)
    if (closed.length) this.emit('sessions', r.botId)
    if (r.state !== 'running') r.turnStartedAt = Date.now()
    this.setActivity(r, '시작하는 중', true)
    this.setState(r, { kind: 'user_sent' })
    this.persist(r)
  }
  /**
   * 🔴 **AX · 우리가 직접 결과를 넣은 도구 줄은 우리가 닫는다** (2026-09-25 Dave: *«왜 이미 끝난 이전 도구가 계속
   *    돌고 있어?»* · 스크린샷_234 — 답까지 달린 `AskUserQuestion` 줄이 한참 뒤까지 돌고 있었다).
   * 도구 줄은 claude 가 stdout 으로 내보내는 `tool_result` 를 받아야 닫힌다. 그런데 **미뤄진 질문**(`tool_deferred`)은
   * 답을 **우리가 claude 의 stdin 으로** 넣고, claude 는 그 결과를 되돌려 내보내지 않는다 — 그래서 줄이 영영 열려 있었다.
   * ⚠ 이미 결과가 있는 줄은 건드리지 않는다(나중에 claude 가 진짜 결과를 주면 그쪽이 덮는다).
   */
  private closeTool(r: SessionRec, toolUseId: string, result: string, isError = false): void {
    const id = `t_${toolUseId}`
    for (let i = r.items.length - 1; i >= 0; i--) {
      const it = r.items[i]
      if (it.id !== id) continue
      if (it.kind === 'tool' && it.result === undefined) { it.result = result; it.isError = isError; this.push(r, it, true) }
      return
    }
  }
  respondPermission(r: SessionRec, requestId: string, allow: boolean, always = false): void {
    const w = this.workers.get(r.id); if (!w) return
    const rules = allow && always ? w.pending.get(requestId)?.suggestions ?? [] : []
    const label = rulesLabel(rules)
    if (rules.length) r.grants = mergeGrants(r.grants, rules)   // 아래 setState 가 기록에 쓴다
    if (w.respondPermission(requestId, allow, always)) this.closeTool(r, requestId, '질문을 취소했어요', true)
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text: allow ? (always ? `이 대화에서 항상 허용${label ? ` · ${label}` : ''}` : '허용') : '거부' })
    this.setState(r, { kind: 'input_provided' })
  }
  respondAsk(r: SessionRec, requestId: string, answers: Record<string, string>, annotations?: Record<string, AskAnnotation>): void {
    const w = this.workers.get(r.id); if (!w) return
    if (w.respondAsk(requestId, answers, annotations)) this.closeTool(r, requestId, askResultText(answers, annotations))
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'user', text: askEcho(answers, annotations) })
    this.setState(r, { kind: 'input_provided' })
  }
  /** 멈추기 — `human` 이면 대기 말을 붙잡고(CL-1) 멈춘 자리를 적는다. 쉬는 세션에는 아무 일도 안 한다 */
  interrupt(r: SessionRec, human = false): void {
    if (human && (r.state === 'running' || r.state === 'awaiting_input')) { r.held = true; r.stopped = { at: Date.now() }; r.stopping = true; this.persist(r); this.emit('sessions', r.botId) }
    const w = this.workers.get(r.id)
    // AO · 멈출 워커가 없는데 상태만 살아 있으면 여기서 푼다 — 멈춤을 받을 상대가 없어 «끝났다» 가 영영 안 온다
    if (!w && (r.state === 'running' || r.state === 'awaiting_input')) { r.activity = undefined; r.inflight = undefined; r.stopping = undefined; this.setState(r, { kind: 'process_exited', code: null }); this.emit('sessions', r.botId); return }
    w?.interrupt()
  }
  /**
   * 🔴 **CL-1 B · 고쳐 다시 = 되감기** — 멈춘 말 **직전**으로 대화를 갈라 고친 말을 보낸다(Claude 웹의 «프롬프트 편집»).
   * 멈춘 턴은 화면에서 «이전 시도» 로 접힌다(`rewind` 표시 줄). 그 턴이 고친 파일은 되돌리지 않는다 — 칩으로 남는다.
   * 못 하면 false — Codex · 멈춘 상태가 아님 · 기록에서 멈춘 말을 못 찾음. 그때 화면은 A(이어서 고치기)로 보낸다.
   */
  rewind(r: SessionRec, bot: Bot, text: string, client?: ClientCtx): boolean {
    if ((r.vendor ?? bot.vendor) === 'codex' || !r.stopped || r.state === 'running' || r.state === 'awaiting_input' || !r.cliSessionId) return false
    // CC · 자동화 세션(루틴·봇끼리·소통·채널)은 되감지 않는다 — 화면이 A(이어서 고치기)로 보내 `/send` 의 이어받기(takeOver)를 거친다(리뷰 10/16)
    if (takeoverMode(this.info(r)) !== 'none') return false
    let stopped = -1
    for (let i = r.items.length - 1; i >= 0; i--) if (r.items[i].kind === 'user' && r.items[i].t <= r.stopped.at) { stopped = i; break }
    const su = r.items[stopped] as Extract<ChatItem, { kind: 'user' }> | undefined; if (!su) return false
    const file = transcriptPath(r.cwd, r.cliSessionId); if (!file) return false
    let entries: { type?: string }[] = []
    try { entries = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) } catch { return {} } }) } catch { return false }
    const pt = rewindPoint(entries, su.text); if (!pt) return false
    const w = this.workers.get(r.id); if (w) { w.kill(); this.workers.delete(r.id) }
    if ('fresh' in pt) { r.cliSessionId = null; r.ctxBase = undefined; r.ctxFresh = true } else r.rewindAt = pt.at
    r.ctx = undefined
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'rewind', from: su.id })
    this.send(r, bot, text, client, 'human')
    return true
  }
  /** CL-1 · [이어 보내기] — 붙잡아 둔 대기 말을 다시 내보낸다 */
  resume(r: SessionRec): void {
    if (!r.held) return
    r.held = undefined; r.stopped = undefined; this.persist(r); this.emit('sessions', r.botId)
    this.afterTurn(r)
  }
  acknowledge(r: SessionRec): void { this.setState(r, { kind: 'acknowledged' }) }
  /** CI · 시스템이 대화에 한 줄 남긴다(사람 말도 봇 말도 아니다) — 끊긴 루틴 회차처럼 «왜 여기서 멈췄나» 를 그 세션에서 보이게 */
  systemNote(id: string, text: string): boolean {
    const r = this.recs.get(id); if (!r) return false
    this.push(r, { id: itemId('s'), t: Date.now(), kind: 'system', text }); this.persist(r); this.emit('sessions', r.botId)
    return true
  }
  pendingOf(id: string): PermissionRequest[] { return [...(this.workers.get(id)?.pending.values() ?? [])] }

  /**
   * 재워도 되는 워커인가 — 🔴 일하는 중·확인 대기·권한 질문이 걸린 것·백그라운드 에이전트가 도는 것은 **절대 안 재운다**
   * (죽이면 턴·답·결과가 사라진다). 쉬고 있는 것만.
   */
  private sleepable(id: string, w: Worker): boolean {
    const r = this.recs.get(id); if (!r || !w.alive) return false
    if (w.pending.size) return false
    if (r.state === 'running' || r.state === 'awaiting_input') return false
    if (bgRunCount(r.tasks, r.items) > 0) return false   // BG · 뒤에서 도는 셸 명령도 — 재우면 명령째 죽는다
    return true
  }
  /** 절전 — 유휴 TTL 넘긴 워커를 내린다(기록·id 유지) */
  private reclaim(): void {
    const now = Date.now()
    for (const [id, w] of this.workers) {
      const r = this.recs.get(id); if (!r || !this.sleepable(id, w)) continue
      if (now - r.lastActivity > this.idleTtlMs) { w.kill(); this.workers.delete(id); this.emit('sessions', r.botId) }
    }
  }
  /**
   * LRU 절전 (BE) — 새 워커를 띄우기 전에 자리가 없으면 **가장 오래 안 쓴 쉬는 워커**를 재운다. `only` 는 봇 하나 안에서 고를 때.
   * 재울 게 없으면(전부 일하는 중) null — 부른 쪽이 사람에게 말한다.
   */
  sleepLru(except?: string, only?: string): SessionRec | null {
    let pick: { id: string; r: SessionRec; w: Worker } | null = null
    for (const [id, w] of this.workers) {
      if (id === except || !this.sleepable(id, w)) continue
      const r = this.recs.get(id)!; if (only && r.botId !== only) continue
      if (!pick || r.lastActivity < pick.r.lastActivity) pick = { id, r, w }
    }
    if (!pick) return null
    pick.w.kill(); this.workers.delete(pick.id); this.emit('sessions', pick.r.botId)
    return pick.r
  }
  private makeRoom(except: string): void {
    while (this.liveCount() >= this.maxLive) {
      if (!this.sleepLru(except)) throw new Error(`대화 ${this.maxLive}개가 모두 일하는 중이에요 — 하나가 끝나면 이어서 할게요.`)
    }
  }
  /**
   * **다시 연결** (2026-09-13 Dave: *«현재 연결된 claude code 나 codex 를 재 연결하는 기능이 없어»*).
   *
   * 인증이 바뀌었을 때 **살아 있는 워커는 옛 환경을 그대로 쥐고 있다** — 로그인을 새로 해도,
   * 토큰을 지워도, 이미 뜬 프로세스에는 닿지 않는다(도구 목록·인증은 시작 시점에 고정된다).
   * 그래서 워커만 내린다: 세션 id·대화·레일 카드는 그대로 남고, 다음 메시지에 **같은 id 로**
   * 새 환경으로 다시 뜬다.
   *
   * ⛔ **일하는 중인 워커를 그 자리에서 죽이지 않는다** — 턴이 끊기면 사람이 쓴 지시가 사라진다.
   *    `restartPending` 으로 표시해 두고 **턴이 끝나면** 스스로 내려간다(설정 변경과 같은 길).
   * ⚠ 되돌아오는 수는 «지금 내린 것 · 끝나면 내릴 것» 둘이다 — 화면이 그대로 사람에게 말해 준다.
   */
  recycleAll(vendor?: 'claude' | 'codex'): { now: number; pending: number } {
    let now = 0, pending = 0
    for (const [id, w] of [...this.workers]) {
      const r = this.recs.get(id)
      if (!r || (vendor && r.vendor !== vendor)) continue
      if (r.state === 'running' || r.state === 'awaiting_input' || w.pending.size) { r.restartPending = true; pending++; continue }
      w.kill(); this.workers.delete(id); now++
      this.emit('sessions', r.botId)
    }
    return { now, pending }
  }
  hibernate(id: string): void { const w = this.workers.get(id); if (w) { w.kill(); this.workers.delete(id) } const r = this.recs.get(id); if (r) this.emit('sessions', r.botId) }
  /**
   * 호스트가 내려간다(앱 종료·업데이트 적용). 🔴 CI-2 · 도는 턴은 «끊김» 표식과 함께 지금까지의 줄을 다 쓴 뒤 워커를 내린다 —
   *    다음에 뜰 때 그 표식으로 «끊겼어요» 를 남긴다. 내리는 중에 오는 워커 종료는 상태를 다시 쓰지 않는다(표식을 덮지 않게).
   */
  private closing = false
  stopAll(): void {
    this.closing = true
    for (const r of this.recs.values()) {
      const live = r.state === 'running' || r.state === 'awaiting_input'
      if (live) r.cut = { at: Date.now() }
      if (live || this.soon.has(r.id)) { try { this.persist(r) } catch { /* 디스크가 막혀도 내리는 건 계속 */ } }
    }
    for (const w of this.workers.values()) w.kill()
  }
  liveCount(): number { return [...this.workers.values()].filter((w) => w.alive).length }
  liveCountFor(botId: string): number { return [...this.workers.entries()].filter(([id, w]) => w.alive && this.recs.get(id)?.botId === botId).length }
}

export function statBotDir(abs: string): boolean { try { return statSync(abs).isDirectory() } catch { return false } }
export { mkdirSync }

/** BQ-5 · 채널 세션 워커 인자 — trust 하나에서 모드·MCP·막을 도구가 나온다(core/bridges.channelSpawn) */
function channelWorkerSpec(trust: Trust, daveMay?: string[]): Pick<SpawnSpec, 'permissionMode' | 'explicitMode' | 'strictMcp' | 'disallowed' | 'allowed'> {
  const sp = channelSpawn(trust, daveMay)
  return { permissionMode: sp.permissionMode, explicitMode: true, strictMcp: sp.strictMcp, disallowed: sp.disallowed, allowed: sp.allowed }
}

/** EB · 도는 워커에 모드를 못 넣은 까닭을 사람 말로 */
function modeWhy(res: ControlResult): string {
  if (res.code === 'bypass_not_launched') return '«항상 허용» 은 일하는 중인 세션에 넣을 수 없어요'
  if (res.code === 'invalid_mode') return '이 Claude Code 가 모르는 모드예요'
  return res.error ? res.error.slice(0, 120) : '이유를 모르겠어요'
}

/** BV-2 · 갈아타기 직전에 채널에 보내는 말 — 다음 세션이 아무것도 묻지 않고 이어받게 */
export const ROTATE_PROMPT = '이 채널 세션을 새 세션으로 갈아탄다(오래 써서 맥락이 커졌다). 다음 세션이 아무것도 묻지 않고 이어받도록 인수인계를 20줄 이내로 써라 — 진행 중인 편지와 약속, 답을 기다리는 편지 id, 상대의 최근 요청, 주의할 점. 도구는 쓰지 말고 글로만 답한다.'
