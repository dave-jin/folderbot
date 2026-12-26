import { metaTail, parseTodo, splitMeta, toggleLine, type LineMeta } from './todo'
import type { TodoItem } from './types'

/**
 * 문서 속 할 일 (UN · 2026-12-26 Dave: *«todo.md 뿐만 아니라 모든 문서 안에서 바로 todo 를 만들 수 있다는게 좋은 아이디어»* · docs/PRD.md §4.9)
 *
 * 할 일은 **번호(`<!-- t:ID -->`)가 붙은 체크박스**다. 문서에는 할 일이 아닌 체크 칸(준비물 · 점검표)이 훨씬 많아서,
 * 사람이 새로 친 줄에만 번호를 달고 이미 있던 체크 칸은 그대로 둔다. todo.md 는 종전대로 모든 체크박스가 할 일이다.
 * 번호는 줄 끝에 숨어 있다 — 줄을 나누고 합치고 복사할 때 번호가 따라다니거나 두 벌이 되지 않게 여기서 셈한다.
 */
const TASK = /^(\s*)- \[( |x|X)\] /
const FENCE = /^\s{0,3}(```+|~~~+)/
const ID = /<!--\s*t:([a-z0-9]{8})\s*-->/
export const isTask = (s: string): boolean => TASK.test(s)
/** 이 줄에 번호가 붙어 있나 */
export const hasId = (s: string): boolean => isTask(s) && !!tailAt(s)?.meta.id

/** 할 일 줄의 숨길 표식 — `from` 은 글이 끝난 자리. 표식이 없으면 null */
export function tailAt(s: string): { from: number; meta: LineMeta } | null {
  const m = TASK.exec(s); if (!m) return null
  const body = s.slice(m[0].length), { text, meta } = splitMeta(body)
  const end = text ? body.indexOf(text) + text.length : 0, gap = body.slice(end).search(/\S/)
  // 글 뒤 빈칸은 하나만 표식의 것이다 — 사람이 막 친 빈칸까지 숨기면 그다음 글자가 앞말에 붙는다
  return gap < 0 ? null : { from: m[0].length + end + Math.max(0, gap - 1), meta }
}
const without = (m: LineMeta, id?: string): Partial<LineMeta> => ({ ...m, id })
/** 번호 달기 — 글이 비었거나 이미 번호가 있으면 그대로 */
export function mark(s: string, id: string): string {
  const m = TASK.exec(s); if (!m) return s
  const { text, meta } = splitMeta(s.slice(m[0].length))
  if (!text || meta.id) return s
  return tailAt(s) ? `${m[0]}${text}${metaTail(without(meta, id))}` : `${s}${metaTail({ id })}`
}
/** 할 일에서 빼기 — 체크 칸만 남는다 */
export function unmark(s: string): string { const m = TASK.exec(s); return m ? `${m[0]}${splitMeta(s.slice(m[0].length)).text}` : s }
/** 체크 — 번호가 있으면 끝낸 날까지, 없으면 한 글자만 바꾼다 */
export function toggleText(s: string, on: boolean, today: string): string {
  return hasId(s) ? toggleLine(s, 0, on, today) : s.replace(/\[[ xX]\]/, on ? '[x]' : '[ ]')
}

/** ⏎ — 표식이 있는 할 일 줄을 `at` 에서 나눈다. 번호는 앞줄에 남는다. 기본 동작에 맡길 자리면 null */
export function enterSplit(s: string, at: number): { head: string; next: string; rest: string } | null {
  const m = TASK.exec(s), t = tailAt(s); if (!m || !t || at < m[0].length) return null
  const text = s.slice(m[0].length, t.from); if (!text.trim()) return { head: '', next: '', rest: '' }
  const cut = Math.min(at, t.from)
  return { head: `${s.slice(0, cut).trimEnd()} ${s.slice(t.from).trim()}`, next: `${m[1]}- [ ] `, rest: s.slice(cut, t.from).trimStart() }
}
/** 고친 줄의 표식을 바로잡는다 — 줄이 붙어 가운데로 간 표식은 끝으로, 체크 칸이 없어진 줄의 표식은 지운다 */
export function fixLine(s: string): string {
  const first = ID.exec(s); if (!first) return s
  const m = TASK.exec(s)
  if (!m) { const { text, meta } = splitMeta(s); return meta.id ? text : s.replace(new RegExp(ID.source, 'g'), '').trimEnd() }
  if (!s.slice(first.index + first[0].length).trim()) return s
  // 앞 표식(번호와 날짜)을 떼어 글을 잇고, 뒤 표식의 날짜는 앞에 없는 것만 받는다
  const a = splitMeta(s.slice(m[0].length, first.index + first[0].length)), b = splitMeta(s.slice(first.index + first[0].length))
  const gap = /^\s/.test(s.slice(first.index + first[0].length)) ? ' ' : '', rest = b.text.replace(new RegExp(ID.source, 'g'), '').trim()
  const meta = { ...b.meta, ...Object.fromEntries(Object.entries(a.meta).filter(([, v]) => v !== undefined)), id: a.meta.id ?? first[1] } as LineMeta
  return `${m[0]}${a.text}${rest ? `${gap}${rest}` : ''}${metaTail(meta)}`
}
/** 밖으로 나가는 글 — 숨은 주석은 떼고 사람이 읽는 날짜는 남긴다 */
export const stripTails = (md: string): string => md.split('\n').map((l) => (tailAt(l) || ID.test(l) ? l.replace(/\s*<!--\s*(?:t|at|gcal|ak|note|rep|bot(?::proposed)?|someday)\b[^>]*-->/g, '') : l)).join('\n')

/** 이 문서의 할 일 — 번호가 붙고 글이 있는 줄. 코드 상자 안은 뺀다 */
export function docItems(md: string): TodoItem[] {
  if (!ID.test(md)) return []
  const lines = md.split(/\r?\n/), code = new Set<number>(); let fence = ''
  lines.forEach((l, i) => { const f = FENCE.exec(l)?.[1]; if (fence) { code.add(i); if (f && f[0] === fence[0] && f.length >= fence.length) fence = '' } else if (f) { fence = f; code.add(i) } })
  return parseTodo(md).filter((t) => t.id && t.title && !code.has(t.line))
}

/** 목록에 보일 제목 — 문서에서 온 줄에는 인용과 굵은 글씨가 섞여 있다 */
export const plainTitle = (s: string): string => s.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, a: string, b?: string) => b?.trim() || a.trim().split('/').pop()!.replace(/\.md$/i, '')).replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*|~~|`/g, '')
/** 문서 이름 — `02_작업/강의안.md` 는 «강의안» */
export const docName = (rel: string): string => rel.split('/').pop()!.replace(/\.md$/i, '')
