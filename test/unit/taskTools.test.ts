import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseBridges, channelSpawn } from '../../src/core/bridges'
import { parseTodoArgs, readOps, resultText } from '../../src/core/todoCli'
import type { Bot } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import { TaskTools } from '../../src/host/taskTools'

/** BT · 봇과 할일이가 쓰는 할 일 도구를 진짜 파일로. 2027-02-01 은 월요일이다 */
let root: string, day: DayService, tools: TaskTools, clock: number
const T = (d: number, h: number, m = 0) => new Date(2027, 1, d, h, m).getTime()
const A = '1. Projects/강의', B = '2. Area/재무'
const put = (rel: string, s: string) => writeFileSync(join(root, rel, 'todo.md'), `# 할 일\n\n${s}\n`)
const md = (rel: string) => readFileSync(join(root, rel, 'todo.md'), 'utf8')
const bot = (id: string, rel: string, orch = false) => ({ id, rel, name: rel.split('/').pop() || 'root', abs: join(root, rel), orchestrator: orch }) as unknown as Bot
const key = (t: string) => tools.list({ limit: 500 }).tasks.find((x) => x.title === t)!.key
const allText = (d: string): string => (existsSync(d) ? readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => readFileSync(join(e.parentPath, e.name), 'utf8')).join('\n') : '')
beforeEach(() => {
  clock = T(1, 10); root = mkdtempSync(join(tmpdir(), 'fb-bt-')); for (const r of ['0. Inbox', A, B]) mkdirSync(join(root, r), { recursive: true }); put(A, ''); put(B, '')
  const bots = [bot('orch', '', true), bot('b1', A), bot('b2', B)]
  day = new DayService({ root, dataDir: mkdtempSync(join(tmpdir(), 'fb-bd-')), host: () => 'mac', bots: () => bots, inboxRel: () => '0. Inbox', broadcast: () => {}, noteTitle: () => {}, now: () => clock })
  tools = new TaskTools({ day, folders: () => bots.slice(1).map((b) => ({ id: b.id, name: b.name, rel: b.rel })), now: () => clock, said: () => {} })
})
afterEach(() => day.sync.close())

describe('BT · 읽기', () => {
  it('밀린 것 · 오늘 · 이레 안을 가른다 — 나중에와 제안은 빠진다', () => {
    put(A, '- [ ] 어제: 가 ⏳ 2027-01-31\n- [ ] 아침: 나 — 약 30분 ⏳ 2027-02-01 <!-- at:09:00 -->\n- [ ] 오후: 다 ⏳ 2027-02-01 <!-- at:15:00 -->\n- [ ] 모레: 라 ⏳ 2027-02-03\n- [ ] 언젠가: 마 <!-- someday -->\n- [ ] 제안: 바 ⏳ 2027-02-01 <!-- bot:proposed -->')
    const of = (when: 'late' | 'today' | 'week' | 'open') => tools.list({ when }).tasks.map((t) => t.title)
    expect(of('late')).toEqual(['어제', '아침']); expect(of('today')).toEqual(['어제', '아침', '오후']); expect(of('week')).toEqual(['어제', '아침', '오후', '모레']); expect(of('open')).toHaveLength(6)
  })
  it('폴더로 좁힌다 — 모르는 이름은 틀렸다고 한다', () => { put(A, '- [ ] 가: 하나'); put(B, '- [ ] 나: 둘'); expect(tools.list({ folder: '재무' }).tasks.map((t) => t.title)).toEqual(['나']); expect(() => tools.list({ folder: '없는 곳' })).toThrow(/찾지 못했어요/) })
})
describe('BT · 고치기', () => {
  it('날짜와 시각을 옮기고, 뺀다', () => {
    put(A, '- [ ] 가: 하나 — 약 30분'); tools.update(key('가'), { day: '2027-02-03', at: '9:30' }); expect(md(A)).toMatch(/⏳ 2027-02-03 <!-- at:09:30 -->/); tools.update(key('가'), { at: null }); expect(md(A)).not.toContain('at:'); expect(md(A)).toContain('2027-02-03')
    tools.update(key('가'), { day: null }); expect(md(A)).not.toContain('⏳')
  })
  it('하나라도 못 읽으면 아무것도 바꾸지 않는다', () => { put(A, '- [ ] 가: 하나'); const was = md(A); for (const to of [{ day: '2027-02-31' }, { day: '2027-02-03', at: '25:00' }, { day: '2027-02-03', repeat: '가끔' }, { day: '2027-02-03', min: 2 }, { at: '09:00' }]) expect(() => tools.update(key('가'), to)).toThrow(); expect(md(A)).toBe(was) })
  it('줄이 그사이 바뀌었으면 멈춘다', () => { put(A, '- [ ] 가: 하나\n- [ ] 나: 둘'); const k = key('나'); put(A, '- [ ] 가: 하나\n- [ ] 다: 셋'); expect(() => tools.update(k, { done: true })).toThrow(/다시 읽어/) })
  it('폴더 봇은 다른 폴더 것을 못 고친다', () => { put(B, '- [ ] 나: 둘'); const was = md(B); expect(() => tools.update(key('나'), { done: true }, 'b1')).toThrow(/orch_ask/); expect(md(B)).toBe(was); tools.update(key('나'), { done: true }, 'b2'); expect(md(B)).toContain('- [x] 나') })
  it('제안은 못 고친다', () => { put(A, '- [ ] 제안: 바 <!-- bot:proposed -->'); expect(() => tools.update(key('제안'), { done: true })).toThrow(/넣기/) })
  it('덧붙이기는 앞 글을 지우지 않는다', () => { put(A, '- [ ] 가: 하나'); tools.update(key('가'), { note: '첫 소식\n- 둘째 줄' }); tools.update(key('가'), { note: '둘째 소식' }); const t = allText(join(root, A)); for (const w of ['첫 소식', '- 둘째 줄', '둘째 소식']) expect(t).toContain(w); expect(md(A)).toContain('- [ ] 가') })
  it('반복을 걸고 끝내면 다음 날짜를 알려 준다 — 덧붙이기와 함께여도', () => { put(A, '- [ ] 발행: 쓰기 ⏳ 2027-02-06'); tools.update(key('발행'), { repeat: '매주 토' }); const r = tools.update(key('발행'), { note: '냈다', done: true }); expect(r.next).toBe('2027-02-13'); expect(md(A).match(/\] 발행/g)).toHaveLength(2) })
})
describe('BT · 넣기', () => {
  it('출처가 없으면 안 넣고, 있으면 출처를 남긴다', () => {
    expect(() => tools.add({ title: '가', source: ' ' })).toThrow(/source/); const r = tools.add({ title: '계산서 보내기', folder: '재무', day: '2027-02-02', at: '14:00', min: 20, source: '메일 «정산 요청» 2/1' })
    expect(md(B)).toMatch(/- \[ \] 계산서 보내기.*⏳ 2027-02-02.*<!-- at:14:00 -->/); expect(md(B)).toContain('<!-- bot -->'); expect(allText(join(root, B))).toContain('출처: 메일 «정산 요청» 2/1'); expect(key('계산서 보내기')).toBe(r.key)
  })
  it('같은 이름의 열린 일이 있으면 새로 만들지 않는다', () => { put(B, '- [ ] 계산서: 보내기'); expect(tools.add({ title: '계산서', folder: '재무', source: '메일' }).same).toBe(true); expect(md(B).match(/계산서/g)).toHaveLength(1) })
  it('폴더를 안 주면 인박스로 · 표식을 몰래 넣지 못한다', () => { tools.add({ title: '가 <!-- ak:x -->', source: '카톡' }); const t = allText(join(root, '0. Inbox')) + (existsSync(join(root, 'todo.md')) ? readFileSync(join(root, 'todo.md'), 'utf8') : ''); expect(t).toContain('- [ ] 가'); expect(t).not.toContain('<!-- ak:') })
  it('여러 일 가운데 하나가 틀려도 나머지는 한다', () => { const r = tools.run([{ op: 'add', title: '가', folder: '재무', source: '메일' }, { op: 'update', key: 'x', done: true }, { op: 'list', folder: '재무' }]); expect(r.map((x) => x.ok)).toEqual([true, false, true]) })
})
describe('BT · 명령줄과 창구', () => {
  it('인자를 읽는다', () => {
    expect(parseTodoArgs(['--as', 'halili', 'list', '--when', 'late'])).toMatchObject({ as: 'halili', ops: [{ op: 'list', when: 'late' }] })
    expect(parseTodoArgs(['--as', 'h', 'add', '계산서', '보내기', '--source', '메일', '--min', '20', '--flag']).ops).toEqual([{ op: 'add', title: '계산서 보내기', source: '메일', min: 20, flag: true }])
    expect(parseTodoArgs(['--as', 'h', 'move', 'k', '--day', 'none']).ops).toEqual([{ op: 'update', key: 'k', day: null }]); expect(parseTodoArgs(['--as', 'h', 'undone', 'k']).ops).toEqual([{ op: 'update', key: 'k', done: false }])
    for (const a of [['list'], ['--as', 'h', 'add', '가'], ['--as', 'h', 'move', 'k'], ['--as', 'h', 'done'], ['--as', 'h', 'list', '--day', 'x'], ['--as', 'h', 'drop', 'k'], ['--as', 'h', 'done', 'k', 'k2']]) expect(() => parseTodoArgs(a)).toThrow()
  })
  it('창구는 모르는 칸과 모양을 거절한다', () => { for (const x of [null, [], [{ op: 'delete', key: 'a' }], [{ op: 'add', title: 'a' }], [{ op: 'update', key: 'a', mail: true }], [{ op: 'update' }], [{ op: 'add', title: 'a', source: 'b', day: null }], Array(101).fill({ op: 'list' })]) expect(() => readOps(x)).toThrow() })
  it('결과 글', () => { expect(resultText({ op: 'update', key: 'k', done: true }, { ok: true, title: '발행', folder: '강의', next: '2027-02-13' })).toBe('고쳤어요 · 발행 · 강의 · 다음은 2027-02-13'); expect(resultText({ op: 'list' }, { ok: true, total: 0, tasks: [] })).toBe('없어요') })
  it('may_todo 는 적은 상대만 · 채널에서는 읽기만', () => {
    const yml = (x: string) => `bridges:\n  - id: halili\n    name: 할일이\n    mailbox: m\n${x}`
    expect(parseBridges(yml('')).peers[0].mayTodo).toBeUndefined(); expect(parseBridges(yml('    may_todo: true\n')).peers[0].mayTodo).toBe(true); expect(parseBridges(yml('    may_todo: 네\n')).errors.join()).toContain('may_todo')
    for (const t of ['read', 'propose'] as const) { const a = channelSpawn(t); expect(a.disallowed.join()).toContain('todo_update'); expect(a.disallowed.join()).toContain('todo_replan'); expect(a.disallowed.join()).not.toContain('todo_list') }
  })
})
