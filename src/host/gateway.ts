import { readForm } from '../core/event'
import type { DoorApps } from './doorApps'
import { readCols } from '../core/columns'
import { citeText, rankCites } from '../core/cite'
import type { StemOp } from '../core/linkMap'
import { homeShort, manifestFor, titleIn } from '../core/homeName'
import { createHash } from 'node:crypto'
import { draftSid } from '../core/draft'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { execFile } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, extname, normalize, relative, resolve, sep } from 'node:path'
import { homedir, hostname } from 'node:os'
import { gzipSync } from 'node:zlib'
import { spawn } from 'node:child_process'
/** zip 을 표준 출력으로 — 숨김 파일(.folderbot 등)은 뺀다 */
function spawnZip(cwd: string, name: string) { return spawn('zip', ['-r', '-q', '-', name, '-x', '*/.*', '.*'], { cwd }) }
import type { Frame, PermissionMode, RoutineDef } from '../core/types'
import { isPermMode } from '../core/permPolicy'
import { DUE_RE, dueText, ymd } from '../core/due'
import { approvalTimeoutMin } from '../core/approvalTimeout'
import { stripRuntime } from '../core/types'
import { diffRoutines } from '../core/routineBoard'
import { WHEN_EXAMPLES, confirmLine, cronOk, describeCron, parseWhen, sameOnce } from '../core/when'
import type { Host } from './host'
import { SteerRefused } from './session'
import { bindAddresses, tailnetInfo, tailnetInfoCached } from './tailnet'
import { StaticCache, pickEncoding } from './staticCache'
import { chatVer } from '../core/chatVer'
import { etagHit, ifRangeOk, parseRange, rawEtag } from './rawServe'
import { withDocLinkScript } from '../core/docLink'
import { pipeline } from 'node:stream'
import { mark, routeLabel, slowSince } from './slow'
import { saveConfig } from './paths'
import { SecretPath, keepPrev, secretAt } from './outside'
import { thumbOf } from './thumb'
import { relUnder } from '../core/paths'
import { handleMcp } from './mcp'
import { NotOwner } from './context'
import { contextConfigBody } from '../core/contextConfig'
import { bearer, mcpGate } from './mcpAuth'
import { readTokenEnv } from './wake'
import { ASK_MAX_OPEN } from './ask'
import { readOps } from '../core/todoCli'
import { DayError } from './day'
import type { DayPut } from './habits'
import { INBOX_ID } from '../core/day'
import { ro } from '../core/askMark'
import { GUESS_DID, type GuessDid } from '../core/placeGuess'
import { keyOfHabit } from '../core/habit'
import { findText } from './find'
import { askTimeoutSec } from '../core/askCli'
import { isoLocal } from '../core/fbmf'
import { handoffLine, presetOf } from '../core/bridgeView'
import { providers, forgetProviders } from './providers'
import { agentModels, codexAuth, diagnose, forgetModels } from './auth'
import { ORCH_ID, canon } from './registry'
import { normalizeRootInput } from '../core/rootPath'
import { searchConversations } from '../core/convSearch'
import { sessLocked } from '../core/cleanup'
import type { ClientCtx } from '../core/clientCtx'
/** J-1 · 요청의 기기 컨텍스트 — 누가 보냈나(origin·device)는 호스트가 정하고, 화면 종류·손가락·열 수 있나·모드는 화면이 말한 대로 */
function clientOf(who: { device: string; main: boolean }, c: unknown): ClientCtx {
  const o = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>
  const tier = o.tier === 'phone' || o.tier === 'desktop' || o.tier === 'browser' ? o.tier : 'browser'
  return { origin: who.main ? 'host' : 'remote', device: who.main ? 'host' : who.device, tier, touch: o.touch === true, canOpenOnDevice: who.main ? true : o.canOpenOnDevice === true, openMode: o.openMode === 'sync' || o.openMode === 'download' ? o.openMode : '' }
}

/**
 * 안 겹치는 이름 — `이름`, 없으면 `이름 2`, `이름 3` …
 * 🔴 **덮어쓰지 않는다.** 새로 만들기·복제는 한 번 누르면 끝인 동작이라, 덮어쓰면 되돌릴 방법이 없다.
 */
/**
 * 🔴 **만드는 곳은 «이 봇의 폴더 안» 이다.** `guard(roots(bot), …)` 만으로는 모자라다 —
 *    roots 에는 볼트 루트·참조 폴더도 들어 있어서 `../..` 가 **통과한다**(스모크가 잡았다).
 *    읽기는 넓게 허용해도 되지만 **새로 만드는 것은 자기 폴더 안**이어야 한다.
 */
/**
 * 🔴 **호스트 자신의 토큰이 쓰는 이름.** 기기 목록에 **안 보인다** (2026-09-13 Dave:
 * *«This mac 은 구지 왜 있는거지? 필요 없다면 없애줘»*).
 *
 * 이 줄은 «페어링한 기기» 가 아니라 **호스트 맥의 제 창이 쓰는 열쇠**다. 목록에 두면 «끊기» 가
 * 달리는데, 그걸 누르면 **지금 보고 있는 창이 제 권한을 끊는다**(그러고도 되살릴 길이 없다).
 * ⛔ 기록 자체는 지우지 않는다 — 지우면 로컬 토큰이 매번 새로 나 앱이 다시 로그인을 묻는다.
 */
const LOCAL_DEVICE = 'this-mac'

function inBot(botAbs: string, rel: string): string {
  const abs = resolve(botAbs, rel)
  if (abs !== botAbs && !abs.startsWith(botAbs + sep)) throw new Error('이 폴더 밖에는 만들 수 없어요')
  return abs
}

function freeName(botAbs: string, dir: string, name: string): string {
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  for (let i = 1; i < 200; i++) {
    const cand = i === 1 ? name : `${stem} ${i}${ext}`
    const rel = dir ? `${dir}/${cand}` : cand
    if (!existsSync(join(botAbs, rel))) return rel
  }
  return dir ? `${dir}/${Date.now()}-${name}` : `${Date.now()}-${name}`
}
import { favicon } from './favicon'
import { preview } from './preview'
import { hookState, setBudget, setHook, usageReport, warmUsage } from './usage'
import { planNow } from './planUsage'
import { saveDoc, fileVer, verOf } from './docSave'
import { allDirs, guard, headHash, kindOf, mime, readText, recent, resolveNF, resolveNFDeep, stream, tree, writeText, exists, listDir, renameEntry } from './files'
import { noteImageAdd, noteImageDel, noteRead, noteWrite, readTodo, todoDelete, todoDue, todoEdit, todoFold, todoFoldPeek, todoMeta, todoMove, todoToggle } from './todoStore'
import { llmTodoPrompt } from './todoPromptLLM'
import { fallbackTodoPrompt } from '../core/todoPrompt'
import { ASSET_DIR } from '../core/todoNote'
import { globParents, roleOf } from '../core/rules'
import { createCommand, listAgentDefs, listCommandFiles, slashCommands } from './slash'
import { validTaskId } from '../core/bgTasks'
import { readSubTranscript, subTranscriptFile } from './subTranscript'
import { globalHarness, harnessDetail, harnessRow } from './harness'
import { cleanAnnotations } from '../core/askPreview'

interface Client { res: ServerResponse; device: string }
interface Who { ok: boolean; device: string; id: string; main: boolean }
const PAIR_TTL = 2 * 60 * 1000

export class Gateway {
  private servers: Server[] = []
  private clients = new Set<Client>()
  /** BH · 화면 발자국(`/api/client-log`) 분당 상한 */
  private clogs: number[] = []
  pairing: { code: string; expiresAt: number } | null = null
  addrs: string[] = []
  /** TK-3 · 설정 › 연결의 «다른 앱에서 할 일 넣기» — 창구를 연 뒤 `startHost` 가 넣는다 */
  doorApps: DoorApps | null = null
  /** BJ · 화면 판 — 호스트가 내보내는 `index.html` 의 지문. 화면은 이것이 바뀌면 스스로 다시 읽는다(옛 코드가 계속 돌지 않게) */
  private build: string | null = null
  clientBuild(): string { if (this.build === null) { try { this.build = createHash('sha256').update(readFileSync(join(this.webRoot, 'index.html'))).digest('hex').slice(0, 12) } catch { this.build = '' } } return this.build }
  constructor(private host: Host, private webRoot: string) {
    host.broadcast = (f) => this.broadcastFrame(f)
  }

  start(): void {
    this.addrs = bindAddresses()
    for (const addr of this.addrs) {
      const s = createServer((req, res) => void this.route(req, res).catch((e) => { try { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: (e as Error).message })) } catch { /* */ } }))
      s.on('error', (e) => this.host.log(`listen ${addr}:${this.host.cfg.port} 실패: ${e.message}`))
      s.listen(this.host.cfg.port, addr, () => this.host.log(`listening http://${addr}:${this.host.cfg.port}`))
      this.servers.push(s)
    }
    setInterval(() => this.rebind(), 30_000).unref()
    setInterval(() => { for (const c of this.clients) c.res.write(': hb\n\n') }, 8000).unref()
    this.watchLoop()
    warmUsage()   // BO · 첫 훑기를 뒤에서 미리 — 끊어 읽으니 켜지는 동안에도 요청을 받는다(켜기만 하는 `init` 같은 명령은 안 탄다)
  }
  /**
   * 🔴 **BO · 호스트가 스스로 «멈춘 시간» 을 잰다** (2026-10-08). 250ms 마다 시계를 보고 늦은 만큼이 그동안 멈춘 시간이다.
   *    원격 화면이 «기다린다» 고 느낀 뿌리는 네트워크가 아니라 호스트 멈춤이었다(사용량 훑기 2.5초) — 다음에 느려지면
   *    `/api/health` 의 `stallMs`(최근 1분 최대)로 숫자가 바로 보이고, 1초를 넘으면 로그에 한 줄 남는다.
   */
  stall = { maxMs: 0, at: 0 }
  private watchLoop(): void {
    const TICK = 250; let last = performance.now()
    setInterval(() => {
      const now = performance.now(); const late = Math.max(0, now - last - TICK); last = now
      if (Date.now() - this.stall.at > 60_000) this.stall = { maxMs: 0, at: Date.now() }
      if (late > this.stall.maxMs) this.stall = { maxMs: Math.round(late), at: this.stall.at }
      // CI-3 · 무엇이 쥐고 있었나를 함께 — `mark` 의 기록은 check 단계(setImmediate)에서 들어오므로 그 뒤에 읽는다
      if (late > 1000) setImmediate(() => { const who = slowSince(late + 2 * TICK); this.host.log(`호스트가 ${Math.round(late)}ms 멈췄어요 · ${who ? `그사이 길었던 일: ${who}` : '호스트 일 기록 없음(앱 화면·GC 쪽)'}`) })
    }, TICK).unref()
  }
  private rebind(): void {
    const want = bindAddresses()
    for (const addr of want) if (!this.addrs.includes(addr)) {
      const s = createServer((req, res) => void this.route(req, res).catch(() => res.end()))
      s.on('error', () => {}); s.listen(this.host.cfg.port, addr, () => this.host.log(`listening http://${addr}:${this.host.cfg.port}`))
      this.servers.push(s); this.addrs.push(addr)
    }
  }
  /** 같은 맥의 창(호스트 앱)용 토큰 — 페어링 없이 바로 */
  localToken(): string {
    let d = this.host.cfg.devices.find((x) => x.name === LOCAL_DEVICE)
    if (!d) { d = { id: randomBytes(6).toString('hex'), name: LOCAL_DEVICE, token: randomBytes(32).toString('base64url'), createdAt: Date.now(), lastSeen: Date.now() }; this.host.cfg.devices.push(d); saveConfig(this.host.cfg) }
    return d.token
  }
  openPairing(): { code: string; expiresAt: number } {
    this.pairing = { code: String(Math.floor(100000 + Math.random() * 900000)), expiresAt: Date.now() + PAIR_TTL }
    return this.pairing
  }
  private broadcastFrame(f: Frame): void {
    const data = `data: ${JSON.stringify(f)}\n\n`
    for (const c of this.clients) { try { c.res.write(data) } catch { this.clients.delete(c) } }
  }

  /** 누가 보고 있나 — 호스트 맥 자체의 창(this-mac 토큰 · 인증 없는 로컬)은 «메인», 나머지는 «원격 · 기기이름» */
  private auth(req: IncomingMessage): Who {
    // ⚠ 검사 시임 — 인증을 끈 QA 에서 `x-fb-as: <기기이름>` 헤더를 붙이면 그 이름의 «원격 기기» 로 본다(원격 화면 계약을 스모크로 재려고)
    if (process.env.FOLDERBOT_NO_AUTH) { const as = req.headers['x-fb-as']; return as ? { ok: true, device: String(as), id: 'as', main: false } : { ok: true, device: 'local', id: 'local', main: true } }
    const h = req.headers.authorization ?? ''
    const url = new URL(req.url ?? '/', 'http://x')
    const viaHeader = h.startsWith('Bearer ')
    const tok = viaHeader ? h.slice(7) : (url.searchParams.get('token') ?? '')
    if (!tok) return { ok: false, device: '', id: '', main: false }
    // 🔴 주소에 실은 토큰(`?token=`)은 **파일 받기에만** 통한다(`queryTokenOk` 머리말). 그 밖의 요청은 머리말(`Authorization`)로만 받는다
    if (!viaHeader && !queryTokenOk(req.method, url.pathname)) return { ok: false, device: '', id: '', main: false }
    for (const d of this.host.cfg.devices) {
      const a = Buffer.from(d.token), b = Buffer.from(tok)
      if (a.length === b.length && timingSafeEqual(a, b)) { d.lastSeen = Date.now(); return { ok: true, device: d.name, id: d.id, main: d.name === LOCAL_DEVICE } }
    }
    return { ok: false, device: '', id: '', main: false }
  }
  /**
   * CF-④ · `tailscale serve`(폰 HTTPS — iOS 웹 푸시의 전제)는 tailnet 요청을 127.0.0.1 로 넘긴다. 그 요청은 **loopback 이 아니다** —
   *   프록시가 붙이는 머리(`x-forwarded-for`·`tailscale-user-login`)가 있으면 바깥에서 온 것으로 본다. 안 그러면 serve 를 켜는 순간
   *   `/mcp`·`/api/pairing` 의 «미니에서만» 울타리가 tailnet 에 열린다.
   */
  private isLoopback(req: IncomingMessage): boolean { return isLoopbackReq(req.socket.remoteAddress, req.headers) }

  private async route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    mark(routeLabel(req.method, req.url))
    const url = new URL(req.url ?? '/', 'http://x')
    const p = url.pathname
    // 큰 JSON 은 gzip — 폴더 찾기 색인이 600KB → 60KB (2026-10-12 · 원격에서 첫 검색이 비던 원인 하나). 받는 쪽이 gzip 을 말할 때만
    const json = (code: number, body: unknown) => {
      const text = JSON.stringify(body); const head: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
      if (text.length > 32 * 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) { res.writeHead(code, { ...head, 'content-encoding': 'gzip', vary: 'accept-encoding' }); res.end(gzipSync(text)); return }
      res.writeHead(code, head); res.end(text)
    }
    const body = async (): Promise<Record<string, unknown>> => { const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer); const s = Buffer.concat(chunks).toString('utf8'); return s ? JSON.parse(s) : {} }

    if (p.startsWith('/mcp/')) {
      if (!this.isLoopback(req)) return json(403, { error: 'loopback only' })
      // BT · 브라우저(Origin)·JSON 아닌 본문·세션 토큰 없는 요청은 거절 — host/mcpAuth.ts 머리말
      const gate = mcpGate(req.headers); if (gate) return json(gate.code, { error: gate.error })
      const mBot = decodeURIComponent(p.slice(5)), mSid = url.searchParams.get('sid') ?? ''
      if (!this.host.mcpAuth.check(mBot, mSid, bearer(req.headers))) return json(401, { error: 'mcp token required' })
      const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer)
      return handleMcp(this.host, mBot, req, res, Buffer.concat(chunks).toString('utf8'), mSid)
    }
    // BQ-11 · 연결 상대의 들어오는 웹훅 — 기기 토큰이 아니라 그 상대만의 토큰. 이 맥·같은 tailnet 에서만(공개 주소로 열지 않는다)
    const mIn = /^\/api\/bridges\/([a-z0-9-]+)\/messages$/.exec(p)
    if (mIn && req.method === 'POST') return this.bridgeInbound(mIn[1], req, json, body)
    // DA · `folderbot ask` — 같은 토큰·같은 망·같은 상한. 답이 날 때까지 연결을 붙잡는다
    const mAsk = /^\/api\/bridges\/([a-z0-9-]+)\/ask$/.exec(p)
    if (mAsk && req.method === 'POST') return this.bridgeAsk(mAsk[1], req, res, json, body)
    // BT · `folderbot todo` — 같은 울타리에 `may_todo` 를 더한다. 한 번에 여러 일(ops)을 받는다
    const mTodo = /^\/api\/bridges\/([a-z0-9-]+)\/todo$/.exec(p)
    if (mTodo && req.method === 'POST') return this.bridgeTodo(mTodo[1], req, json, body)
    // ③ 승인을 기다리는 연결 채널 세션 수와 가장 오래 선 시간 — 이름은 안 낸다(인증 없는 창구다). 감시기가 이것을 본다
    if (p === '/api/health') return json(200, { ok: true, name: 'folderbot', version: this.host.version, macSwitcher: process.env.FOLDERBOT_QA_OLD_HEALTH !== '1' /* 여러 맥 — 맥 앱이 «옛 판» 을 가른다. 끄는 변수는 QA 전용 */, hostId: this.hostId() /* 같은 맥을 다른 주소로 두 번 붙이지 않게 — VAPID 공개 키 지문(비밀 아님) */, stallMs: this.stall.maxMs, channelWaits: this.host.sessions.channelWaits(), pushSubs: this.host.notifier.subsView().length, lastPush: this.host.notifier.lastPush })
    if (p === '/api/pair' && req.method === 'POST') {
      const b = await body()
      const code = String(b.code ?? ''); const device = String(b.device ?? 'device').slice(0, 40)
      if (!this.pairing || Date.now() > this.pairing.expiresAt || code !== this.pairing.code) { await new Promise((r) => setTimeout(r, 800)); return json(401, { error: '코드가 맞지 않거나 만료됐어요' }) }
      this.pairing = null
      const token = randomBytes(32).toString('base64url')
      this.host.cfg.devices.push({ id: randomBytes(6).toString('hex'), name: device, token, createdAt: Date.now(), lastSeen: Date.now() })
      saveConfig(this.host.cfg)
      this.host.log(`기기 연결됨: ${device}`)
      return json(200, { token, device })
    }
    if (p.startsWith('/api/')) {
      const a = this.auth(req)
      if (!a.ok) return json(401, { error: 'unauthorized' })
      return this.api(p, url, req, res, json, body, a.device, a)
    }
    return this.static(p, res, req)
  }

  /** BQ-11 · 상대별 토큰 확인 → 편지 파일 → 평소처럼 배달. 상한: 상대마다 시간당 60통 */
  private inboundLog = new Map<string, number[]>()
  /** BQ-11 · DA · 들어오는 길의 울타리 셋 — 이 맥·tailnet · 그 상대만의 토큰 · 시간당 60통(웹훅·ask 가 한 통을 같이 쓴다). 통과 못 하면 답을 쓰고 false */
  private async peerGate(peerId: string, req: IncomingMessage, json: (c: number, b: unknown) => void): Promise<boolean> {
    const a = req.socket.remoteAddress ?? ''
    const local = this.isLoopback(req) || /^(::ffff:)?100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a)
    if (!local) { json(403, { error: 'tailnet only' }); return false }
    const peer = this.host.bridges.peer(peerId)
    if (!peer?.enabled || !peer.inbound) { json(404, { error: 'no such inbound bridge' }); return false }
    let token = ''
    try { token = readTokenEnv(peer.inbound.env) } catch (e) { this.host.log(`⚠ 연결 «${peer.name}» 들어오는 웹훅 토큰을 못 읽었어요 · ${(e as Error).message}`); json(503, { error: 'inbound token not configured' }); return false }
    const got = Buffer.from(bearer(req.headers)), want = Buffer.from(token)
    if (!(got.length === want.length && timingSafeEqual(got, want))) { await new Promise((r) => setTimeout(r, 500)); json(401, { error: 'unauthorized' }); return false }
    const now = Date.now(); const log = (this.inboundLog.get(peerId) ?? []).filter((t) => now - t < 3600_000)
    if (log.length >= 60) { json(429, { error: 'too many letters — 60 per hour' }); return false }
    log.push(now); this.inboundLog.set(peerId, log)
    return true
  }
  /** BT · 할일이가 할 일을 바로 읽고 고친다 — `.claude/bridges.yml` 에 `may_todo: true` 인 상대만. 구글 일정·초대 메일 길은 없다 */
  private async bridgeTodo(peerId: string, req: IncomingMessage, json: (c: number, b: unknown) => void, body: () => Promise<Record<string, unknown>>): Promise<void> {
    if (!(await this.peerGate(peerId, req, json))) return
    const peer = this.host.bridges.peer(peerId)
    if (!peer?.mayTodo) return json(403, { error: `«${peer?.name ?? peerId}» 은 할 일을 바로 고칠 수 없어요(.claude/bridges.yml 의 may_todo)` })
    let ops: ReturnType<typeof readOps>
    try { ops = readOps((await body()).ops) } catch (e) { return json(400, { error: (e as Error).message }) }
    const results = this.host.tasks.run(ops), wrote = ops.filter((o, i) => o.op !== 'list' && results[i].ok).length
    if (wrote) this.host.log(`할 일 · «${peer.name}» 이 ${wrote}개를 고쳤어요`)
    return json(200, { results })
  }
  private async bridgeInbound(peerId: string, req: IncomingMessage, json: (c: number, b: unknown) => void, body: () => Promise<Record<string, unknown>>): Promise<void> {
    if (!(await this.peerGate(peerId, req, json))) return
    let b: Record<string, unknown>
    try { b = await body() } catch { return json(400, { error: 'json body required' }) }
    try {
      const out = this.host.bridges.receive(peerId, { kind: typeof b.kind === 'string' ? b.kind : undefined, text: String(b.text ?? ''), title: typeof b.title === 'string' ? b.title : undefined, re: typeof b.re === 'string' ? b.re : undefined, urgent: b.urgent === true, needsHuman: b.needs_human === true })
      return json(201, out)
    } catch (e) { return json(400, { error: (e as Error).message }) }
  }

  /**
   * 🔴 DA · `folderbot ask` 창구 — 편지를 쓰고 그 봇의 채널에 바로 넣은 뒤, 답 편지가 생길 때까지(또는 timeout) 연결을 붙잡는다.
   * 받아들였으면 200 · NDJSON 두 줄이다 — **첫 줄은 편지 id(받자마자 · `state: queued`)**, 마지막 줄이 결과다(10/24 12:40 설계 2판 §7 ①).
   * 할일이 셸이 먼저 끊겨도 id 는 이미 받았다. 결과 `state`: sent(--no-wait) · answered · needs_human · error · pending(시간 초과 · 아직 못 넣음).
   * 받기 전 거절은 평범한 JSON 이다 — 403 may_ask 밖 · 없는 봇 · 409 다른 맥이 주인 · 429 상한(시간당 60통 · 동시 3개).
   */
  private async bridgeAsk(peerId: string, req: IncomingMessage, res: ServerResponse, json: (c: number, b: unknown) => void, body: () => Promise<Record<string, unknown>>): Promise<void> {
    if (!(await this.peerGate(peerId, req, json))) return
    let b: Record<string, unknown>
    try { b = await body() } catch { return json(400, { error: 'json body required' }) }
    const wait = b.wait !== false
    if (wait && this.host.askDesk.openFor(peerId) >= ASK_MAX_OPEN) return json(429, { error: `이미 ${ASK_MAX_OPEN}개를 기다리는 중이에요 — 하나 끝나면 다시 물어 주세요` })
    let out: ReturnType<Host['askIn']>
    try {
      out = this.host.askIn(peerId, { text: String(b.text ?? ''), title: typeof b.title === 'string' ? b.title : undefined, to: typeof b.to === 'string' ? b.to : undefined, re: typeof b.re === 'string' ? b.re : undefined, kind: typeof b.kind === 'string' ? b.kind : undefined, urgent: b.urgent === true }, wait)
    } catch (e) { const code = (e as { code?: string }).code; return json(code === 'refused' ? 403 : code === 'not-owner' ? 409 : 400, { error: (e as Error).message }) }
    const head = { id: out.id, rel: out.rel, bot: out.bot.name }
    res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' })
    const line = (o: unknown) => { if (!res.writableEnded && !res.destroyed) res.write(JSON.stringify(o) + '\n') }
    const end = (o: unknown) => { line(o); if (!res.writableEnded) res.end() }
    line({ ...head, state: 'queued' })
    if (!wait) return end({ ...head, state: 'sent' })
    if (!out.sid) return end({ ...head, state: 'pending', why: '아직 세션에 못 넣었어요 — 편지는 우편함에 있고 다음 폴링이 넣어요' })
    const ms = askTimeoutSec(b.timeout) * 1000
    res.on('close', () => { if (!res.writableEnded) this.host.askDesk.cancel(out.id) })   // ⚠ req 의 close 는 본문을 다 읽으면 난다 — 끊김은 res 로 본다
    const a = await this.host.askDesk.wait(out.id, ms)
    if (res.writableEnded || res.destroyed) return
    if (!a) return end({ ...head, state: 'pending' })
    end({ ...head, reply: a.reply, replyRel: a.rel, answer: a.answer, state: a.error ? 'error' : a.needsHuman ? 'needs_human' : 'answered', ...(a.error ? { error: a.error } : {}) })
  }

  private async api(p: string, url: URL, req: IncomingMessage, res: ServerResponse, json: (c: number, b: unknown) => void, body: () => Promise<Record<string, unknown>>, device: string, who: Who): Promise<void> {
    const h = this.host; const reg = h.registry
    const m = req.method ?? 'GET'
    const seg = p.split('/').filter(Boolean) // ['api', ...]
    const botOf = (id: string) => { const b = reg.bot(id); if (!b) throw new Error('그런 봇이 없어요'); return b }
    const roots = (b: ReturnType<typeof botOf>) => [reg.root, ...(b.repo ? [b.repo] : []), ...(b.refs ?? [])]
    /**
     * RO · **문서 길** (2026-12-12 Dave «루트 밖의 문서도 문서로 보여져야 해»). 루트(볼트·참조 폴더) 안은 종전 그대로(`guard`).
     * 밖이면 **그 맥의 어디든** 열되 비밀 자리는 `SecretPath` 로 막는다(`host/outside.ts` · 심링크는 실제 자리로 본다).
     * ⚠ 읽기·열기·복사의 길만 이것을 쓴다. 만들기·옮기기·지우기·이름 바꾸기는 종전 `guard`/`inBot` 그대로다.
     */
    const docPath = (b: ReturnType<typeof botOf>, p: string): string => {
      const t = p.startsWith('~/') ? join(homedir(), p.slice(2)) : p
      try { return guard(roots(b), t) } catch { /* 루트 밖 */ }
      const a = resolve(t)
      if (secretAt(a)) throw new SecretPath()
      return a
    }
    /** 볼트 밖인가 — 화면이 «루트 밖» 표시를 단다 */
    const outOfVault = (abs: string) => relUnder(reg.root, abs) === null

    if (p === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' })
      res.write(`data: ${JSON.stringify({ ev: 'hello', version: h.version, serverTime: Date.now(), build: this.clientBuild() } satisfies Frame)}\n\n`)
      const c: Client = { res, device }; this.clients.add(c)
      // 여러 맥 (11/19 검토) — 25초 심박. 맥 앱은 심박이 끊기면 말없이 끊긴 연결로 보고 다시 붙는다(`desktop/macLinks.js`). 주석 줄이라 화면 파서는 무시한다
      const ping = setInterval(() => { try { res.write(': ping\n\n') } catch { /* 닫힌 연결 */ } }, 25_000)
      req.on('close', () => { clearInterval(ping); this.clients.delete(c) })
      return
    }
    // ── TK-3 · 할 일 창구에 이은 앱 — 열쇠 글자는 어느 답에도 싣지 않는다 ──
    if (p === '/api/door') {
      const da = this.doorApps; if (!da) return json(503, { error: '할 일 창구가 아직 준비되지 않았어요' })
      if (m === 'GET') return json(200, da.view())
      if (m === 'POST') { const b = await body(); try { return json(200, b.act === 'connect' ? await da.connect(String(b.app ?? '')) : b.act === 'cut' ? await da.cut(String(b.name ?? '')) : (() => { throw new Error('모르는 일이에요') })()) } catch (e) { return json(400, { error: (e as Error).message }) } }
    }
    // ── 연결(Bridge) 화면 — 레일 «연결» 절 · 편지 스레드 · 새 연결 마법사 (BQ-9 · BQ-10) ──
    // ⚠ `/api/bridges/<상대>/messages`(POST)는 상대의 웹훅 창구라 기기 인증 앞에서 따로 받는다(route) — 여기 길과 이름이 안 겹치게 «letters»
    if (p === '/api/bridges' && m === 'GET') {
      const peers = h.bridges.views().map((v) => { const pd = h.bridges.peer(v.id); const c = pd ? h.channelFor(pd) : null; return { ...v, ...(c ? { deliverBot: c.botId } : {}), ...(c?.sid ? { channelSid: c.sid } : {}) } })
      return json(200, { peers, errors: h.bridges.cfg.errors, taken: { ids: h.bridges.cfg.peers.map((x) => x.id), mailboxes: h.bridges.cfg.peers.map((x) => x.mailbox) }, host: hostname().replace(/\.local$/, ''), port: h.cfg.port })
    }
    if (p === '/api/bridges' && m === 'POST') {
      const b = await body()
      const deliverBot = String(b.deliverBot ?? 'orch')
      const bot = reg.bot(deliverBot); if (!bot) return json(400, { error: '편지를 받을 봇이 없어요' })
      try {
        const nb = { preset: presetOf(String(b.preset ?? '')).id, id: String(b.id ?? '').trim(), name: String(b.name ?? '').trim(), icon: String(b.icon ?? '✉️').trim() || '✉️', mailbox: String(b.mailbox ?? '').trim(), deliverBot: bot.id, trust: String(b.trust ?? 'propose') as never,
          host: hostname().replace(/\.local$/, ''), since: isoLocal(new Date()), ...(b.expectEvery ? { expectEvery: String(b.expectEvery) } : {}), ...(b.inbound === true ? { inbound: true } : {}), ...(b.wake === true ? { wake: true } : {}) }
        const out = h.bridges.create(nb, { deliverName: bot.displayName || bot.name, port: h.cfg.port })
        h.log(`연결 만들기 · ${device} · ${nb.id} → ${out.mailbox}`)
        return json(200, { ok: true, ...out, line: handoffLine(out.mailbox) })
      } catch (e) { return json(400, { error: (e as Error).message }) }
    }
    const mBr = /^\/api\/bridges\/([a-z0-9-]+)\/(letters|seen)$/.exec(p)
    if (mBr) {
      const [, pid, what] = mBr
      if (what === 'seen' && m === 'POST') { if (!h.bridges.peer(pid)) return json(404, { error: '그런 연결이 없어요' }); h.bridges.markSeen(pid); return json(200, { ok: true }) }
      if (what === 'letters' && m === 'GET') {
        const t = h.bridges.thread(pid, Math.min(500, Number(url.searchParams.get('limit')) || 150)); if (!t) return json(404, { error: '그런 연결이 없어요' })
        const pd = h.bridges.peer(pid)!; const c = h.channelFor(pd)
        return json(200, { ...t, peer: { ...t.peer, ...(c ? { deliverBot: c.botId } : {}), ...(c?.sid ? { channelSid: c.sid } : {}) } })
      }
      if (what === 'letters' && m === 'POST') {
        const b = await body()
        try { const out = h.bridges.sendHuman(pid, { kind: String(b.kind ?? 'report'), text: String(b.text ?? ''), title: typeof b.title === 'string' ? b.title : undefined, re: typeof b.re === 'string' && b.re ? b.re : undefined, urgent: b.urgent === true, needsHuman: b.needsHuman === true }); h.log(`연결 «${pid}» 사람 편지 · ${device} · ${out.id}`); return json(200, { ok: true, ...out }) }
        catch (e) { return json(400, { error: (e as Error).message }) }
      }
    }
    // BX · 셸의 업데이트 상태 · «새벽 4시에 적용» 걸기/풀기 — 원격 화면도 이 맥의 적용 시각을 정할 수 있게. 셸이 없으면(터미널 호스트) 404
    // ⚠ 셸이 없어도 200 — 원격 화면이 이 길을 늘 묻는데, 404 는 브라우저 콘솔에 오류로 찍힌다
    if (p === '/api/update' && m === 'GET') return json(200, h.update ? h.update.state() : { shell: false })
    if (p === '/api/update/dawn' && m === 'POST') { if (!h.update) return json(404, { error: 'no desktop shell' }); const b = await body(); h.log(`새벽 적용 ${b.on ? '예약' : '취소'} · ${device}`); return json(200, h.update.dawn(b.on === true)) }
    if (p === '/api/agents' && m === 'GET') return json(200, providers())
    // 쓸 수 있는 모델 — **기계에서 주워 온다**(빌트인 목록은 화면이 빈 자리를 메울 때만 쓴다)
    if (p === '/api/agents/models' && m === 'GET') return json(200, agentModels())
    /**
     * 🔴 **AL · 새로고침** (2026-09-24 Dave: *«폴더봇을 종료했다가 다시 시작하면 종류별 최신 모델이 자동으로
     *    선택되도록 바뀌거나, 혹은 리프레시가 가능하도록 했으면 좋겠는데 지금은 전혀 그렇게 되지가 않아»*).
     * ⚠ **재시작으로는 안 고쳐지는 게 맞았다** — 고르는 코드가 판을 안 보고 «먼저 있는 경로» 를 집었기 때문이다
     *    (`providers.resolve`). 이제 판을 보고 고르므로, 여기서 캐시만 버리면 **CLI 를 새로 깔자마자** 반영된다.
     */
    if (p === '/api/agents/refresh' && m === 'POST') {
      forgetProviders(); forgetModels()
      const ps = providers()
      // ⚠ `refreshAuth(true)` 는 «턴이 인증 오류로 죽었다» 는 신호다 — 그걸 주면 멀쩡한 로그인을
      //    «못 읽음» 으로 낮춰 버린다(실측: 이 줄 때문에 위임 세션이 안 돌고 idle 로 남았다). 새로고침은 그냥 다시 읽는 것이다.
      void h.refreshAuth()
      return json(200, { ok: true, providers: ps, models: agentModels() })
    }
    /**
     * AJ · **CLI 업데이트를 화면에서 바로** (2026-09-24 Dave). 앱은 **호스트의 CLI** 로 도는데 그게 낡으면
     * 새 모델이 400 으로 죽는다 — 그때 사람이 어느 기계에 들어가 무엇을 쳐야 하는지 스스로 알아내야 했다.
     * ⚠ **claude 만** 연다. Codex 는 올리는 길이 설치 방식마다 달라(npm·brew·직접) 여기서 함부로 못 부른다.
     * ⚠ 오래 걸리므로(내려받기) 넉넉히 기다리고, 끝나면 **새 판을 다시 읽어** 돌려준다 — 「했다」가 아니라 「이렇게 됐다」를 말한다.
     */
    if (p === '/api/agents/claude/update' && m === 'POST') {
      const cl = providers().find((x) => x.id === 'claude')
      if (!cl?.bin) return json(400, { error: '메인에 claude CLI 가 없어요' })
      const before = cl.version ?? null
      // 🔴 **QA 는 실 CLI 를 건드리지 않는다** (리포 규칙). 검사에서는 길이 열려 있는지만 보고 실제로는 안 올린다
      if (process.env.FOLDERBOT_QA) return json(200, { ok: true, skipped: true, before, after: before, changed: false, out: 'QA — 실제 업데이트는 건너뜀' })
      try {
        const out = await new Promise<string>((res, rej) => {
          execFile(cl.bin!, ['update'], { timeout: 5 * 60_000, maxBuffer: 4 * 1024 * 1024 }, (e, so, se) => (e && !so && !se ? rej(e) : res(String(so || '') + String(se || ''))))
        })
        const after = providers().find((x) => x.id === 'claude')?.version ?? null
        void h.refreshAuth(true)      // 화면이 제공자·판을 다시 읽게 한다(에이전트 상태와 같은 길)
        return json(200, { ok: true, before, after, changed: !!after && after !== before, out: out.slice(-1200) })
      } catch (e) { return json(500, { error: (e as Error).message, before }) }
    }
    // RB-5 · 루틴 관리 페이지 — 모든 봇 루틴의 보드 한 장(오케스트레이터 routines_overview 와 같은 계산)
    if (p === '/api/routines/overview' && m === 'GET') return json(200, h.routineBoard())
    // «실패 N개 다시 돌리기» (2026-11-16) — 화면이 확인 창에서 보여 준 목록만 시작 줄에 세운다. 목록이 없으면 실패한 것 전부
    if (p === '/api/routines/rerun' && m === 'POST') {
      const b = await body()
      const items = Array.isArray(b.items) ? (b.items as { botId?: unknown; name?: unknown }[]).filter((x) => x && typeof x.botId === 'string' && typeof x.name === 'string').map((x) => ({ botId: String(x.botId), name: String(x.name) })) : undefined
      return json(200, { ok: true, ...h.rerunFailed(items) })
    }
    // LM · 연결 지도 — 어느 맥이든 읽는다(모델 추측은 주인 맥이 볼트에 둔 것) · 줄기 고치기는 볼트 edit.json(어느 맥이든)
    if (p.startsWith('/api/links')) {
      try {
        if (p === '/api/links' && m === 'GET') {
          if (url.searchParams.get('fresh') === '1') await h.links.rebuild()
          const map = h.links.get() ?? (await h.links.rebuild())
          return json(200, { map, status: h.links.status() })
        }
        if (p === '/api/links/stem' && m === 'POST') {
          const b = await body()
          // 11/4 줄기 관리 — { action: 'op', op: StemOp } · 옛 rename·move·reset 도 받는다
          const OPS = ['rename', 'line', 'add', 'out', 'auto', 'order', 'merge', 'delete', 'create', 'accept', 'drop', 'reset']
          const map = b.action === 'op' && b.op && typeof b.op === 'object' && OPS.includes(String((b.op as { op?: unknown }).op)) ? await h.links.op(b.op as StemOp)
            : b.action === 'rename' ? await h.links.rename(String(b.key ?? ''), String(b.name ?? ''))
            : b.action === 'move' ? await h.links.move(String(b.folder ?? ''), b.to === null ? null : b.to === 'auto' ? 'auto' : String(b.to ?? ''))
              : b.action === 'reset' ? await h.links.resetEdits() : null
          if (!map) return json(400, { error: 'action 은 op(줄기 관리) · rename · move · reset' })
          return json(200, { map, status: h.links.status() })
        }
        if (p === '/api/links/tell' && m === 'POST') {
          // [알려 주기] — 받는 봇의 «🤝 소통» 세션에 넣는다(사람이 누른 것 · 오케스트레이터 이름으로 보내 소통 세션 하나로 모인다)
          const b = await body(); const bot = reg.bot(String(b.bot ?? '')); const text = String(b.text ?? '').trim()
          if (!bot || bot.orchestrator) return json(404, { error: '그 폴더의 봇이 없어요 — 봇을 켠 뒤에 알려 줄 수 있어요' })
          if (!text) return json(400, { error: '보낼 글이 비었어요' })
          const sid = h.sendToBot(bot, text.slice(0, 4000), undefined, undefined, 'orch')
          return json(200, { ok: true, session: sid })
        }
      } catch (e) { return json(400, { error: (e as Error).message }) }
    }
    // 맥락 상황판 — 판은 어느 맥이든 읽는다(주인 아님 = 볼트 board.json) · 고치기(옮기기·놔둬·안 끝났어)는 주인 맥만(409)
    if (p.startsWith('/api/context/')) {
      const ctxErr = (e: unknown) => e instanceof NotOwner ? json(409, { error: e.message }) : json((e as { code?: string }).code === 'not-found' ? 404 : 400, { error: (e as Error).message })
      try {
        if (p === '/api/context/board' && m === 'GET') {
          const period = url.searchParams.get('period') ?? 'today'
          if (period !== 'today' && period !== 'week' && period !== 'away') return json(400, { error: 'period 는 today · week · away' })
          return json(200, h.context.board(period))
        }
        if (p === '/api/context/goal' && m === 'GET') return json(200, h.context.goal(url.searchParams.get('bot') ?? '', url.searchParams.get('task') || null))
        if (p === '/api/context/move' && m === 'POST') {
          const b = await body()
          const to = typeof b.newTitle === 'string' && b.newTitle.trim() ? { newTitle: b.newTitle } : typeof b.to === 'string' && b.to ? b.to : null
          if (!to) return json(400, { error: 'to(작업 id) 나 newTitle 이 필요해요' })
          return json(200, { ok: true, task: h.context.move(String(b.bot ?? ''), String(b.card ?? ''), to) })
        }
        if (p === '/api/context/snooze' && m === 'POST') { const b = await body(); h.context.snooze(String(b.bot ?? ''), String(b.task ?? '')); return json(200, { ok: true }) }
        if (p === '/api/context/reopen' && m === 'POST') { const b = await body(); h.context.reopen(String(b.bot ?? ''), String(b.task ?? '')); return json(200, { ok: true }) }
        if (p === '/api/context/seen' && m === 'POST') return json(200, h.context.seen())
        if (p === '/api/context/status' && m === 'GET') return json(200, h.context.status())
        // 설정 › 세션 · 사용량 «상황판» — 끄기 · 하루 호출 상한. 기존 설정 길(/idle·/quiet)처럼 칸마다 문 하나(Ruling 3)
        if (p === '/api/context/config' && m === 'GET') return json(200, { off: h.cfg.context?.off === true, dailyCap: h.cfg.context?.dailyCap ?? null, env: process.env.FOLDERBOT_CONTEXT === '0' })
        if (p === '/api/context/config' && m === 'POST') {
          const r = contextConfigBody(await body())
          if ('error' in r) return json(400, { error: r.error })
          h.setContext(r)
          return json(200, { off: h.cfg.context?.off === true, dailyCap: h.cfg.context?.dailyCap ?? null, env: process.env.FOLDERBOT_CONTEXT === '0' })
        }
      } catch (e) { return ctxErr(e) }
    }
    if (p === '/api/usage' && m === 'GET') {
      // 봇별 내역 — 세션의 CLI 세션 id 가 곧 기록 파일 이름이다 (L)
      // 🔴 봇 목록은 **한 번만** 만든다 (2026-12-20 맥미니 실측). `reg.bot()` 은 부를 때마다 `bots()` 를 새로 만들고,
      //    `toBot()` 이 봇마다 `.bot.yml`·`CLAUDE.md`·`todo.md` 를 Dropbox 에서 확인한다. 세션 709개마다 그걸 했더니
      //    `/api/usage` 한 번이 이벤트 루프를 **1.05초** 막았다 — 화면들이 2~3초마다 물어서 호스트가 쉬지 않고 멈췄다.
      const botsById = new Map(reg.bots().map((b) => [b.id, b]))
      const bySid = new Map<string, { botId: string; name: string }>()
      for (const r of h.sessions.all()) if (r.cliSessionId) { const b = botsById.get(r.botId); bySid.set(r.cliSessionId, { botId: r.botId, name: b?.displayName ?? b?.name ?? r.botId }) }
      // BD · 실제 요금제 한도 — CLI 에게 물어 둔 값(오래됐으면 뒤에서 새로 묻는다 · 기다리지 않는다)
      return json(200, { ...(await usageReport(Date.now(), (sid) => bySid.get(sid), planNow(h.sessions.bin))), hook: hookState().installed })
    }
    if (p === '/api/usage/hook' && m === 'POST') { const b = await body(); return json(200, setHook(!!b.on)) }
    if (p === '/api/usage/budget' && m === 'POST') { const b = await body(); return json(200, setBudget({ window: b.window === undefined ? undefined : Number(b.window), day: b.day === undefined ? undefined : Number(b.day), week: b.week === undefined ? undefined : Number(b.week) } as never)) }
    // 파비콘 — 화면 셋(채팅·문서·입력창)이 이 하나를 본다. 호스트가 받아 data URL 로 내준다
    if (p === '/api/favicon' && m === 'GET') {
      const u = url.searchParams.get('url') ?? ''
      const data = await favicon(u)
      return json(200, { data })
    }
    // 링크 미리보기 — 파비콘과 같은 창구 하나. 제목·설명·썸네일까지 호스트가 받아 넘긴다
    if (p === '/api/preview' && m === 'GET') {
      const u = url.searchParams.get('url') ?? ''
      return json(200, { meta: await preview(u) })
    }
    /**
     * FM · 포커스 모드 (2026-12-27 · FT «집중 타이머» 를 넓혔다) — 상태는 호스트 하나가 든다(`host/focusStore.ts`). 바뀌면 `focus` 프레임이 모든 화면에 간다.
     * act: start(botId · line · rel(문서에 적은 일이면 그 문서) · title · len · habit) · pause · resume · stop · skiprest · pick(choice · memo) · more(min) · switch(why) · visit(to · why) · ear(id) · cfg(cfg)
     * 🔴 폰은 시작하지 않는다(당근메일 265호 원칙) — 화면이 말한 tier 로 막는다.
     */
    if (p === '/api/focus' && m === 'GET') return json(200, { ...h.focusView(), memo: h.focus.memo(url.searchParams.get('botId') || INBOX_ID, (url.searchParams.get('title') ?? '').trim())?.memo ?? '' })
    if (p === '/api/focus' && m === 'POST') {
      const b = await body(), act = String(b.act ?? ''), s = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : ''), out = (x: object = {}) => json(200, { ...h.focusView(), ...x })
      try {
        if ((act === 'start' || act === 'more') && b.tier === 'phone') return json(400, { error: '집중은 맥에서 시작해요. 폰에서는 남은 시간을 보고 멈출 수 있어요' })
        if (act === 'start') {
          if (h.focus.get()?.phase === 'focus') return json(409, { error: '이미 집중 중이에요. 지금 것을 마치고 시작해 주세요', focus: h.focus.get() })
          const len = typeof b.len === 'number' && Number.isFinite(b.len) ? Math.min(120, Math.max(5, Math.round(b.len))) : undefined
          h.setEar(s('ear')); if (s('habit') && !s('title')) { h.focusHabit(s('habit'), len); return out() }
          const bot = h.day.place(s('botId') || INBOX_ID); if (!bot) return json(404, { error: '폴더를 찾지 못했어요' })   // DY · 인박스의 일도 집중할 수 있다
          const line = Number(b.line) || 0, title = s('title').replace(/\s+/g, ' ').trim().slice(0, 200)
          if (line) {
            const rel = s('rel') || undefined, it = h.day.items(bot.id, rel).find((t) => t.line === line)
            if (!it || it.done || (title && it.title !== s('title'))) return json(409, { error: '할 일 목록이 그사이 바뀌었어요 — 다시 읽었어요' })
            h.focus.start({ botId: bot.id, line: it.line, title: it.title, ...(rel ? { rel } : {}), ...(len ? { len } : {}) }); return out()
          }
          if (!title) return json(400, { error: '무엇에 집중할지 적어 주세요' })
          h.focus.start({ botId: bot.id, line: 0, title, ...(len ? { len } : {}), ...(s('habit') ? { habit: s('habit') } : {}) }); return out()
        }
        if (act === 'stop') { h.focus.stop(); return out() }
        if (act === 'pause') { h.focus.pause(); return out() }
        if (act === 'resume') { h.focus.resume(); return out() }
        if (act === 'skiprest') { h.focus.skipRest(); return out() }
        if (act === 'more') { if (!h.focus.more(Math.min(60, Math.max(1, Math.round(Number(b.min) || 5))))) return json(409, { error: '지금은 더 할 집중이 없어요' }); return out() }
        if (act === 'switch') { const r = h.focus.switchOff(s('why')); return r ? out({ min: r.min }) : json(409, { error: '집중 중이 아니에요' }) }
        if (act === 'visit') { h.focus.visit(s('to'), s('why')); return out() }
        if (act === 'ear') { h.setEar(s('id')); return out() }
        if (act === 'cfg') return json(200, { focusCfg: h.setFocusCfg(b.cfg) })
        if (act === 'pick') {
          const choice = b.choice === 'done' || b.choice === 'again' || b.choice === 'stop' ? b.choice : null; if (!choice) return json(400, { error: 'choice 는 done · again · stop 중 하나예요' })
          if (choice === 'again' && b.tier === 'phone' && !h.focus.get()) return json(400, { error: '쉬는 시간이 끝났어요. 다시 집중하는 것은 맥에서 시작해요' })
          const r = h.focus.pick(choice, s('memo')); if (!r) return json(409, { error: '지금은 고를 때가 아니에요', focus: h.focus.get() })
          const ticked = choice === 'done' && h.focusDone(r.last)
          return out({ min: r.last.min, ticked, note: choice === 'done' && r.last.line && !ticked ? '할 일을 찾지 못해 완료 표시는 못 했어요' : '' })
        }
      } catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message }); throw e }
      return json(400, { error: 'act 를 모르겠어요' })
    }
    /**
     * HB · 습관 (2026-12-27) — 읽기는 한 번에 다(칸 · 달성률 · 제안), 고치기는 act 하나로. 답에는 늘 고친 뒤의 목록이 온다. 정본은 볼트 `.folderbot/habits.md`(`host/habits.ts`).
     * `undo` 는 그날의 그 전 값들이다 — `put` 으로 그대로 되쓴다.
     */
    if (p === '/api/habits' && m === 'GET') return json(200, h.day.habits.view())
    if (p === '/api/habits' && m === 'POST') {
      const b = await body(), H = h.day.habits, s = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : ''), key = s('key'), one = (x: unknown) => (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
      let undo: DayPut[] = [], note = '', back = '', made = ''
      try {
        switch (String(b.act ?? '')) {
          case 'add': made = keyOfHabit(H.add(typeof b.text === 'string' ? b.text : one(b.to))); break
          case 'edit': made = keyOfHabit(H.edit(key, one(b.to))); break
          case 'remove': back = H.remove(key); break
          case 'restore': H.restore(s('back')); break
          case 'turn': undo = [H.turn(key, s('d'))]; break
          case 'full': undo = [H.full(key)]; break
          case 'plus': H.log(key, Number(b.n)); break
          case 'group': undo = H.group(s('name')); break
          case 'step': H.step(key, s('t'), b.on === true); break
          case 'put': for (const x of (Array.isArray(b.days) ? b.days : []).slice(0, 50).map(one)) H.put(String(x.key ?? ''), String(x.d ?? ''), { ...(typeof x.n === 'number' ? { n: x.n } : {}), ...(typeof x.small === 'boolean' ? { small: x.small } : {}) }); break
          case 'answer': { const how = s('how'); if (how !== 'cut' && how !== 'rest' && how !== 'drop' && how !== 'keep') return json(400, { error: 'how 를 모르겠어요' }); note = H.answer(key, how); break }
          default: return json(400, { error: 'act 를 모르겠어요' })
        }
      } catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message, ...H.view() }); throw e }
      return json(200, { ...H.view(), ...(undo.length ? { undo } : {}), note, ...(back ? { back } : {}), ...(made ? { made } : {}) })
    }
    /**
     * DY · «오늘» (2026-12-21) — 읽기는 한 번에 다(할 일 · 제안 · 습관 · 일정), 고치기는 act 하나로. 답에는 늘 고친 뒤의 «오늘» 이 온다.
     * 할 일의 정본은 폴더마다의 todo.md 그대로다(`host/day.ts`). 줄이 그사이 바뀌었으면 409.
     */
    if (p === '/api/today' && m === 'GET') return json(200, h.day.data())
    if (p === '/api/today/cal' && m === 'GET') {
      try { return json(200, { accounts: await h.day.gcal.accounts() }) } catch (e) { h.log(`캘린더 계정 읽기 실패: ${(e as Error).message}`); return json(200, { accounts: [], error: '캘린더 계정을 못 읽었어요' }) }
    }
    /** GC · 구글에 직접 잇기 — 로그인 주소를 받아 사람이 있는 기기의 브라우저에서 연다. 돌아온 주소는 메인의 문으로 오거나, 다른 기기가 `finish` 로 넘긴다 */
    if (p === '/api/today/cal/login' && m === 'POST') {
      const b = await body()
      try {
        if (b.act === 'finish') { await h.day.gcal.finish(typeof b.back === 'string' ? b.back.slice(0, 4000) : ''); return json(200, { ok: true }) }
        if (b.act === 'cancel') { h.day.gcal.cancelLogin(); return json(200, { ok: true }) }
        return json(200, await h.day.gcal.login())
      } catch (e) { return json(400, { error: (e as Error).message }) }
    }
    /** TS · «할 일» 화면 — 모든 폴더의 할 일과 `from` 부터 `n` 일의 일정. 고치기는 아래 `/api/today` 하나를 같이 쓴다(`view` 를 주면 답에 이 자료도 온다) */
    const spanOf = (from: unknown, n: unknown): [string, number] => { const k = Number(n) || 7; return [typeof from === 'string' && DUE_RE.test(from) ? from : ymd(new Date()), Math.min(42, Math.max(1, Math.trunc(k)))] }
    const slotIn = (x: unknown) => { const o = (x ?? {}) as Record<string, unknown>; return { title: typeof o.title === 'string' ? o.title.slice(0, 1000) : '', day: typeof o.day === 'string' ? o.day : '', at: Number(o.at), min: Number(o.min) } }
    if (p === '/api/tasks' && m === 'GET') return json(200, h.day.tasks(...spanOf(url.searchParams.get('from'), url.searchParams.get('n'))))
    /** EV · 구글 일정 상세 읽기 · 초대할 사람 찾기. 고치기는 아래 `/api/today` 의 `ev-*`. 초대 메일(`mail`)은 화면에서 온 이 길에만 있다 — 봇 도구에는 없다 */
    if ((p === '/api/today/event' || p === '/api/today/people') && m === 'GET') {
      const q = (k: string) => url.searchParams.get(k) ?? ''
      try { return json(200, p.endsWith('people') ? await h.day.eventRead((e) => e.people(q('q'))) : await h.day.eventRead((e) => e.detail(q('cal'), q('id')))) } catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message }); throw e }
    }
    /** TD · 상세 편집 — 할 일 하나를 다 읽기 · 첨부 더하기(그림과 바깥 파일은 `data` 로 사본, 볼트 안 파일은 `path` 로 가리킴). 고치기는 `/api/today` 의 `save` */
    if (p === '/api/todo/side' && m === 'GET') { try { return json(200, h.day.side(url.searchParams.get('botId') ?? '')) } catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message }); throw e } }
    if (p === '/api/todo/detail' && m === 'GET') {
      const q = (k: string) => url.searchParams.get(k) ?? ''
      try { return json(200, h.day.detail(q('rel') ? `${q('botId')}|${q('rel')}` : q('botId'), Number(q('line')), q('title'))) } catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message }); throw e }
    }
    if (p === '/api/todo/attach' && m === 'POST') {
      const chunks: Buffer[] = []; let total = 0
      for await (const c of req) { total += (c as Buffer).length; if (total > 40 * 1024 * 1024) return json(413, { error: '너무 커요 (25MB 상한)' }); chunks.push(c as Buffer) }
      let b: Record<string, unknown>; try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown> } catch { return json(400, { error: '파일을 못 읽었어요' }) }
      const s = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : ''), who = s('rel') ? `${s('botId')}|${s('rel')}` : s('botId'), line = Number(b.line)
      try {
        if (s('path')) h.day.attach(who, line, s('title'), { path: s('path') })
        else { const data = Buffer.from(s('data'), 'base64'); if (!data.length) return json(400, { error: '빈 파일이에요' }); if (data.length > 25 * 1024 * 1024) return json(413, { error: '너무 커요 (25MB 상한)' }); h.day.attach(who, line, s('title'), { name: s('name') || '파일', data }) }
        return json(200, h.day.detail(who, line, s('title')))
      } catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message }); throw e }
    }
    /** PO · 폴더로 넘기기 — 그 폴더의 새 세션 입력칸에 시킬 말을 채운다(보내는 것은 사람). 세션을 만들자마자 답하고, 시킬 말은 뒤에서 짓는다 */
    if (p === '/api/tasks/give' && m === 'POST') {
      const b = await body(), s = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : '')
      try { return json(200, h.give({ who: s('rel') ? `${s('botId')}|${s('rel')}` : s('botId'), line: Number(b.line), title: s('title'), ...(s('to') ? { to: s('to') } : {}), ...(s('prompt') ? { prompt: s('prompt') } : {}), again: b.again === true })) }
      catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message }); throw e }
    }
    /** OT · 번호 없는 할 일에서 대화를 시작하기 직전 — 그 줄에 번호를 달아 돌려준다. 첫 말을 보낼 때만 부른다(열어 보기만 한 줄은 안 건드린다) */
    if (p === '/api/tasks/claim' && m === 'POST') {
      const b = await body(), s = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : '')
      try { return json(200, h.day.claim(s('rel') ? `${s('botId')}|${s('rel')}` : s('botId'), Number(b.line), s('title'))) }
      catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message }); throw e }
    }
    if (p === '/api/today' && m === 'POST') {
      const b = await body(); const D = h.day; let note = '', key = ''
      const v = b.view as { from?: unknown; n?: unknown } | undefined, seen = () => ({ today: D.data(), ...(v ? { tasks: D.tasks(...spanOf(v.from, v.n)) } : {}) })
      const s = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : ''); const line = Number(b.line), today = ymd(new Date())
      try {
        const who = s('rel') ? `${s('botId')}|${s('rel')}` : s('botId')   // UN · 문서에 적은 일
        switch (String(b.act ?? '')) {
          case 'add': {
            const at = typeof b.at === 'number' ? b.at : NaN, day = b.day === null ? null : DUE_RE.test(s('day')) ? s('day') : undefined
            const r = D.add(s('text'), s('to') || undefined, s('qid').slice(0, 64), { day, ...(Number.isInteger(at) && at >= 0 && at < 1440 ? { at } : {}), someday: b.someday === true })
            note = v || b.list === true ? `${r.botId === INBOX_ID ? '프로젝트 없음' : r.folder} · ${r.sched ? (r.sched === today ? '오늘' : dueText(r.sched)) : b.someday === true ? '언젠가' : '날짜 없이'} 적었어요` : r.sched === today || !r.sched ? '' : `${dueText(r.sched)} 할 일로 적었어요`; key = `${r.botId}|${r.title}`; break
          }
          // EV · 시간표의 빈 곳이나 ＋ 에서 창으로 만든 할 일. key 는 되돌릴 때(지우기) 쓸 줄이다
          case 'new': {
            const o = (b.to && typeof b.to === 'object' ? b.to : {}) as Record<string, unknown>, day = (k: string) => { const x = o[k]; if (typeof x !== 'string' || !x) return {}; if (!DUE_RE.test(x)) throw new DayError(400, '날짜를 못 읽었어요'); return { [k]: x } }
            const r = D.make(s('botId'), { title: String(o.title ?? '').slice(0, 1000), ...day('day'), ...day('due'), ...(Number.isInteger(o.at) && (o.at as number) >= 0 && (o.at as number) < 1440 ? { at: o.at as number } : {}), ...(typeof o.min === 'number' ? { min: o.min } : {}), ...(typeof o.rule === 'string' ? { rule: o.rule } : {}), ...(typeof o.body === 'string' ? { body: o.body.slice(0, 200_000) } : {}) })
            key = `${r.botId}\n${r.line}\n${r.title}`; break
          }
          case 'plan': {
            const day = b.day === null ? null : s('day'); const at = b.at === null || b.at === undefined ? null : Number(b.at)
            if (day !== null && !DUE_RE.test(day)) return json(400, { error: '날짜를 못 읽었어요' })
            if (at !== null && !(Number.isInteger(at) && at >= 0 && at < 1440)) return json(400, { error: '시각을 못 읽었어요' })
            D.plan(who, line, s('title'), day, at); break
          }
          case 'len': D.len(who, line, s('title'), Number(b.min)); break
          case 'done': { const next = D.done(who, line, s('title'), b.on !== false); if (next) note = `끝냈어요 · 다음은 ${dueText(next)}`; break }
          // RL · 밀린 일을 다시 잡은 결과 — 모두 되돌리기 · 띠 닫기 · 세 번 넘게 밀린 일 정하기
          case 'replan-undo': { const r = D.replan.undo(s('key')); note = r.kept ? `${r.back}개를 원래 날짜로 돌려놓았어요 · ${r.kept}개는 그사이 바뀌어서 그대로 뒀어요` : '원래 날짜로 돌려놓았어요'; break }
          case 'replan-seen': D.replan.seen(s('key')); break
          case 'replan-answer': { const how = s('how'); if (how !== 'week' && how !== 'someday' && how !== 'drop') return json(400, { error: 'how 를 모르겠어요' }); const r = D.replan.answer(s('id'), how); key = r.key ?? ''; note = r.day ? `${dueText(r.day)}로 옮겼어요` : how === 'someday' ? '나중에로 옮겼어요' : '지웠어요'; break }
          case 'repeat': D.repeat(who, line, s('title'), b.rule === null ? null : s('rule')); break
          case 'accept': D.accept(who, line, s('title'), b.day === null ? null : today); break
          case 'drop': D.drop(who, line, s('title')); break
          case 'assign': { const at = D.assign(line, s('title'), s('to'), who || undefined, s('section')); note = s('to') === INBOX_ID ? '프로젝트에서 뺐어요' : `${ro(at)} 옮겼어요`; break }
          case 'someday': D.someday(who, line, s('title'), b.on !== false); break
          case 'edit': {
            const due = b.due === null ? null : b.due === undefined ? undefined : s('due'); if (due && !DUE_RE.test(due)) return json(400, { error: '날짜를 못 읽었어요' })
            key = D.edit(who, line, s('title'), { ...(typeof b.name === 'string' ? { title: b.name } : {}), ...(typeof b.desc === 'string' ? { desc: b.desc } : {}), ...(due !== undefined ? { due } : {}) }); break
          }
          // TD · 상세 편집 — 고친 칸만 온다
          case 'save': {
            const t = (b.to && typeof b.to === 'object' ? b.to : {}) as Record<string, unknown>, str = (k: string) => (typeof t[k] === 'string' ? { [k]: t[k] as string } : {}), due = t.due === null ? null : typeof t.due === 'string' ? t.due : undefined
            if (due && !DUE_RE.test(due)) return json(400, { error: '날짜를 못 읽었어요' })
            key = D.save(who, line, s('title'), { ...str('name'), ...str('body'), ...str('first'), ...(t.min === null || typeof t.min === 'number' ? { min: t.min } : {}), ...(due !== undefined ? { due } : {}), ...(typeof t.flag === 'boolean' ? { flag: t.flag } : {}), ...(Array.isArray(t.tags) ? { tags: t.tags.map(String) } : {}), ...(Array.isArray(t.links) ? { links: t.links as { url: string; title: string }[] } : {}), ...(Array.isArray(t.files) ? { files: t.files.map(String).slice(0, 100) } : {}) }); break
          }
          case 'section': key = D.toSection(who, line, s('title'), s('section'), typeof b.before === 'number' ? b.before : undefined); break
          case 'section-add': key = D.section(who, { k: 'add', name: s('name') }); break
          case 'section-name': key = D.section(who, { k: 'name', from: s('from'), name: s('name') }); break
          case 'section-move': key = D.section(who, { k: 'move', name: s('name'), before: b.before === null ? null : s('before') }); break
          case 'section-drop': key = D.section(who, { k: 'drop', name: s('name') }); break
          case 'delete': key = D.remove(who, line, s('title')); break
          case 'restore': D.restore(s('key')); break
          case 'habit': D.habits.log(s('key') || s('name'), Number(b.n)); break
          case 'habit-put': for (const x of (Array.isArray(b.days) ? b.days : []).slice(0, 50).map((v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>)) D.habits.put(String(x.key ?? ''), String(x.d ?? today), { ...(typeof x.n === 'number' ? { n: x.n } : {}), ...(typeof x.small === 'boolean' ? { small: x.small } : {}) }); break
          case 'habit-add': D.habits.add(s('text')); break
          case 'cal': {
            if (b.on === false) { await D.gcal.disconnect(); break }
            const acc = await D.gcal.accounts(); if (!acc.includes(s('account'))) return json(400, { error: '그 계정을 찾지 못했어요' })
            D.gcal.connect(s('account')); D.sync.retry(); break
          }
          case 'cal-show': D.gcal.show(s('id'), b.on === true); if (b.on === true) await Promise.all([D.gcal.refresh(today), ...(v ? [D.gcal.refreshSpan(...spanOf(v.from, v.n))] : [])]); break
          case 'ev-edit': await D.eventEdit(s('cal'), s('id'), slotIn(b.was), slotIn(b.to)); break
          case 'ev-drop': await D.eventDrop(s('cal'), s('id'), slotIn(b.was)); break
          case 'ev-revive': await D.eventRevive(s('cal'), s('id')); break
          case 'ev-new': case 'ev-save': case 'ev-del': case 'ev-undo': case 'ev-answer': {
            let to; try { to = readForm(b.to) } catch (e) { return json(400, { error: (e as Error).message }) }
            const mail = b.mail === true, scope = b.scope === 'all' || b.scope === 'after' ? b.scope : 'one', st = s('state')
            if (b.act === 'ev-answer' && st !== 'yes' && st !== 'maybe' && st !== 'no') return json(400, { error: 'state 를 모르겠어요' })
            const r: { key?: string } = b.act === 'ev-undo' ? await D.event((e) => e.undo(s('key'))).then(() => ({})) : await D.event((e) => (b.act === 'ev-new' ? e.add(s('cal'), to, mail) : b.act === 'ev-save' ? e.save(s('cal'), s('id'), s('etag'), to, scope, mail) : b.act === 'ev-del' ? e.drop(s('cal'), s('id'), s('etag'), scope, mail) : e.answer(s('cal'), s('id'), st as 'yes', scope === 'all')))
            key = r.key ?? ''; await D.gcal.settle(today, v ? spanOf(v.from, v.n) : undefined); break
          }
          case 'cal-retry': D.sync.retry(); break
          case 'cal-held': D.sync.release(b.remove === true); break
          case 'cal-undo': D.undo(s('id')); break
          case 'cal-seen': D.sync.seen(s('id')); break
          case 'cal-refresh': D.sync.look(); await Promise.all([D.gcal.refresh(today), ...(v ? [D.gcal.refreshSpan(...spanOf(v.from, v.n))] : [])]); break
          default: return json(400, { error: 'act 를 모르겠어요' })
        }
      } catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message, ...seen() }); throw e }
      return json(200, { ...seen(), note, ...(key ? { key } : {}) })
    }
    /**
     * NT · 하루 노트 (2026-12-21) — 읽기 · 저장(`was` 로 합친다) · 한 줄 덧붙이기. 셈과 약속은 `host/note.ts`.
     */
    if (p === '/api/note' && (m === 'GET' || m === 'POST')) {
      try {
        if (m === 'GET') return json(200, h.note.data(url.searchParams.get('day') ?? undefined))
        const b = await body(); const s = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : '')
        if (b.act === 'add') return json(200, h.note.add(b.day, s('text'), s('qid').slice(0, 64)))
        if (b.act === 'save') { if (typeof b.text !== 'string' || typeof b.was !== 'string') return json(400, { error: '저장할 글이 없어요' }); return json(200, h.note.save(b.day, b.text, b.was)) }
        return json(400, { error: 'act 는 save · add 중 하나예요' })
      } catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message }); throw e }
    }
    /** NT · 글 내용 찾기 — 볼트 md 본문(`host/find.ts`). 화면이 새로 치면 앞 요청을 끊고, 끊기면 훑기도 멈춘다 */
    if (p === '/api/find' && m === 'GET') {
      const ac = new AbortController(); res.on('close', () => ac.abort())
      const r = await findText({ root: reg.root, q: (url.searchParams.get('q') ?? '').slice(0, 200), arch: url.searchParams.get('arch') === '1', archive: reg.rules.roles.archive, bots: reg.bots(), orchId: ORCH_ID, noteDir: h.note.dir(), signal: ac.signal, names: (w) => h.names.like(reg.root, w) })
      if (res.destroyed) return
      return json(200, r)
    }
    if (p === '/api/state') {
      const tn = await tailnetInfoCached()
      return json(200, { cols: readCols(h.cfg.cols), homeName: h.cfg.homeName ?? '', version: h.version, root: reg.root, rules: reg.rules, rulesInstalled: reg.rulesInstalled(), bots: reg.bots(), candidates: reg.candidates(), auth: h.auth, inbox: reg.inboxItems().length, notifications: h.notifier.events.slice(0, 100) /* CJ · 알림 칸 숫자 = 알림 창(100)과 같은 창 — 50 이면 칸이 덜 셌다 */, vapidPublic: h.notifier.vapidPublic(), tailnet: tn, addrs: this.addrs, port: h.cfg.port, devices: h.cfg.devices.filter((d) => d.name !== LOCAL_DEVICE).map((d) => ({ id: d.id, name: d.name, lastSeen: d.lastSeen })), sessionsByBot: Object.fromEntries(reg.bots().map((b) => [b.id, h.sessions.list(b.id)])), quiet: h.cfg.quiet ?? { from: '23:00', to: '07:00' }, prefs: h.notifier.prefs(), calOn: h.day.gcal.on, defaults: { model: h.cfg.defaultModel ?? '', effort: h.cfg.defaultEffort ?? '', permissionMode: h.cfg.defaultPermissionMode ?? 'default', idleMinutes: h.cfg.idleMinutes ?? 60, approvalTimeoutMinutes: approvalTimeoutMin(h.cfg.approvalTimeoutMinutes), codex: { model: h.cfg.defaultCodexModel ?? '', effort: h.cfg.defaultCodexEffort ?? '', sandbox: h.cfg.codexSandbox ?? 'read-only', auth: codexAuth(h.cfg.openaiApiKey) } }, hostName: h.hostName(), device: { id: who.id, name: who.main ? h.hostName() : who.device, main: who.main }, ...h.focusView() })
    }
    /**
     * 🔴 **볼트 루트는 앱에서 바꾼다** (2026-09-14 Dave: «지금 현재 기본 볼트 수정이 안되네»).
     *    종전에는 **호스트 맥의 트레이 메뉴**에만 있었다 — 폰·맥북에서는 바꿀 길이 아예 없었고,
     *    설정 화면은 경로를 **읽기만** 했다.
     * ⚠ 여기서 하는 일은 «확인하고 저장» 까지다. 되세우기는 `h.onRoot` 를 가진 셸이 한다(§host.ts).
     *    셸이 없으면 `restarting:false` 로 솔직히 말한다 — 「바꿨다는데 그대로」 가 제일 나쁘다.
     */
    if (p === '/api/root' && m === 'POST') {
      const b = await body()
      const abs = normalizeRootInput(String(b.path ?? ''), homedir())
      if (!abs) return json(400, { error: '절대 경로를 넣어 주세요 (예: /Users/이름/PARA)' })
      let dir = false
      try { dir = statSync(abs).isDirectory() } catch { dir = false }
      if (!dir) return json(400, { error: `그런 폴더가 없어요: ${abs}` })
      // ⚠ «이미 그 폴더» 는 **돌고 있는 루트와 저장된 루트가 둘 다 같을 때**다. 되세울 셸이 없으면
      //   (터미널 호스트) 저장값만 앞서 가 둘이 갈리는데, 그때 돌고 있는 쪽만 보고 «같다» 며 넘기면
      //   **설정을 되돌릴 길이 사라진다**(스모크가 잡았다).
      const stored = canon(resolve(h.cfg.root ?? reg.root))
      if (canon(abs) === canon(reg.root) && canon(abs) === stored) return json(200, { ok: true, root: reg.root, restarting: false, same: true })
      const saved = h.setRoot(abs)
      const restarting = !!h.onRoot
      json(200, { ok: true, root: saved, restarting })
      // ⚠ 되세우기는 **답을 보낸 뒤**에 — 이 서버를 끄는 일이라 먼저 하면 답이 못 나간다
      if (h.onRoot) setTimeout(() => { void h.onRoot?.(saved) }, 250)
      return
    }
    /** 폴더 고르기 — 원격(폰·맥북)에는 Finder 가 없다. 이름만 훑어 보여 준다(내용은 안 연다) */
    if (p === '/api/root/browse' && m === 'GET') {
      const home = homedir()
      const at = normalizeRootInput(url.searchParams.get('path') ?? '', home) ?? home
      let dirs: { name: string; path: string }[] = []
      try {
        dirs = readdirSync(at, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.'))
          .slice(0, 400).map((e) => ({ name: e.name, path: join(at, e.name) }))
          .sort((x, y) => x.name.localeCompare(y.name, 'ko'))
      } catch { return json(400, { error: `못 읽는 폴더예요: ${at}` }) }
      const up = dirname(at)
      return json(200, { path: at, name: basename(at) || at, parent: up === at ? null : up, home, dirs })
    }
    /**
     * 🔴 **볼트 전체의 안 끝난 할 일** — 홈의 「오늘 할 일」 칸이 본다 (2026-09-15 Dave: 4칸을 전부
     *    «바로 보고 바로 액션» 으로). 화면은 폴더를 하나씩 열어 보고 있을 수 없다.
     * ⚠ 봇마다 `todo.md` 하나를 읽는 것뿐이라 싸다. 정렬은 **가장 먼저 할 것**(파일 순서) 그대로 둔다 —
     *    「중요도」 를 여기서 지어내면 화면마다 다른 순서가 된다.
     */
    /**
     * 「지난 대화 찾기」(루프 7/10) — 볼트 전체 세션의 **이름·말** 을 훑는다. 판정은 core/convSearch.
     * ⚠ 봇 경계를 넘는 유일한 읽기라 여기(전역)에 둔다 — 팔레트에서 «그 얘기 어느 폴더에서 했지» 를 푼다.
     */
    if (p === '/api/search' && m === 'GET') {
      const q = url.searchParams.get('q') ?? ''
      const names = new Map(reg.bots().map((b) => [b.id, b.name]))
      const hits = searchConversations(q, h.sessions.all().map((r) => ({ id: r.id, botId: r.botId, name: r.name, lastActivity: r.lastActivity, items: r.items as { kind: string; text?: string }[] })), 20)
      return json(200, hits.map((x) => ({ ...x, bot: names.get(x.botId) ?? '' })))
    }
    /**
     * 세션 정리 (2026-10-02 · 시안 B) — 여러 세션을 한 번에 지우고, 10초 안에 되살린다.
     * 🔴 잠긴 세션(일하는 중·답 기다림·안 읽음·뒤에서 도는 중·대기 말)은 화면이 막아도 **호스트가 한 번 더** 걸러 건너뛴다 —
     *    화면이 낡은 목록으로 보내도 일·답이 사라지면 안 된다. 판정은 `core/cleanup` 하나.
     */
    if (p === '/api/sessions/bulk-delete' && m === 'POST') {
      const b = await body(); const ids = Array.isArray(b.ids) ? (b.ids as unknown[]).map(String) : []
      const removed: string[] = [], skipped: { id: string; why: string }[] = []
      for (const id of ids) {
        const r = h.sessions.get(id); if (!r) { skipped.push({ id, why: '없음' }); continue }
        const why = sessLocked(h.sessions.info(r)); if (why) { skipped.push({ id, why }); continue }
        h.dropSession(id); removed.push(id)
      }
      return json(200, { removed, skipped })
    }
    if (p === '/api/sessions/restore' && m === 'POST') {
      const b = await body(); const ids = Array.isArray(b.ids) ? (b.ids as unknown[]).map(String) : []
      return json(200, { restored: h.sessions.restore(ids) })
    }
    /**
     * 볼트 할 일 — 폴더마다 열린 수와 첫 줄. 🔴 CJ · 제안(`<!-- bot:proposed -->`)은 정식 할 일이 아니라 `open` 에서 빼고 `proposed` 로 따로 센다(10/16 규칙 2).
     * `?items=1` 이면 열린 줄 전체까지 — «오늘» 의 찾기가 쓴다(읽기 전용 · 60초 주기 읽기와 같은 양).
     */
    if (p === '/api/todos' && m === 'GET') {
      const full = url.searchParams.get('items') === '1'
      const rows = reg.bots().filter((b) => !b.orchestrator).map((b) => {
        const all = readTodo(b.abs).filter((t) => !t.done)
        const open = all.filter((t) => !t.proposed)
        return { botId: b.id, name: b.name, open: open.length, proposed: all.length - open.length, next: open[0] ? { line: open[0].line, title: open[0].title } : null,
          ...(full ? { items: open.map((t) => ({ line: t.line, title: t.title, desc: t.desc, by: t.by, ...(t.due ? { due: t.due } : {}), ...(t.sched ? { sched: t.sched } : {}) })) } : {}) }
      }).filter((r) => r.open > 0 || r.proposed > 0)
      return json(200, { open: rows.reduce((n, r) => n + r.open, 0), rows, ...(full ? { items: true } : {}) })
    }
    if (p === '/api/bots' && m === 'GET') return json(200, reg.bots())
    if (p === '/api/candidates') return json(200, reg.candidates())
    if (p === '/api/bots/start' && m === 'POST') { const b = await body(); const bot = reg.start(String(b.rel), b.provider === 'codex' ? 'codex' : b.provider === 'claude' ? 'claude' : undefined); h.afterBotsChanged(); return json(200, bot) }
    if (p === '/api/harness' && m === 'GET') {
      const rel = url.searchParams.get('rel')
      if (rel !== null) { const abs = join(reg.root, rel); if (!abs.startsWith(reg.root)) return json(400, { error: '루트 밖' }); return json(200, harnessDetail(rel, rel.split('/').pop() ?? rel, rel.includes('/') ? rel.split('/')[0] : '', abs, reg.root)) }
      const rows = [...reg.bots().filter((b) => !b.orchestrator).map((b) => ({ rel: b.rel, name: b.name, section: b.section, abs: b.abs })),
        ...reg.candidates().filter((c) => !c.active).map((c) => ({ rel: c.rel, name: c.name, section: c.section, abs: join(reg.root, c.rel) }))]
      return json(200, rows.map((r) => harnessRow(r.rel, r.name, r.section, r.abs, reg.root)))
    }
    if (p === '/api/harness/global' && m === 'GET') return json(200, globalHarness(reg.root))
    if (p === '/api/folders' && m === 'POST') { const b = await body(); const rel = reg.createFolder(String(b.section), String(b.name)); let bot = null; if (b.start) { bot = reg.start(rel, b.provider === 'codex' ? 'codex' : undefined); h.afterBotsChanged() } return json(200, { rel, bot }) }
    if (p === '/api/rules' && m === 'GET') return json(200, { rules: reg.rules, installed: reg.rulesInstalled(), file: reg.rulesFile(), parents: reg.rules.roles.active })
    if (p === '/api/rules/install' && m === 'POST') { const b = await body(); const r = reg.installRules((b.preset as 'para') ?? 'para'); h.afterBotsChanged(); return json(200, { rules: r, candidates: reg.candidates() }) }
    if (p === '/api/inbox') return json(200, reg.inboxItems())
    if (p === '/api/move' && m === 'POST') { const b = await body(); reg.move(String(b.from), String(b.to)); h.afterBotsChanged(); return json(200, { ok: true }) }
    if (p === '/api/undo' && m === 'GET') return json(200, reg.undoList())
    if (p === '/api/undo' && m === 'POST') {
      const b = await body(); const e = reg.undoList().find((x) => x.t === Number(b.t))
      reg.undo(Number(b.t)); h.afterBotsChanged()
      // DZ · 마감 바꾸기를 되돌렸으면 앞서 보낸 «짝 폴더 맞춰 달라» 를 거둔다 — 오케스트레이터가 이미 고쳤으면 되돌리게
      if (e?.why === 'due') { const nb = reg.bots().find((x) => x.rel === e.from.normalize('NFC')); if (nb) h.orchReport(nb, 'report', `마감 바꾸기를 되돌렸다 — ${e.to} → ${e.from}. 짝 폴더(Craft·드라이브) 이름을 이미 고쳤다면 옛 이름으로 되돌려 달라.`, false) }
      return json(200, { ok: true })
    }
    if (p === '/api/notifications' && m === 'GET') return json(200, h.notifier.events.slice(0, 100))
    /* AV · 봇 하나의 세션을 전부 읽음으로 — 알림도 함께 닫는다(같은 대화의 알림이 남으면 종이 계속 운다) */
    { const mm = /^\/api\/bots\/([^/]+)\/read-all$/.exec(p)
      if (mm && m === 'POST') {
        const botId = decodeURIComponent(mm[1])
        const n = h.sessions.readAll(botId)
        for (const x of h.sessions.list(botId)) h.notifier.markReadBySession(x.id)
        return json(200, { ok: true, read: n })
      } }
    /* BL · 🔔 「모두 읽음」 — 모든 봇의 세션과 알림을 함께 읽음으로(알림만 닫으면 레일 링이 남는다) */
    if (p === '/api/read-all' && m === 'POST') { const n = h.sessions.readEverything(); h.notifier.markRead(undefined); return json(200, { ok: true, read: n }) }
    if (p === '/api/notifications/read' && m === 'POST') { const b = await body(); h.notifier.markRead(Array.isArray(b.ids) ? (b.ids as string[]) : undefined); return json(200, { ok: true }) }
    if (p === '/api/push/subscribe' && m === 'POST') { const b = await body(); h.notifier.addSub(b.sub as { endpoint: string; keys: { p256dh: string; auth: string } }, device); return json(200, { ok: true }) }
    if (p === '/api/push/test' && m === 'POST') { const subs = h.notifier.subsView(); h.notifier.emit('done', 'orch', 'Folder Bot', '푸시가 도착하면 성공이에요', undefined, { force: true }); return json(200, { ok: true, subs: subs.length, mine: subs.some((s) => s.device === device) }) }
    if (p === '/api/push/status' && m === 'GET') return json(200, { subs: h.notifier.subsView(), last: h.notifier.lastPush })
    if (p === '/api/tailnet') return json(200, await tailnetInfo())
    if (p === '/api/auth/refresh' && m === 'POST') return json(200, await h.refreshAuth())
    /**
     * **다시 연결** — 인증을 다시 읽고, 살아 있는 워커를 내려 **다음 메시지가 새 환경으로 뜨게** 한다.
     * 🔴 이게 필요한 이유: 도구 목록과 인증은 **워커가 뜰 때 고정된다.** 터미널에서 `claude /login`
     *    을 새로 해도, 토큰을 지워도, 이미 떠 있는 세션에는 닿지 않는다(Dave 의 Akiflow MCP 사고와
     *    같은 뿌리다). 사람이 할 수 있는 일은 «앱 다시 켜기» 뿐이었다.
     * ⛔ 일하는 중인 워커는 그 자리에서 안 죽인다 — 턴이 끝나면 스스로 내려간다(`recycleAll`).
     */
    /**
     * **터미널에서 로그인** (2026-09-13 Dave: *«설정에서 claude code / codex 로그인 연결 기능이
     * 안보여서 진행이 안돼»*).
     *
     * 🔴 **우리가 대신 로그인할 수는 없다** — `claude /login` 도 `codex login` 도 브라우저를 열고
     *    사람이 승인하는 대화형 절차다. 하지만 **그 창을 대신 열어 줄 수는 있다**: 종전에는 설정에
     *    «터미널에서 claude 를 치세요» 라는 **글자만** 있었고, 그건 기능이 아니라 안내문이었다.
     * ⚠ **호스트 맥에서만** 연다 — 폰·원격 맥에서 눌러도 터미널은 저쪽에 떠야 한다. 그래서
     *    로컬(메인) 요청일 때만 받는다.
     * ⚠ 작업 폴더를 볼트 루트로 잡는다 — 로그인 뒤 바로 `claude` 를 이어 쓸 수 있게.
     * ⛔ 토큰을 만들게 하지 않는다(`setup-token`) — 그 길로 가면 claude.ai 커넥터가 안 붙는다
     *    (`session.ts` 의 `cleanClaudeEnv` 머리말). 우리가 원하는 것은 **키체인 로그인**이다.
     */
    if (p === '/api/auth/login-terminal' && m === 'POST') {
      const b = await body()
      if (!who.main) return json(400, { error: '메인에서 눌러 주세요 — 터미널은 그쪽에 떠야 해요' })
      if (process.platform !== 'darwin') return json(400, { error: '맥에서만 열 수 있어요' })
      const cmd = b.agent === 'codex' ? 'codex login' : 'claude'
      const script = `cd ${JSON.stringify(reg.root)}; clear; ${cmd}`
      execFile('/usr/bin/osascript', ['-e', `tell application "Terminal" to do script ${JSON.stringify(script)}`, '-e', 'tell application "Terminal" to activate'], () => {})
      return json(200, { ok: true, cmd })
    }
    // 진단 — 사람이 전령이 되지 않게. ⛔ 토큰·이메일·키 값은 안 들어간다(`auth.diagnose` 머리말)
    /**
     * BH · 화면이 남기는 발자국 — 알림 배너로 옮겼는데 가리킨 세션이 화면 목록에 없던 일을 **호스트 로그**에 적는다.
     * 원격 맥북의 일은 그 맥에서만 보여 재현이 어려웠다(2026-09-27). 길이는 300자, 분당 20줄에서 자른다.
     */
    if (p === '/api/client-log' && m === 'POST') {
      const now = Date.now(); this.clogs = this.clogs.filter((t) => now - t < 60_000)
      if (this.clogs.length < 20) { this.clogs.push(now); const b = await body(); h.log(`화면(${who.main ? '호스트' : who.device}): ${String(b.msg ?? '').replace(/\s+/g, ' ').slice(0, 300)}`) }
      return json(200, { ok: true })
    }
    if (p === '/api/auth/diagnose' && m === 'GET') return json(200, { text: await diagnose({ claudeBin: h.cfg.claudeBin, openaiApiKey: h.cfg.openaiApiKey, tokenSet: !!h.cfg.claudeOauthToken }) })
    if (p === '/api/auth/reconnect' && m === 'POST') {
      const b = await body()
      const vendor = b.agent === 'codex' ? 'codex' : b.agent === 'claude' ? 'claude' : undefined
      const auth = await h.refreshAuth()
      const r = h.sessions.recycleAll(vendor)
      return json(200, { auth, codex: codexAuth(h.cfg.openaiApiKey), ...r })
    }
    if (p === '/api/names' && m === 'POST') { const b = await body(); h.setNames({ hostName: b.hostName === undefined ? undefined : String(b.hostName), homeName: b.homeName === undefined ? undefined : String(b.homeName), deviceId: who.id, deviceName: b.deviceName === undefined ? undefined : String(b.deviceName) }); return json(200, { hostName: h.hostName(), device: { id: who.id, name: who.main ? h.hostName() : (h.cfg.devices.find((d) => d.id === who.id)?.name ?? who.device), main: who.main } }) }
    // UN · 칸 순서 — 어느 기기에서 바꾸든 메인에 하나(docs/PRD.md §4.9)
    if (p === '/api/cols' && m === 'POST') { const b = await body(); try { return json(200, { cols: h.setCols(b.cols) }) } catch (e) { return json(400, { error: (e as Error).message }) } }
    if (p === '/api/defaults' && m === 'POST') { const b = await body(); h.setDefaults(String(b.model ?? ''), String(b.effort ?? ''), b.agent === 'codex' ? 'codex' : 'claude', b.permissionMode === undefined ? undefined : String(b.permissionMode)); return json(200, { model: h.cfg.defaultModel ?? '', effort: h.cfg.defaultEffort ?? '', permissionMode: h.cfg.defaultPermissionMode ?? 'default' }) }
    // 조용한 시간 — 알림 칸에서 고친다 (2026-09-17). 「확인해 주세요」 는 이 시간에도 통과한다(notify.ts)
    // AL · 무엇을 맥과 폰으로 알리나(고친 칸만 온다) · 알림을 눌러 연 창의 단추
    if (p === '/api/notify-prefs' && m === 'POST') return json(200, h.setNotifyPrefs(await body()))
    if (p === '/api/alarms/act' && m === 'POST') { const b = await body(); if (b.act === 'start' && b.tier === 'phone') return json(400, { error: '집중은 맥에서 시작해요' }); try { return json(200, h.alarmAct(String(b.id ?? ''), String(b.act ?? ''))) } catch (e) { if (e instanceof DayError) return json(e.status, { error: e.message }); throw e } }
    if (p === '/api/quiet' && m === 'POST') { const b = await body(); h.setQuiet(String(b.from ?? ''), String(b.to ?? ''), typeof b.off === 'boolean' ? b.off : undefined); return json(200, h.cfg.quiet) }
    // Codex 설정 — 샌드박스(= 우리가 승인 화면을 못 띄우므로 이게 곧 권한 정책이다)와 API 키
    if (p === '/api/codex' && m === 'POST') { const b = await body(); h.setCodex({ sandbox: b.sandbox ? String(b.sandbox) : undefined, apiKey: b.apiKey === undefined ? undefined : String(b.apiKey) }); return json(200, { ok: true, auth: codexAuth(h.cfg.openaiApiKey), sandbox: h.cfg.codexSandbox ?? 'read-only' }) }
    if (p === '/api/auth/token' && m === 'POST') { const b = await body(); h.setToken(String(b.token ?? '')); return json(200, { ok: true, mode: h.cfg.claudeOauthToken ? 'token' : 'login' }) }
    if (p === '/api/pairing' && m === 'POST') { if (!this.isLoopback(req) && device !== 'local') return json(403, { error: '미니에서만 열 수 있어요' }); return json(200, this.openPairing()) }
    // ⛔ 호스트 자신의 열쇠는 못 끊는다 — 끊으면 지금 보고 있는 창이 제 권한을 잃는다
    if (p === '/api/devices/revoke' && m === 'POST') { const b = await body(); h.cfg.devices = h.cfg.devices.filter((d) => d.id !== b.id || d.name === LOCAL_DEVICE); saveConfig(h.cfg); return json(200, { ok: true }) }

    // 레일 순서 — 끌어다 놓은 차례를 볼트에 남긴다(기기마다 달라지지 않게)
    if (p === '/api/idle' && m === 'POST') { const b = await body(); h.setIdle(Number(b.minutes)); return json(200, { minutes: h.cfg.idleMinutes ?? 60 }) }
    // EB · 승인 시간 초과(분) — 사람이 시작하지 않은 턴만. 0 = 끄기. 값은 메인에 산다(어느 기기에서 바꿔도 같다)
    if (p === '/api/approval-timeout' && m === 'POST') {
      const b = await body(); const n = Number(b.minutes)
      if (!Number.isFinite(n) || n < 0) return json(400, { error: '분은 0 이상의 숫자여야 해요 (0 = 끔)' })
      h.setApprovalTimeout(n); return json(200, { minutes: approvalTimeoutMin(h.cfg.approvalTimeoutMinutes) })
    }
    if (p === '/api/bots/pin' && m === 'POST') { const b = await body(); try { reg.pin(String(b.id), !!b.on) } catch (e) { return json(400, { error: (e as Error).message }) } h.afterBotsChanged(); return json(200, { ok: true }) }
    if (p === '/api/bots/reorder' && m === 'POST') { const b = await body(); reg.reorder((Array.isArray(b.ids) ? b.ids : []).map((x: unknown) => String(x)), b.moved ? String(b.moved) : undefined); h.afterBotsChanged(); return json(200, { ok: true }) }
    if (p === '/api/bots/unfix' && m === 'POST') { const b = await body(); try { reg.unfix(String(b.id)) } catch (e) { return json(400, { error: (e as Error).message }) } h.afterBotsChanged(); return json(200, { ok: true }) }
    if (seg[1] === 'bots' && seg[2]) {
      const bot = botOf(seg[2]); const sub = seg[3]
      if (sub === 'stop' && m === 'POST') { if (bot.orchestrator) throw new Error('관리자는 정지할 수 없어요'); reg.stop(bot.id); h.afterBotsChanged(); return json(200, { ok: true }) }
      // CN · 몸 색 고르기 — 판 12색만 · 주황은 오케스트레이터 전용(registry.setColor 가 거절한다)
      // DZ · 마감 바꾸기 (2026-12-02 Dave «A안») — 폴더 이름의 날짜 머리만 바꾼다. 봇·세션은 따라가고, Craft·드라이브 짝 이름은 앱이 못 바꾸니 오케스트레이터에게 알린다
      if (sub === 'due' && m === 'POST') {
        const b = await body()
        try {
          const r = reg.setDue(bot.id, String(b.due ?? '')); h.afterBotsChanged()
          const nb = reg.bot(bot.id) ?? bot
          h.orchReport(nb, 'report', `사람이 앱에서 마감을 바꿨다 — 폴더 이름의 날짜만 바뀜: ${r.from} → ${r.rel} (봇·세션은 따라왔다). Craft·구글 드라이브의 같은 이름 짝 폴더도 새 이름으로 맞춰 달라. 회차 폴더면 본부 «다음 마감»·«회차» 표도.`, false)
          return json(200, { rel: r.rel, t: r.t, sessions: r.moved.reduce((n, x) => n + (x.sessions ?? 0), 0) })
        } catch (e) { return json(400, { error: (e as Error).message }) }
      }
      if (sub === 'color' && m === 'POST') { const b = await body(); try { const nb = reg.setColor(bot.id, String(b.color ?? '')); h.afterBotsChanged(); return json(200, nb) } catch (e) { return json(400, { error: (e as Error).message }) } }
      if (sub === 'retire' && m === 'POST') { const to = reg.retire(bot.id); h.afterBotsChanged(); return json(200, { to }) }
      // ⛔ **봇(폴더) 자체를 치우는 길은 없다** (2026-09-13 Dave 정정: *«실제 폴더를 삭제하는게 아니라
      //    에이전트 연동 삭제»*). 레일의 «지우기» 는 위 `stop` — 목록에서만 덜어낸다. 파일을 치우는 것은
      //    아래 트리의 `sub === 'trash'` 로, **봇 폴더 안 파일**에만 닿는다.
      if (sub === 'sessions' && m === 'GET') return json(200, h.sessions.list(bot.id))
      // DR · 입력창 초안 — 보내지 않은 글과 첨부 경로를 세션마다 호스트에 둔다. 바뀌면 다른 기기에 알린다(core/draft · host/drafts)
      if (sub === 'draft' && m === 'GET') return json(200, { draft: h.drafts.get(bot.id, url.searchParams.get('sid') ?? 'new') })
      if (sub === 'draft' && m === 'POST') { const b = await body(); const sid = draftSid(String(b.sid ?? '')); const d = h.drafts.set(bot.id, sid, b, who.id); h.broadcast({ ev: 'draft', botId: bot.id, sid, draft: d, by: d?.by ?? who.id }); return json(200, { draft: d }) }
      // ⚠ `vendor` 는 **세션마다** 고를 수 있다 — 한 폴더에 Claude 세션과 Codex 세션이 섞여 산다
      if (sub === 'sessions' && m === 'POST') {
        const b = await body(); const vd = b.vendor === 'codex' || b.vendor === 'claude' ? b.vendor : undefined
        // BO · 화면이 id 를 정해 보내면(먼저 그 세션으로 가 있다) 그 id 로 만든다. 같은 요청이 또 오면 있는 것을 돌려준다
        const id = b.id === undefined ? undefined : String(b.id)
        if (id !== undefined) {
          const v = h.sessions.acceptId(id, bot.id)
          if (v === 'bad') return json(400, { error: '대화 id 를 쓸 수 없어요' })
          if (v === 'same') return json(200, h.sessions.info(h.sessions.get(id)!))
        }
        const tag = b.task !== undefined || b.after !== undefined ? h.tagTalk({ task: b.task ? String(b.task) : undefined, after: b.after ? String(b.after) : undefined }) : {}   // OT
        const s = h.sessions.create(bot, tag.name ?? String(b.name ?? '새 대화'), { ...(tag.task ? { task: tag.task } : {}), permissionMode: isPermMode(b.permissionMode) ? b.permissionMode : undefined, model: b.model ? String(b.model) : undefined, vendor: vd, id, ...(b.loose === true && bot.orchestrator ? { loose: true } : {}) })
        if (tag.prelude) h.sessions.setPrelude(s.id, tag.prelude)
        return json(200, h.sessions.info(s))
      }
      if (sub === 'send' && m === 'POST') {
        const b = await body(); let sid: string
        try { sid = h.sendToBot(bot, String(b.text), b.sessionId ? String(b.sessionId) : undefined, b.name ? String(b.name) : undefined, undefined, { model: b.model ? String(b.model) : undefined, effort: b.effort ? String(b.effort) : undefined, permissionMode: isPermMode(b.permissionMode) ? b.permissionMode : undefined, vendor: b.vendor === 'codex' || b.vendor === 'claude' ? b.vendor : undefined, client: clientOf(who, b.client) }) }
        catch (e) { if ((e as { code?: string }).code === 'wrong-bot') return json(400, { error: (e as Error).message }); throw e }   // 다른 봇의 세션 id(최종 검토 2)
        return json(200, { sessionId: sid })
      }
      // ⚠ 목록은 **그 세션의 벤더**로 정한다 — Claude 의 명령을 Codex 에 보여 주면 그 글자가 프롬프트로 들어간다
      /** 슬래시 명령 관리 (루프 8/10) — 목록은 파일 그대로, 만들기는 파일 하나. `rel` 은 봇 폴더 기준(루트 것은 `../`), 사용자 것은 문서 열 밖이라 rel 이 없다 */
      // EA · 이 봇이 부를 수 있는 에이전트 정의(`.claude/agents`) — 읽기만. 코드 리포가 붙은 봇은 작업 폴더(리포)의 것도 본다
      if (sub === 'agents' && m === 'GET') return json(200, listAgentDefs([...(bot.repo ? [bot.repo] : []), bot.abs]))
      if (sub === 'commands' && m === 'GET') return json(200, listCommandFiles(bot.abs, reg.root).map((c) => ({ name: c.name, desc: c.desc, scope: c.scope, rel: c.scope === 'user' ? null : relative(bot.abs, c.abs) })))
      if (sub === 'commands' && m === 'POST') {
        const b = await body()
        try {
          const abs = createCommand(b.scope === 'root' ? reg.root : bot.abs, String(b.name ?? '').trim(), typeof b.desc === 'string' ? b.desc : '')
          h.broadcast({ ev: 'files', botId: bot.id })
          return json(200, { rel: relative(bot.abs, abs) })
        } catch (e) { return json(400, { error: (e as Error).message }) }
      }
      if (sub === 'slash') { const sid = url.searchParams.get('sid') ?? ''; const v = sid ? h.sessions.get(sid)?.vendor : undefined; return json(200, slashCommands(bot.abs, reg.root, h.sessions.slashList(sid || undefined), v === 'codex' ? 'codex' : 'claude')) }
      if (sub === 'overview' && seg[4] === 'page' && m === 'GET') return json(200, h.overviewPage(bot))
      if (sub === 'overview' && m === 'GET') return json(200, h.overview(bot))
      if (sub === 'todo' && !seg[4] && m === 'GET') return json(200, h.todo(bot))
      if (sub === 'doctodo' && m === 'GET') return json(200, h.day.docs.rows(bot.id))   // UN · 문서에 적은 일
      // 줄 번호로 고치는 요청은 화면이 본 이름(`was`)을 함께 보낸다 — 그사이 줄이 밀렸으면 409. 이름이 없으면(옛 화면) 그대로 받는다
      const moved = (line: unknown, was: unknown) => typeof was === 'string' && readTodo(bot.abs).find((t) => t.line === Number(line))?.title !== was
      const stale = () => json(409, { error: '할 일 목록이 그사이 바뀌었어요 — 다시 읽었어요' })
      if (sub === 'todo' && seg[4] === 'toggle' && m === 'POST') { const b = await body()
        // CJ 보드 · 줄 번호는 다른 손(봇·다른 기기)이 파일을 고치면 밀린다 — 제목을 같이 보내면 맞을 때만 고친다(엉뚱한 줄을 끝내지 않는다)
        if (moved(b.line, b.was ?? b.title)) return stale()
        const items = todoToggle(bot.abs, Number(b.line), !!b.done); h.todoSent(bot.id, items); return json(200, items) }
      if (sub === 'todo' && seg[4] === 'edit' && m === 'POST') { const b = await body(); if (moved(b.line, b.was)) return stale(); const due = b.due === undefined ? undefined : b.due === null || b.due === '' ? null : String(b.due); if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return json(400, { error: '마감은 YYYY-MM-DD 로 주세요' }); h.noteTodoTitle(bot.id, String(b.title ?? '')); const items = todoEdit(bot.abs, Number(b.line), String(b.title ?? ''), String(b.desc ?? ''), due); h.todoSent(bot.id, items); return json(200, items) }
      // CK-3 · 봇 제안 [넣기] — `<!-- bot:proposed -->` → `<!-- bot -->`(정식 줄)
      if (sub === 'todo' && seg[4] === 'accept' && m === 'POST') { const b = await body(); if (moved(b.line, b.was)) return stale(); const items = todoMeta(bot.abs, Number(b.line), { proposed: false }); h.todoSent(bot.id, items); return json(200, items) }
      // CK-1 · 마감만 바꾸기 — 날짜 또는 null(지우기)
      if (sub === 'todo' && seg[4] === 'due' && m === 'POST') { const b = await body(); if (moved(b.line, b.was)) return stale(); const due = b.due ? String(b.due) : null; if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return json(400, { error: '마감은 YYYY-MM-DD 로 주세요' }); const items = todoDue(bot.abs, Number(b.line), due); h.todoSent(bot.id, items); return json(200, items) }
      if (sub === 'todo' && seg[4] === 'move' && m === 'POST') { const b = await body(); if (moved(b.line, b.was) || (b.before !== null && b.before !== undefined && moved(b.before, b.beforeWas))) return stale(); const items = todoMove(bot.abs, Number(b.line), b.before === null || b.before === undefined ? null : Number(b.before)); h.todoSent(bot.id, items); return json(200, items) }
      if (sub === 'todo' && seg[4] === 'delete' && m === 'POST') { const b = await body(); if (moved(b.line, b.was)) return stale(); const items = todoDelete(bot.abs, Number(b.line)); h.todoSent(bot.id, items); return json(200, items) }
      /*
       * 🔴 TP-3 · 할 일 세부 파일 — 사진 · 봇에게 맡길 프롬프트 · 지난 경위(`todo.assets/notes/ID.md`).
       *    줄 번호는 다른 손이 파일을 고치면 밀린다 — 제목을 같이 받아 맞을 때만 쓴다(토글과 같은 409).
       */
      if (sub === 'todo' && (seg[4] === 'note' || seg[4] === 'image' || seg[4] === 'prompt')) {
        const lineOf = (b: Record<string, unknown>) => { const line = Number(b.line); const it = readTodo(bot.abs).find((t) => t.line === line); return it && (typeof b.title !== 'string' || it.title === b.title) ? it : null }
        const stale = () => json(409, { error: '할 일 목록이 그사이 바뀌었어요 — 다시 읽었어요' })
        const view = (n: { prompt: string; images: string[]; history: string }) => ({ prompt: n.prompt, history: n.history, images: n.images.map((f) => ({ file: f, rel: `${ASSET_DIR}/${f}` })) })
        if (seg[4] === 'note' && m === 'GET') { const it = lineOf({ line: url.searchParams.get('line'), title: url.searchParams.get('title') ?? undefined }); if (!it) return stale(); return json(200, { id: it.note ?? null, ...view(noteRead(bot.abs, it.note, it.title)) }) }
        if (seg[4] === 'note' && m === 'POST') {
          const b = await body(); const it = lineOf(b); if (!it) return stale()
          const r = noteWrite(bot.abs, it.line, { ...(typeof b.prompt === 'string' ? { prompt: b.prompt.slice(0, 4000) } : {}), ...(typeof b.history === 'string' ? { history: b.history.slice(0, 20000) } : {}) })
          if (!r) return stale(); h.todoSent(bot.id, r.items); return json(200, { id: r.id, ...view(r.note), items: r.items })
        }
        if (seg[4] === 'image' && seg[5] === 'delete' && m === 'POST') {
          const b = await body(); const it = lineOf(b); if (!it) return stale()
          const r = noteImageDel(bot.abs, it.line, String(b.file ?? '')); if (!r) return stale()
          h.todoSent(bot.id, r.items); h.broadcast({ ev: 'files', botId: bot.id }); return json(200, { ...view(r.note), items: r.items })
        }
        if (seg[4] === 'image' && m === 'POST') {
          const chunks: Buffer[] = []; let total = 0
          for await (const c of req) { total += (c as Buffer).length; if (total > 40 * 1024 * 1024) return json(413, { error: '너무 커요 (25MB 상한)' }); chunks.push(c as Buffer) }
          const b = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
          const it = lineOf(b); if (!it) return stale()
          const buf = Buffer.from(String(b.data ?? ''), 'base64'); if (buf.length > 25 * 1024 * 1024) return json(413, { error: '너무 커요 (25MB 상한)' })
          const r = noteImageAdd(bot.abs, it.line, String(b.name ?? 'image.png'), buf); if ('error' in r) return json(400, r)
          h.todoSent(bot.id, r.items); h.broadcast({ ev: 'files', botId: bot.id }); return json(200, { file: r.file, ...view(r.note), items: r.items })
        }
        // TP-5 · 채팅에서 불러오기 — 세부 파일의 프롬프트, 없으면 Haiku 가 짓고 남긴다(다음엔 다시 짓지 않는다)
        if (seg[4] === 'prompt' && m === 'POST') {
          const b = await body(); const it = lineOf(b); if (!it) return stale()
          const n = noteRead(bot.abs, it.note, it.title)
          const images = n.images.map((f) => ({ file: f, rel: `${ASSET_DIR}/${f}`, abs: join(bot.abs, ASSET_DIR, f) }))
          if (n.prompt.trim()) return json(200, { id: it.note ?? null, prompt: n.prompt, generated: false, images })
          const made = await llmTodoPrompt({ title: it.title, desc: it.desc, due: it.due, folder: bot.name, history: n.history, images: n.images.length, links: n.links, files: n.files.map((f) => f.split('/').pop() ?? f) })
          const prompt = made ?? fallbackTodoPrompt({ title: it.title, desc: it.desc, images: n.images.length })
          // 고르는 사이 줄이 밀렸을 수 있다 — 다시 찾아 맞을 때만 남긴다
          const again = lineOf({ line: it.line, title: it.title })
          let id: string | null = it.note ?? null
          if (made && again) { const r = noteWrite(bot.abs, again.line, { prompt }); if (r) { id = r.id; h.todoSent(bot.id, r.items) } }
          return json(200, { id, prompt, generated: !!made, fallback: !made, images })
        }
      }
      // TP-7 · 끝난 줄 접기 — GET 은 수만 · POST 는 옮긴다(undated = 날짜 없는 끝난 줄도 · 사람이 누른 첫 이전)
      if (sub === 'todo' && seg[4] === 'fold' && m === 'GET') return json(200, todoFoldPeek(bot.abs))
      if (sub === 'todo' && seg[4] === 'fold' && m === 'POST') { const b = await body(); const moved = todoFold(bot.abs, b.undated === true); const items = readTodo(bot.abs); h.todoSent(bot.id, items); if (moved) h.broadcast({ ev: 'files', botId: bot.id }); return json(200, { moved, past: todoFoldPeek(bot.abs), items }) }
      if (sub === 'todo' && m === 'POST') { const b = await body(); const due = b.due && /^\d{4}-\d{2}-\d{2}$/.test(String(b.due)) ? String(b.due) : undefined; h.todoAdd(bot, String(b.title), String(b.desc ?? ''), 'me', false, String(b.section ?? ''), due ? { due } : {}); return json(200, h.todo(bot)) }
      if (sub === 'files') return json(200, tree(bot.abs, Number(url.searchParams.get('depth') ?? 2)))
      if (sub === 'ls') {
        // 폴더 항목에 «하네스 있음» · «봇 있음(id)» · 1단계 역할을 붙인다 — 피커와 우클릭 «여기서 시작» 이 쓴다
        const rel = url.searchParams.get('dir') ?? ''; try { guard(roots(bot), join(bot.abs, rel)) } catch { return json(403, { error: '루트 밖 폴더는 목록을 보여 주지 않아요' }) }
        return json(200, listDir(bot.abs, rel, url.searchParams.get('all') === '1').map((n) => { if (!n.dir) return n; const vrel = bot.rel ? `${bot.rel}/${n.rel}` : n.rel; return { ...n, harness: reg.hasHarness(join(bot.abs, n.rel)), botId: reg.botByRel(vrel)?.id, role: vrel.includes('/') ? undefined : (globParents(reg.rules.roles.active).includes(vrel) ? 'active' : roleOf(reg.rules, vrel) ?? undefined) } }))
      }
      if (sub === 'dirs') {
        // 폴더만 평평하게 — 피커의 «폴더 찾기» 색인. 파일을 세지 않으므로 tree(…,4) 보다 훨씬 깊고 넓다
        const depth = Math.min(8, Math.max(1, Number(url.searchParams.get('depth') ?? 6)))
        return json(200, allDirs(bot.abs, depth).map((n) => { const vrel = bot.rel ? `${bot.rel}/${n.rel}` : n.rel; return { ...n, harness: reg.hasHarness(join(bot.abs, n.rel)), botId: reg.botByRel(vrel)?.id, role: vrel.includes('/') ? undefined : (globParents(reg.rules.roles.active).includes(vrel) ? 'active' : roleOf(reg.rules, vrel) ?? undefined) } }))
      }
      if (sub === 'rename' && m === 'POST') { const b = await body(); const abs = guard(roots(bot), join(bot.abs, String(b.rel))); const to = renameEntry(abs, String(b.name)); h.broadcast({ ev: 'files', botId: bot.id }); return json(200, { rel: relative(bot.abs, to) }) }
      if (sub === 'upload' && m === 'POST') {
        // 원격 기기에서 올린 파일 — <봇 폴더>/첨부/ 에 저장 (덮어쓰지 않음, 25MB 상한)
        const chunks: Buffer[] = []; let total = 0
        for await (const c of req) { total += (c as Buffer).length; if (total > 40 * 1024 * 1024) return json(413, { error: '너무 커요 (25MB 상한)' }); chunks.push(c as Buffer) }
        const b = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { name?: string; data?: string; note?: boolean }
        const name = String(b.name ?? 'file').replace(/[\/\\:\u0000-\u001f]/g, '_').slice(0, 120)
        const buf = Buffer.from(String(b.data ?? ''), 'base64')
        if (buf.length > 25 * 1024 * 1024) return json(413, { error: '너무 커요 (25MB 상한)' })
        if (b.note === true) return json(200, h.note.image(name.replace(/^\.+/, '') || 'file', buf))   // NT · 하루 노트에 붙인 사진은 노트 폴더의 `첨부/` 로
        const dir = join(bot.abs, '첨부'); if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
        let rel = `첨부/${name}`; let i = 2   // 같은 이름이면 `_2`, `_3` … — 덮어쓰지 않는다 (N-3)
        while (existsSync(join(bot.abs, rel))) { const dot = name.lastIndexOf('.'); rel = `첨부/${dot > 0 ? name.slice(0, dot) : name}_${i++}${dot > 0 ? name.slice(dot) : ''}` }
        writeFileSync(join(bot.abs, rel), buf)
        h.broadcast({ ev: 'files', botId: bot.id })
        return json(200, { rel, abs: join(bot.abs, rel), size: buf.length })
      }
      if (sub === 'recent') return json(200, recent(bot.abs, 14))
      /**
       * 미리보기(마우스 오버) 전용 읽기 — 🔴 **없어도 200 이다.**
       *
       * `/file` 은 «열기» 의 길이라 없는 파일에 404 가 맞다. 하지만 오버 미리보기는 **곁다리 읽기**다 —
       * 404 가 나면 브라우저 콘솔에 빨간 줄이 남고(끌 수 없다), 스모크의 «페이지 오류 0» 계약이 깨지며,
       * 무엇보다 사람에게는 아무 일도 아니다. 그래서 여기서는 «없음» 도 정상 응답으로 답한다.
       * ⚠ 이름은 **NFC 로 맞춘다** — 맥에서 온 경로는 자모가 풀려(NFD) 오는 일이 있어 같은 이름이
       *    디스크와 안 맞는다(실측: 오버 한 번에 404). 레지스트리도 같은 자리에서 NFC 로 맞춘다.
       * ⛔ 앞부분만 준다(4KB) — 카드에 12줄만 그린다.
       */
      if (sub === 'peek' && m === 'GET') {
        const rel = url.searchParams.get('rel') ?? ''
        let abs: string
        try { abs = resolveNFDeep('/', docPath(bot, join(bot.abs, rel)).slice(1)) } catch { return json(200, { kind: 'none' }) }
        if (!exists(abs)) return json(200, { kind: 'none' })
        const kind = kindOf(abs)
        const st = statSync(abs)
        // ⚠ `mtime` 도 함께 준다 — 열려 있는 문서가 «바뀌었나 · 사라졌나» 를 **404 없이** 물어보는 길이다
        const meta = { kind, mtime: st.mtimeMs, size: st.size }
        // RF · 그림·PDF 도 판(크기+수정 시각)으로 «바뀌었나» 를 답한다 — 없으면 문서 창이 늘 건너뛰어 덜 쓰인 판이 흰 판으로 남았다
        if (kind !== 'text' && kind !== 'canvas') return json(200, { ...meta, ver: rawEtag(st.size, st.mtimeMs) })
        const r = readText(abs)
        return json(200, { ...meta, ver: fileVer(abs), text: r.text.slice(0, 4096) })
      }
      if (sub === 'file' && m === 'GET') {
        // ⚠ 한글 이름은 NFC/NFD 두 벌로 산다 — **있는 쪽**을 찾아 준다(`resolveNF` 머리말)
        // RO · 비밀 자리는 오류가 아니라 상태로 답한다(200) — 화면이 «열지 않는 파일이에요» 카드를 그린다
        let abs: string
        try { abs = resolveNFDeep('/', docPath(bot, join(bot.abs, url.searchParams.get('rel') ?? '')).slice(1)) } catch (e) { if (e instanceof SecretPath) return json(200, { kind: 'locked', rel: url.searchParams.get('rel') }); throw e }
        if (!exists(abs)) return json(404, { error: '없는 파일' })
        const kind = kindOf(abs)
        // ⚠ 캔버스도 **글로 내려보낸다** — 화면이 JSON 을 읽어 노드를 그린다(원문으로 그리지는 않는다)
        // DA · 화면이 든 판(`v`)과 같으면 글은 안 보낸다 — 한 번 받은 문서는 «그대로» 한 줄로 끝난다(충돌 사본 목록은 늘 새로)
        if (kind === 'text' || kind === 'canvas') { const q = url.searchParams.get('rel') ?? ''; const ver = fileVer(abs); const clashes = h.clashes.of(bot.id, q).map((c) => c.copy); if (url.searchParams.get('v') === ver) return json(200, { same: true, kind, rel: q, ver, clashes }); const r = readText(abs); return json(200, { kind, rel: q, text: r.text, truncated: r.truncated, size: statSync(abs).size, mtime: statSync(abs).mtimeMs, ver, clashes }) }
        // RF · 그림·PDF 에도 판을 준다(원본 판 표식과 같은 값) — 화면이 원본 주소에 붙여, 파일이 바뀌면 새로 받는다
        { const st = statSync(abs); return json(200, { kind, rel: url.searchParams.get('rel'), size: st.size, mtime: st.mtimeMs, ver: rawEtag(st.size, st.mtimeMs) }) }
      }
      /**
       * 저장 (BF) — 문서 창은 연 판(`base`)을 함께 보낸다. 디스크가 그새 바뀌었으면 원본은 그대로 두고 내 글을 «충돌 사본» 으로
       * 옆에 두고 `{ ok:false, conflict }` 로 알린다. 글이 디스크와 같으면 쓰지 않는다(`docSave.ts` 머리말).
       * ⚠ 쓰기는 **봇 폴더 안** 과 **볼트 밖(루트 밖)** 만 — 볼트 안·폴더 밖 문서는 읽기만이다(`inBot`).
       *    RO · 루트 밖은 2026-12-12 Dave 카드 «고칠 수 있게»: 비밀 자리는 막고(`docPath`), 덮기 전에 지금 판을 남긴다(`keepPrev`).
       */
      if (sub === 'file' && m === 'POST') {
        const b = await body(); const rel = String(b.rel ?? '')
        // ⚠ 한글 이름은 NFC/NFD 두 벌로 산다 — 읽을 때와 **같은 파일**에 쓴다(안 그러면 판이 늘 «없음» 이라 매번 충돌이 난다)
        const target = resolve(bot.abs, rel)
        const rootOut = outOfVault(target) && relUnder(bot.abs, target) === null
        let abs: string
        try { abs = resolveNFDeep('/', (rootOut ? docPath(bot, target) : inBot(bot.abs, rel)).slice(1)) } catch (e) { return json(403, { error: (e as Error).message }) }
        if (rootOut && typeof b.base === 'string' && exists(abs) && fileVer(abs) === b.base && fileVer(abs) !== verOf(String(b.text ?? ''))) keepPrev(abs)
        /**
         * 🔴 BJ · **판(`base`) 없는 저장은 거절한다** — 스크립트·검사만 `force:true` 로 쓴다.
         *    BF(v163)는 새 화면이 판을 보내게 했지만, 호스트를 올려도 **이미 떠 있던 화면은 옛 코드 그대로** 돌며 판 없이 썼다.
         *    그 화면들이 막히지 않으면 호스트를 올린 뒤에도 뒤바뀜이 난다. 옛 화면은 이제 «저장 실패» 를 보고, 다시 읽으면(BJ 자동 새로고침) 새 코드가 된다.
         */
        if (typeof b.base !== 'string' && b.force !== true) return json(428, { error: '화면이 옛 판이라 저장하지 않았어요 — 새로고침하면 새 판으로 저장돼요' })
        const r = saveDoc({ botId: bot.id, botAbs: bot.abs, rel, abs, text: String(b.text ?? ''), base: typeof b.base === 'string' ? b.base : undefined, book: h.clashes })
        if (!(r.ok && r.same)) h.broadcast({ ev: 'files', botId: bot.id })
        if (r.ok && !rootOut) h.day.docs.touch(bot.id, relative(bot.abs, target))   // UN · 문서에 적은 할 일이 바로 목록에 선다
        // ⚠ 충돌은 **오류가 아니라 상태**로 답한다(200) — 409 를 주면 브라우저 콘솔에 끌 수 없는 빨간 줄이 남는다(`peek` 과 같은 이유)
        return json(200, r)
      }
      /**
       * 충돌 사본 정리 (BF) — 배너의 «내 글로 바꾸기»(mine) · «지금 파일 유지»(theirs). 장부에 있는 사본만 받는다.
       * mine 은 사람이 충돌을 보고 고른 것이라 판을 묻지 않고 쓴다. 쓰고 나면 사본은 휴지통으로.
       */
      if (sub === 'clash' && m === 'POST') {
        const b = await body(); const c = h.clashes.find(bot.id, String(b.copy ?? ''))
        if (!c) return json(404, { error: '이미 정리된 사본이에요' })
        const copyAbs = inBot(bot.abs, c.copy); let ver: string | undefined
        if (b.action === 'mine') { if (!exists(copyAbs)) return json(404, { error: '사본이 없어요' }); const t = readFileSync(copyAbs, 'utf8'); writeText(inBot(bot.abs, c.rel), t); ver = fileVer(inBot(bot.abs, c.rel)) }
        if (exists(copyAbs)) reg.trashPath(relative(reg.root, copyAbs))
        h.clashes.drop(c); h.broadcast({ ev: 'files', botId: bot.id })
        return json(200, { ok: true, ver })
      }
      /**
       * 어느 경로가 실제로 있나 — 채팅 답변의 «경로처럼 보이는 글자» 를 칩으로 만들기 전에 묻는다.
       * 🔴 확인 없이 칩을 만들면 죽은 링크가 대화에 쌓이고, 한 번 눌러 본 사람은 다시 안 누른다.
       * ⚠ 후보는 봇 폴더 기준 상대 경로다. 루트 밖은 `guard` 가 막고 조용히 false 로 답한다.
       */
      /**
       * 🔴 **세 갈래로 찾는다 — 봇 폴더 · 볼트 루트 · 절대** (2026-09-15 Dave: *«채팅 본문에서 폴더 및 파일 칩 …
       *    구현이 안되어 있어»*). 종전에는 봇 폴더 기준 하나뿐이라, 폴더 봇 대화에 흔히 나오는 «볼트 기준
       *    경로»(`3. Area/…`)와 «절대 경로»(`/Users/…`)가 전부 «없음» 이었다 — 칩이 안 뜨던 진짜 이유.
       * ⚠ **폴더도 있음이다** — 파일과 구분해서 돌려준다(폴더 칩은 문서 탭이 아니라 트리를 연다).
       * ⚠ 돌려주는 `rel` 은 **봇 폴더 기준**이다(`../` 가 섞일 수 있다) — 문서·트리 API 가 그걸 그대로 받는다.
       *    `guard` 가 루트 밖을 막으므로 `..` 로 볼트를 벗어날 수는 없다.
       */
      /**
       * 「파일 전후 diff」(루프 6/10) — 세션이 붙잡아 둔 «전» 과 지금 디스크의 «후» 를 함께 준다. 비교는 화면이 한다(core/diff).
       * ⚠ `before === undefined` 는 «모른다»(호스트를 다시 켰거나 상한 밖) — 화면은 그걸 빈 파일로 그리지 말고 말로 한다.
       */
      if (sub === 'diff' && m === 'GET') {
        const p = url.searchParams.get('abs') ?? ''
        const sid = url.searchParams.get('s') ?? ''
        let abs: string
        try { abs = resolveNFDeep('/', docPath(bot, p.startsWith('/') ? p : join(bot.abs, p)).slice(1)) } catch { return json(404, { error: '열 수 없는 자리' }) }
        const after = exists(abs) && kindOf(abs) === 'text' ? readText(abs).text : exists(abs) ? undefined : null
        const before = h.sessions.before(sid, abs)
        return json(200, { rel: relative(bot.abs, abs), before, after, known: before !== undefined })
      }
      if (sub === 'exists' && m === 'POST') {
        const b = await body()
        const rels = (Array.isArray(b.rels) ? b.rels : []).slice(0, 40).map(String)
        const out: Record<string, { rel: string; dir: boolean; matches?: string[]; out?: boolean; locked?: boolean } | false> = {}
        for (const c of rels) {
          const at = c.startsWith('/') || c.startsWith('~/') ? [c] : [join(bot.abs, c), join(reg.root, c)]
          const tries = c.includes('/') && !/\.md$/i.test(c) ? at.flatMap((x) => [x, `${x}.md`]) : at   // UN · 자리까지 적은 인용 `[[2. Area/메일/readme]]` 은 확장자가 없다
          out[c] = false
          for (const t of tries) {
            try {
              const abs = resolveNFDeep('/', docPath(bot, t).slice(1))
              if (!exists(abs)) continue
              // RO · 볼트 밖이면 `out` — 칩이 점선 + ↗ 로 선다
              out[c] = { rel: relative(bot.abs, abs), dir: statSync(abs).isDirectory(), ...(outOfVault(abs) ? { out: true } : {}) }
              break
            } catch (e) {
              // RO · 비밀 자리 — 있으면 자물쇠 칩으로만 선다(내용은 안 보낸다)
              if (e instanceof SecretPath) { const a = resolve(t.startsWith('~/') ? join(homedir(), t.slice(2)) : t); if (exists(a)) { out[c] = { rel: relative(bot.abs, a), dir: false, out: true, locked: true }; break } }
            }
          }
          // 파일명만(«설명서.pdf») — 봇 폴더 → 참조 폴더 → 볼트 전체 순으로 찾는다. 여럿이면 목록을 돌려주고 화면이 고르게 한다 (G)
          if (!out[c] && !c.includes('/')) {
            const found: string[] = []
            // K-1 · 위키링크 `[[노트]]` 는 확장자를 안 쓴다 — 이름 그대로 없으면 `노트.md` 로도 찾는다
            const names = extname(c) ? [c] : [c, `${c}.md`]
            // 🔴 볼트를 매번 훑지 않는다 — 표에서 찾는다(host/nameIndex · 10/18 파일 칸 느림의 원인)
            for (const base of [bot.abs, ...(bot.repo ? [bot.repo] : []), reg.root]) { for (const n of names) for (const f of await h.names.find(base, n)) if (!found.includes(f)) found.push(f); if (found.length) break }
            if (found.length) out[c] = { rel: relative(bot.abs, found[0]), dir: false, matches: found.map((f) => relative(bot.abs, f)) }
          }
        }
        return json(200, out)
      }
      /**
       * 기본 앱으로 열기 — 🔴 **여는 주체는 언제나 호스트(메인 맥)다.**
       *    폰에서 눌러도 미리보기는 **메인에서** 뜬다. 그래서 화면이 원격일 때는 이름을 «메인 맥에서 열기»
       *    로 바꾸고 «이 기기로 내려받기» 를 함께 준다 — 안 그러면 눌러도 아무 일이 없는 것처럼 보인다.
       * ⛔ 임의 경로를 열지 않는다 — `guard` 가 봇 폴더 밖을 막는다.
       */
      if (sub === 'open' && m === 'POST') {
        const b = await body()
        const abs = docPath(bot, join(bot.abs, String(b.rel ?? '')))
        if (!exists(abs)) return json(404, { error: '없는 파일' })
        if (process.platform !== 'darwin') return json(400, { error: '메인이 맥일 때만 열 수 있어요' })
        execFile('/usr/bin/open', [abs], () => {})
        return json(200, { ok: true })
      }
      /**
       * Finder 에서 보기 — **열지 않고 위치를 보여 준다**(`open -R`).
       * ⚠ 「기본 앱으로 열기」와 다른 일이다: 저것은 파일을 열고, 이것은 **그 파일이 어디 있는지** 보여 준다.
       *    파일을 옮기거나 다른 앱에 끌어다 놓으려는 사람이 원하는 것은 늘 이쪽이다.
       */
      if (sub === 'reveal' && m === 'POST') {
        const b = await body()
        const abs = docPath(bot, join(bot.abs, String(b.rel ?? '')))
        if (!exists(abs)) return json(404, { error: '없는 파일' })
        if (process.platform !== 'darwin') return json(400, { error: '메인이 맥일 때만 열 수 있어요' })
        execFile('/usr/bin/open', ['-R', abs], () => {})
        return json(200, { ok: true })
      }
      /**
       * 새 노트 · 새 폴더 — 봇 폴더 **안**에서 만든다(`guard`).
       * ⚠ `.md` 는 **자동으로 붙인다** — 사람이 확장자를 기억하게 하지 않는다. 다른 확장자를 직접 쓰면 그대로 둔다.
       * ⚠ 같은 이름이 있으면 `이름 2`, `이름 3` 으로 비킨다 — 덮어쓰기는 되돌릴 수 없다.
       */
      /** UN · `@` 로 인용할 문서 고르기 — 이 폴더 → 볼트 → 보관(docs/PRD.md §4.9). 이름 색인에서 찾는다(볼트를 매번 훑지 않는다) */
      if (sub === 'cite' && m === 'GET') {
        const all = await h.vaultDocs()
        return json(200, rankCites(url.searchParams.get('q') ?? '', all, bot.rel, reg.rules.roles.archive).map((c) => ({ name: c.name, dir: c.dir, tier: c.tier, write: citeText(c.vrel, all), vrel: c.vrel })))
      }
      if (sub === 'new' && m === 'POST') {
        const b = await body()
        const dir = String(b.dir ?? '').replace(/^\/+|\/+$/g, '')
        const folder = b.kind === 'folder'
        let name = String(b.name ?? '').trim().replace(/[/\\]/g, '-')
        if (!name) return json(400, { error: '이름이 비었어요' })
        if (!folder && !/\.[A-Za-z0-9]{1,8}$/.test(name)) name += '.md'
        const rel = freeName(bot.abs, dir, name)
        const abs = inBot(bot.abs, rel)
        if (folder) mkdirSync(abs, { recursive: true })
        else { mkdirSync(join(abs, '..'), { recursive: true }); writeFileSync(abs, '') }
        h.names.touch(); h.broadcast({ ev: 'files', botId: bot.id })
        return json(200, { rel, ...(b.cite && /\.md$/i.test(rel) ? { write: citeText(relative(reg.root, abs), await h.vaultDocs()) } : {}) })
      }
      /** 복제 — 같은 폴더에 «이름 사본». ⛔ 폴더는 통째로(재귀) 복사한다 */
      if (sub === 'copy' && m === 'POST') {
        const b = await body()
        const rel = String(b.rel ?? '')
        const abs = guard(roots(bot), join(bot.abs, rel))
        if (!exists(abs)) return json(404, { error: '없는 파일' })
        const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
        const base = rel.split('/').pop() ?? rel
        const dot = base.lastIndexOf('.')
        const stem = dot > 0 ? base.slice(0, dot) : base
        const ext = dot > 0 ? base.slice(dot) : ''
        const to = freeName(bot.abs, dir, `${stem} 사본${ext}`)
        cpSync(abs, inBot(bot.abs, to), { recursive: true })
        h.broadcast({ ev: 'files', botId: bot.id })
        return json(200, { rel: to })
      }
      /**
       * 휴지통으로 — 트리에서 고른 것을 **여럿 한꺼번에** 치운다.
       *
       * 🔴 **지우지 않고 옮긴다** — 볼트 안 `.folderbot/trash/` 로 간다(`registry.trashPath` 머리말).
       *    되돌리기(⌘Z)가 이걸 다시 제자리로 돌린다.
       * ⚠ 대상은 **이 봇 폴더 안**이어야 한다(`inBot`) — `guard(roots)` 는 볼트 루트까지 통과시키므로
       *    지우는 일에는 넓다(실제로 `../..` 가 뚫렸던 자리).
       * ⚠ 하나가 실패해도 **나머지는 계속한다** — 여럿을 고른 사람에게 «아무것도 안 됐다» 는 최악이다.
       */
      if (sub === 'trash' && m === 'POST') {
        const b = await body()
        const rels = (Array.isArray(b.rels) ? b.rels : [b.rel]).map((x: unknown) => String(x ?? '')).filter(Boolean)
        if (!rels.length) return json(400, { error: '고른 것이 없어요' })
        const to: string[] = []; const failed: string[] = []
        for (const rel of rels) {
          try { inBot(bot.abs, rel); to.push(reg.trashPath(relative(reg.root, join(bot.abs, rel)))) } catch { failed.push(rel) }
        }
        h.broadcast({ ev: 'files', botId: bot.id })
        return json(200, { to, failed })
      }
      /**
       * 옮기기 — 트리에서 끌어다 놓기(A7)와 «여기로 옮기기»(A6) 가 같이 쓴다.
       * ⚠ 목적지도 **봇 폴더 안**이어야 하고, **자기 자신 안으로는 못 옮긴다**(폴더를 자기 자손으로 넣으면 사라진다).
       * ⚠ 같은 이름이 있으면 `freeName` 으로 비킨다 — 끌어 놓기 한 번에 덮어쓰기는 없다.
       */
      if (sub === 'move' && m === 'POST') {
        const b = await body()
        const dir = String(b.dir ?? '').replace(/^\/+|\/+$/g, '')
        const dirAbs = inBot(bot.abs, dir)
        if (!exists(dirAbs)) return json(404, { error: '없는 폴더' })
        const rels = (Array.isArray(b.rels) ? b.rels : [b.rel]).map((x: unknown) => String(x ?? '')).filter(Boolean)
        const moved: { from: string; to: string }[] = []; const failed: string[] = []
        for (const rel of rels) {
          try {
            const from = inBot(bot.abs, rel)
            if (dirAbs === from || dirAbs.startsWith(from + sep)) throw new Error('자기 안으로는 못 옮겨요')
            if (join(from, '..') === dirAbs) { moved.push({ from: rel, to: rel }); continue }
            const to = freeName(bot.abs, dir, rel.split('/').pop() ?? rel)
            reg.movePath(relative(reg.root, from), relative(reg.root, inBot(bot.abs, to)))
            moved.push({ from: rel, to })
          } catch { failed.push(rel) }
        }
        h.broadcast({ ev: 'files', botId: bot.id })
        return json(200, { moved, failed })
      }
      // 원격 기기가 «내 사본이 호스트와 같은가» 를 재는 자 — 크기 · 앞 64KB 해시 (E · desktop/localfs.js 와 같은 식)
      /**
       * 참조 폴더 (BC · 2026-09-27) — 파일 영역 «＋참조 폴더» · 문서 띠 «참조 폴더로 추가» 가 쓴다. `{ path }` 는 더하기,
       * `{ path, remove: true }` 는 빼기. 🔴 세션 작업 폴더는 안 바뀐다(`--add-dir` 로만 붙는다) — 아래 `/repo` 와 다르다.
       */
      if (sub === 'refs' && m === 'POST') { const b = await body(); try { const p2 = String(b.path ?? ''); const nb = b.remove ? reg.removeRef(bot.id, p2) : reg.addRef(bot.id, p2); h.afterBotsChanged(); return json(200, { ok: true, refs: nb.refs ?? [] }) } catch (e) { return json(400, { error: (e as Error).message }) } }
      // 코드 리포 (`.bot.yml repo` = 코드 세션의 cwd) — D 가 한때 참조 폴더로 썼던 길. 빈 path 면 푼다
      if (sub === 'repo' && m === 'POST') { const b = await body(); try { const nb = reg.setRepo(bot.id, String(b.path ?? '')); h.afterBotsChanged(); return json(200, { ok: true, repo: nb.repo ?? null }) } catch (e) { return json(400, { error: (e as Error).message }) } }
      if (sub === 'stat' && m === 'GET') { const abs = resolveNFDeep('/', docPath(bot, join(bot.abs, url.searchParams.get('rel') ?? '')).slice(1)); if (!exists(abs)) return json(404, { error: '없는 파일' }); const st = statSync(abs); return json(200, { size: st.size, mtime: st.mtimeMs, head: headHash(abs), vaultRel: relative(reg.root, abs), ...(outOfVault(abs) ? { abs } : {}) }) }
      /**
       * M-3 · 파일 목록(재귀) — 원격 기기가 «폴더째 받기» 전에 개수·용량을 알고 확인창을 띄우고, 사본이 신선한지(size+head) 대조한다.
       * 폴더가 아니면 그 파일 하나. 5000개에서 자른다(`truncated`) — 그보다 크면 폴더째 복사가 아니라 압축이 맞다.
       */
      if (sub === 'manifest' && m === 'GET') {
        const relQ = url.searchParams.get('rel') ?? ''
        const abs = resolveNFDeep('/', docPath(bot, join(bot.abs, relQ)).slice(1)); if (!exists(abs)) return json(404, { error: '없는 파일' })
        const out: { rel: string; size: number; mtime: number; head: string }[] = []; let truncated = false
        const walk = (dir: string, r: string) => { for (const e of readdirSync(dir, { withFileTypes: true })) { if (out.length >= 5000) { truncated = true; return } if (e.name.startsWith('.')) continue; const a = join(dir, e.name); const rr = r ? `${r}/${e.name}` : e.name; if (e.isDirectory()) walk(a, rr); else { const st = statSync(a); out.push({ rel: rr, size: st.size, mtime: st.mtimeMs, head: headHash(a) }) } } }
        const st = statSync(abs)
        if (st.isDirectory()) walk(abs, ''); else out.push({ rel: '', size: st.size, mtime: st.mtimeMs, head: headHash(abs) })
        return json(200, { dir: st.isDirectory(), name: basename(abs), files: out, total: out.reduce((a, f) => a + f.size, 0), truncated })
      }
      /** M-3 · 폴더를 zip 으로 — 폰의 «공유…» 와 브라우저 내려받기. macOS·Linux 의 /usr/bin/zip 을 스트리밍한다(디스크에 안 남긴다) */
      if (sub === 'zip' && m === 'GET') {
        const relQ = url.searchParams.get('rel') ?? ''
        const abs = resolveNFDeep('/', docPath(bot, join(bot.abs, relQ)).slice(1)); if (!exists(abs)) return json(404, { error: '없는 폴더' })
        const name = basename(abs)
        res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}.zip`, 'cache-control': 'no-store' })
        const z = spawnZip(dirname(abs), name); z.stdout.pipe(res); z.on('error', () => { try { res.end() } catch { /* */ } }); req.on('close', () => { try { z.kill() } catch { /* */ } })
        return
      }
      /**
       * DZ · 채팅 속 미리보기의 작은 그림 (`thumb.ts` 머리말). 화면은 머리말 토큰으로 받아 blob 으로 그린다 — 주소에 토큰을 싣는 길(`queryTokenOk`)을 늘리지 않는다.
       * ⚠ 곁다리 읽기라 «없는 파일 · 못 만드는 파일» 도 404 가 아니라 204 다(`peek` 와 같은 까닭 — 콘솔의 빨간 줄). 어느 쪽인지는 `x-thumb` 이 말한다.
       */
      if (sub === 'thumb' && m === 'GET') {
        const no = (why: 'gone' | 'none') => { res.writeHead(204, { 'x-thumb': why, 'cache-control': 'no-store' }); res.end() }
        let abs: string
        try { abs = resolveNFDeep('/', docPath(bot, join(bot.abs, url.searchParams.get('rel') ?? '')).slice(1)) } catch { return no('gone') }
        if (!exists(abs) || !statSync(abs).isFile()) return no('gone')
        const f = await thumbOf(abs)
        if (!f) return no('none')
        res.writeHead(200, { 'content-type': f.endsWith('.png') ? 'image/png' : 'image/jpeg', 'cache-control': 'private, max-age=600', 'content-length': String(statSync(f).size) }); stream(f).on('error', () => res.destroy()).pipe(res); return
      }
      /** DA · 원본 — 판 표식으로 «그대로면 304» · 조각(Range)으로 큰 PDF 첫 쪽부터 (`rawServe.ts` 머리말) */
      if (sub === 'raw') {
        const rel = url.searchParams.get('rel') ?? '', from = url.searchParams.get('from')
        const at = (dir: string) => resolveNFDeep('/', docPath(bot, join(bot.abs, dir, rel)).slice(1))
        /**
         * NT · BK · md 안의 그림 경로 — **그 글이 있는 폴더 기준이 먼저**, 없으면 봇 폴더 맨 위 기준(이 앱의 붙여넣기가 넣는 `첨부/…`).
         * 마크다운 · 옵시디언 · VS Code 가 모두 글 기준이다. 거꾸로 두면 두 자리에 같은 이름이 있을 때 엉뚱한 그림이 뜬다. `/` 로 시작하면 봇 폴더 기준 하나만.
         */
        let abs = ''
        if (from && !rel.startsWith('/')) { try { const a = at(dirname(from)); if (exists(a)) abs = a } catch { /* 못 여는 자리 — 봇 폴더 기준으로 */ } }
        if (!abs) abs = at('')
        if (!exists(abs)) return json(404, { error: 'none' })
        const st = statSync(abs); const ct = mime(abs)
        /** DL · 문서 칸 틀(`nav=1`)로 여는 html 에만 링크 스크립트를 끼운다 — 받기·«이 기기에서 열기» 주소는 원본 그대로 (`core/docLink.ts`) */
        const nav = url.searchParams.get('nav') === '1' && /^text\/html\b/i.test(ct) && st.size <= 8 * 1024 * 1024
        const tag = nav ? rawEtag(st.size, st.mtimeMs).replace(/"$/, '-n"') : rawEtag(st.size, st.mtimeMs)
        const head: Record<string, string> = { 'content-type': ct, 'cache-control': 'private, no-cache', etag: tag, 'last-modified': new Date(st.mtimeMs).toUTCString(), ...(nav ? {} : { 'accept-ranges': 'bytes' }), ...rawGuard(ct) }
        if (etagHit(req.headers['if-none-match'], tag)) { res.writeHead(304, head); res.end(); return }
        if (nav) { const b = Buffer.from(withDocLinkScript(readFileSync(abs, 'utf8')), 'utf8'); res.writeHead(200, { ...head, 'content-length': String(b.length) }); res.end(req.method === 'HEAD' ? undefined : b); return }
        const ir = req.headers['if-range']
        const rg = ifRangeOk(Array.isArray(ir) ? ir[0] : ir, tag, st.mtimeMs) ? parseRange(req.headers.range, st.size) : null   // 바뀐 파일이면 조각 대신 전체
        // ⚠ pipeline — 크롬 PDF 보기가 받다 끊으면 읽던 파일을 닫고, 그새 파일이 지워져도 호스트가 죽지 않는다
        const send = (s: ReturnType<typeof stream>) => pipeline(s, res, () => { /* 끊김 — 정리는 pipeline 이 한다 */ })
        if (rg === 'bad') { res.writeHead(416, { ...head, 'content-range': `bytes */${st.size}` }); res.end(); return }
        if (rg) { res.writeHead(206, { ...head, 'content-range': `bytes ${rg.start}-${rg.end}/${st.size}`, 'content-length': String(rg.end - rg.start + 1) }); send(stream(abs, rg)); return }
        res.writeHead(200, { ...head, 'content-length': String(st.size) }); send(stream(abs)); return
      }
      // AA-1 · 목록에는 **사람 말 · 다음 실행 · 오류**가 함께 간다 — 원시 cron 만 보여 주던 것이 사고를 못 보게 했다
      if (sub === 'routines' && !seg[4] && m === 'GET') return json(200, h.routines.decorate(bot.id, bot.routines).map((r) => ({ ...r, when: describeCron(r.cron) })))
      /**
       * 🔴 **저장 시점에도 같은 검증을 한다** (AA-1). 종전에는 검증 없이 통째로 덮어써서 `cron: "20"` 이 그대로
       *    파일에 들어갔고, 스케줄러가 그 예외를 삼켜 **한 번도 안 도는 루틴**이 화면에 멀쩡히 살아 있었다.
       *    파싱이 안 되면 **400 으로 막고 무엇이 잘못됐는지와 고친 예를 함께** 돌려준다.
       */
      if (sub === 'routines' && !seg[4] && m === 'PUT') {
        const b = await body()
        const list = Array.isArray(b.routines) ? (b.routines as RoutineDef[]) : []
        const bad: { name: string; cron: string; error: string }[] = []
        const clean = list.map((r) => {
          const name = String(r?.name ?? '').trim()
          const when = String(r?.cron ?? '').trim()
          const v = parseWhen(when)                    // 사람 말도 여기서 cron 이 된다 — 화면과 봇이 같은 문을 쓴다
          if (!v.ok) { bad.push({ name, cron: when, error: 'ask' in v ? v.ask.q : v.error }); return null }
          // CR · 지난 한 번짜리는 이미 저장돼 있던 값(끝난 루틴)일 때만 둔다 — 새로 넣는 지난 시각은 조용히 «끝남» 이 된다
          if (v.past && !sameOnce(v.cron, bot.routines.find((x) => x.name === name)?.cron)) { bad.push({ name, cron: when, error: `${v.text.replace(/ 한 번$/, '')} — 이미 지난 시각이에요` }); return null }
          return stripRuntime({ ...r, name, cron: v.cron })
        })
        if (bad.length) return json(400, { error: '주기를 못 읽었어요', bad, examples: WHEN_EXAMPLES })
        const prevR = bot.routines.map(stripRuntime)
        reg.saveRoutines(bot, clean.filter(Boolean) as RoutineDef[]); h.afterBotsChanged()   // BK · 오케스트레이터는 .claude/routines.yml · 다시 읽어 확인
        // RB-5 · 화면에서 바꾼 것도 변경 기록과 그 폴더 CLAUDE.md 루틴 구역에 남긴다(폴더 봇이 알게)
        for (const c of diffRoutines(prevR, (reg.bot(bot.id)?.routines ?? []).map(stripRuntime))) h.routineNotes.record({ at: Date.now(), botId: bot.id, routine: c.routine, actor: '화면', what: c.what, ...(c.before ? { before: c.before } : {}), ...(c.after ? { after: c.after } : {}) })
        h.routineNotes.sync(reg.bots())
        const saved = reg.bot(bot.id)?.routines ?? []
        return json(200, { ok: true, routines: h.routines.decorate(bot.id, saved).map((r) => ({ ...r, when: describeCron(r.cron), confirm: confirmLine(r.cron) })) })
      }
      /** AA-3 · 「언제」 한 줄을 미리 읽어 본다 — 화면이 타이핑하는 동안 「다음 실행」을 보여 주는 문 */
      if (sub === 'routines' && seg[4] === 'when' && m === 'POST') { const b = await body(); const v = parseWhen(String(b.when ?? '')); return json(200, v.ok ? { ok: true, cron: v.cron, text: v.text, confirm: confirmLine(v.cron) } : 'ask' in v ? { ok: false, ask: v.ask } : { ok: false, error: v.error, examples: v.examples }) }
      /** AA-4 · 「지금 한 번 돌려보기」 — 저장 직후 동작을 사람이 확인할 수 있어야 한다(이번 사고는 그게 없어서 이틀을 몰랐다) */
      if (sub === 'routines' && seg[4] === 'run' && m === 'POST') {
        const b = await body(); const name = String(b.name ?? '')
        const r = (reg.bot(bot.id)?.routines ?? []).find((x) => x.name === name)
        if (!r) return json(404, { error: '그 이름의 루틴이 없어요' })
        const v = cronOk(r.cron)
        h.runRoutine(reg.bot(bot.id)!, r)
        return json(200, { ok: true, ran: name, warn: v.ok ? null : `주기는 아직 안 서요 — ${v.error}` })
      }
      if (sub === 'config' && m === 'PUT') { const b = await body(); const cfg = reg.botConfig(bot.abs); Object.assign(cfg, b); reg.saveBotConfig(bot.abs, cfg); h.afterBotsChanged(); return json(200, { ok: true }) }
    }
    if (seg[1] === 'sessions' && seg[2]) {
      const r = h.sessions.get(seg[2]); if (!r) return json(404, { error: '그런 대화가 없어요' })
      const bot = botOf(r.botId); const sub = seg[3]
      if (!sub && m === 'DELETE') { h.dropSession(r.id); return json(200, { ok: true }) }
      if (sub === 'chat') {
        const info = h.sessions.info(r); const items = r.items.slice(-800)
        // CF-1 · 화면이 든 판과 같으면 «그대로» 만 — 다시 붙을 때 안 바뀐 대화를 다시 보내지 않는다
        const ver = chatVer(items, info.state, info.lastActivity, info.pending.length)
        // EA · 맡긴 일 목록은 «그대로» 일 때도 함께 보낸다 — 도구 횟수처럼 대화 끝 몇 줄에 안 드러나는 변화가 있다(다시 붙을 때 이 길로 맞춘다)
        const tasks = h.sessions.tasksOf(r.id)
        if (url.searchParams.get('v') === ver) return json(200, { same: true, ver, info, tasks })
        return json(200, { info, items, ver, tasks })
      }
      /**
       * EA · 맡긴 일(서브에이전트·뒤에서 도는 셸) — 목록 · 하나 멈추기 · 서브에이전트가 쓴 글.
       * 🔴 작업 id 는 `validTaskId` 를 통과해야 한다(글자·숫자·`_`·`-`). 통과해도 **이 세션이 아는 작업**일 때만 받는다.
       * 🔴 기록 파일 경로는 호스트가 만든다(`subTranscript.ts`) — 화면이 준 글자는 경로에 안 들어간다.
       */
      if (sub === 'tasks') {
        if (!seg[4] && m === 'GET') return json(200, { tasks: h.sessions.tasksOf(r.id) })
        let tid = ''; try { tid = decodeURIComponent(seg[4] ?? '') } catch { tid = '' }
        if (!validTaskId(tid)) return json(400, { error: '작업 id 가 이상해요' })
        const task = h.sessions.tasksOf(r.id).find((t) => t.taskId === tid)
        if (seg[5] === 'stop' && m === 'POST') {
          try { return json(200, { ok: true, task: await h.sessions.stopTask(r, tid) }) } catch (e) { return json(task ? 409 : 404, { error: (e as Error).message }) }
        }
        if (seg[5] === 'transcript' && m === 'GET') {
          const known = !!task || r.items.some((it) => it.kind === 'subagent' && it.taskId === tid)
          if (!known) return json(404, { error: '이 대화의 작업이 아니에요' })
          return json(200, await readSubTranscript(subTranscriptFile(r.cwd, task?.cliSid ?? r.cliSessionId, tid)))
        }
        return json(404, { error: 'not found' })
      }
      // OT · 다른 프로젝트로 옮기기 — `to` 는 봇 id · `inbox`(프로젝트 없음) · 오케스트레이터(되돌릴 때). 할 일의 대화면 할 일이 함께 간다(`only` 면 대화만)
      // OT · 대화를 할 일로 남기기 · 프로젝트 제안에 답하기
      if (sub === 'keep' && m === 'POST') { const b = await body(), day = b.day === null ? null : /^\d{4}-\d{2}-\d{2}$/.test(String(b.day ?? '')) ? String(b.day) : undefined; try { return json(200, { ok: true, ...h.keepTalk(r.id, day), info: h.sessions.info(r) }) } catch (e) { return json((e as { code?: number }).code ?? 400, { error: (e as Error).message }) } }
      if (sub === 'guess' && m === 'POST') { const b = await body(); if (!GUESS_DID.includes(b.did as GuessDid)) return json(400, { error: '알 수 없는 답이에요' }); try { return json(200, { ok: true, ...h.answerGuess(r.id, b.did as GuessDid, b.to ? String(b.to) : undefined), info: h.sessions.info(r) }) } catch (e) { return json(400, { error: (e as Error).message }) } }
      if (sub === 'move' && m === 'POST') { const b = await body(); try { return json(200, { ok: true, ...h.moveSession(r.id, String(b.to ?? ''), b.only === true), info: h.sessions.info(r) }) } catch (e) { return json(400, { error: (e as Error).message }) } }
      // CC · 자동화 세션(소통·채널)에 보낸 사람 말은 새 채팅으로 갈라진다 — 화면이 그 세션으로 넘어가게 id 를 돌려준다
      if (sub === 'send' && m === 'POST') { const b = await body(); const sid = h.sendToBot(bot, String(b.text), r.id, undefined, undefined, { client: clientOf(who, b.client) }); return json(200, { ok: true, sessionId: sid }) }
      // CL-1 B · 고쳐 다시 = 되감기 — 못 하면 { ok: false } 로 답하고 화면이 A(이어서 고치기)로 보낸다
      if (sub === 'rewind' && m === 'POST') { const b = await body(); if (h.auth.verdict === 'unreadable' || h.auth.verdict === 'loggedout') return json(200, { ok: false }); return json(200, { ok: h.sessions.rewind(r, bot, String(b.text ?? ''), clientOf(who, b.client)) }) }
      // 호스트 대기열(다른 봇이 보낸 말) 고치기·빼기 — 빈 글이면 뺀다 (2026-10-02)
      /**
       * EC · 끼워 넣기 — 사람이 줄 세워 둔 말(화면이 들고 있다)을 턴을 멈추지 않고 도는 턴에 넣는다. 화면은 그 말을 제 대기 줄에서 **먼저 빼고** 부른다.
       * 200 `{ how: 'steered' | 'sent', sessionId }` — 'sent' 는 누르는 사이 턴이 끝나 보통 말로 나갔다는 뜻이다(두 번 보내지 않는다).
       * 409 — 끼워 넣을 수 없다(Codex · 승인/질문 카드가 걸림). 화면이 그 말을 대기 줄 맨 앞에 되돌린다.
       */
      if (sub === 'queue-steer' && m === 'POST') {
        const b = await body(); const text = typeof b.text === 'string' ? b.text : ''
        if (!text.trim()) return json(400, { error: '빈 말은 끼워 넣을 수 없어요' })
        try { return json(200, { ok: true, ...h.steerSession(bot, r.id, text, clientOf(who, b.client)) }) }
        catch (e) { return e instanceof SteerRefused ? json(409, { error: e.message, why: e.why }) : json(400, { error: (e as Error).message }) }
      }
      if (sub === 'queue-now' && m === 'POST') { const b = await body(); try { h.sessions.nowQueue(r, Number(b.i)); return json(200, { ok: true }) } catch (e) { return json(400, { error: (e as Error).message }) } }
      if (sub === 'queue' && m === 'POST') { const b = await body(); try { return json(200, { queue: h.sessions.editQueue(r, Number(b.i), String(b.text ?? '')) }) } catch (e) { return json(400, { error: (e as Error).message }) } }
      if (sub === 'permission' && m === 'POST') {
        const b = await body()
        // 🔴 질문(AskUserQuestion)은 «허용» 으로 닫지 않는다 — 답은 `/ask` 로 온다. 허용을 받아 주면 답 없이 넘어가거나(보통 질문)
        //    질문이 취소된다(미뤄진 질문). 거부(취소)는 그대로 받는다 (2026-09-25 디자인 검수)
        // ⚠ allow 는 불리언만 — `"false"` 같은 글자가 참으로 읽혀 허용이 나가면 안 된다 (리뷰 · Codex)
        const allow = b.allow === true
        const pend = h.sessions.pendingOf(r.id).find((x) => x.requestId === String(b.requestId))
        // CQ · 이미 끝난(걷힌) 요청에는 아무것도 보내지 않는다 — 죽은 id 로 간 결과가 지금 걸린 질문을 끊었다
        if (!pend) return json(400, { error: '이미 끝난 요청이에요 — 새로 온 카드를 봐 주세요' })
        if (allow && pend.ask) return json(400, { error: '질문은 허용이 아니라 답으로 보내 주세요' })
        h.sessions.respondPermission(r, String(b.requestId), allow, b.always === true); return json(200, { ok: true })
      }
      if (sub === 'ask-seen' && m === 'POST') { h.sessions.seenAsks(r.id); return json(200, { ok: true }) }   // DB · Dave 가 연 ask 세션 — 맨 위에서 내린다
      /**
       * S · 여기까지 읽었다 (2026-09-21 Dave) — 화면이 맨 아래에 닿고 턴이 끝나면 한 번 부른다.
       * ⚠ 같이 그 세션의 **알림도 읽음**으로 넘긴다 — 대화를 다 읽었는데 🔔 에 같은 건이 남아 있으면 배지가 거짓말을 한다(실제로 50 이 쌓였다).
       */
      if (sub === 'read' && m === 'POST') { const b = await body(); h.sessions.markRead(r.id, typeof b.at === 'number' ? b.at : undefined); h.notifier.markReadBySession(r.id); return json(200, { ok: true }) }
      if (sub === 'ask' && m === 'POST') {
        const b = await body()
        // 🔴 답은 **질문에만** 간다 — 종전에는 Bash·Edit 같은 권한 요청 id 를 넣어도 받아서 «허용» 을 보냈다(위 허용 가드를 옆길로 우회 · 리뷰 · Codex)
        const pend = h.sessions.pendingOf(r.id).find((x) => x.requestId === String(b.requestId))
        if (!pend) return json(400, { error: '이미 끝난 질문이에요 — 새로 온 카드에 답해 주세요' })   // CQ
        if (!pend.ask) return json(400, { error: '기다리는 질문이 아니에요' })
        const answers = (b.answers ?? {}) as Record<string, string>
        h.sessions.respondAsk(r, String(b.requestId), answers, cleanAnnotations(b.annotations, answers)); return json(200, { ok: true })
      }
      if (sub === 'interrupt' && m === 'POST') { const b = await body(); h.sessions.interrupt(r, b.by === 'human'); return json(200, { ok: true }) }
      // CL-1 · 멈춰 둔 대기 말 다시 내보내기
      if (sub === 'resume' && m === 'POST') { h.sessions.resume(r); return json(200, { ok: true }) }
      if (sub === 'ack' && m === 'POST') { h.sessions.acknowledge(r); return json(200, { ok: true }) }
      if (sub === 'rename' && m === 'POST') { const b = await body(); h.sessions.rename(r.id, String(b.name)); return json(200, { ok: true }) }
      if (sub === 'hibernate' && m === 'POST') { h.sessions.hibernate(r.id); return json(200, { ok: true }) }
      if (sub === 'settings' && m === 'POST') {
        const b = await body()
        // EB · 모르는 모드는 CLI 인자로 흘려보내지 않는다 · 답에는 «바로 적용됐나»(modeApplied)가 실린다 — 워커의 답을 기다린 뒤 돌려준다
        if (b.permissionMode !== undefined && !isPermMode(b.permissionMode)) return json(400, { error: '모르는 권한 모드예요' })
        await h.sessions.configure(r, { model: b.model === undefined ? undefined : String(b.model), effort: b.effort === undefined ? undefined : String(b.effort), permissionMode: b.permissionMode === undefined ? undefined : (b.permissionMode as PermissionMode) })
        return json(200, h.sessions.info(r))
      }
    }
    return json(404, { error: 'not found' })
  }

  private files = new StaticCache()
  private static(p: string, res: ServerResponse, req?: IncomingMessage): void {
    let rel = normalize(decodeURIComponent(p)).replace(/^(\.\.[/\\])+/, '')
    if (rel === '/' || rel === '') rel = '/index.html'
    let f = join(this.webRoot, rel)
    const missing = !f.startsWith(this.webRoot) || !existsSync(f) || statSync(f).isDirectory()
    // 없는 파일(확장자가 있는 길)은 404 — 종전엔 index.html 을 200 으로 줘서 iOS 가 아이콘 자리(/apple-touch-icon.png)에서 HTML 을 받았다 (2026-10-19)
    if (missing && extname(rel) && extname(rel) !== '.html') { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found'); return }
    if (missing) f = join(this.webRoot, 'index.html')
    if (!existsSync(f)) { res.writeHead(404); res.end('client not built'); return }
    const e = extname(f)
    const immutable = f.includes('/assets/')
    const type = mime(f) === 'application/octet-stream' ? ({ '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.woff2': 'font/woff2' } as Record<string, string>)[e] ?? 'application/octet-stream' : mime(f)
    // CF-1 · 자산은 압축본(br·gzip)을 메모리에서 · 나머지(index.html·sw.js)는 ETag 로 «안 바뀜» 을 304 로 — 매번 다시 받지 않는다
    const ent = this.files.get(f)
    // 여러 맥 (2026-11-19) — 폰 홈 화면 이름을 이 맥 이름으로 채워 준다. 맥마다 앱을 따로 설치해도 홈 화면에서 구분되게(`src/core/homeName.ts`)
    if (rel === '/manifest.webmanifest' || f === join(this.webRoot, 'index.html')) {
      const raw = ent.raw.toString('utf8'); const name = this.host.hostName()
      let out = raw
      try { out = rel === '/manifest.webmanifest' ? JSON.stringify(manifestFor(JSON.parse(raw), name, this.host.cfg.homeName)) : titleIn(raw, homeShort(name, this.host.cfg.homeName)) } catch { /* 깨진 매니페스트는 원본 그대로 */ }
      const etag = `"${createHash('sha256').update(out).digest('hex').slice(0, 16)}"`
      const hd: Record<string, string> = { 'content-type': type, 'cache-control': 'no-cache', 'service-worker-allowed': '/', etag }
      if (req?.headers['if-none-match'] === etag) { res.writeHead(304, hd); res.end(); return }
      res.writeHead(200, hd); res.end(out); return
    }
    const head: Record<string, string> = { 'content-type': type, 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache', 'service-worker-allowed': '/', etag: ent.etag, vary: 'accept-encoding' }
    if (!immutable && req?.headers['if-none-match'] === ent.etag) { res.writeHead(304, head); res.end(); return }
    const enc = pickEncoding(req?.headers['accept-encoding'] as string | undefined)
    const body = this.files.encoded(f, ent, enc)
    if (body && enc) { res.writeHead(200, { ...head, 'content-encoding': enc }); res.end(body); return }
    res.writeHead(200, head); res.end(ent.raw)
  }
  /** 여러 맥 — 이 호스트의 변하지 않는 지문. 이름·판은 맥마다 겹치므로 같은 맥 판정은 이것으로 한다 */
  private hostIdMemo = ''
  private hostId(): string { if (!this.hostIdMemo) { try { this.hostIdMemo = createHash('sha256').update(String(this.host.notifier.vapidPublic())).digest('hex').slice(0, 16) } catch { /* 키가 아직 없다 */ } } return this.hostIdMemo }
  stop(): void { for (const s of this.servers) s.close() }
}

/**
 * 🔴 **주소에 실은 토큰(`?token=`)은 파일 받기에만 통한다** (2026-11-12 실측).
 *    `<img>`·`<video>`·`<iframe>` 은 머리말을 못 실어 원본 주소에 기기 토큰이 붙는다(`…/raw?rel=…&token=…`). 문서 창의 html 보기는
 *    그 주소를 격리 틀에 넣는다 — 틀 안의 스크립트는 **제 주소에서 토큰을 읽는다.** 종전에는 그 토큰을 주소에 실은 쓰는 요청
 *    (`POST /api/folders?token=…`)이 통해, 볼트에 들어온 html 하나가 폴더를 만들고 봇에게 말을 보낼 수 있었다(임시 볼트에서 재현 · `test/sec-raw.mjs`).
 *    머리말로 싣는 길은 브라우저가 막는다 — 틀의 출처가 달라 먼저 묻는데(preflight) 이 호스트는 허락하지 않는다.
 * ⛔ 여기에 길을 더하지 않는다. 태그로 받아야 하는 새 원본이 생기면 **읽기만 하는 GET** 인지 확인하고 넣는다.
 */
export function queryTokenOk(method: string | undefined, pathname: string): boolean {
  return (method === 'GET' || method === 'HEAD') && /^\/api\/bots\/[^/]+\/(?:raw|zip)$/.test(pathname)
}
/**
 * 원본 응답의 울타리 머리 (2026-11-12). 스크립트가 도는 종류(html · svg)는 `Content-Security-Policy: sandbox` 를 달고 나간다 —
 * 문서 창의 격리 틀 **밖**에서(맨 위 창 · 맥 앱이 바깥 브라우저로 넘긴 새 창) 열려도 호스트와 다른 출처가 되어 API 답을 못 읽는다.
 * 격리 틀의 허용(`allow-scripts allow-popups`)과 같다 — 문서 창에서 보이는 모습은 그대로다.
 * ⛔ PDF 에는 붙이지 않는다(크롬 PDF 보기가 격리되면 안 뜬다). ⛔ `allow-same-origin` 을 넣지 않는다.
 * `nosniff` 는 어느 응답이든 — 종류를 모르는 파일을 브라우저가 내용으로 짐작해 html 로 그리지 않게.
 */
export function rawGuard(contentType: string): Record<string, string> {
  const h: Record<string, string> = { 'x-content-type-options': 'nosniff' }
  if (/^(?:text\/html|image\/svg\+xml)\b/i.test(contentType)) h['content-security-policy'] = 'sandbox allow-scripts allow-popups'
  return h
}
/** CF-④ · 프록시(tailscale serve)를 거친 요청은 출발지가 127.0.0.1 이어도 바깥 요청이다 */
export function isLoopbackReq(addr: string | undefined, headers: Record<string, string | string[] | undefined>): boolean {
  if (headers['x-forwarded-for'] || headers['tailscale-user-login'] || headers['forwarded']) return false
  const a = addr ?? ''; return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1'
}
