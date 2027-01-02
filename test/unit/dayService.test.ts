import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Bot } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import { Gcal, rfc3339, toCalEvent } from '../../src/host/gcal'
import { addDays } from '../../src/core/day'
import { ymd } from '../../src/core/due'
import { FakeGoogle } from '../fixtures/fake-google'

const today = ymd(new Date())
let root: string, g: FakeGoogle, frames: string[], day: DayService
const md = (rel: string) => readFileSync(join(root, rel, 'todo.md'), 'utf8')
const bot = (id: string, rel: string, orch = false) => ({ id, rel, name: rel.split('/').pop() || 'root', abs: join(root, rel), orchestrator: orch }) as unknown as Bot
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fb-day-')); g = new FakeGoogle(() => Date.now()); frames = []
  mkdirSync(join(root, '0. Inbox')); mkdirSync(join(root, '1. Projects/강의'), { recursive: true })
  writeFileSync(join(root, '1. Projects/강의/todo.md'), `# 할 일\n\n- [ ] 강의안: 다듬기 — 약 40분 📅 ${today}\n- [ ] 제안한 일: 설명 <!-- bot:proposed -->\n- [ ] 먼 일 📅 2099-01-01\n`)
  const dataDir = mkdtempSync(join(tmpdir(), 'fb-dd-'))
  const gcal = new Gcal({ dataDir, changed: () => frames.push('today'), bin: () => '/x', run: g.run })
  day = new DayService({ root, dataDir, host: () => 'mac', bots: () => [bot('orch', '', true), bot('b1', '1. Projects/강의')], inboxRel: () => '0. Inbox', broadcast: (f) => frames.push(f.ev), noteTitle: () => {}, gcal })
})
afterEach(() => day.sync.close())
const settle = async () => { day.sync.kick(); await day.sync.idle() }
const lineOf = (title: string) => [...day.data().todos, ...day.data().proposals].find((t) => t.title === title)!.line

describe('DY · 오늘 모으기와 고치기', () => {
  it('폴더와 Inbox 를 모으고 제안은 따로, 먼 마감은 빼 둔다', () => {
    day.add('우유 사기')
    const d = day.data()
    expect(d.todos.map((t) => [t.botId, t.title])).toEqual([['inbox', '우유 사기'], ['b1', '강의안']])
    expect(d.proposals.map((p) => p.title)).toEqual(['제안한 일']); expect(d.near).toEqual([]); expect(d.cal.state).toBe('off')
    expect(md('')).toContain(`- [ ] 우유 사기 ⏳ ${today}`)
  })
  it('OT · 여러 줄이면 첫 줄이 이름이고 나머지는 내용이다 — 그 일을 대화로 넘겨도 같은 번호다', () => {
    const r = day.add('이사 견적 알아보기\n짐은 2.5톤\n\n사다리차도 묻기'); expect(r.title).toBe('이사 견적 알아보기')
    const line = lineOf('이사 견적 알아보기'), c = day.claim('inbox', line, '이사 견적 알아보기'); expect(c.botId).toBe('inbox')
    expect(md('')).not.toContain('사다리차'); expect(day.byTask(c.id)?.note.body).toBe('짐은 2.5톤\n\n사다리차도 묻기')
    expect(day.claim('inbox', line, '이사 견적 알아보기').id).toBe(c.id)
  })
  it('같은 표로 두 번 보내면 한 번만 적힌다', () => { day.add('가', undefined, 'q1'); day.add('가', undefined, 'q1'); expect(day.data().todos.filter((t) => t.title === '가')).toHaveLength(1) })
  it('줄이 바뀌었으면 409 로 돌려보내고 파일을 안 건드린다', () => {
    const was = md('1. Projects/강의')
    expect(() => day.plan('b1', lineOf('강의안'), '다른 일', today, 600)).toThrow(/그사이 바뀌었어요/); expect(md('1. Projects/강의')).toBe(was)
  })
  it('제안은 넣으면 오늘 할 일, 정식 줄은 빼기로 지워지지 않는다', () => {
    const l = lineOf('제안한 일'); day.accept('b1', l, '제안한 일', today)
    expect(md('1. Projects/강의')).toContain(`- [ ] 제안한 일: 설명 ⏳ ${today}`)
    expect(() => day.drop('b1', lineOf('제안한 일'), '제안한 일')).toThrow()
  })
  it('인박스는 볼트 맨 위 todo.md 하나다 — 오케스트레이터와 같은 파일이라 두 번 서지 않는다', () => {
    day.add('우유 사기', undefined, '', { day: null }); day.add('볼트 정리', 'orch', '', { day: null }); day.add('언젠가 볼 책', undefined, '', { someday: true, day: null })
    const d = day.tasks(today, 1, today); expect(d.todos.filter((t) => t.botId === 'inbox').map((t) => t.title).sort()).toEqual(['볼트 정리', '언젠가 볼 책', '우유 사기'])
    expect(d.todos.some((t) => t.botId === 'orch')).toBe(false); expect(d.folders.map((f) => f.id)).toEqual(['b1']); expect(existsSync(join(root, '0. Inbox/todo.md'))).toBe(false)
  })
  it('옛 인박스 파일에 적힌 줄은 내용까지 볼트 맨 위로 옮겨 온다', () => {
    writeFileSync(join(root, '0. Inbox/todo.md'), `# todo\n\n- [ ] 옛 줄: 메모 ⏳ ${today} <!-- t:abcd1234 -->\n- [ ] 둘째\n- [x] 끝낸 것\n`)
    day.tend(); expect(md('')).toContain(`옛 줄: 메모 ⏳ ${today}`); expect(md('')).toContain('t:abcd1234'); expect(md('')).toContain('- [x] 끝낸 것'); expect(md('0. Inbox')).not.toContain('- [')
    const was = md(''); day.tend(); expect(md('')).toBe(was)
  })
  it('Inbox 에서 폴더로 옮기면 할 날이 따라가고 Inbox 에서는 빠진다', () => {
    day.add('자료 찾기'); day.assign(lineOf('자료 찾기'), '자료 찾기', 'b1')
    expect(md('1. Projects/강의')).toContain(`자료 찾기 ⏳ ${today}`); expect(md('')).not.toContain('자료 찾기')
  })
})

describe('DY · 구글 캘린더에 시간 칸', () => {
  it('꺼져 있으면 아무것도 부르지 않는다', async () => { day.plan('b1', lineOf('강의안'), '강의안', today, 600); await settle(); expect(g.calls).toEqual([]) })
  it('폴더 이름은 구글에 보내지 않고, 내 칸은 다른 일정으로 한 번 더 그리지 않는다', async () => {
    day.gcal.connect('me@example.com'); day.plan('b1', lineOf('강의안'), '강의안', today, 600); await settle()
    expect(g.calls.flat().join(' ')).not.toContain('Projects'); await day.gcal.refresh(today); expect(day.data().cal.events).toEqual([])
  })
  it('시간 칸의 상태 · 링크 · 못 넣은 수를 화면에 준다', async () => {
    const it1 = () => day.data().todos.find((t) => t.title === '강의안')!
    day.plan('b1', lineOf('강의안'), '강의안', today, 600); expect(it1().cal).toBeUndefined()   // 안 이었으면 상태가 없다
    day.gcal.connect('me@example.com'); expect(it1().cal).toBe('busy'); g.mode = (a) => (a[1] === 'create' ? 'fail' : 'ok'); await settle()
    expect(it1().cal).toBe('late'); expect(day.data().cal).toMatchObject({ late: 1, held: 0, out: false, news: [] })
    g.mode = () => 'ok'; day.sync.retry(); await settle(); expect(it1()).toMatchObject({ cal: 'ok', calUrl: 'https://cal/ev1' }); expect(day.data().cal.late).toBe(0)
    g.loggedOut = true; day.len('b1', lineOf('강의안'), '강의안', 55); expect(it1()).toMatchObject({ min: 55, cal: 'busy' }); await settle(); expect(it1().cal).toBe('auth'); expect(day.data().cal.out).toBe(true)
  })
  it('시각을 뗀 칸은 구글에서 빠지기 전에도 다른 일정으로 보이지 않는다', async () => {
    day.gcal.connect('me@example.com'); day.plan('b1', lineOf('강의안'), '강의안', today, 600); await settle(); await day.gcal.refresh(today)
    day.plan('b1', lineOf('강의안'), '강의안', today, null); expect(day.data().cal.events).toEqual([]); await settle(); expect(day.data().cal.events).toEqual([])
  })
  it('취소 · 거절한 일정은 빼고 자정에서 자른다', () => {
    const e = (o: object) => toCalEvent({ id: 'a', summary: 's', start: { dateTime: rfc3339('2026-12-21', 540) }, end: { dateTime: rfc3339('2026-12-21', 600) }, ...o }, '2026-12-21')
    expect(e({})).toMatchObject({ from: 540, to: 600 }); expect(e({ status: 'cancelled' })).toBeNull(); expect(e({ attendees: [{ self: true, responseStatus: 'declined' }] })).toBeNull()
    expect(e({ start: { dateTime: rfc3339('2026-12-20', 1400) }, end: { dateTime: rfc3339('2026-12-21', 30) } })).toMatchObject({ from: 0, to: 30 })
    expect(e({ start: { date: '2026-12-21' }, end: { date: '2026-12-22' } })).toMatchObject({ allDay: true })
    expect(e({ start: { date: '2026-12-20' }, end: { date: '2026-12-21' } })).toBeNull()
    expect(e({ description: 'Created by <a href="https://akiflow.com">Akiflow</a>' })).toBeNull(); expect(e({ description: '메모' })).not.toBeNull()
  })
})

describe('DY · 습관 쓰기', () => {
  it('한 줄로 더하고, 누르면 맥마다 다른 파일에 남고, 이어진 폴더의 집중이 더해진다', () => {
    day.habits.add('스트레칭'); day.habits.add('읽기 25분')
    writeFileSync(join(root, '.folderbot/habits.md'), readFileSync(join(root, '.folderbot/habits.md'), 'utf8').replace(/^- 읽기: 25분/m, '- 읽기: 25분 · 폴더 강의'))
    day.habits.log('스트레칭', 1); expect(day.habits.focused({ botId: 'b1', min: 20, from: Date.now() - 20 * 60_000, to: Date.now() })).toEqual(['읽기']); expect(day.habits.focused({ botId: 'orch', min: 20, from: Date.now() - 20 * 60_000, to: Date.now() })).toEqual([])
    expect(day.data().habits.map((h) => [h.name, h.value, h.done])).toEqual([['스트레칭', 1, true], ['읽기', 20, false]])
    expect(readdirSync(join(root, '.folderbot/habits'))).toHaveLength(1)
    expect(() => day.habits.add('스트레칭')).toThrow(/이미 있어요/); expect(() => day.habits.log('없는 것', 1)).toThrow()
  })
})

describe('TS · 할 일 화면', () => {
  const T = () => day.tasks(today, 7), one = (title: string) => T().todos.find((t) => t.title === title)
  const tom = addDays(today, 1)
  it('모든 폴더의 열린 줄이 오고, 앞날의 시각도 읽는다 · 제안과 폴더 수는 따로', () => {
    day.plan('b1', lineOf('강의안'), '강의안', tom, 600); const d = T()
    expect(d.todos.map((t) => t.title).sort()).toEqual(['강의안', '먼 일']); expect(one('강의안')).toMatchObject({ sched: tom, at: 600, min: 40 })
    expect(d.proposals.map((p) => p.title)).toEqual(['제안한 일']); expect(d.folders.find((f) => f.id === 'b1')).toMatchObject({ open: 2, done: 0 }); expect(d.days).toHaveLength(7)
  })
  it('적은 목록을 따른다 — 날짜 없이 · 언젠가 · 정한 날과 시각', () => {
    day.add('그냥', 'b1', '', { day: null }); day.add('나중', 'b1', '', { day: null, someday: true }); day.add('회의 준비', undefined, '', { day: tom, at: 0 }); day.add('말이 이긴다 오늘', 'b1', '', { day: null })
    expect(one('그냥')!.sched).toBeUndefined(); expect(one('나중')).toMatchObject({ someday: true }); expect(one('회의 준비')).toMatchObject({ sched: tom, at: 0, botId: 'inbox' }); expect(one('말이 이긴다')!.sched).toBe(today)
  })
  it('#폴더 는 그 폴더로, 없는 폴더면 글에 남긴다', () => {
    expect(day.add('자료 #강의', undefined, '', { day: null })).toMatchObject({ botId: 'b1', title: '자료' }); expect(day.add('자료 #없는곳', undefined, '', { day: null })).toMatchObject({ botId: 'inbox', title: '자료' }); expect(md('')).toContain('자료 #없는곳')
  })
  it('날짜 없는 인박스 줄은 오늘에 안 서고 수만 센다', () => { day.add('언젠가 볼 것', undefined, '', { day: null }); expect(day.data().todos.some((t) => t.title === '언젠가 볼 것')).toBe(false); expect(day.data().inbox).toBe(1) })
  it('미루면 할 날과 시각이 빠지고, 날을 정하면 미룬 표식이 빠진다', () => {
    day.plan('b1', lineOf('강의안'), '강의안', today, 600); day.someday('b1', lineOf('강의안'), '강의안', true); expect(md('1. Projects/강의')).toMatch(/강의안: 다듬기 — 약 40분 📅 \S+ <!-- someday -->/)
    const l = one('강의안')!.line; day.plan('b1', l, '강의안', tom, null); expect(md('1. Projects/강의')).not.toContain('someday')
  })
  it('제목의 쌍점은 설명과 섞이지 않고, 마감과 표식은 그대로다', () => {
    day.plan('b1', lineOf('강의안'), '강의안', today, 600); const name = day.edit('b1', lineOf('강의안'), '강의안', { title: '강의안: 둘째', desc: '새 메모 — 약 20분' })
    expect(name).toBe('강의안： 둘째'); expect(one(name)).toMatchObject({ memo: '새 메모', min: 20, due: today, at: 600 })
    day.edit('b1', one(name)!.line, name, { due: null }); expect(one(name)!.due).toBeUndefined(); expect(() => day.edit('b1', one(name)!.line, name, { title: '  ' })).toThrow()
  })
  it('지운 것을 되살리면 시각까지 돌아오고 캘린더에도 다시 선다', async () => {
    day.gcal.connect('me@example.com'); day.plan('b1', lineOf('강의안'), '강의안', today, 600); await settle(); const l = one('강의안')!.line
    const key = day.remove('b1', l, '강의안'); expect(one('강의안')).toBeUndefined(); await settle()
    day.restore(key); expect(one('강의안')).toMatchObject({ at: 600, sched: today, due: today, min: 40 }); await settle(); expect(one('강의안')!.cal).toBe('ok'); expect(() => day.restore(key)).toThrow()
  })
  it('폴더에서 인박스로도 옮긴다', () => { day.assign(lineOf('강의안'), '강의안', 'inbox', 'b1'); expect(md('')).toContain('강의안: 다듬기 — 약 40분'); expect(md('1. Projects/강의')).not.toContain('강의안') })
  it('제안을 날짜 없이 넣을 수 있다', () => { day.accept('b1', T().proposals[0].line, '제안한 일', null); expect(one('제안한 일')!.sched).toBeUndefined() })
  it('며칠의 일정을 읽고, 내가 만든 칸은 일정으로 또 서지 않는다', async () => {
    day.gcal.connect('me@example.com'); day.plan('b1', lineOf('강의안'), '강의안', tom, 600); await settle(); await day.gcal.refreshSpan(today, 7)
    const d = T(); expect(d.cal.state).toBe('ok'); expect(d.days.flatMap((x) => x.events)).toEqual([]); expect(one('강의안')!.cal).toBe('ok')
  })
})
