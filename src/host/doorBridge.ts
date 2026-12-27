import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'
import { doorTools, doorVersion } from '../core/todoDoor'

/**
 * TK-3 · `folderbot todo-mcp <앱>` — 다른 앱이 띄우는 다리. 표준 입출력(MCP stdio · 한 줄에 JSON 하나) ↔ 이 맥의 할 일 창구(7374).
 *  - 열쇠는 열쇠고리에서 꺼내 머리말로만 보낸다. 인자 · 환경변수 · 출력에는 나오지 않는다.
 *  - Folder Bot 이 꺼져 있어도 인사와 도구 목록에는 답한다. 아니면 그 앱은 세션이 끝날 때까지 이 연결을 죽은 것으로 본다 — 켠 뒤 부르면 된다.
 *  - 다리는 앱의 출력이 곧 규격이라 딴 글을 찍지 않는다. 까닭은 답 안에 사람 말로 싣는다.
 */
export interface BridgeIo { input: Readable; out: (line: string) => void; url: string; key: () => Promise<string | null>; version: string; fetch?: typeof fetch }
interface Msg { id?: number | string | null; method?: string; params?: Record<string, unknown> }
const CUT = '연결이 끊겨 있어요 — Folder Bot 의 설정 › 연결에서 이 앱을 다시 연결해 주세요'
const OFF = 'Folder Bot 이 꺼져 있어요 — 맥에서 Folder Bot 을 켠 뒤 다시 불러 주세요'
const SLOW = '답이 늦어요 — 잠시 뒤 다시 불러 주세요. 같은 할 일은 두 번 들어가지 않아요'
const why = (code: number): string => (code === 401 ? CUT : code === 429 ? '너무 자주 불렀어요 — 한 시간 뒤에 다시 불러 주세요' : code === 413 ? '글이 너무 길어요' : `할 일 창구가 답하지 못했어요(${code})`)

export async function doorBridge(io: BridgeIo): Promise<void> {
  let key: string | null = null
  const post = (body: string) => (io.fetch ?? fetch)(io.url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, connection: 'close' }, body, signal: AbortSignal.timeout(20_000) })
  const one = async (line: string): Promise<void> => {
    let m: Msg; try { m = JSON.parse(line) as Msg } catch { return io.out(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } })) }
    const asks = m?.id !== undefined && m.id !== null
    const reply = (result: unknown) => { if (asks) io.out(JSON.stringify({ jsonrpc: '2.0', id: m.id, result })) }
    const fail = (text: string) => (m.method === 'tools/call' ? reply({ content: [{ type: 'text', text: `못 했어요 · ${text}` }], isError: true }) : asks ? io.out(JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: text } })) : undefined)
    try { key ??= await io.key() } catch (e) { return fail((e as Error).message) }
    if (!key) return fail(CUT)
    let r: Response
    try {
      r = await post(line)
      if (r.status === 401) { const next = await io.key(); if (next && next !== key) { key = next; r = await post(line) } else key = null }   // 다시 연결하면 열쇠가 바뀐다
    } catch (e) {
      if ((e as Error).name === 'TimeoutError') return fail(SLOW)
      if (m.method === 'initialize') return reply({ protocolVersion: doorVersion(m.params?.protocolVersion), capabilities: { tools: {} }, serverInfo: { name: 'folderbot-todo', title: 'Folder Bot 할 일', version: io.version } })
      if (m.method === 'tools/list') return reply({ tools: doorTools(false) })
      if (m.method === 'ping') return reply({})
      return fail(OFF)
    }
    if (r.status === 202) return
    if (r.status !== 200) return fail(why(r.status))
    const text = (await r.text()).replace(/\r?\n/g, ' '); if (asks) io.out(text)
  }
  for await (const line of createInterface({ input: io.input })) if (line.trim()) await one(line)
}
