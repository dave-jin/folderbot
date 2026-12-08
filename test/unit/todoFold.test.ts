import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { foldDone, pastBlock, parseTodo, PAST_FILE } from '../../src/core/todo'
import { todoAdd, todoFold, todoFoldPeek, todoToggle, noteRead } from '../../src/host/todoStore'

/** TP-7 · todo.md 정리 — 끝난 줄 접기 · 봇 줄 120자 (2026-12-08 Dave 확정 «세부 파일 + 끝난 줄 접기») */
const MD = [
  '# todo', '', '## 요청',
  '- [ ] 열린 일: 그대로',
  '- [x] 오래 끝난 일: 옛날 ✅ 2026-10-01',
  '    → 처방: 들여 쓴 줄도 같이 간다',
  '- [x] 최근 끝난 일: 어제 ✅ 2026-12-07',
  '- [x] 날짜 없는 끝난 일: 예전 방식',
  '', '## 완료', '- [x] 완료 절의 옛 일 ✅ 2026-09-01', ''
].join('\n')
const today = new Date(2026, 11, 8)

describe('foldDone — 끝낸 지 30일 넘은 줄', () => {
  it('날짜 있는 옛 줄만(들여 쓴 줄까지) 빼고, 최근·날짜 없는 줄은 둔다', () => {
    const r = foldDone(MD, today)
    expect(r.count).toBe(2)
    expect(r.md).not.toContain('오래 끝난 일'); expect(r.md).not.toContain('들여 쓴 줄'); expect(r.md).not.toContain('완료 절의 옛 일')
    expect(r.md).toContain('최근 끝난 일'); expect(r.md).toContain('날짜 없는 끝난 일'); expect(r.md).toContain('열린 일')
    expect(r.moved.map((m) => m.section)).toEqual(['요청', '완료'])
    expect(r.moved[0].lines).toEqual(['- [x] 오래 끝난 일: 옛날 ✅ 2026-10-01', '    → 처방: 들여 쓴 줄도 같이 간다'])
  })
  it('undated = 날짜 없는 끝난 줄도(첫 이전)', () => {
    const r = foldDone(MD, today, { undated: true })
    expect(r.count).toBe(3); expect(r.md).not.toContain('날짜 없는 끝난 일'); expect(r.md).toContain('최근 끝난 일')
  })
  it('옮길 것이 없으면 그대로', () => { const md = '- [ ] a\n- [x] b ✅ 2026-12-07\n'; expect(foldDone(md, today)).toEqual({ md, moved: [], count: 0 }) })
  it('pastBlock — 날짜 머리와 원래 절', () => {
    const b = pastBlock([{ section: '요청', lines: ['- [x] a'] }], '2026-12-08')
    expect(b).toContain('## 2026-12-08 옮김'); expect(b).toContain('### 요청\n- [x] a')
  })
})

describe('todoStore — 접기 · 120자', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'fold-'))
  it('todoFold: 먼저 todo-past.md 에 쓰고 todo.md 에서 뺀다 · 다시 접으면 덧붙인다', () => {
    const d = dir(); writeFileSync(join(d, 'todo.md'), MD)
    expect(todoFoldPeek(d)).toEqual({ dated: 2, all: 3, past: false })
    expect(todoFold(d, true)).toBe(3)
    const past = readFileSync(join(d, PAST_FILE), 'utf8')
    expect(past).toMatch(/^# 지난 할 일/); expect(past).toContain('오래 끝난 일'); expect(past).toContain('날짜 없는 끝난 일')
    expect(readFileSync(join(d, 'todo.md'), 'utf8')).not.toContain('오래 끝난 일')
    expect(todoFoldPeek(d)).toEqual({ dated: 0, all: 0, past: true })
  })
  it('첫 이전을 마친 폴더만 토글 때 저절로 접는다(날짜 없는 줄은 안 건드린다)', () => {
    const d = dir(); writeFileSync(join(d, 'todo.md'), MD)
    const open = parseTodo(MD).find((t) => t.title === '열린 일')!
    todoToggle(d, open.line, true)
    expect(existsSync(join(d, PAST_FILE))).toBe(false)   // 아직 첫 이전 전 — 그대로
    writeFileSync(join(d, PAST_FILE), '# 지난 할 일\n')
    const md2 = readFileSync(join(d, 'todo.md'), 'utf8'); const recent = parseTodo(md2).find((t) => t.title === '최근 끝난 일')!
    todoToggle(d, recent.line, false); const again = parseTodo(readFileSync(join(d, 'todo.md'), 'utf8')).find((t) => t.title === '최근 끝난 일')!
    todoToggle(d, again.line, true)
    const after = readFileSync(join(d, 'todo.md'), 'utf8')
    expect(after).not.toContain('오래 끝난 일'); expect(after).toContain('날짜 없는 끝난 일'); expect(after).toContain('최근 끝난 일')
  })
  it('봇 줄 설명이 120자를 넘으면 줄에는 앞부분만 · 나머지는 세부 파일 «지난 경위»', () => {
    const d = dir(); writeFileSync(join(d, 'todo.md'), '# todo\n')
    const long = '첫 문장은 이렇게 짧다. ' + '경위가 길게 이어진다 '.repeat(20) + '— 약 30분 · 첫 행동: 파일 열기'
    const items = todoAdd(d, '긴 봇 줄', long, 'bot')
    const it = items.find((t) => t.title === '긴 봇 줄')!
    expect(it.desc.length).toBeLessThanOrEqual(130); expect(it.desc).toContain('— 약 30분 · 첫 행동: 파일 열기'); expect(it.note).toBeTruthy()
    expect(noteRead(d, it.note).history).toContain('경위가 길게 이어진다')
    const mine = todoAdd(d, '사람 줄', long, 'me').find((t) => t.title === '사람 줄')!
    expect(mine.desc).toBe(long.trim()); expect(mine.note).toBeUndefined()
  })
})
