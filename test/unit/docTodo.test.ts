import { describe, expect, it } from 'vitest'
import { docItems, docName, plainTitle, enterSplit, fixLine, isTask, mark, stripTails, tailAt, toggleText, unmark } from '../../src/core/docTodo'

const T = '<!-- t:abcd1234 -->', U = '<!-- t:zzzz9999 -->'
describe('문서 속 할 일 — 줄 끝 표식', () => {
  it('할 일 줄의 표식이 어디서 시작하는지', () => {
    expect(tailAt(`- [ ] 견적 보내기 ${T}`)).toMatchObject({ from: 12, meta: { id: 'abcd1234' } })
    expect(tailAt(`  - [x] 하나 ⏳ 2026-12-28 <!-- at:14:00 --> ${T}`)).toMatchObject({ from: 10, meta: { sched: '2026-12-28', at: '14:00' } })
    expect(tailAt('- [ ] 그냥 체크')).toBeNull()
    expect(tailAt(`본문 ${T}`)).toBeNull()
    expect(tailAt(`- [ ]  ${T}`)?.from).toBe(6)                         // 빈 할 일 — `- [ ] ` 는 남긴다
    expect(tailAt('- [ ] 글 <!-- 메모 -->')).toBeNull()                  // 모르는 주석은 글이다
  })
  it('새 할 일에 번호를 단다 · 글이 비었거나 이미 있으면 그대로', () => {
    expect(mark('- [ ] 견적', 'abcd1234')).toBe(`- [ ] 견적 ${T}`)
    expect(mark('- [ ] 견적 ', 'abcd1234')).toBe(`- [ ] 견적  ${T}`); expect(tailAt(`- [ ] 견적  ${T}`)?.from).toBe(9)   // 막 친 빈칸은 남긴다
    expect(mark('- [ ] 견적 📅 2026-12-30', 'abcd1234')).toBe(`- [ ] 견적 📅 2026-12-30 ${T}`)
    expect(mark('- [ ] ', 'abcd1234')).toBe('- [ ] ')
    expect(mark(`- [ ] 견적 ${U}`, 'abcd1234')).toBe(`- [ ] 견적 ${U}`)
    expect(mark('그냥 글', 'abcd1234')).toBe('그냥 글')
  })
  it('할 일에서 빼면 날짜와 번호가 모두 떨어진다', () => expect(unmark(`- [ ] 견적 ⏳ 2026-12-28 <!-- at:14:00 --> ${T}`)).toBe('- [ ] 견적'))
  it('체크하면 끝낸 날을 달고 풀면 뗀다 · 번호 없는 칸은 한 글자만', () => {
    expect(toggleText(`- [ ] 견적 ${T}`, true, '2026-12-26')).toBe(`- [x] 견적 ✅ 2026-12-26 ${T}`)
    expect(toggleText(`- [x] 견적 ✅ 2026-12-26 ${T}`, false, '2026-12-26')).toBe(`- [ ] 견적 ${T}`)
    expect(toggleText('* [ ] 물', true, '2026-12-26')).toBe('* [x] 물')
  })
})
describe('문서 속 할 일 — 줄을 나누고 합칠 때', () => {
  it('끝에서 ⏎ — 번호는 앞줄에 남는다', () => expect(enterSplit(`- [ ] 견적 보내기 ${T}`, 12)).toEqual({ head: `- [ ] 견적 보내기 ${T}`, next: '- [ ] ', rest: '' }))
  it('가운데서 ⏎ — 앞줄이 번호를 갖는다', () => expect(enterSplit(`  - [x] 견적 보내기 ${T}`, 10)).toEqual({ head: `  - [x] 견적 ${T}`, next: '  - [ ] ', rest: '보내기' }))
  it('빈 할 일에서 ⏎ — 목록을 끝낸다', () => expect(enterSplit(`- [ ]  ${T}`, 6)).toEqual({ head: '', next: '', rest: '' }))
  it('표식이 없거나 글 앞이면 기본 동작에 맡긴다', () => { expect(enterSplit('- [ ] 견적', 8)).toBeNull(); expect(enterSplit(`- [ ] 견적 ${T}`, 2)).toBeNull() })
  it('아랫줄이 붙으면 표식을 끝으로 옮긴다', () => expect(fixLine(`- [ ] 견적 ${T} 보내기`)).toBe(`- [ ] 견적 보내기 ${T}`))
  it('할 일 둘이 붙으면 앞의 번호만', () => expect(fixLine(`- [ ] 견적 ${T}보내기 📅 2026-12-30 ${U}`)).toBe(`- [ ] 견적보내기 📅 2026-12-30 ${T}`))
  it('체크 칸을 지우면 표식도 지운다', () => expect(fixLine(`견적 ⏳ 2026-12-28 ${T}`)).toBe('견적'))
  it('건드릴 것이 없으면 그대로 — 코드 속 글자 · 모르는 주석', () => { for (const s of [`- [ ] 견적 ${T}`, '- [ ] 물', '글 <!-- 메모 --> 뒤', '글 📅 2026-12-30', '']) expect(fixLine(s)).toBe(s) })
})
describe('문서 속 할 일 — 모으기와 복사', () => {
  it('번호가 붙은 줄만 할 일이다 · 코드 안은 아니다', () => {
    const md = ['# 회의', '', '## 다음', `- [ ] 견적: 두 안 ${T}`, '- [ ] 물', `- [ ]  <!-- t:empty000 -->`, '```', `- [ ] 예시 ${U}`, '```', `  - [x] 끝 ✅ 2026-12-26 <!-- t:done0000 -->`].join('\n')
    expect(docItems(md).map((t) => [t.line, t.title, t.desc, t.done, t.section, t.id])).toEqual([[3, '견적', '두 안', false, '다음', 'abcd1234'], [9, '끝', '', true, '다음', 'done0000']])
  })
  it('복사한 글에는 표식이 없다', () => expect(stripTails(`- [ ] 하나 ⏳ 2026-12-28 ${T}\n글\n- [ ] 둘 ${U}`)).toBe('- [ ] 하나 ⏳ 2026-12-28\n글\n- [ ] 둘'))
  it('할 일 줄인가', () => { expect(isTask('  - [ ] 글')).toBe(true); expect(isTask('- [ ]')).toBe(false); expect(isTask('- 글')).toBe(false) })
})
it('목록에 보일 제목', () => { expect(plainTitle('[[2. Area/메일/readme|메일 안내]] 와 **[[강의안]]** 고치기')).toBe('메일 안내 와 강의안 고치기'); expect(plainTitle('[글](https://a.b) 읽기')).toBe('글 읽기'); expect(docName('02_작업/강의안.md')).toBe('강의안') })
