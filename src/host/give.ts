import { join } from 'node:path'
import { ATTACH_HEAD } from '../core/attach'
import { INBOX_ID } from '../core/day'
import { plainTitle } from '../core/docTodo'
import { dueText } from '../core/due'
import { live } from '../core/taskSess'
import { fallbackTodoPrompt } from '../core/todoPrompt'
import type { SessionInfo } from '../core/types'
import { DayError, type DayService } from './day'

/**
 * 할 일을 폴더로 넘기기 (PO · 2026-12-26 Dave «폴더로 넘기기를 클릭하면 기존 세션이 아닌 새 세션에서 실행되어야 해»)
 *
 * 누르면 그 폴더에 새 세션이 열리고, 할 일의 이름 · 내용 · 링크 · 첨부와 시킬 말을 싣고 바로 시작한다. 하던 세션의 대화와 입력칸은 건드리지 않는다.
 * - 답은 세션을 만든 즉시 돌려준다. 시킬 말을 짓는 데(Haiku) 몇 초가 걸려도 화면은 «시작하는 중» 을 바로 보인다.
 * - 이 할 일로 이미 도는 세션이 있으면 새로 만들지 않고 그것을 돌려준다 — 두 번 눌러 같은 일이 두 번 도는 것을 막는다. `again` 이면 하나 더 연다.
 * - 인박스의 일은 먼저 그 폴더로 옮긴다. 자리가 없어 못 열 때는 옮기기 전에 거절한다.
 */
export interface GiveIn { who: string; line: number; title: string; /** 인박스의 일이 갈 폴더 · 오케스트레이터에게 맡길 때는 그 이름 */ to?: string; /** 고쳐 쓴 시킬 말 — 할 일에도 남긴다 */ prompt?: string; again?: boolean }
export interface GiveOut { sid: string; botId: string; folder: string; made: boolean }
export interface GiveDeps {
  day: DayService
  orchId: string
  bot: (id: string) => { id: string; name: string } | undefined
  sessions: (task: string) => SessionInfo[]
  /** 이 봇에 워커를 하나 더 띄울 수 있나 — 없으면 까닭 */
  room: (botId: string) => string | null
  open: (botId: string, name: string, task: string) => string
  send: (botId: string, sid: string, text: string) => void
  fail: (sid: string, why: string) => void
  write: (t: { title: string; desc: string; due?: string; folder: string; history: string; images: number }) => Promise<string | null>
}
export function giveTask(d: GiveDeps, x: GiveIn): GiveOut {
  const t = d.day.claim(x.who, x.line, x.title), inbox = t.botId === INBOX_ID, orch = x.to === d.orchId
  if (inbox && !x.to) throw new DayError(400, '어느 폴더로 넘길지 골라 주세요')
  if (!inbox && x.to && !orch && x.to !== t.botId) throw new DayError(400, '이 할 일은 다른 폴더에 있어요 — 먼저 옮겨 주세요')
  const bot = d.bot(orch ? d.orchId : inbox ? x.to! : t.botId); if (!bot) throw new DayError(404, '폴더를 찾지 못했어요')
  const on = x.again ? undefined : d.sessions(t.id).find((s) => live(s))
  if (on) return { sid: on.id, botId: on.botId, folder: d.bot(on.botId)?.name ?? bot.name, made: false }
  const full = d.room(bot.id); if (full) throw new DayError(409, full)
  if (inbox && !orch) d.day.assign(t.line, t.title, bot.id, t.who)
  if (x.prompt?.trim()) d.day.setPrompt(t.id, x.prompt.trim())
  const sid = d.open(bot.id, plainTitle(t.title), t.id)
  void (async () => {
    try { const text = await giveText(d, t.id, bot.name, x.prompt?.trim()); d.send(bot.id, sid, text) } catch (e) { d.fail(sid, (e as Error).message) }
  })()
  return { sid, botId: bot.id, folder: bot.name, made: true }
}
/** 봇이 받는 말 — 시킬 말이 먼저고, 할 일에 적어 둔 것이 뒤따른다. 첨부는 대화의 첨부와 같은 꼬리라 화면에서 칩이 된다 */
export async function giveText(d: Pick<GiveDeps, 'day' | 'write'>, id: string, folder: string, own?: string): Promise<string> {
  const v = d.day.byTask(id); if (!v) throw new Error('할 일을 다시 찾지 못했어요')
  const { t, at, abs, note } = v, pics = note.files.filter((f) => f.image && !f.gone).length
  const made = own || note.prompt.trim() || (await d.write({ title: t.title, desc: [note.body, t.desc].find((s) => s.trim()) ?? '', due: t.due, folder, history: note.past.map((p) => `${p.when} ${p.text}`).join(' / '), images: pics })) || ''
  if (made && !own && !note.prompt.trim()) d.day.setPrompt(id, made)
  const body = note.body.trim(), cut = body.length > 12_000 ? `${body.slice(0, 12_000)}\n…(뒤가 더 있어요 — ${at} 의 세부 파일을 읽어 주세요)` : body
  const facts = [`할 일: ${t.title}`, note.first ? `첫 행동: ${note.first}` : '', t.sched ? `하기로 한 날: ${dueText(t.sched)}${t.at ? ` ${t.at}` : ''}` : '', t.due ? `마감: ${dueText(t.due)}` : '', `적힌 곳: ${at}`].filter(Boolean)
  const links = note.links.map((l) => `- ${l.title ? `${l.title} ` : ''}${l.url}`), files = note.files.filter((f) => !f.gone).map((f) => (f.dir ? `- ${join(abs, f.rel)}/ (폴더 — 안의 파일들)` : `- ${join(abs, f.rel)}`))
  return [made || fallbackTodoPrompt({ title: t.title, desc: '', images: pics }), facts.join('\n'), cut ? `내용:\n${cut}` : '', links.length ? `링크:\n${links.join('\n')}` : ''].filter(Boolean).join('\n\n') + (files.length ? `\n\n${ATTACH_HEAD}\n${files.join('\n')}` : '')
}
