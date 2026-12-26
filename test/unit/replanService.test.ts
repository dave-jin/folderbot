import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Bot } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import { Gcal, rfc3339 } from '../../src/host/gcal'
import { REPLAN_REL } from '../../src/host/replan'
import { PLAN_REL } from '../../src/core/replan'
import { FakeGoogle } from '../fixtures/fake-google'

/** RP · RL — 반복 할 일과 밀린 일 다시 잡기를 진짜 파일로. 2027-02-01 은 월요일이다 */
const D = '2027-02-01'
let root: string, g: FakeGoogle, day: DayService, clock: number, owner: string | undefined, gcal: Gcal
const T = (d: number, h: number, m = 0) => new Date(2027, 1, d, h, m).getTime()
const file = () => join(root, '1. Projects/강의/todo.md'), md = () => readFileSync(file(), 'utf8'), put = (s: string) => writeFileSync(file(), `# 할 일\n\n${s}\n`)
const bot = (id: string, rel: string, orch = false) => ({ id, rel, name: rel.split('/').pop() || 'root', abs: join(root, rel), orchestrator: orch }) as unknown as Bot
const row = (t: string) => md().split('\n').find((l) => l.includes(t) && l.startsWith('- [ ]')) ?? ''
const at = (t: string) => { const x = [...day.all()].find((v) => v.t.title === t && !v.t.done)!; return [x.t.sched, x.t.at] }
const line = (t: string) => [...day.all()].find((v) => v.t.title === t && !v.t.done)!.t.line
beforeEach(() => {
  clock = T(1, 8); owner = undefined; root = mkdtempSync(join(tmpdir(), 'fb-rl-')); g = new FakeGoogle(() => clock); mkdirSync(join(root, '0. Inbox')); mkdirSync(join(root, '1. Projects/강의'), { recursive: true }); put('')
  const dataDir = mkdtempSync(join(tmpdir(), 'fb-rd-')); gcal = new Gcal({ dataDir, changed: () => {}, bin: () => '/x', run: g.run, now: () => clock })
  day = new DayService({ root, dataDir, host: () => 'mac', bots: () => [bot('orch', '', true), bot('b1', '1. Projects/강의')], inboxRel: () => '0. Inbox', broadcast: () => {}, noteTitle: () => {}, gcal, now: () => clock, calOwner: () => owner })
})
afterEach(() => day.sync.close())

describe('RP · 반복 할 일', () => {
  it('끝내면 다음 날짜의 줄이 서고, 무르면 거둔다', () => {
    put('- [ ] 발행: 쓰기 — 약 40분 <!-- rep:FREQ=WEEKLY;BYDAY=SA --> ⏳ 2027-01-30 <!-- at:09:00 -->'); const l = line('발행')
    expect(day.done('b1', l, '발행', true)).toBe('2027-02-06'); expect(at('발행')).toEqual(['2027-02-06', '09:00']); expect(md().match(/발행/g)).toHaveLength(2); const did = md().split('\n').find((x) => x.startsWith('- [x]'))!; expect(did).not.toContain('rep:')
    const d = [...day.all()].find((v) => v.t.done)!; day.done('b1', d.t.line, '발행', false); expect(md().match(/발행/g)).toHaveLength(1); expect(row('발행')).toContain('rep:FREQ=WEEKLY;BYDAY=SA'); expect(at('발행')).toEqual(['2027-01-30', '09:00'])
  })
  it('파일에서 바로 끝낸 것도 다음 줄이 한 번만 선다 — 주인 맥에서만', () => {
    put('- [x] 정리 <!-- rep:FREQ=DAILY --> ⏳ 2027-02-01'); owner = '다른 맥'; day.tend(); expect(md().match(/정리/g)).toHaveLength(1)
    owner = undefined; day.tend(); day.tend(); expect(md().match(/정리/g)).toHaveLength(2); expect(at('정리')[0]).toBe('2027-02-02')
  })
  it('마지막 번을 끝내면 더 서지 않는다', () => { put('- [ ] 약 <!-- rep:FREQ=DAILY;COUNT=1 --> ⏳ 2027-02-01'); expect(day.done('b1', line('약'), '약', true)).toBeUndefined(); expect(md().match(/약/g)).toHaveLength(1) })
  it('반복을 걸고 푼다', () => { put('- [ ] 정리: 책상'); day.repeat('b1', line('정리'), '정리', 'FREQ=WEEKLY;BYDAY=WE'); expect(row('정리')).toContain('<!-- rep:FREQ=WEEKLY;BYDAY=WE -->'); expect(at('정리')[0]).toBe('2027-02-03'); day.repeat('b1', line('정리'), '정리', null); expect(row('정리')).not.toContain('rep:'); expect(() => day.repeat('b1', line('정리'), '정리', 'FREQ=HOURLY')).toThrow() })
})

describe('RL · 밀린 일 다시 잡기', () => {
  const three = '- [ ] 가: 하나 — 약 60분 ⏳ 2027-01-29 <!-- at:14:00 -->\n- [ ] 나: 둘 — 약 30분 ⏳ 2027-01-28\n- [ ] 앞으로: 셋 — 약 60분 ⏳ 2027-02-01 <!-- at:09:00 -->\n- [ ] 나중: 넷 <!-- someday -->'
  it('셈만 하면 파일을 건드리지 않는다', async () => { put(three); const was = md(), r = await day.replan.run(true); expect(r.run.moves.map((m) => m.title).sort()).toEqual(['가', '나']); expect(md()).toBe(was); expect(existsSync(join(root, REPLAN_REL))).toBe(false); expect(existsSync(join(root, PLAN_REL))).toBe(false) })
  it('밀린 일만 옮기고, 모두 되돌리면 글자 하나까지 제자리다(번호만 남는다)', async () => {
    put(three); const r = await day.replan.run(); expect(r.left).toBe(0); expect(at('앞으로')).toEqual([D, '09:00']); expect(row('나중')).toBe('- [ ] 나중: 넷 <!-- someday -->')
    const [d, t] = at('가'); expect(d! >= D).toBe(true); expect(t).toBeTruthy(); expect([d, t]).not.toEqual([D, '09:00']); expect(day.data().replan).toMatchObject({ key: r.run.key, moves: [{ title: expect.any(String) }, { title: expect.any(String) }] })
    expect(day.replan.undo(r.run.key)).toEqual({ back: 2, kept: 0 }); expect(at('가')).toEqual(['2027-01-29', '14:00']); expect(at('나')).toEqual(['2027-01-28', undefined]); expect(md().replace(/ <!-- t:\w+ -->/g, '')).toBe(`# 할 일\n\n${three}\n`); expect(day.data().replan).toBeUndefined(); expect(() => day.replan.undo(r.run.key)).toThrow()
  })
  it('그사이 사람이 고친 줄은 되돌리지 않는다', async () => { put(three); const r = await day.replan.run(); day.plan('b1', line('가'), '가', '2027-02-20', 600); expect(day.replan.undo(r.run.key)).toEqual({ back: 1, kept: 1 }); expect(at('가')).toEqual(['2027-02-20', '10:00']) })
  it('캘린더를 못 읽으면 아무것도 옮기지 않는다', async () => { put(three); gcal.connect('me@example.com'); g.mode = () => 'fail'; const was = md(); await expect(day.replan.run()).rejects.toThrow(/못 읽/); expect(md()).toBe(was) })
  it('일정이 있는 자리에는 넣지 않는다', async () => {
    put('- [ ] 가: 하나 — 약 60분 ⏳ 2027-01-29 <!-- at:14:00 -->'); gcal.connect('me@example.com'); g.evs.set('x', { id: 'x', status: 'confirmed', summary: '종일 회의', start: { dateTime: rfc3339(D, 540) }, end: { dateTime: rfc3339(D, 1140) }, updated: g.stamp(), htmlLink: '' }); await day.replan.run(); expect(at('가')[0]).toBe('2027-02-02')
  })
  it('다른 맥이 주인이면 돌지 않는다', async () => { put(three); owner = 'mac-mini'; await expect(day.replan.run()).rejects.toThrow(/mac-mini/) })
  it('세 번 밀린 일은 더 옮기지 않고 묻는다 — 답을 따른다', async () => {
    put('- [ ] 책: 정리 — 약 30분 ⏳ 2027-01-29'); for (const d of [1, 2, 3]) { clock = T(d, 4); await day.replan.run(); expect(at('책')[0]).toBe(`2027-02-0${d}`); clock = T(d, 23) }
    clock = T(4, 4); const r = await day.replan.run(); expect(r.run.moves).toEqual([]); expect(r.run.ask.map((a) => a.title)).toEqual(['책']); expect(at('책')[0]).toBe('2027-02-03'); const v = day.data().replan!; expect(v.ask).toHaveLength(1)
    day.replan.answer(v.ask[0].id, 'someday'); expect(row('책')).toContain('<!-- someday -->'); expect(day.data().replan).toBeUndefined()
  })
  it('지우기로 답하면 지우고 되살릴 표를 준다', async () => { put('- [ ] 책: 정리 ⏳ 2027-01-29'); for (const d of [1, 2, 3, 4]) { clock = T(d, 4); await day.replan.run() } const id = day.data().replan!.ask[0].id, r = day.replan.answer(id, 'drop'); expect(row('책')).toBe(''); day.restore(r.key!); expect(row('책')).toContain('책: 정리') })
  it('사람이 정한 쉬는 날은 건너뛴다', async () => { put('- [ ] 가: 하나 — 약 60분 ⏳ 2027-01-29'); mkdirSync(join(root, '.folderbot'), { recursive: true }); writeFileSync(join(root, PLAN_REL), '- 쉬는 날: 2027-02-01 – 2027-02-03\n'); await day.replan.run(); expect(at('가')[0]).toBe('2027-02-04') })
})
