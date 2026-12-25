import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Bot } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import { Gcal, rfc3339, toCalEvent } from '../../src/host/gcal'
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
    expect(md('0. Inbox')).toContain(`- [ ] 우유 사기 ⏳ ${today}`)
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
  it('Inbox 에서 폴더로 옮기면 할 날이 따라가고 Inbox 에서는 빠진다', () => {
    day.add('자료 찾기'); day.assign(lineOf('자료 찾기'), '자료 찾기', 'b1')
    expect(md('1. Projects/강의')).toContain(`자료 찾기 ⏳ ${today}`); expect(md('0. Inbox')).not.toContain('자료 찾기')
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
  })
})

describe('DY · 습관 쓰기', () => {
  it('한 줄로 더하고, 누르면 맥마다 다른 파일에 남고, 이어진 폴더의 집중이 더해진다', () => {
    day.habitAdd('스트레칭'); day.habitAdd('읽기 25분')
    writeFileSync(join(root, '.folderbot/habits.md'), readFileSync(join(root, '.folderbot/habits.md'), 'utf8').replace(/- 읽기: 25분$/m, '- 읽기: 25분 · 폴더 강의'))
    day.habitLog('스트레칭', 1); expect(day.focused('b1', 20)).toEqual(['읽기']); expect(day.focused('orch', 20)).toEqual([])
    expect(day.data().habits.map((h) => [h.name, h.value, h.done])).toEqual([['스트레칭', 1, true], ['읽기', 20, false]])
    expect(readdirSync(join(root, '.folderbot/habits'))).toHaveLength(1)
    expect(() => day.habitAdd('스트레칭')).toThrow(/이미 있어요/); expect(() => day.habitLog('없는 것', 1)).toThrow()
  })
})
