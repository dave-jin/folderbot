import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { doorOp, doorTools, doorVersion } from '../core/todoDoor'
import { bearer } from './mcpAuth'
import type { TaskTools } from './taskTools'

/**
 * 🔴 TK · **할 일 창구의 문** (2026-12-27). 공개 주소로 열리는 것을 전제로 한 자리라 본체(7373)와 **서버부터 따로** 둔다.
 *  - `127.0.0.1:<본체 포트+1>` 에 `/mcp` 하나. 화면 · 기기 API · 봇 MCP 는 이 서버에 아예 없다 — 통로가 잘못 열려도 닿을 것이 없다.
 *  - 에이전트마다 열쇠가 따로다. 파일에는 지문(sha256)만 있고, 열쇠가 하나도 없으면 포트를 열지 않는다.
 *  - 열쇠는 `Authorization` 머리말로만 받는다. 주소에 실린 것은 보지 않는다(기록에 남는다).
 *  - 열쇠가 맞기 전에는 이 자리가 무엇인지 말하지 않는다. 틀린 열쇠가 몰려도 맞는 열쇠는 막히지 않는다.
 */
/** `app` — 설정 › 연결에서 만든 열쇠가 어느 앱 것인지(TK-3). 손으로 만든 열쇠에는 없다 */
export interface DoorKey { name: string; hash: string; createdAt: string; addOnly?: true; app?: string }
/** 마지막으로 부른 때 · 넣은 때(ISO) */
export interface DoorUse { call?: string; add?: string }
const FILE = 'door-keys.json', USED = 'door-used.json'
const sha = (s: string): string => createHash('sha256').update(s).digest('hex')

export class DoorKeys {
  private seen = ''; private rows: DoorKey[] = []
  constructor(private dir: string) {}
  /** 파일이 바뀌었을 때만 다시 읽는다 — 열쇠를 없애면 켜 둔 채로 바로 먹는다. 못 읽으면 아무도 못 들어온다 */
  list(): DoorKey[] {
    const f = join(this.dir, FILE); if (!existsSync(f)) { this.seen = ''; return (this.rows = []) }
    const st = statSync(f), v = `${st.ino}:${st.mtimeMs}:${st.size}`; if (v === this.seen) return this.rows
    try { const j = JSON.parse(readFileSync(f, 'utf8')) as DoorKey[]; this.rows = j.filter((k) => typeof k?.name === 'string' && /^[0-9a-f]{64}$/.test(k?.hash)) } catch { this.rows = [] }
    this.seen = v; return this.rows
  }
  private save(rows: DoorKey[]): void { const f = join(this.dir, FILE), tmp = `${f}.tmp-${process.pid}`; writeFileSync(tmp, JSON.stringify(rows, null, 2), { mode: 0o600 }); chmodSync(tmp, 0o600); renameSync(tmp, f) }
  /** 새 열쇠 — 글자는 여기서 한 번만 돌려준다 */
  add(name: string, addOnly = false, app?: string): string {
    if (this.list().some((k) => k.name === name)) throw new Error(`«${name}» 열쇠가 이미 있어요 — 새로 만들려면 먼저 없애 주세요(folderbot key rm ${name})`)
    const key = `fbt_${randomBytes(32).toString('base64url')}`
    this.save([...this.list(), { name, hash: sha(key), createdAt: new Date().toISOString(), ...(addOnly ? { addOnly: true as const } : {}), ...(app ? { app } : {}) }]); return key
  }
  remove(name: string): boolean { const rows = this.list(), left = rows.filter((k) => k.name !== name); if (left.length === rows.length) return false; this.save(left); return true }
  find(key: string): DoorKey | undefined { if (!key) return undefined; const got = Buffer.from(sha(key)); return this.list().find((k) => timingSafeEqual(Buffer.from(k.hash), got)) }
}

const HOUR = 3600_000, BODY_MAX = 64 * 1024
export const DOOR_LIMIT = { calls: 600, adds: 100, wrong: 100 }
export interface DoorDeps { dir: string; port: number; version: string; tasks: TaskTools; folders: () => { name: string; rel: string }[]; log: (s: string) => void; now?: () => number; /** 틀린 열쇠에 답하기 전 쉬는 시간(ms) */ slowMs?: number }

export class TodoDoor {
  readonly keys: DoorKeys
  private server: Server | null = null; private timer: NodeJS.Timeout | null = null
  private hits = new Map<string, number[]>()
  private uses: Record<string, DoorUse> = {}
  constructor(private d: DoorDeps) { this.keys = new DoorKeys(d.dir); try { const j = JSON.parse(readFileSync(join(d.dir, USED), 'utf8')) as Record<string, DoorUse>; if (j && typeof j === 'object') this.uses = j } catch { /* 아직 없다 */ } }

  /** TK-3 · 설정 화면의 «연결됐어요 · 마지막으로 넣음». 부른 때는 1분에 한 번만 적는다 — 읽기가 잦은 앱이 디스크를 두드리지 않게 */
  used(name: string): DoorUse { return this.uses[name] ?? {} }
  private mark(name: string, what: keyof DoorUse): void {
    const now = this.d.now?.() ?? Date.now(), was = this.uses[name] ?? {}; if (what === 'call' && was.call && now - Date.parse(was.call) < 60_000) return
    const at = new Date(now).toISOString(); this.uses[name] = what === 'add' ? { call: at, add: at } : { ...was, call: at }; this.saveUses()
  }
  private saveUses(): void { const f = join(this.d.dir, USED), tmp = `${f}.tmp-${process.pid}`; try { writeFileSync(tmp, JSON.stringify(this.uses), { mode: 0o600 }); renameSync(tmp, f) } catch { /* 기록일 뿐 — 못 적어도 할 일은 들어간다 */ } }
  /** 열쇠와 쓴 기록을 함께 없앤다 — 같은 이름으로 다시 이으면 «첫 연결을 기다리는 중» 부터다 */
  drop(name: string): void { this.keys.remove(name); if (this.uses[name]) { delete this.uses[name]; this.saveUses() } }
  /** 5초를 기다리지 않고 지금 열거나 닫는다 */
  poke(): void { if (this.timer) this.tick() }

  /** 열쇠가 생기면 열고, 다 없어지면 닫는다 */
  start(everyMs = 5000): void { this.tick(); this.timer = setInterval(() => this.tick(), everyMs); this.timer.unref() }
  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; this.close() }
  private close(): void { this.server?.close(); this.server?.closeAllConnections(); this.server = null }
  private tick(): void {
    const want = this.keys.list().length > 0
    if (!want) { if (this.server) { this.close(); this.d.log('할 일 창구를 닫았어요 — 열쇠가 없어요') } return }
    if (this.server) return
    const s = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => void this.handle(req, res).catch(() => { try { if (!res.headersSent) res.writeHead(500); res.end() } catch { /* 끊겼다 */ } }))
    s.maxConnections = 64
    s.on('error', (e) => { if (this.server === s) this.server = null; this.d.log(`할 일 창구를 못 열었어요 · 포트 ${this.d.port} · ${e.message}`) })
    s.listen(this.d.port, '127.0.0.1', () => this.d.log(`할 일 창구 http://127.0.0.1:${this.d.port}/mcp`)); this.server = s
  }

  /** 한 시간에 몇 번 — 넘으면 false */
  private under(what: string, max: number): boolean {
    const now = this.d.now?.() ?? Date.now(), at = (this.hits.get(what) ?? []).filter((t) => now - t < HOUR)
    if (at.length >= max) { this.hits.set(what, at); return false }
    at.push(now); this.hits.set(what, at); return true
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const end = (code: number, body?: unknown, head: Record<string, string> = {}) => { res.writeHead(code, { 'cache-control': 'no-store', ...(body === undefined ? {} : { 'content-type': 'application/json; charset=utf-8' }), ...head }); res.end(body === undefined ? undefined : JSON.stringify(body)) }
    if ((req.url ?? '').split('?')[0] !== '/mcp') return end(404)
    if (req.headers.origin !== undefined) return end(403)   // 브라우저 안의 웹 페이지 — MCP 를 부르는 에이전트는 붙이지 않는다
    const key = this.keys.find(bearer(req.headers))
    if (!key) { if (!this.under('wrong', DOOR_LIMIT.wrong)) return end(429); await new Promise((r) => setTimeout(r, this.d.slowMs ?? 500)); return end(401, { error: 'unauthorized' }, { 'www-authenticate': 'Bearer' }) }
    if (req.method !== 'POST') return end(405, undefined, { allow: 'POST' })   // 흘려보내는 길(GET)과 세션(DELETE)은 없다 — 부를 때마다 끝난다
    if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) return end(415)
    if (!this.under(`call:${key.name}`, DOOR_LIMIT.calls)) return end(429, { error: 'too many calls — try again in an hour' })
    this.mark(key.name, 'call')
    const chunks: Buffer[] = []; let size = 0
    for await (const c of req) { size += (c as Buffer).length; if (size > BODY_MAX) return end(413, undefined, { connection: 'close' }); chunks.push(c as Buffer) }
    let msg: { id?: number | string | null; method?: unknown; params?: Record<string, unknown> }
    try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return end(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }) }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.method !== 'string') return end(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request' } })
    if (msg.id === undefined || msg.id === null) return end(202)   // 알림 — 답이 없다
    const reply = (result: unknown) => end(200, { jsonrpc: '2.0', id: msg.id, result })
    if (msg.method === 'initialize') return reply({ protocolVersion: doorVersion(msg.params?.protocolVersion), capabilities: { tools: {} }, serverInfo: { name: 'folderbot-todo', title: 'Folder Bot 할 일', version: this.d.version } })
    if (msg.method === 'ping') return reply({})
    if (msg.method === 'tools/list') return reply({ tools: doorTools(!!key.addOnly) })
    if (msg.method !== 'tools/call') return end(200, { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'method not found' } })
    const name = String(msg.params?.name ?? ''), a = msg.params?.arguments, args = (a && typeof a === 'object' && !Array.isArray(a) ? a : {}) as Record<string, unknown>
    if (!doorTools(!!key.addOnly).some((t) => t.name === name)) return end(200, { jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: `unknown tool: ${name.slice(0, 60)}` } })
    try { return reply({ content: [{ type: 'text', text: this.call(key, name, args) }] }) } catch (e) { return reply({ content: [{ type: 'text', text: `못 했어요 · ${(e as Error).message}` }], isError: true }) }
  }

  private call(key: DoorKey, name: string, args: Record<string, unknown>): string {
    if (name === 'folderbot_folder_list') return JSON.stringify(this.d.folders().map((f) => ({ name: f.name, path: f.rel })))
    const op = doorOp(name, args)
    if (op.op === 'list') return JSON.stringify(this.d.tasks.list(op))
    if (op.op !== 'add') throw new Error('넣기와 읽기만 돼요')
    if (!this.under(`add:${key.name}`, DOOR_LIMIT.adds)) throw new Error(`한 시간에 ${DOOR_LIMIT.adds}개까지 넣을 수 있어요`)
    // 폴더를 못 가리면 인박스 — 폴더 이름은 답에 싣지 않는다(넣기만 되는 열쇠가 폴더를 캐지 못하게)
    let folder = op.folder, lost = ''; if (folder) { try { this.d.tasks.folder(folder) } catch { lost = folder; folder = undefined } }
    const r = this.d.tasks.add({ ...op, folder, source: `${key.name} · ${op.source}${lost ? ` · 원하던 폴더: ${lost}` : ''}` })
    this.mark(key.name, 'add')
    if (!r.same) this.d.log(`할 일 · «${key.name}» 이 1개를 넣었어요 · ${r.folder}`)
    return `${r.same ? '이미 있어요 — 새로 만들지 않았어요' : '넣었어요'} · ${r.folder}${lost ? ` · «${lost}» 폴더를 가리지 못해 인박스에 넣었어요` : ''}`
  }
}
