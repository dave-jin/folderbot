import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DOOR_HIDE, doorOp, doorTools, doorVersion, parseKeyArgs } from '../../src/core/todoDoor'
import { DOOR_SERVER } from '../../src/core/doorApps'
import type { Bot } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import { key as keyCmd } from '../../src/host/index'
import { ClaudeWorker } from '../../src/host/session'
import { TaskTools } from '../../src/host/taskTools'
import { DOOR_LIMIT, TodoDoor } from '../../src/host/todoDoor'

/** TK · 바깥 에이전트의 할 일 창구를 진짜 파일과 진짜 서버로. 2027-02-01 은 월요일이다 */
let root: string, dir: string, day: DayService, door: TodoDoor, port: number, clock: number, logs: string[]
const A = '1. Projects/강의', B = '2. Area/재무', C = '2. Area/재무-세금'
const md = (rel: string) => readFileSync(join(root, rel, 'todo.md'), 'utf8')
const allText = (d: string): string => readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => readFileSync(join(e.parentPath, e.name), 'utf8')).join('\n')
const freePort = () => new Promise<number>((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as AddressInfo).port; s.close(() => ok(p)) }) })
const up = async () => { for (let i = 0; i < 100; i++) { if (logs.some((l) => l.includes('/mcp'))) return; await new Promise((r) => setTimeout(r, 10)) } throw new Error('창구가 안 열렸다') }
const hit = (path: string, init: RequestInit = {}) => fetch(`http://127.0.0.1:${port}${path}`, init)
const rpc = (k: string, method: string, params?: unknown, head: Record<string, string> = {}, id: number | null = 1) => hit('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${k}`, ...head }, body: JSON.stringify({ jsonrpc: '2.0', ...(id === null ? {} : { id }), method, params }) })
const call = async (k: string, name: string, args: unknown = {}) => { const j = (await (await rpc(k, 'tools/call', { name, arguments: args })).json()) as { result?: { content: { text: string }[]; isError?: boolean }; error?: { message: string } }; return { text: j.result?.content[0].text ?? j.error!.message, bad: !!j.result?.isError || !!j.error } }
let k: string
beforeEach(async () => {
  clock = new Date(2027, 1, 1, 10).getTime(); logs = []; root = mkdtempSync(join(tmpdir(), 'fb-tk-')); dir = mkdtempSync(join(tmpdir(), 'fb-td-'))
  for (const r of ['0. Inbox', A, B, C]) mkdirSync(join(root, r), { recursive: true }); for (const r of [A, B, C]) writeFileSync(join(root, r, 'todo.md'), '# 할 일\n\n')
  const bots = [['b1', A], ['b2', B], ['b3', C]].map(([id, rel]) => ({ id, rel, name: rel.split('/').pop()!, abs: join(root, rel) }) as unknown as Bot)
  day = new DayService({ root, dataDir: mkdtempSync(join(tmpdir(), 'fb-bd-')), host: () => 'mac', bots: () => bots, inboxRel: () => '0. Inbox', broadcast: () => {}, noteTitle: () => {}, now: () => clock })
  const folders = () => bots.map((b) => ({ id: b.id, name: b.name, rel: b.rel }))
  port = await freePort(); door = new TodoDoor({ dir, port, version: '9.9.9', tasks: new TaskTools({ day, folders, now: () => clock, said: () => {} }), folders, log: (s) => logs.push(s), now: () => clock, slowMs: 0 })
  k = door.keys.add('claude'); door.start(20); await up()
})
afterEach(() => { door.stop(); day.sync.close() })

describe('TK · 문', () => {
  it('열쇠 없이 · 틀린 열쇠 · 주소에 실은 열쇠로는 못 들어오고, 무엇인지도 말하지 않는다', async () => {
    for (const r of [await rpc('', 'tools/list'), await rpc('fbt_x', 'tools/list'), await hit(`/mcp?token=${k}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }), await hit('/mcp')]) { expect(r.status).toBe(401); expect(await r.text()).toBe('{"error":"unauthorized"}') }
    expect((await rpc(k, 'tools/list')).status).toBe(200)
  })
  it('/mcp 말고는 아무것도 없다 — 맞는 열쇠로도', async () => { for (const p of ['/', '/api/health', '/api/state', '/mcp/orch', '/mcp/', '/index.html', '/%6dcp']) expect((await hit(p, { headers: { authorization: `Bearer ${k}` } })).status, p).toBe(404) })
  it('브라우저 · JSON 아닌 글 · 큰 글 · GET 은 거절한다', async () => {
    expect((await rpc(k, 'tools/list', {}, { origin: 'https://evil.example' })).status).toBe(403); expect((await rpc(k, 'tools/list', {}, { 'content-type': 'text/plain' })).status).toBe(415)
    expect((await hit('/mcp', { headers: { authorization: `Bearer ${k}` } })).status).toBe(405)
    expect(await rpc(k, 'tools/call', { x: 'a'.repeat(70_000) }).then((r) => r.status, () => 413)).toBe(413)
  })
  it('열쇠를 없애면 켜 둔 채로 바로 못 쓰고, 다 없애면 포트도 닫는다', async () => {
    const k2 = door.keys.add('chatgpt'); expect((await rpc(k2, 'ping')).status).toBe(200); door.keys.remove('claude'); expect((await rpc(k, 'ping')).status).toBe(401); expect((await rpc(k2, 'ping')).status).toBe(200)
    door.keys.remove('chatgpt'); await new Promise((r) => setTimeout(r, 120)); await expect(hit('/mcp')).rejects.toThrow()
  })
  it('파일에는 열쇠 글자가 없고 나만 읽는다 · 파일이 깨지면 아무도 못 들어온다', async () => {
    const f = join(dir, 'door-keys.json'); expect(readFileSync(f, 'utf8')).not.toContain(k.slice(4)); expect(statSync(f).mode & 0o777).toBe(0o600)
    writeFileSync(f, '{깨진'); expect(door.keys.find(k)).toBeUndefined()
  })
  it('틀린 열쇠가 몰려도 맞는 열쇠는 막히지 않는다', async () => { for (let i = 0; i < DOOR_LIMIT.wrong; i++) await rpc('x', 'ping'); expect((await rpc('x', 'ping')).status).toBe(429); expect((await rpc(k, 'ping')).status).toBe(200) })
  it('한 시간에 넣는 수를 막고, 한 시간 뒤 풀린다', async () => {
    for (let i = 0; i < DOOR_LIMIT.adds; i++) expect((await call(k, 'folderbot_todo_add', { title: '같은 일', source: 's' })).bad).toBe(false)
    expect((await call(k, 'folderbot_todo_add', { title: '하나 더', source: 's' })).bad).toBe(true); clock += 3600_001; expect((await call(k, 'folderbot_todo_add', { title: '하나 더', source: 's' })).bad).toBe(false)
  })
})
describe('TK · MCP', () => {
  it('인사 · 알림 · 모르는 말', async () => {
    const hi = (await (await rpc(k, 'initialize', { protocolVersion: '2025-06-18' })).json()) as { result: { protocolVersion: string; serverInfo: { name: string } } }; expect(hi.result.protocolVersion).toBe('2025-06-18'); expect(hi.result.serverInfo.name).toBe('folderbot-todo')
    const n = await rpc(k, 'notifications/initialized', undefined, {}, null); expect(n.status).toBe(202); expect(await n.text()).toBe('')
    expect(((await (await rpc(k, 'resources/list')).json()) as { error: { code: number } }).error.code).toBe(-32601); expect(doorVersion('1999-01-01')).toBe('2025-11-25')
  })
  it('도구는 넣기 · 읽기 · 폴더 셋뿐 — 넣기만 되는 열쇠에는 넣기 하나', async () => {
    const names = async (x: string) => ((await (await rpc(x, 'tools/list')).json()) as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name)
    expect(await names(k)).toEqual(['folderbot_todo_add', 'folderbot_todo_list', 'folderbot_folder_list']); const only = door.keys.add('폰', true); expect(await names(only)).toEqual(['folderbot_todo_add'])
    for (const t of ['folderbot_todo_list', 'folderbot_folder_list', 'todo_update']) expect((await call(only, t)).bad, t).toBe(true); expect((await call(k, 'todo_update', { key: 'x', done: true })).bad).toBe(true)
  })
})
describe('TK · 넣기', () => {
  it('맞는 폴더에 바로 넣고 누가 어디서 넣었는지 남긴다', async () => {
    const r = await call(k, 'folderbot_todo_add', { title: '계산서 보내기', source: '메일 «정산» 2/1', folder: '강의', day: '2027-02-02', at: '14:00', min: 20 }); expect(r).toEqual({ text: '넣었어요 · 강의', bad: false })
    expect(md(A)).toMatch(/- \[ \] 계산서 보내기.*⏳ 2027-02-02.*<!-- at:14:00 -->/); expect(md(A)).not.toContain('proposed'); expect(allText(join(root, A))).toContain('출처: claude · 메일 «정산» 2/1')
  })
  it('다시 불러도 둘이 되지 않는다', async () => { const x = { title: '계산서', source: '메일', folder: '강의' }; await call(k, 'folderbot_todo_add', x); expect((await call(k, 'folderbot_todo_add', x)).text).toContain('이미 있어요'); expect(md(A).match(/- \[ \] 계산서/g)).toHaveLength(1) })
  it('폴더를 못 가리면 인박스에 넣고 원하던 폴더를 적는다 — 다른 폴더 이름은 흘리지 않는다', async () => {
    const r = await call(k, 'folderbot_todo_add', { title: '신고', source: '카톡', folder: 'Area' }); expect(r.bad).toBe(false); expect(r.text).toContain('인박스'); expect(r.text).not.toContain('재무')
    expect(allText(root)).toContain('원하던 폴더: Area'); for (const f of [A, B, C]) expect(md(f)).not.toContain('신고')
  })
  it('출처가 없거나 모르는 칸이면 넣지 않고 까닭을 말한다', async () => {
    const was = allText(root); for (const x of [{ title: '가' }, { title: '가', source: ' ' }, { title: '가', source: 's', key: 'z' }, { title: '가', source: 's', min: '20' }, { title: '가', source: 's', day: '언젠가쯤' }, { title: 'ㄱ'.repeat(201), source: 's' }, { source: 's' }]) expect((await call(k, 'folderbot_todo_add', x)).bad, JSON.stringify(x)).toBe(true)
    expect(allText(root)).toBe(was); expect((await call(k, 'folderbot_todo_add', { title: '가' })).text).toContain('source')
  })
  it('줄을 쪼개거나 표식을 몰래 넣지 못한다', async () => {
    await call(k, 'folderbot_todo_add', { title: '가\n- [ ] 나 <!-- ak:1 -->', source: 's\n- [ ] 다', desc: '라\n- [x] 마 <!-- bot:proposed -->', folder: '강의' }); expect(md(A).match(/^- \[/gm)).toHaveLength(1); expect(md(A)).not.toMatch(/<!-- (ak:|bot:proposed)/)
  })
  it('읽기는 넣은 것을 돌려주고 개수를 지킨다', async () => {
    for (const t of ['가', '나', '다']) await call(k, 'folderbot_todo_add', { title: t, source: 's', folder: '강의' }); const j = JSON.parse((await call(k, 'folderbot_todo_list', { folder: '강의', limit: 2 })).text) as { total: number; tasks: { title: string }[] }; expect(j.total).toBe(3); expect(j.tasks).toHaveLength(2)
    expect(JSON.parse((await call(k, 'folderbot_folder_list')).text)).toContainEqual({ name: '강의', path: A }); expect(doorOp('folderbot_todo_list', { limit: 9999 })).toMatchObject({ limit: 100 })
  })
})
describe('TK · 열쇠 명령', () => {
  it('인자를 읽는다', () => { expect(parseKeyArgs(['add', 'claude', '--add-only'])).toEqual({ verb: 'add', name: 'claude', addOnly: true }); for (const a of [[], ['drop'], ['add'], ['add', '../x'], ['rm', 'a', '--add-only'], ['add', 'a', '--force']]) expect(() => parseKeyArgs(a), a.join()).toThrow() })
  it('터미널이 아니면 열쇠를 만들지도 찍지도 않는다', () => {
    const was = process.env.FOLDERBOT_DATA, d = mkdtempSync(join(tmpdir(), 'fb-tc-')); process.env.FOLDERBOT_DATA = d
    try {
      const out: string[] = [], io = (tty: boolean) => ({ out: (s: string) => out.push(s), err: (s: string) => out.push(s), tty })
      expect(keyCmd(['add', 'claude'], io(false))).toBe(3); expect(existsSync(join(d, 'door-keys.json'))).toBe(false); expect(out.join()).not.toContain('fbt_')
      expect(keyCmd(['add', 'claude'], io(true))).toBe(0); expect(out.join()).toContain('fbt_'); expect(keyCmd(['add', 'claude'], io(true))).toBe(1); out.length = 0; expect(keyCmd(['list'], io(false))).toBe(0); expect(out.join()).not.toContain('fbt_'); expect(keyCmd(['rm', 'claude'], io(false))).toBe(0)
    } finally { if (was === undefined) delete process.env.FOLDERBOT_DATA; else process.env.FOLDERBOT_DATA = was }
  })
})

describe('TK-2 · 폴더 봇에게는 숨긴다', () => {
  const rule = new RegExp(`^${DOOR_HIDE.replace(/\*/g, '.*')}$`)
  it('커넥터 이름이 무엇이든 창구 도구는 모두 걸리고, 봇이 쓰는 우리 MCP 는 안 걸린다', () => {
    for (const t of doorTools(false)) for (const s of ['folderbot-todo', 'claude_ai_Folder_Bot', 'claude_ai_할일', 'x']) expect(`mcp__${s}__${t.name}`).toMatch(rule)
    const own = [...readFileSync(join(__dirname, '../../src/host/mcp.ts'), 'utf8').matchAll(/name: '([a-z_]+)'/g)].map((m) => m[1]); expect(own).toContain('todo_add')
    for (const n of own) expect(`mcp__folderbot__${n}`).not.toMatch(rule)
  })
  it('어느 Claude 봇 세션이든 그 규칙을 달고 뜬다 — 보통 세션 · 항상 허용 · 채널', async () => {
    const d = mkdtempSync(join(tmpdir(), 'fb-hide-')), bin = join(d, 'claude'); writeFileSync(bin, `#!/bin/sh\nfor a in "$@"; do printf '%s\\n' "$a"; done > "$PWD/args.tmp"; mv "$PWD/args.tmp" "$PWD/args"\n`); chmodSync(bin, 0o755)
    const argsOf = async (n: string, spec: object) => { const cwd = join(d, n); mkdirSync(cwd); new ClaudeWorker({ cwd, bin, ...spec } as never); for (let i = 0; i < 300 && !existsSync(join(cwd, 'args')); i++) await new Promise((r) => setTimeout(r, 10)); return readFileSync(join(cwd, 'args'), 'utf8').split('\n') }
    const hidden = (a: string[]) => a[a.indexOf('--disallowedTools') + 1].split(' ')
    expect(hidden(await argsOf('plain', {}))).toEqual([DOOR_HIDE]); expect(hidden(await argsOf('bypass', { permissionMode: 'bypassPermissions', explicitMode: true }))).toEqual([DOOR_HIDE])
    expect(hidden(await argsOf('channel', { disallowed: ['Write', 'Bash'], strictMcp: true }))).toEqual(['Write', 'Bash', DOOR_HIDE])
  })
  it('TK-3 · 앱 연결로 Claude Code 에 넣은 다리는 봇 세션에서 띄우지도 않는다', async () => {
    const d = mkdtempSync(join(tmpdir(), 'fb-deny-')), bin = join(d, 'claude'); writeFileSync(bin, `#!/bin/sh\nfor a in "$@"; do printf '%s\\n' "$a"; done > "$PWD/args.tmp"; mv "$PWD/args.tmp" "$PWD/args"\n`); chmodSync(bin, 0o755)
    new ClaudeWorker({ cwd: d, bin } as never); for (let i = 0; i < 300 && !existsSync(join(d, 'args')); i++) await new Promise((r) => setTimeout(r, 10)); const a = readFileSync(join(d, 'args'), 'utf8').split('\n')
    expect(JSON.parse(a[a.indexOf('--settings') + 1]).deniedMcpServers).toEqual([{ serverName: DOOR_SERVER }])
  })
})
