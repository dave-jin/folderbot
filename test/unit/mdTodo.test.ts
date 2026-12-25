import { EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { chipText, freshField, number, todoExt, toggleAt } from '../../src/client/mdTodo'

const T = '<!-- t:abcd1234 -->'
const S = (doc: string, at = doc.length, mode: 'doc' | 'list' = 'doc') => EditorState.create({ doc, selection: { anchor: at }, extensions: todoExt(mode) })
const type = (s: EditorState, text: string, at = s.selection.main.head, ev = 'input.type') => s.update({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: ev }).state
const save = (s: EditorState) => { let n = 0; const t = number(s, () => `id00000${++n}`); return t ? s.update(t).state : s }

describe('UN · 편집기 — 무엇에 번호가 붙나', () => {
  it('새로 친 체크박스는 저장할 때 번호가 붙는다', () => {
    const s = save(type(type(S('글\n'), '- [ ] '), '견적')); expect(s.doc.toString()).toBe('글\n- [ ] 견적 <!-- t:id000001 -->'); expect(s.selection.main.head).toBe(10); expect(number(s)).toBeNull()
  })
  it('한 글자씩 쳐도 · 글이 아직 없으면 기다린다', () => {
    let s = S(''); for (const c of '- [ ] ') s = type(s, c); expect(number(s)).toBeNull(); expect(s.field(freshField)).toEqual([0]); expect(save(type(s, '물')).doc.toString()).toBe('- [ ] 물 <!-- t:id000001 -->')
  })
  it('있던 체크 칸을 고치거나 이어 써도 붙지 않는다', () => {
    expect(number(type(S('- [ ] 물'), ' 두 병'))).toBeNull(); expect(number(type(S('- [ ] 물'), '\n- [ ] 휴지'))).toBeNull()
  })
  it('붙여넣은 체크 칸에는 붙지 않는다', () => expect(number(type(S(''), '- [ ] 물\n- [ ] 휴지', 0, 'input.paste'))).toBeNull())
  it('todo.md 에는 달지 않는다', () => expect(number(type(S('', 0, 'list'), '- [ ] 물'))).toBeNull())
  it('마감을 손으로 적은 줄도', () => expect(save(type(S(''), '- [ ] 견적 📅 2026-12-30')).doc.toString()).toBe('- [ ] 견적 📅 2026-12-30 <!-- t:id000001 -->'))
})
describe('UN · 편집기 — 표식 지키기', () => {
  const L = `- [ ] 견적 ${T}`
  it('커서는 표식 뒤로 못 간다', () => { const s = S(`${L}\n다음`, 0).update({ selection: { anchor: L.length } }).state; expect(s.selection.main.head).toBe(8) })
  it('막 친 빈칸 뒤에 이어 쓴다', () => { let s = type(S(`${L}`, 8), ' '); s = type(s, '두 안'); expect(s.doc.toString()).toBe(`- [ ] 견적 두 안 ${T}`) })
  it('아랫줄이 올라붙으면 표식이 끝으로 가고 커서는 이어 붙은 자리', () => {
    const s0 = S(`${L}\n보내기`, L.length + 1), s = s0.update({ changes: { from: L.length, to: L.length + 1 }, selection: { anchor: L.length }, userEvent: 'delete.backward' }).state
    expect(s.doc.toString()).toBe(`- [ ] 견적보내기 ${T}`); expect(s.selection.main.head).toBe(8)
  })
  it('체크 칸을 지우면 표식도 지운다', () => expect(S(L, 6).update({ changes: { from: 0, to: 6 }, userEvent: 'delete.backward' }).state.doc.toString()).toBe('견적'))
  it('체크하면 끝낸 날이 붙고 풀면 떨어진다', () => {
    const s = S(L, 0), a = s.update(toggleAt(s, 3, true)).state; expect(a.doc.toString()).toMatch(/^- \[x\] 견적 ✅ \d{4}-\d\d-\d\d <!-- t:abcd1234 -->$/); expect(a.update(toggleAt(a, 3, false)).state.doc.toString()).toBe(L)
  })
})
it('칩 글자 — 오늘은 시각만, 끝냈으면 비운다', () => {
  const d = '2026-12-26', c = (m: object, done = false) => chipText({ by: 'me', ...m }, done, d)
  expect(c({ sched: d })).toEqual({ text: '오늘', late: false }); expect(c({ sched: d, at: '10:30' }).text).toBe('10:30'); expect(c({ sched: '2026-12-27', at: '14:00' }).text).toBe('내일 14:00')
  expect(c({ sched: '2026-12-30', due: '2027-01-02' }).text).toBe('12/30 · 1/2 마감'); expect(c({ due: '2026-12-20' }).late).toBe(true); expect(c({}).text).toBe(''); expect(c({ sched: d }, true).text).toBe('')
})
