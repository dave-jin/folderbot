import { hasMin, joinDesc, readDesc } from './day'
import { splitMeta, splitTags } from './todo'

/**
 * 할 일 하나의 글 (TD · 2026-12-26 Dave «더블 클릭하면 상세 할일 편집이 나오고 거기서 이름, 내용 첨부, 링크 등 모두 수정하고 싶어»)
 *
 * - todo.md 의 줄에는 **짧은 한 줄**만 둔다 — 목록과 Akiflow 와 봇이 읽는다. 긴 내용은 세부 파일 «내용» 에 산다(`todoNote`).
 * - 봇이 줄 끝에 이어 붙인 «→ 12/11 03:13: …» 는 지난 경위다. 보일 때만 날짜별로 나누고, 사람이 내용을 고칠 때 비로소 세부 파일로 내린다.
 */
export interface Past { /** `12/11 03:13` — 날짜 없이 적힌 글이면 빈 글 */ when: string; text: string }
const ARROW = /(?:^|\s)→\s*(\d{1,2}\/\d{1,2}(?:\s*\([일월화수목금토]\))?(?:\s+\d{1,2}:\d{2})?)(\s*[:：])?(?:\s*[—-](?!\s*(?:약\s*\d|첫 행동)))?\s*/g
/** 끝의 «— 약 N분 · 첫 행동: …» — 경위가 그 앞에 끼어 있어도 머리말의 것이다 */
const TAIL = /(?:^|\s*—\s*)(?:약\s*\d+\s*(?:분|시간)|첫 행동\s*:)(?:(?!\s→).)*$/
/** «12/5 → 12/11» — 날짜에서 날짜로 가는 화살표는 경위가 아니라 글이다 */
const RANGE = /\d{1,2}\/\d{1,2}(?:\s*\(.\))?(?:\s+\d{1,2}:\d{2})?$/

/** 설명 → 머리말과 지난 경위(적힌 차례) */
export function splitPast(desc: string): { head: string; past: Past[] } {
  const all = [...desc.matchAll(ARROW)].filter((m) => m[2] || !RANGE.test(desc.slice(0, m.index!)))
  // 끝의 꼬리는 마지막 경위 뒤에 붙어 있다 — 그것을 빼고 남는 말이 없는 화살표도 경위가 아니다
  const cut = (l: RegExpMatchArray[]) => { const m = l[l.length - 1], from = m.index! + m[0].length, t = TAIL.exec(desc.slice(from)); return { tail: t?.[0] ?? '', end: t ? from + t.index : desc.length } }
  let marks = all; for (;;) { if (!marks.length) return { head: desc.trim(), past: [] }; const { end } = cut(marks), ok = marks.filter((m, i) => desc.slice(m.index! + m[0].length, i + 1 < marks.length ? marks[i + 1].index! : end).trim()); if (ok.length === marks.length) break; marks = ok }
  const { tail, end } = cut(marks)
  const past = marks.map((m, i): Past => ({ when: m[1].replace(/\s+/g, ' '), text: desc.slice(m.index! + m[0].length, i + 1 < marks.length ? marks[i + 1].index! : end).trim() }))
  return { head: `${desc.slice(0, marks[0].index!).trim()}${tail}`.trim(), past }
}
export const joinPast = (l: Past[]): string => l.map((p) => (p.when ? `→ ${p.when}: ${p.text}` : p.text)).join('\n')
/** 세부 파일 «지난 경위» — 한 줄에 하나. 날짜 없이 적힌 옛 글도 한 줄로 본다 */
export const readPast = (s: string): Past[] => s.split('\n').flatMap((l) => { const t = l.trim(); if (!t) return []; const r = splitPast(t.replace(/^[-*]\s+/, '')); return [...(r.head ? [{ when: '', text: r.head }] : []), ...r.past] })

export const LINE_MAX = 120
const plain = (s: string): string => s.replace(/^\s*(?:#{1,6}\s+|>\s?|[-*]\s+\[[ xX]\]\s+|[-*]\s+|\d+[.)]\s+)/, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*|~~|`|<!--|-->/g, '').replace(/\s+/g, ' ').trim()
/** 줄에 적었을 때 표식 · 태그 · 걸리는 시간 · 경위로 읽힐 말을 뺀다 — 내용에 «약 30분» 이라고 썼다고 걸리는 시간이 바뀌면 안 된다 */
const quiet = (s: string): string => { for (let t = s; ;) { const n = readDesc(splitPast(splitTags(splitMeta(t).text).text).head).memo; if (n === t) return n; t = n } }   // 두 번 나올 수도 있다 — 뺄 것이 없을 때까지
/** 내용의 첫 글 — 제목 줄은 건너뛰고 문단에서. 120자에서 끊는다 */
export function brief(body: string): string {
  const l = body.split('\n').filter((x) => x.trim()), first = l.find((x) => !/^\s*(#|```|~~~|\|)/.test(x)) ?? l[0] ?? '', t = plain(first)
  return quiet(t.length <= LINE_MAX ? t : `${t.slice(0, LINE_MAX - 1).trimEnd()}…`)
}
/** 줄 하나로 다 담기는 글인가 — 서식도 줄바꿈도 없고 120자까지 */
export const fitsLine = (body: string): boolean => { const t = body.trim(); return !t.includes('\n') && t.length <= LINE_MAX && plain(t) === t.replace(/\s+/g, ' ') && quiet(t) === t.replace(/\s+/g, ' ') }

export interface TaskText { body: string; first: string; min: number; hasMin: boolean; past: Past[] }
/** 줄의 설명과 세부 파일 → 창에 보일 글 */
export function readText(desc: string, note: { body: string; history: string }): TaskText {
  const { head, past } = splitPast(desc), d = readDesc(head), old = readPast(note.history)
  // 세부 파일에 내용이 있는데 줄의 설명이 그 첫 글과 다르면 — 봇이나 사람이 줄을 따로 고친 것이다. 잃지 않게 경위 맨 앞에 보인다
  const extra = note.body && d.memo && d.memo !== brief(note.body) ? [{ when: '', text: d.memo }] : []
  return { body: note.body || d.memo, first: d.first, min: d.min, hasMin: hasMin(head), past: [...extra, ...[...past].reverse(), ...old] }
}
/** 창에서 고친 글 → 줄의 설명과 세부 파일. 안 준 칸은 그대로 */
export function writeText(desc: string, note: { body: string; history: string }, to: { body?: string; first?: string; min?: number | null }): { desc: string; body: string; history: string } {
  const now = readText(desc, note), min = to.min === undefined ? (now.hasMin ? now.min : null) : to.min, first = to.first === undefined ? now.first : to.first
  if (to.body === undefined) { const { head, past } = splitPast(desc), h = joinDesc(readDesc(head).memo, first, min); return { desc: [h, ...past.map((p) => `→ ${p.when}: ${p.text}`)].filter(Boolean).join(' '), body: note.body, history: note.history } }
  const body = to.body.replace(/^\n+|\s+$/g, ''), short = fitsLine(body)
  return { desc: joinDesc(short ? body : brief(body), first, min), body: short ? '' : body, history: joinPast(now.past) }
}
