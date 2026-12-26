import type { ChatItem } from './types'
import { askSummary } from './askDone'
import { splitAttach } from './attach'
import { mediaKind } from './media'
import { isBotSend, isCompactLine } from './oneThread'
type Tool = Extract<ChatItem, { kind: 'tool' }>
type Say = Extract<ChatItem, { kind: 'assistant' }>

/** 과정 한 단계 — 진행 글 한 줄과 그 뒤에 쓴 도구들. 글 없이 도구부터 쓴 첫 단계는 `text` 가 비어 있다 */
export interface Step { id: string; t: number; text: string; items: ChatItem[] }
/** DZ · 답 앞의 과정 — 회색 줄로 줄이고, 누르면 도구까지 펼친다 */
export interface ProcRow { k: 'proc'; id: string; steps: Step[]; /** 아직 도는 중 */ live: boolean; /** 다음 줄이 생긴 시각 — 걸린 시간을 잰다 */ endT?: number; /** 봇이 읽은 그림 · PDF · html(절대 경로) */ seen: string[] }
export type ChatRow = { k: 'item'; it: ChatItem } | ProcRow
  /** CL-1 B · 되감기로 대화에서 빠진 «이전 시도» — 접어 둔다. 그 턴이 고친 파일(`files`)은 접어도 보인다 */
  | { k: 'prior'; id: string; items: ChatItem[]; files: string[] }

/**
 * 진행 글이 아니라 **읽으라고 쓴 글**인가 — 문단이 둘 이상이거나 목록 · 표 · 제목 · 코드가 있으면 그렇다.
 * ⛔ 글자 수로 정하지 않는다. 맥미니 실제 턴 2,730개에서 이 규칙으로 200자 넘는 글이 접히는 턴은 1개였다(2026-12-21 실측).
 */
export function isReport(text: string): boolean {
  const s = text.trim()
  return /\n\s*\n/.test(s) || /^\s*(?:[-*+]|\d+[.)])\s+\S/m.test(s) || /^#{1,6}\s/m.test(s) || /^\s*\|.*\|/m.test(s) || /```/.test(s)
}
/** 진행 글을 회색 한 줄로 — 마크다운 기호를 걷고 줄바꿈을 잇는다 */
export function gistLine(text: string): string {
  return text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim()
}
export const stepTools = (s: Step): Tool[] => s.items.filter((x): x is Tool => x.kind === 'tool')
/** 화면 줄의 이름표 — `key` · «여기부터 새 답» 자리가 같은 값을 쓴다 */
export const rowId = (r: ChatRow): string => (r.k === 'item' ? r.it.id : r.id)

/** 답이 오기 전의 줄 — 선이 이 위에 서면 답의 시작을 못 짚는다 */
const before = (r: ChatRow) => r.k === 'proc' || (r.k === 'item' && ['subagent', 'todos', 'system', 'thinking', 'files'].includes(r.it.kind))
/** `i` 번 줄이 과정이면 그 턴의 답(또는 내가 답할 질문) 줄로 내려간다. 답이 아직 없으면 그대로 */
export function answerAt(rows: ChatRow[], i: number): number {
  if (i < 0) return i
  let j = i
  while (j < rows.length && before(rows[j])) j++
  const r = rows[j]
  return r && r.k === 'item' && r.it.kind !== 'user' ? j : i
}
/** 정해 둔 줄(id)이 지금 몇 번째인가 — 그새 진행 글로 접혔으면 그 과정 뒤의 답으로 옮긴다 */
export function markAt(rows: ChatRow[], id: string | null): number {
  if (!id) return -1
  const i = rows.findIndex((r) => rowId(r) === id)
  return i >= 0 ? i : answerAt(rows, rows.findIndex((r) => r.k === 'proc' && r.steps.some((s) => s.id === id || s.items.some((x) => x.id === id))))
}

const base = (p: string) => p.split('/').pop() ?? p
/** 지침 · 상태 파일 — 만들었어도 미리보기 카드로 펼치지 않는다(이름 칩 그대로) */
const HOUSE = new Set(['claude.md', 'agents.md', 'readme.md', 'state.md', 'state-past.md', 'todo.md', 'memory.md', 'skill.md'])
/** 답 아래 카드로 펼칠 파일인가 */
export const cardable = (p: string) => !HOUSE.has(base(p).toLowerCase()) && (/\.(md|txt)$/i.test(p) || ['image', 'pdf', 'html'].includes(mediaKind(p) ?? ''))
export const CARD_CAP = 4

/**
 * 대화를 줄로 편다.
 *
 * 🔴 **DZ · 한 턴은 «질문 → 과정 → 답» 이다** (2026-12-21 Dave: *«어디서부터 진짜 답변이 시작되는지 알기 어려워»* · 목업 «나. 회색 설명 줄»).
 *    종전에는 도구만 접고, 도구 사이의 진행 글은 답과 같은 밝기의 문단으로 늘어놓았다. 이제 진행 글과 도구를 **과정 한 덩어리**(`proc`)로 묶는다.
 *    · 한 턴의 **마지막 글이 답**이다. 뒤에 도구가 이어진 짧은 글은 진행 글(단계)이다.
 *    · 진행 글이라도 문단 · 목록 · 표 · 코드가 있으면(`isReport`) 제자리에 답처럼 남긴다 — 중간 보고가 숨지 않게.
 *    · 써지는 중인 글은 답 자리에 둔다. 뒤에 도구가 오면 그때 단계로 올라간다.
 *    · 접지 않는 것 — 답한 질문(`AskDone`) · 폴더 봇에게 맡긴 일(`TaskCard`)은 제자리에서 과정을 끊는다. 서브에이전트 · 할 일 위젯 · 그 밖의
 *      안내 줄은 과정 바로 아래에 선다(멈추기 · 열기가 숨지 않게). 요약 줄(«여기까지 요약했어요»)은 요약이 일어난 자리에 둔다.
 * ⛔ **문턱으로 접기를 정하지 않는다.** 기계는 언제나 접히고, 펼치는 것은 사람이 정한다(2026-09-13).
 * ⚠ 손댄 파일은 **답 아래**에 모은다(2026-09-15 Dave). 답 없이 끝나면 맨 끝 · 질문을 내면 질문 앞. 같은 파일은 한 번만.
 *
 * @param live 지금 도는 세션인가 — 마지막 턴의 «마지막 글» 을 아직 답으로 못 박지 않는다
 */
export function buildRows(items: ChatItem[], drill: string | null, live = false): ChatRow[] {
  if (drill) return items.filter((it) => it.kind === 'tool' && it.parentId === drill).map((it) => ({ k: 'item', it }))
  const out: ChatRow[] = []
  const put = (it: ChatItem) => { out.push({ k: 'item', it }) }

  /* ── 지금 턴 ── */
  let turn = '', n = 0                                   // 턴의 첫 항목 id · 그 턴의 파일 줄 번호(줄 이름표가 안 흔들리게)
  let steps: Step[] = []
  let aside: { at: number; it: ChatItem }[] = []         // 과정 바로 아래에 설 것 — 몇 번째 단계에서 나왔나
  let tail: { it: Say; post: ChatItem[] } | null = null  // 뒤에 도구가 아직 없는 짧은 글(답일 수 있다)과 그 뒤의 안내 줄
  let said = false                                       // 이 턴에 이미 읽을 글(`isReport`)이 나왔나
  let last = ''                                          // 이 턴에서 밝게 나간 글 — 그 글이 이미 보이는 파일은 카드로 또 펼치지 않는다
  let held: string[] = []; let wrote = new Set<string>(); let given = new Set<string>()
  /** 방금 요약으로 꺼낸 질문의 답 글 — 바로 뒤에 오는 같은 글의 사람 줄을 감출 때 쓴다 */
  let echo: string | null = null

  const chips = (busy = false) => {
    if (held.length) {
      const cards = busy ? [] : held.filter((p) => wrote.has(p) && cardable(p) && !(mediaKind(p) && last.includes(base(p)))).slice(0, CARD_CAP)
      put({ id: `f_${turn}_${n++}`, t: 0, kind: 'files', paths: held, ...(cards.length ? { cards } : {}) })
    }
    held = []
  }
  const lay = (ss: Step[], endT: number | undefined, on: boolean, answer: string) => {
    if (!ss.length) return
    // 도구도 진행 글도 없으면(생각 · 안내 줄뿐) 접을 과정이 아니다
    if (!ss.some((s) => s.text || stepTools(s).length)) { for (const s of ss) s.items.forEach(put); return }
    const seen: string[] = []
    for (const s of ss) for (const x of stepTools(s)) {
      const p = x.name === 'Read' && !x.isError ? String(x.input?.file_path ?? '') : ''
      if (p && ['image', 'pdf', 'html'].includes(mediaKind(p) ?? '') && !given.has(p) && !wrote.has(p) && !seen.includes(p) && !answer.includes(base(p))) seen.push(p)
    }
    out.push({ k: 'proc', id: `p_${ss[0].id}`, steps: ss, live: on, endT, seen })
  }
  /** 쌓인 과정을 내려놓는다 */
  const close = (endT?: number, on = false, answer = '') => { lay(steps, endT, on, answer); aside.forEach((a) => put(a.it)); steps = []; aside = [] }
  const toStep = () => {
    if (!tail) return
    steps.push({ id: tail.it.id, t: tail.it.t, text: gistLine(tail.it.text), items: tail.post.filter(quiet) })
    for (const x of tail.post) if (!quiet(x)) aside.push({ at: steps.length, it: x })
    tail = null
  }
  const speak = (it: Say, post: ChatItem[] = []) => { close(it.t, false, it.text); put(it); post.forEach(put); last += `\n${it.text}`; tail = null }
  const add = (it: ChatItem) => { toStep(); if (!steps.length) steps.push({ id: it.id, t: it.t, text: '', items: [] }); steps[steps.length - 1].items.push(it) }
  const end = (done: boolean, endT?: number) => {
    if (tail) speak(tail.it, tail.post)
    else if (done && !said && steps.length && steps[steps.length - 1].text) {
      // 마지막 글 뒤에 도구를 쓰고 끝난 턴 — 그 글이 답이다. 뒤의 도구는 답 아래 한 줄로 남긴다
      const s = steps.pop()!; const src = byId.get(s.id) as Say
      const late = aside.filter((a) => a.at > steps.length); aside = aside.filter((a) => a.at <= steps.length)
      speak(src)
      if (s.items.length) lay([{ id: `${s.id}_t`, t: s.items[0].t, text: '', items: s.items }], endT, false, src.text)
      late.forEach((a) => put(a.it))
    } else close(endT, !done)
    chips(!done)
    if (done) { said = false; last = ''; wrote = new Set(); given = new Set(); turn = ''; n = 0 }
  }

  const byId = new Map(items.map((x) => [x.id, x]))
  // CL-1 B · 되감기 표시 줄(`rewind`)이 가리키는 사람 말부터 그 줄 앞까지를 «이전 시도» 한 줄로 접는다
  const starts = new Map<string, string>()
  for (const it of items) if (it.kind === 'rewind') starts.set(it.from, it.id)
  let prior: { id: string; end: string; items: ChatItem[]; files: string[] } | null = null
  for (const it of items) {
    if (prior) {
      if (it.id !== prior.end) { prior.items.push(it); if (it.kind === 'files') for (const p of it.paths) if (!prior.files.includes(p)) prior.files.push(p); continue }
      out.push({ k: 'prior', id: prior.id, items: prior.items, files: prior.files }); prior = null; continue
    }
    if (starts.has(it.id)) { end(true, it.t); prior = { id: `pr_${it.id}`, end: starts.get(it.id)!, items: [it], files: [] }; continue }
    if (it.kind === 'rewind' || (it.kind === 'tool' && it.parentId)) continue
    if (!turn) turn = it.id
    if (it.kind === 'result') { end(true, it.t); if (!it.ok) put(it); continue }
    if (it.kind === 'user') {
      /* 요약이 선 질문의 **되읊는 사람 줄**(호스트 `askEcho` — 답만 « · » 로 이은 글)은 같은 내용이라 감춘다. 요약이 답을 다 못 읽었거나(partial)
         고친 글 전문이 붙은 줄은 그대로 둔다 — 그 줄에만 있는 내용이다 */
      const same = echo !== null && it.text === echo; echo = null
      if (same) continue
      if (it.steer) { const t = tail as { it: Say; post: ChatItem[] } | null; if (t?.it.streaming) speak(t.it, t.post); else { toStep(); close(it.t) } }   // 도는 턴에 끼워 넣은 말 — 턴은 이어진다
      else { end(true, it.t); turn = it.id }
      for (const f of splitAttach(it.text).files) given.add(f.abs)
      put(it); continue
    }
    if (it.kind === 'assistant') {
      echo = null; toStep()
      if (isReport(it.text)) { speak(it); said = true } else tail = { it, post: [] }
      continue
    }
    if (it.kind === 'files') { for (const p of it.paths) if (!held.includes(p)) held.push(p); continue }
    if (it.kind === 'subagent' || it.kind === 'todos') { toStep(); aside.push({ at: steps.length, it }); continue }
    if (it.kind === 'thinking' || it.kind === 'system') {
      const t = tail as { it: Say; post: ChatItem[] } | null
      if (t) t.post.push(it)
      // RC · 과정이 아직 없으면(턴과 턴 사이 · 턴의 첫머리) 요약 줄은 제 줄로 — 다음 과정에 숨거나 그 과정의 시작 시각이 되지 않게
      else if (isCompactLine(it) && !steps.length) { close(); put(it) }
      else if (quiet(it)) add(it); else aside.push({ at: steps.length, it })
      continue
    }
    if (it.name === 'Write' && !it.isError && typeof it.input?.file_path === 'string') wrote.add(it.input.file_path)
    if (it.name === 'AskUserQuestion') {
      const t = tail as { it: Say; post: ChatItem[] } | null
      if (t) speak(t.it, t.post)   // 질문 바로 앞의 글은 그 질문의 머리말이다 — 답을 기다리는 동안 회색으로 가라앉지 않게
      /* 🔴 **답한 질문은 접지 않는다** (2026-11-12 Dave: «뭘 답변했는지 제대로 내용이 안보인다»). 기계는 접히지만 이것은 **사람이 한 결정**이다.
         못 읽는 답 · 취소 · 아직 답 전인 질문은 도구로 묶는다 */
      const done = !it.isError ? askSummary(it.input, it.result) : null
      if (done) { close(it.t); chips(); put(it); echo = done.partial ? null : done.rows.map((r) => r.answer).join(' · '); continue }
    }
    /* ON · 폴더 봇에게 맡긴 일(`bot_send`)은 제 줄로 — 화면이 **작업 카드**로 그린다(오케스트레이터 한 줄기 · 2026-12-03) */
    if (isBotSend(it)) { toStep(); close(it.t); put(it); continue }
    add(it)
  }
  if (prior) out.push({ k: 'prior', id: prior.id, items: prior.items, files: prior.files })
  end(!live); return out
}
/** 과정 안 제자리에 둘 것 — 생각 · 자동 허용 · 턴 도중의 요약 줄(RC · 과정 아래로 내리면 한 턴의 요약이 모두 답 앞에 쌓인다). 그 밖의 안내는 과정 아래에 그대로 둔다 */
function quiet(it: ChatItem): boolean { return it.kind === 'thinking' || it.kind === 'tool' || isCompactLine(it) || (it.kind === 'system' && it.text.startsWith('자동 허용')) }

/** 접힌 머리 줄의 글귀 — «작업 6단계 · 도구 25회 · 1분 25초». 진행 글이 없으면 «도구 7회 · 파일 3개 · 12초» */
export function procHead(r: ProcRow): string {
  const tools = r.steps.flatMap(stepTools); const say = r.steps.filter((s) => s.text).length
  const files = new Set(tools.map((x) => x.input?.file_path ?? x.input?.path ?? x.input?.notebook_path).filter((v) => typeof v === 'string' && v)).size
  const sec = r.live || !r.endT ? 0 : Math.round((r.endT - r.steps[0].t) / 1000)
  return [say ? `작업 ${say}단계${r.live ? '째' : ''}` : '', tools.length ? `도구 ${tools.length}회` : '', !say && files ? `파일 ${files}개` : '', sec >= 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : sec ? `${sec}초` : ''].filter(Boolean).join(' · ')
}
/** md · txt 카드에 적을 제목과 앞머리 — 머리말(frontmatter)과 마크다운 기호를 걷는다 */
export function docGist(text: string): { title: string; body: string } {
  const ls = text.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/```[\s\S]*?(```|$)/g, '').split('\n').map((l) => l.trim()).filter((l) => l && !/^([-*_=]{3,}|\|?[\s:|-]+\|?)$/.test(l) && !/^<!--/.test(l))
  const h = ls.findIndex((l) => /^#{1,6}\s/.test(l))
  const clean = (l: string) => gistLine(l.replace(/^(?:#{1,6}|>|[-*+]|\d+[.)])\s+(?:\[[ x]\]\s*)?/, '').replace(/^\||\|$/g, '').replace(/\s*\|\s*/g, ' · '))
  return { title: h >= 0 ? clean(ls[h]) : '', body: ls.slice(h + 1).filter((l) => !/^#{1,6}\s/.test(l)).slice(0, 4).map(clean).join(' ').slice(0, 260) }
}
