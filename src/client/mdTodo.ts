import { EditorSelection, EditorState, Facet, Prec, StateEffect, StateField, type Extension, type Text, type TransactionSpec } from '@codemirror/state'
import { EditorView, WidgetType, keymap, type Command } from '@codemirror/view'
import { enterSplit, fixLine, isTask, mark, stripTails, tailAt, toggleText, unmark } from '../core/docTodo'
import { ymd } from '../core/due'
import { hm } from '../core/day'
import { newTodoId, type LineMeta } from '../core/todo'

/**
 * 편집기 속 할 일 (UN · 2026-12-26 · docs/PRD.md §4.9) — 문서에서 친 체크박스가 곧 할 일이 된다.
 *
 * - 사람이 새로 만든 체크박스에만 번호를 단다. 번호는 **저장하는 순간** 붙는다 — 치는 도중에 붙이면 빈 줄에서 ⏎ 로 목록을 끝내는 일과 한글 조합이 깨진다.
 * - 번호와 날짜는 줄 끝에 숨고 그 자리에 칩이 선다. 커서는 칩 뒤로 못 간다(거기서 지우면 날짜가 통째로 사라진다).
 * - 모드는 편집기마다 하나: `doc` 문서(번호가 붙은 줄만 할 일) · `list` todo.md(모든 줄이 할 일 · 번호를 달지 않는다) · 없음(할 일을 다루지 않는 글).
 */
export type TodoMode = 'doc' | 'list' | ''
export const todoMode = Facet.define<TodoMode, TodoMode>({ combine: (v) => v[0] ?? '' })
/** 칩을 눌렀다 — 줄 번호(1부터)와 칩 자리 */
export type OnWhen = (line: number, meta: LineMeta, el: HTMLElement) => void
export const onWhen = Facet.define<OnWhen, OnWhen | undefined>({ combine: (v) => v[0] })

// ───────── 칩 ─────────
const short = (d: string, today: string): string => (d === today ? '오늘' : d === ymd(new Date(new Date(`${today}T12:00`).getTime() + 86_400_000)) ? '내일' : `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`)
export function chipText(m: LineMeta, done: boolean, today = ymd(new Date())): { text: string; late: boolean } {
  if (done) return { text: '', late: false }
  const at = m.at ? hm(Number(m.at.slice(0, 2)) * 60 + Number(m.at.slice(3))) : '', bits: string[] = []
  if (m.sched) bits.push(at && m.sched === today ? at : [short(m.sched, today), at].filter(Boolean).join(' ')); else if (m.someday) bits.push('언젠가')
  if (m.due) bits.push(`${short(m.due, today)} 마감`)
  return { text: bits.join(' · '), late: !!(m.due && m.due < today) || !!(m.sched && m.sched < today) }
}
const CAL = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5"/></svg>'
const UP = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="3"/><path d="M8 5.5v5M5.5 8h5"/></svg>'
export class WhenWidget extends WidgetType {
  constructor(readonly text: string, readonly late: boolean, readonly tap: boolean) { super() }
  eq(o: WhenWidget) { return o.text === this.text && o.late === this.late && o.tap === this.tap }
  toDOM(view: EditorView) {
    const b = document.createElement(this.tap ? 'button' : 'span'); b.className = `lp-when${this.text ? '' : ' none'}${this.late ? ' late' : ''}`
    if (this.text) b.textContent = this.text; else b.innerHTML = CAL
    if (this.tap) { b.setAttribute('type', 'button'); b.title = '할 날 정하기'; b.setAttribute('aria-label', this.text ? `할 날 ${this.text}` : '할 날 정하기'); b.onmousedown = (e) => e.preventDefault(); b.onclick = (e) => { e.preventDefault(); const l = view.state.doc.lineAt(view.posAtDOM(b)), t = tailAt(l.text); if (t) view.state.facet(onWhen)?.(l.number, t.meta, b) } }
    return b
  }
  ignoreEvent() { return true }
}
/** 체크리스트 줄 끝 — 누르면 할 일이 된다 */
export class RaiseWidget extends WidgetType {
  eq() { return true }
  toDOM(view: EditorView) {
    const b = document.createElement('button'); b.className = 'lp-raise'; b.type = 'button'; b.title = '할 일로 올리기'; b.setAttribute('aria-label', '할 일로 올리기'); b.innerHTML = UP
    b.onmousedown = (e) => e.preventDefault(); b.onclick = (e) => { e.preventDefault(); const l = view.state.doc.lineAt(view.posAtDOM(b)), n = mark(l.text, newTodoId()); if (n !== l.text) view.dispatch(swap(l.from, l.text, n, 'input.todo')) }
    return b
  }
  ignoreEvent() { return true }
}
/** 한 줄을 바꾼다 — 같은 앞뒤는 두고 다른 곳만 */
function swap(from: number, was: string, now: string, userEvent: string): TransactionSpec {
  let a = 0, z = 0; const max = Math.min(was.length, now.length)
  while (a < max && was[a] === now[a]) a++
  while (z < max - a && was[was.length - 1 - z] === now[now.length - 1 - z]) z++
  return { changes: { from: from + a, to: from + was.length - z, insert: now.slice(a, now.length - z) }, userEvent }
}
/** 체크 — 번호가 붙은 줄은 끝낸 날까지 단다 */
export function toggleAt(state: EditorState, pos: number, on: boolean): TransactionSpec {
  const l = state.doc.lineAt(pos)
  if (state.facet(todoMode) !== 'doc') return { changes: { from: pos, to: pos + 1, insert: on ? 'x' : ' ' }, userEvent: 'input.toggle' }
  return swap(l.from, l.text, toggleText(l.text, on, ymd(new Date())), 'input.toggle')
}
/** 칩 메뉴가 고른 것 — 그 줄의 표식만 바꾼다. null 이면 할 일에서 뺀다 */
export function setLine(view: EditorView, line: number, f: (text: string) => string): void {
  if (line > view.state.doc.lines) return
  const l = view.state.doc.line(line), n = f(l.text); if (n !== l.text) view.dispatch(swap(l.from, l.text, n, 'input.todo'))
}
export { unmark }

// ───────── 새로 친 줄 기억하기 ─────────
const fresh = StateEffect.define<number>(), settled = StateEffect.define<number[]>()
/** 번호를 기다리는 줄들의 시작 자리 */
export const freshField = StateField.define<number[]>({
  create: () => [],
  update(v, tr) {
    let out = tr.docChanged ? v.map((p) => tr.changes.mapPos(p, -1)) : v
    for (const e of tr.effects) { if (e.is(fresh)) out = [...out, e.value]; else if (e.is(settled)) out = e.value }
    if (tr.docChanged && tr.state.facet(todoMode) === 'doc' && tr.isUserEvent('input') && !tr.isUserEvent('input.paste') && !tr.isUserEvent('input.drop') && !tr.isUserEvent('input.toggle') && !tr.isUserEvent('input.todo')) {
      const back = tr.changes.invertedDesc, old = tr.startState.doc
      eachLine(tr.newDoc, tr.changes, (n) => {
        const l = tr.newDoc.line(n); if (!isTask(l.text) || tailAt(l.text)?.meta.id) return
        const o = old.lineAt(back.mapPos(l.from, -1))
        // 이미 있던 체크 칸이거나 거기서 이어 쓴 줄이면 할 일로 치지 않는다 — 앞줄이 새로 친 것이면 이어받는다
        if (isTask(o.text) && !v.includes(o.from)) return
        out = [...out, l.from]
      })
    }
    return out === v ? v : [...new Set(out.map((p) => (p <= tr.newDoc.length ? tr.newDoc.lineAt(p).from : -1)))].filter((p) => p >= 0 && isTask(tr.newDoc.lineAt(p).text))
  }
})
function eachLine(doc: Text, ch: { iterChangedRanges: (f: (a: number, b: number, c: number, d: number) => void) => void }, f: (n: number) => void): void {
  const seen = new Set<number>()
  ch.iterChangedRanges((_a, _b, from, to) => { for (let n = doc.lineAt(from).number, e = doc.lineAt(Math.min(to, doc.length)).number; n <= e; n++) if (!seen.has(n)) { seen.add(n); f(n) } })
}
/** 저장 직전 — 글이 있는 새 줄에 번호를 단다. 달 것이 없으면 null */
export function number(state: EditorState, id = newTodoId): TransactionSpec | null {
  const list = state.field(freshField, false); if (!list?.length) return null
  const changes: { from: number; insert: string }[] = [], left: number[] = []
  for (const p of list) { const l = state.doc.lineAt(p), n = mark(l.text, 'xxxxxxxx'); if (n === l.text) { if (!tailAt(l.text)?.meta.id) left.push(p); continue } if (n.startsWith(l.text)) changes.push({ from: l.to, insert: mark(l.text, id()).slice(l.text.length) }); else changes.push({ from: l.to, insert: ` <!-- t:${id()} -->` }) }
  return changes.length ? { changes: changes.sort((a, b) => a.from - b.from), effects: settled.of(left), userEvent: 'input.todo' } : null
}
/** 번호를 기다리는 글이 있나 */
export const waiting = (state: EditorState): boolean => !!number(state, () => 'xxxxxxxx')

// ───────── 줄을 나누고 합칠 때 ─────────
const tailOf = (state: EditorState, pos: number) => { const l = state.doc.lineAt(pos), t = state.facet(todoMode) ? tailAt(l.text) : null; return t ? { l, at: l.from + t.from } : null }
const enter: Command = (view) => {
  const { state } = view, r = state.selection.main; if (!r.empty || !state.facet(todoMode)) return false
  const l = state.doc.lineAt(r.head), s = enterSplit(l.text, r.head - l.from); if (!s) return false
  const text = s.next ? `${s.head}\n${s.next}${s.rest}` : ''
  const caret = l.from + (s.next ? s.head.length + 1 + s.next.length : 0), doc = state.facet(todoMode) === 'doc'
  view.dispatch({ changes: { from: l.from, to: l.to, insert: text }, selection: { anchor: caret }, effects: s.next && doc ? fresh.of(l.from + s.head.length + 1) : [], scrollIntoView: true, userEvent: 'input.todo-enter' })
  return true
}
/** 숨은 표식 앞에서 오른쪽으로 — 다음 줄 처음 */
const right = (extend: boolean): Command => (view) => {
  const { state } = view, r = state.selection.main; if (!extend && !r.empty) return false
  const t = tailOf(state, r.head); if (!t || r.head !== t.at || t.l.number === state.doc.lines) return false
  const to = t.l.to + 1; view.dispatch({ selection: extend ? EditorSelection.range(r.anchor, to) : { anchor: to }, scrollIntoView: true, userEvent: 'select' }); return true
}
/** 숨은 표식 앞에서 앞으로 지우기 — 표식이 아니라 줄바꿈을 지운다 */
const del: Command = (view) => {
  const { state } = view, r = state.selection.main; if (!r.empty) return false
  const t = tailOf(state, r.head); if (!t || r.head !== t.at) return false
  if (t.l.number < state.doc.lines) view.dispatch({ changes: { from: t.l.to, to: t.l.to + 1 }, userEvent: 'delete.forward' })
  return true
}
const kill: Command = (view) => {
  const { state } = view, r = state.selection.main, t = r.empty ? tailOf(state, r.head) : null; if (!t) return false
  if (r.head >= t.at) return del(view)
  view.dispatch({ changes: { from: r.head, to: t.at }, userEvent: 'delete.forward' }); return true
}
/** 붙거나 망가진 줄의 표식을 바로잡고, 커서가 표식 뒤에 서지 않게 한다 */
export const tidy = EditorState.transactionFilter.of((tr) => {
  if (!tr.startState.facet(todoMode)) return tr
  const specs: TransactionSpec[] = [], doc = tr.newDoc
  let sel = tr.newSelection.main
  if (tr.docChanged && (tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('move'))) {
    const changes: { from: number; to: number; insert: string }[] = []; let caret: number | null = null, shift = 0
    eachLine(doc, tr.changes, (n) => {
      const l = doc.line(n), f = fixLine(l.text); if (f === l.text) return
      if (sel.empty && sel.head >= l.from && sel.head <= l.to) { const pre = l.text.slice(0, sel.head - l.from), t = tailAt(pre); caret = l.from + shift + Math.min(t ? t.from : pre.length, tailAt(f)?.from ?? f.length) }
      changes.push({ from: l.from, to: l.to, insert: f }); shift += f.length - l.text.length
    })
    if (changes.length) return [tr, { changes, ...(caret !== null ? { selection: { anchor: caret } } : {}), sequential: true }]
  }
  if (tr.selection && tr.newSelection.ranges.length === 1) {
    const back = (p: number) => { const l = doc.lineAt(p), t = tailAt(l.text); return t && p > l.from + t.from ? l.from + t.from : p }
    const head = back(sel.head), anchor = sel.empty ? head : back(sel.anchor)
    if (head !== sel.head || anchor !== sel.anchor) { sel = EditorSelection.range(anchor, head); specs.push({ selection: sel, sequential: true }) }
  }
  return specs.length ? [tr, ...specs] : tr
})

// ───────── 복사 · 자르기 · 붙이기 ─────────
// 밖으로 나가는 글에는 번호가 없다. 잘라서 다시 붙이는 것은 «옮기기» 라 번호와 날짜를 그대로 돌려준다
let cut: { out: string; raw: string } | null = null, cutting = false
const has = (doc: Text, id: string) => doc.toString().includes(`<!-- t:${id} -->`)
const clip: Extension = [
  EditorView.domEventHandlers({ copy: () => { cut = null; return false } }),
  Prec.highest(EditorView.domEventHandlers({ cut: () => { cutting = true; setTimeout(() => { cutting = false }, 0); return false } })),
  EditorView.clipboardOutputFilter.of((text, state) => {
    if (!state.facet(todoMode)) return text
    const out = stripTails(text); if (cutting) cut = out === text ? null : { out, raw: text }
    return out
  }),
  EditorView.clipboardInputFilter.of((text, state) => {
    if (!cut || state.facet(todoMode) !== 'doc' || text.replace(/\r\n/g, '\n') !== cut.out) return text
    return cut.raw.split('\n').map((l) => { const id = tailAt(l)?.meta.id; return id && has(state.doc, id) ? unmark(l) : l }).join('\n')
  })
]
/** 줄 맨 앞의 `[]` 와 빈칸 — 체크박스 */
const boxes = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== ' ' || from !== to || !view.state.facet(todoMode)) return false
  const l = view.state.doc.lineAt(from), m = /^(\s*)(?:- )?\[ ?\]$/.exec(l.text.slice(0, from - l.from)); if (!m) return false
  const rest = l.text.slice(from - l.from).replace(/^\s+/, ''), now = `${m[1]}- [ ] `
  view.dispatch({ changes: { from: l.from, to: l.to, insert: now + rest }, selection: { anchor: l.from + now.length }, userEvent: 'input.type' }); return true
})
export function todoExt(mode: TodoMode, when?: OnWhen): Extension {
  return !mode ? [] : [todoMode.of(mode), ...(when ? [onWhen.of(when)] : []), freshField, tidy, boxes, clip,
    Prec.high(keymap.of([{ key: 'Enter', run: enter }, { key: 'ArrowRight', run: right(false), shift: right(true) }, { key: 'Delete', run: del }, { key: 'Mod-Delete', run: kill }, { key: 'Alt-Delete', run: (v) => { const t = tailOf(v.state, v.state.selection.main.head); return !!t && v.state.selection.main.head >= t.at && del(v) } }, { mac: 'Ctrl-k', run: kill }, { mac: 'Ctrl-d', run: del }]))]
}
