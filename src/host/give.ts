import { basename, join, relative } from 'node:path'
import { INBOX_ID } from '../core/day'
import { plainTitle } from '../core/docTodo'
import type { DraftAtt } from '../core/draft'
import { live } from '../core/taskSess'
import { noteRel } from '../core/todoNote'
import { fallbackTodoPrompt, type TodoAsk } from '../core/todoPrompt'
import type { SessionInfo } from '../core/types'
import { DayError, type DayService } from './day'

/**
 * 할 일을 폴더로 넘기기 (PO · 2026-12-26 Dave «폴더로 넘기기를 클릭하면 기존 세션이 아닌 새 세션에서 실행되어야 해»
 * · GD · 2026-12-27 Dave «새로운 세션이 시작되지는 말고 새 세션에 프롬프트까지만 채팅창에 입력된 상태로 가면 좋겠어 … 보내기 전에 프롬프트를 한번 내가 수정해서»)
 *
 * 누르면 그 폴더에 새 세션이 열리고, «☐ 할 일» 칩 · 첨부 칩 · 시킬 말이 그 세션의 입력칸(호스트 초안)에 선다. **보내는 것은 사람이다.**
 * 하던 세션의 대화와 입력칸은 건드리지 않는다.
 * - 답은 세션을 만든 즉시 돌려준다. 시킬 말을 짓는 데(Haiku) 몇 초가 걸리는 동안은 `unsent: 'fill'` 이고 화면이 입력칸을 잠근다.
 * - 아직 안 보낸 세션이나 도는 세션이 있으면 새로 만들지 않고 그것을 돌려준다. 고쳐 둔 글은 덮지 않고, 비어 있을 때만 다시 채운다. `again` 이면 하나 더 연다.
 * - OT · 인박스의 일을 폴더 없이 넘기면 프로젝트 없는 대화가 열린다(2027-01-02). 폴더를 고르면 먼저 그 폴더로 옮긴다. 워커는 보낼 때 뜨므로 여기서는 봇의 자리를 보지 않는다.
 */
export interface GiveIn { who: string; line: number; title: string; /** 인박스의 일이 갈 폴더 · 오케스트레이터에게 맡길 때는 그 이름 */ to?: string; /** 고쳐 쓴 시킬 말 — 할 일에도 남긴다 */ prompt?: string; again?: boolean }
export interface GiveOut { sid: string; botId: string; folder: string; made: boolean; /** 화면이 목록 프레임을 기다리지 않고 바로 그 세션으로 간다 */ info?: SessionInfo }
export interface GiveDeps {
  day: DayService
  orchId: string
  bot: (id: string) => { id: string; name: string; abs: string } | undefined
  sessions: (task: string) => SessionInfo[]
  /** 안 보낸 세션을 만든다(`unsent: 'fill'`) */
  open: (botId: string, name: string, task: string, loose?: boolean) => string
  /** 그 세션의 입력칸이 비었나 */
  blank: (botId: string, sid: string) => boolean
  /** 다시 짓는 중으로 */
  refill: (sid: string) => void
  /** 입력칸에 채우고 `ready` 로 */
  fill: (botId: string, sid: string, d: GiveDraft) => void
  fail: (sid: string, why: string) => void
  write: (t: TodoAsk) => Promise<string | null>
}
export interface GiveDraft { text: string; attach: DraftAtt[] }
export function giveTask(d: GiveDeps, x: GiveIn): GiveOut {
  const t = d.day.claim(x.who, x.line, x.title), inbox = t.botId === INBOX_ID, orch = x.to === d.orchId
  const loose = inbox && !x.to
  if (!inbox && x.to && !orch && x.to !== t.botId) throw new DayError(400, '이 할 일은 다른 폴더에 있어요 — 먼저 옮겨 주세요')
  const bot = d.bot(orch || loose ? d.orchId : inbox ? x.to! : t.botId); if (!bot) throw new DayError(404, '폴더를 찾지 못했어요')
  const write = (sid: string, to: { id: string; name: string; abs: string }) => { void (async () => {
    try { d.fill(to.id, sid, await giveDraft(d, t.id, to, x.prompt?.trim())) } catch (e) { d.fail(sid, (e as Error).message) }
  })() }
  if (inbox && !orch && !loose) d.day.assign(t.line, t.title, bot.id, t.who)   // OT · 먼저 옮긴다 — 하던 대화가 있으면 함께 따라온다
  const l = x.again ? [] : d.sessions(t.id), on = l.find((s) => live(s)) ?? l.find((s) => s.unsent && s.botId === bot.id && !!s.loose === loose)   // 관리자와 «프로젝트 없음» 은 봇 번호가 같다
  if (on) {
    const own = d.bot(on.botId)
    if (own && on.unsent === 'ready' && d.blank(on.botId, on.id)) { d.refill(on.id); write(on.id, own) }
    return { sid: on.id, botId: on.botId, folder: own?.name ?? bot.name, made: false, info: d.sessions(t.id).find((s) => s.id === on.id) }
  }
  if (x.prompt?.trim()) d.day.setPrompt(t.id, x.prompt.trim())
  const sid = d.open(bot.id, plainTitle(t.title), t.id, loose)
  write(sid, bot)
  return { sid, botId: bot.id, folder: bot.name, made: true, info: d.sessions(t.id).find((s) => s.id === sid) }
}
/**
 * 입력칸에 설 것 — 사람이 채팅에서 할 일을 불러올 때(`#`)와 같은 모양이다: «☐ 할 일» 칩 · 사진과 첨부 칩 · 지시문.
 * 내용 · 링크 · 지난 경위는 칩이 가리키는 세부 파일에 있으므로 글로 다시 쏟지 않는다.
 */
export async function giveDraft(d: Pick<GiveDeps, 'day' | 'write' | 'orchId'>, id: string, to: { id: string; name: string; abs: string }, own?: string): Promise<GiveDraft> {
  const v = d.day.byTask(id); if (!v) throw new Error('할 일을 다시 찾지 못했어요')
  const { t, note } = v, on = note.files.filter((f) => !f.gone), pics = on.filter((f) => f.image).length, desc = [note.body, t.desc].find((s) => s.trim()) ?? ''
  let text = own || note.prompt.trim()
  if (!text) {
    const made = await d.write({ title: t.title, desc, first: note.first, due: t.due, folder: to.name, ...(to.id === d.orchId && v.botId === INBOX_ID ? { orch: true } : {}), history: note.past.map((p) => `${p.when} ${p.text}`).join(' / '), images: pics, links: note.links, files: on.filter((f) => !f.image).map((f) => basename(f.rel)) })
    if (made) d.day.setPrompt(id, made)
    text = made || fallbackTodoPrompt({ title: t.title, desc: desc.length > 400 ? '' : desc, images: pics })
  }
  // 짓는 사이 줄이 옮겨졌거나 세부 파일이 생겼을 수 있다 — 칩은 지금 자리로 건다
  const w = d.day.byTask(id) ?? v, chip = (rel: string, x: Partial<DraftAtt> = {}): DraftAtt => { const abs = join(w.abs, rel); return { rel: relative(to.abs, abs), abs, ...x } }
  return { text, attach: [chip(w.t.note ? noteRel(w.t.note) : w.at, { name: `☐ ${w.t.title}` }), ...w.note.files.filter((f) => !f.gone).map((f) => chip(f.rel, f.dir ? { dir: true } : {}))] }
}
