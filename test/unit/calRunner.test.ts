import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ymd } from '../../src/core/due'
import type { Bot } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import { GcalError, rfc3339 } from '../../src/host/gcal'
import { readTodo, todoDelete, todoEdit } from '../../src/host/todoStore'
import { FakeGoogle, gcalOver, linkFirst } from '../fixtures/fake-google'

/** CS · 장부와 실행 — 파일은 진짜 임시 폴더, 구글만 가짜 */
const MIN = 60_000
let root: string, dataDir: string, clock: number, g: FakeGoogle, S: DayService
const abs = () => join(root, '1. Projects/강의')
const day = () => ymd(new Date(clock))
const md = (rel = '1. Projects/강의') => readFileSync(join(root, rel, 'todo.md'), 'utf8')
const write = (s: string) => writeFileSync(join(abs(), 'todo.md'), s)
const row = (title: string) => readTodo(abs()).find((t) => t.title === title)!
const bot = (id: string, rel: string) => ({ id, rel, name: rel.split('/').pop() || 'root', abs: join(root, rel), orchestrator: !rel }) as unknown as Bot
const start = (o: { dir?: string; owner?: string; more?: Bot[] } = {}) => new DayService({ root, dataDir: o.dir ?? dataDir, now: () => clock, host: () => 'mac', bots: () => [bot('orch', ''), bot('b1', '1. Projects/강의'), ...(o.more ?? [])], calOwner: () => o.owner, inboxRel: () => '0. Inbox', broadcast: () => {}, noteTitle: () => {}, gcal: gcalOver(g, dataDir) })
const go = async (ms = 0) => { clock += ms; S.sync.kick(); await S.sync.idle() }
/** 구글을 다시 읽을 때까지 */
const look = () => go(6 * MIN)
const at = (title: string, m: number | null) => S.plan('b1', row(title).line, title, day(), m)
const times = () => g.live().map((e) => [e.summary, e.start.dateTime, e.end.dateTime])
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fb-cs-')); dataDir = mkdtempSync(join(tmpdir(), 'fb-csd-'))
  const d = new Date(); clock = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 8).getTime()
  mkdirSync(join(root, '0. Inbox')); mkdirSync(abs(), { recursive: true })
  write('# 할 일\n\n- [ ] 강의안: 다듬기 — 약 40분\n- [ ] 메일: 답장\n')
  g = new FakeGoogle(() => clock); linkFirst(dataDir); S = start()
})
afterEach(() => S.sync.close())

it('GC · 옛 길로 넣은 시간 칸은 새 길로 이어도 두 벌이 되지 않고 이어서 고쳐진다', async () => {
  const G = globalThis as { FB_VIA?: string }, was = G.FB_VIA; delete G.FB_VIA
  try {
    linkFirst(dataDir); S.sync.close(); S = start(); at('강의안', 600); at('메일', 700); await go(); expect(g.live()).toHaveLength(2)
    S.sync.close(); G.FB_VIA = 'direct'; linkFirst(dataDir); S = start(); await look(); expect(g.live()).toHaveLength(2); expect(g.count('create')).toBe(2)
    at('강의안', 660); await go(1000); expect(times().find((t) => t[0] === '강의안')![1]).toBe(rfc3339(day(), 660)); expect(g.live()).toHaveLength(2)
  } finally { G.FB_VIA = was }
})
describe('CS · 넣기 · 옮기기 · 빼기', () => {
  it('시각을 정하면 번호를 달고 넣고, 옮기면 고치고, 떼면 뺀다', async () => {
    at('강의안', 600); await go()
    expect(times()).toEqual([['강의안', rfc3339(day(), 600), rfc3339(day(), 640)]])
    expect(md()).toMatch(/<!-- at:10:00 --> <!-- gcal:ev1 --> <!-- t:[a-z0-9]{8} -->/)
    expect(g.calls.find((a) => a[1] === 'create')).toEqual(expect.arrayContaining(['--send-updates=none', '--private-prop=folderbot=1', `--private-prop=fbid=${row('강의안').id}`]))
    at('강의안', 660); await go(1000); expect(times()).toEqual([['강의안', rfc3339(day(), 660), rfc3339(day(), 700)]]); expect(g.count('create')).toBe(1)
    at('강의안', null); await go(1000); expect(times()).toEqual([]); expect(md()).not.toMatch(/gcal|at:/)
  })
  it('만들다 실패하면 5초 뒤 다시 하고, 상태는 late 였다가 ok 가 된다', async () => {
    g.mode = () => 'fail'; at('강의안', 600); await go(); const id = row('강의안').id!
    expect(S.sync.mark(id)).toBe('late'); const n = g.count('create')
    g.mode = () => 'ok'; await go(4000); expect(g.count('create')).toBe(n); await go(1500)
    expect(S.sync.mark(id)).toBe('ok'); expect(g.live()).toHaveLength(1)
  })
  it('다시 하기는 5초 · 30초 · 2분 · 10분으로 벌어지고 그 뒤로는 10분마다', async () => {
    g.mode = (a) => (a[1] === 'events' ? 'ok' : 'fail'); at('강의안', 600); await go(); const id = row('강의안').id!
    for (const w of [5, 30, 120, 600, 600]) { expect(S.sync.link(id)!.next - clock).toBe(w * 1000); await go(w * 1000) }
  })
  it('만들었는데 답을 못 받으면 다시 만들지 않고 찾아서 잇는다', async () => {
    g.mode = (a) => (a[1] === 'create' ? 'lost' : 'ok'); at('강의안', 600); await go(); g.mode = () => 'ok'
    await go(6000); expect(g.count('create')).toBe(1); expect(g.live()).toHaveLength(1); expect(row('강의안').gcal).toBe('ev1')
  })
  it('찾아서 이은 것의 시각이 낡았으면 할 일대로 고친다', async () => {
    g.mode = (a) => (a[1] === 'create' ? 'lost' : 'ok'); at('강의안', 600); await go(); g.mode = () => 'ok'
    at('강의안', 720); await go(6000); expect(times()).toEqual([['강의안', rfc3339(day(), 720), rfc3339(day(), 760)]])
  })
  it('빼다 실패해도 짝 번호를 잃지 않고 다시 뺀다', async () => {
    at('강의안', 600); await go(); g.mode = (a) => (a[1] === 'delete' ? 'fail' : 'ok')
    at('강의안', null); await go(1000); expect(g.live()).toHaveLength(1)
    g.mode = () => 'ok'; await go(6000); expect(g.live()).toEqual([])
  })
  it('앱이 꺼졌다 켜져도 장부에 남은 일을 이어서 한다', async () => {
    at('강의안', 600); await go(); g.mode = (a) => (a[1] === 'delete' ? 'fail' : 'ok'); at('강의안', null); await go(1000)
    S.sync.close(); g.mode = () => 'ok'; S = start(); await go(6000); expect(g.live()).toEqual([])
  })
  it('로그인이 풀리면 auth 로 멈추고 retry 뒤에 이어 간다', async () => {
    g.loggedOut = true; at('강의안', 600); await go(); const id = row('강의안').id!
    expect(S.sync.mark(id)).toBe('auth'); const n = g.count('create'); await go(60 * MIN); expect(g.count('create')).toBe(n)
    g.loggedOut = false; S.sync.retry(); await go(); expect(S.sync.mark(id)).toBe('ok'); expect(g.live()).toHaveLength(1)
  })
  it('넣는 중에 시각을 떼면 구글에 아무것도 안 남는다', async () => {
    let open = () => {}; g.gate = new Promise((r) => { open = r }); at('강의안', 600)
    const p = go(); await new Promise((r) => setTimeout(r, 20)); expect(g.count('create')).toBe(1)
    at('강의안', null); open(); await p; await go(1000); expect(g.live()).toEqual([]); expect(md()).not.toContain('gcal')
  })
  it('끊은 뒤에는 부르지 않는다', async () => { S.gcal.disconnect(); at('강의안', 600); await go(); expect(g.calls).toEqual([]); expect(row('강의안').at).toBe('10:00') })
  it('제목이 같은 일이 둘이어도 제 짝만 고친다', async () => {
    write(`- [ ] 전화\n- [ ] 전화: 둘째\n`); S.plan('b1', 0, '전화', day(), 600); S.plan('b1', 1, '전화', day(), 720); await go()
    S.plan('b1', 1, '전화', day(), 780); await go(1000)
    expect(times().map((t) => t[1]).sort()).toEqual([rfc3339(day(), 600), rfc3339(day(), 780)])
  })
})

describe('CS · 파일이 밖에서 바뀔 때', () => {
  it('gcal: 만 있는 옛 줄은 번호를 달고 그대로 잇는다', async () => {
    g.evs.set('old1', { id: 'old1', status: 'confirmed', summary: '강의안', start: { dateTime: rfc3339(day(), 600) }, end: { dateTime: rfc3339(day(), 640) }, updated: g.stamp(), htmlLink: 'u', extendedProperties: { private: { folderbot: '1' } } })
    write(`- [ ] 강의안: 다듬기 — 약 40분 ⏳ ${day()} <!-- at:10:00 --> <!-- gcal:old1 -->\n`); await go()
    expect(row('강의안').id).toMatch(/^[a-z0-9]{8}$/); expect(g.count('create')).toBe(0); expect(g.count('update')).toBe(0); expect(S.sync.mark(row('강의안').id!)).toBe('ok')
  })
  it('장부가 없어져도 줄의 gcal: 로 다시 잇는다', async () => {
    at('강의안', 600); await go(); S.sync.close(); rmSync(join(dataDir, 'gcal-links.json')); S = start()
    await go(); at('강의안', 660); await go(1000); expect(g.count('create')).toBe(1); expect(times()[0][1]).toBe(rfc3339(day(), 660))
  })
  it('장부도 gcal: 도 없어지면 구글의 번호로 찾아 잇는다', async () => {
    at('강의안', 600); await go(); S.sync.close(); rmSync(join(dataDir, 'gcal-links.json')); write(md().replace(/ <!-- gcal:\S+ -->/, '')); S = start()
    await go(); expect(g.count('create')).toBe(1); expect(row('강의안').gcal).toBe('ev1')
  })
  it('다른 계정의 짝처럼 구글에 아예 없는 것은 새로 넣고 시각을 지우지 않는다', async () => {
    write(`- [ ] 강의안 ⏳ ${day()} <!-- at:10:00 --> <!-- gcal:elsewhere -->\n`); await go()
    expect(row('강의안')).toMatchObject({ at: '10:00', gcal: 'ev1' }); expect(g.live()).toHaveLength(1)
  })
  it('복사된 줄은 새 번호를 받고 짝은 하나만 갖는다', async () => {
    at('강의안', 600); await go(); const line = md().split('\n').find((l) => l.includes('강의안'))!
    write(`${md().trimEnd()}\n${line}\n`); await go(1000)
    const two = readTodo(abs()).filter((t) => t.title === '강의안'); expect(new Set(two.map((t) => t.id)).size).toBe(2); expect(new Set(two.map((t) => t.gcal)).size).toBe(2); expect(g.live()).toHaveLength(2)
  })
  it('todo.md 가 비거나 없어지면 아무것도 지우지 않는다', async () => {
    at('강의안', 600); await go(); const was = md()
    write(''); await go(60_000); await go(60_000); expect(g.live()).toHaveLength(1)
    rmSync(join(abs(), 'todo.md')); await go(60_000); expect(g.live()).toHaveLength(1)
    write(was); await go(1000); expect(g.count('create')).toBe(1); expect(g.count('delete')).toBe(0)
  })
  it('할 일 화면에서 지우면 10초 뒤 캘린더에서 빠지고, 이름과 걸리는 시간을 고치면 캘린더도 바뀐다', async () => {
    at('강의안', 600); await go(); todoEdit(abs(), row('강의안').line, '강의 자료', '약 90분'); await go(1000)
    expect(times()).toEqual([['강의 자료', rfc3339(day(), 600), rfc3339(day(), 690)]])
    todoDelete(abs(), row('강의 자료').line); await go(1000); expect(g.live()).toHaveLength(1); await go(10_000); expect(g.live()).toEqual([])
  })
  it('todo.md 를 밖에서 고치면 캘린더가 따라간다', async () => {
    write(`- [ ] 새 일 ⏳ ${day()} <!-- at:13:00 -->\n`); await go(); expect(times()).toEqual([['새 일', rfc3339(day(), 780), rfc3339(day(), 805)]])
    write(md().replace('at:13:00', 'at:15:00')); await go(1000); expect(times()[0][1]).toBe(rfc3339(day(), 900))
  })
  it('Inbox 에서 폴더로 옮겨도 같은 칸이다', async () => {
    S.add('자료 찾기'); const l = readTodo(join(root, '0. Inbox'))[0]; S.plan('inbox', l.line, '자료 찾기', day(), 600); await go()
    S.assign(readTodo(join(root, '0. Inbox'))[0].line, '자료 찾기', 'b1'); await go(20_000); expect(g.count('create')).toBe(1); expect(g.live()).toHaveLength(1); expect(row('자료 찾기').gcal).toBe('ev1')
  })
  it('여섯 줄이 한꺼번에 사라지면 묻고, 빼라고 해야 뺀다', async () => {
    write(Array.from({ length: 6 }, (_, i) => `- [ ] 일${i} ⏳ ${day()} <!-- at:1${i}:00 -->`).join('\n') + '\n- [ ] 남는 일\n'); await go(); expect(g.live()).toHaveLength(6)
    write('- [ ] 남는 일\n'); await go(1000); await go(11_000); expect(g.live()).toHaveLength(6); expect(S.sync.held()).toHaveLength(6)
    S.sync.release(true); await go(); expect(g.live()).toEqual([]); expect(S.sync.held()).toEqual([])
  })
  it('남기라고 하면 짝만 끊고 구글에는 둔다', async () => {
    write(Array.from({ length: 6 }, (_, i) => `- [ ] 일${i} ⏳ ${day()} <!-- at:1${i}:00 -->`).join('\n') + '\n- [ ] 남는 일\n'); await go()
    write('- [ ] 남는 일\n'); await go(1000); await go(11_000); S.sync.release(false); await go(60_000); expect(g.live()).toHaveLength(6); expect(S.sync.held()).toEqual([])
  })
})

describe('CS · 구글에서 바꾼 것', () => {
  beforeEach(async () => { at('강의안', 600); await go() })
  it('구글에서 14:30 으로 옮기면 줄의 시각이 따라오고 다시 update 를 부르지 않는다', async () => {
    clock += 1000; g.touch('ev1', { start: { dateTime: rfc3339(day(), 870) }, end: { dateTime: rfc3339(day(), 910) } }); await look()
    expect(row('강의안').at).toBe('14:30'); await go(1000); expect(g.count('update')).toBe(0); expect(S.sync.news()).toMatchObject([{ title: '강의안', was: { at: 600 }, now: { at: 870 } }])
  })
  it('구글에서 90분으로 늘리면 설명이 «약 90분» 이 된다', async () => {
    clock += 1000; g.touch('ev1', { end: { dateTime: rfc3339(day(), 690) } }); await look(); expect(row('강의안').desc).toBe('다듬기 — 약 90분'); await go(1000); expect(g.count('update')).toBe(0)
  })
  it('구글에서 지우면 시각과 gcal 표식만 떨어지고 할 일은 남는다', async () => {
    clock += 1000; g.touch('ev1', { status: 'cancelled' }); await look(); const t = row('강의안')
    expect(t.at).toBeUndefined(); expect(t.gcal).toBeUndefined(); expect(t.sched).toBe(day()); await go(1000); expect(g.count('create')).toBe(1)
    expect(S.sync.news()).toMatchObject([{ title: '강의안', was: { at: 600 } }]); expect(S.sync.news()[0].now).toBeUndefined()
  })
  it('구글에서 바꾼 것을 되돌리면 할 일도 구글도 앞 시각이다', async () => {
    clock += 1000; g.touch('ev1', { start: { dateTime: rfc3339(day(), 870) }, end: { dateTime: rfc3339(day(), 910) } }); await look()
    S.undo(S.sync.news()[0].id); await go(1000); expect(row('강의안').at).toBe('10:00'); expect(times()[0][1]).toBe(rfc3339(day(), 600)); expect(S.sync.news()).toEqual([])
    clock += 1000; g.touch('ev1', { status: 'cancelled' }); await look(); S.undo(S.sync.news()[0].id); await go(1000); expect(row('강의안').at).toBe('10:00'); expect(g.live()).toHaveLength(1)
  })
  it('목록에 없지만 하나씩 물었을 때 살아 있으면 그대로 둔다', async () => {
    const real = g.run; g.run = async (a) => (a[1] === 'events' ? (g.calls.push(a), { events: [] }) : real(a)); S.sync.close(); S = start()
    await look(); expect(row('강의안').at).toBe('10:00'); expect(g.count('event')).toBe(1)
  })
  it('읽기에 실패하면 아무것도 바꾸지 않는다', async () => { const was = md(); g.mode = () => 'fail'; await look(); expect(md()).toBe(was) })
  it('참석자를 더한 일정은 할 일을 옮기거나 시각을 떼도 건드리지 않는다', async () => {
    clock += 1000; g.touch('ev1', { attendees: [{ email: 'a@example.com' }] }); at('강의안', 720); await go(); at('강의안', null); await go(1000)
    expect(g.count('update')).toBe(0); expect(g.count('delete')).toBe(0); expect(g.live()).toHaveLength(1)
  })
  it('구글에서 옮긴 걸 아직 못 읽었을 때 이름만 고쳐도 옮긴 시각을 되돌리지 않는다', async () => {
    clock += 1000; g.touch('ev1', { start: { dateTime: rfc3339(day(), 870) }, end: { dateTime: rfc3339(day(), 910) } })
    todoEdit(abs(), row('강의안').line, '강의 자료', row('강의안').desc); await go(1000)
    expect(times()).toEqual([['강의 자료', rfc3339(day(), 870), rfc3339(day(), 910)]]); expect(row('강의 자료').at).toBe('14:30')
  })
  it('구글에서 지운 뒤 할 일의 시각을 다시 바꾸면 새로 넣는다', async () => {
    clock += 1000; g.touch('ev1', { status: 'cancelled' }); clock += 1000; at('강의안', 720); await go(); expect(g.live()).toHaveLength(1); expect(row('강의안')).toMatchObject({ at: '12:00', gcal: 'ev2' })
  })
  it('우리가 만든 일정이 아니면 줄에 번호가 적혀 있어도 고치거나 지우지 않는다', async () => {
    g.evs.set('mom', { id: 'mom', status: 'confirmed', summary: '엄마 생신', start: { dateTime: rfc3339(day(), 1100) }, end: { dateTime: rfc3339(day(), 1160) }, updated: g.stamp(), htmlLink: 'u' })
    write(`- [ ] 몰래 ⏳ ${day()} <!-- at:09:00 --> <!-- gcal:mom -->\n- [ ] 다른 일\n`); await go(1000); write(md().replace('at:09:00', 'at:09:30')); await go(1000); write('- [ ] 다른 일\n'); await go(1000); await go(11_000)
    expect(g.evs.get('mom')).toMatchObject({ status: 'confirmed', summary: '엄마 생신', start: { dateTime: rfc3339(day(), 1100) } })
  })
})

describe('CS · 마구 섞어 돌리다 찾은 것 (calChaos)', () => {
  it('옮기다 실패한 뒤 원래 시각으로 되돌리면 «아직 안 들어감» 이 남지 않는다', async () => {
    at('강의안', 600); await go(); g.mode = (a) => (a[1] === 'update' ? 'fail' : 'ok'); at('강의안', 720); await go(1000)
    const id = row('강의안').id!; expect(S.sync.mark(id)).toBe('late')
    g.mode = () => 'ok'; at('강의안', 600); await go(11 * MIN); expect(S.sync.mark(id)).toBe('ok'); expect(S.sync.late()).toBe(0)
  })
  it('옮긴 것이 닿았는데 답을 못 받았고 그사이 되돌렸으면, 구글도 되돌아온다', async () => {
    at('강의안', 600); await go(); g.mode = (a) => (a[1] === 'update' ? 'lost' : 'ok'); at('강의안', 720); await go(1000)
    g.mode = () => 'ok'; at('강의안', 600); await go(11 * MIN)
    expect(times()).toEqual([['강의안', rfc3339(day(), 600), rfc3339(day(), 640)]]); expect(row('강의안').at).toBe('10:00'); expect(S.sync.news()).toEqual([])
  })
  it('못 보내는 동안 여러 번 고쳤으면 마지막에 고친 때로 견준다', async () => {
    at('강의안', 600); await go(); g.mode = (a) => (a[1] === 'update' ? 'fail' : 'ok'); at('강의안', 660); await go(1000)
    clock += MIN; g.touch('ev1', { start: { dateTime: rfc3339(day(), 900) }, end: { dateTime: rfc3339(day(), 940) } }); clock += 1000
    at('강의안', 720); S.sync.kick(); await S.sync.idle(); g.mode = () => 'ok'; await go(11 * MIN)
    expect(times()).toEqual([['강의안', rfc3339(day(), 720), rfc3339(day(), 760)]]); expect(row('강의안').at).toBe('12:00')
  })
  it('로그인이 풀린 채 앱을 다시 켜도, 다시 읽히면 이어 간다', async () => {
    at('강의안', 600); await go(); at('강의안', 720)
    const run = g.run; let off = false; g.run = async (a) => { if (a[1] === 'event') off = true; if (off) throw new GcalError('auth', '풀렸어요'); return run(a) }
    S.sync.close(); S = start(); await go(1000); const id = row('강의안').id!; expect(S.sync.mark(id)).toBe('auth')
    g.run = run; S.sync.close(); S = start(); await go(6 * MIN); expect(S.sync.mark(id)).toBe('ok'); expect(times()[0][1]).toBe(rfc3339(day(), 720))
  })
  it('뺀 것이 닿았는데 답을 못 받았고 그사이 시각을 다시 정했으면, 시각을 떼지 않고 새로 넣는다', async () => {
    at('강의안', 600); await go(); g.mode = (a) => (a[1] === 'delete' ? 'lost' : 'ok'); at('강의안', null); await go(1000)
    g.mode = () => 'ok'; at('강의안', 600); await go(11 * MIN)
    expect(times()).toEqual([['강의안', rfc3339(day(), 600), rfc3339(day(), 640)]]); expect(row('강의안').at).toBe('10:00'); expect(S.sync.news()).toEqual([])
  })
  const tick = (title: string, on: boolean) => S.done('b1', row(title).line, title, on)
  it('로그인이 풀린 사이 끝냄을 취소하고 지운 일은 기록이 아니다 — 캘린더에서도 뺀다', async () => {
    at('강의안', 600); await go(); tick('강의안', true); await go(1000)
    g.loggedOut = true; await look(); tick('강의안', false); await go(1000); todoDelete(abs(), row('강의안').line); await go(1000)
    g.loggedOut = false; S.sync.retry(); await go(MIN); await go(MIN); expect(g.live()).toEqual([])
  })
  it('장부를 잃고 다시 잇다 실패한 사이 지운 줄도 캘린더에서 뺀다', async () => {
    at('강의안', 600); await go(); S.sync.close(); rmSync(join(dataDir, 'gcal-links.json')); g.mode = () => 'fail'; S = start(); await go(1000)
    todoDelete(abs(), row('강의안').line); await go(1000); g.mode = () => 'ok'; await go(11 * MIN); await go(11 * MIN); expect(g.live()).toEqual([])
  })
  it('못 넣은 채 끝낸 일은 새로 넣지 않고, «아직 안 들어감» 으로 세지도 않는다', async () => {
    g.mode = (a) => (a[1] === 'create' ? 'fail' : 'ok'); at('강의안', 600); await go(); expect(S.sync.late()).toBe(1)
    tick('강의안', true); g.mode = () => 'ok'; await go(11 * MIN); expect(g.live()).toEqual([]); expect(S.sync.late()).toBe(0)
  })
  it('넣었는데 답을 못 받은 채 끝낸 일은 찾아서 기록으로 잇는다', async () => {
    g.mode = (a) => (a[1] === 'create' ? 'lost' : 'ok'); at('강의안', 600); await go(); tick('강의안', true)
    g.mode = () => 'ok'; await go(11 * MIN); expect(g.live()).toHaveLength(1); expect(g.count('create')).toBe(1); expect(S.sync.late()).toBe(0)
  })
  it('끝낸 줄을 오려 뒀다 다시 붙이면 짝을 되찾는다 — 나중에 시각을 떼면 캘린더에서도 빠진다', async () => {
    at('강의안', 600); await go(); tick('강의안', true); await go(1000); const keep = md()
    todoDelete(abs(), row('강의안').line); await go(1000); write(keep); await go(1000); expect(S.sync.link(row('강의안').id!)).toBeTruthy()
    at('강의안', null); await go(1000); expect(g.live()).toEqual([])
  })
  it('끝낸 일의 시각을 떼다 실패한 뒤 줄이 사라져도 마저 뺀다', async () => {
    at('강의안', 600); await go(); tick('강의안', true); await go(1000); g.mode = () => 'fail'; at('강의안', null); await go(1000)
    todoDelete(abs(), row('강의안').line); await go(1000); g.mode = () => 'ok'; await go(11 * MIN); await go(11 * MIN); expect(g.live()).toEqual([])
  })
  it('끝낸 일을 구글에서 지우면 번호만 버리고 조용해진다', async () => {
    at('강의안', 600); await go(); tick('강의안', true); await go(1000); clock += 1000; g.touch('ev1', { status: 'cancelled' }); await look()
    expect(md()).toMatch(/\[x\] 강의안/); expect(md()).toContain('at:10:00'); expect(md()).not.toContain('gcal'); const n = g.calls.length; await go(1000); expect(g.calls.length).toBe(n)
  })
})

describe('CS · 리뷰에서 찾은 것', () => {
  it('줄이 한참 사라졌다 돌아오면 시각을 지우지 않고 다시 넣는다 — 칸을 뺀 것은 사람이 아니라 앱이다', async () => {
    at('강의안', 600); at('메일', 700); await go(); const keep = md()
    write('# 할 일\n\n- [ ] 딴 일\n'); await go(1000); await go(2 * MIN); expect(g.live()).toEqual([])
    write(keep); await go(1000); await look(); expect(row('강의안').at).toBe('10:00'); expect(row('메일').at).toBe('11:40'); expect(g.live()).toHaveLength(2); expect(S.sync.news()).toEqual([])
  })
  it('번호를 잃은 옛 줄이 돌아와도 일정이 사라지거나 둘이 되지 않는다', async () => {
    at('강의안', 600); await go(); write(md().replace(/ <!-- t:\w+ -->/, '')); await go(1000); await go(MIN); await look()
    expect(g.live()).toHaveLength(1); expect(row('강의안').at).toBe('10:00'); expect(row('강의안').gcal).toBe(g.live()[0].id)
  })
  it('같은 구글 번호를 단 줄이 둘이면 먼저 것이 갖고, 둘째는 제 일정을 새로 만든다', async () => {
    at('강의안', 600); await go(); const l = md().split('\n')[2].replace(/ <!-- t:\w+ -->/, ''); S.sync.close(); rmSync(join(dataDir, 'gcal-links.json')); S = start()
    write(`# 할 일\n\n${l}\n${l.replace('강의안', '복사한 일').replace('at:10:00', 'at:14:00')}\n`); await go(1000); await look()
    expect(times().map((x) => x[0]).sort()).toEqual(['강의안', '복사한 일']); expect(row('강의안').gcal).not.toBe(row('복사한 일').gcal)
    todoDelete(abs(), row('복사한 일').line); await go(1000); await go(MIN); await look(); expect(times().map((x) => x[0])).toEqual(['강의안']); expect(row('강의안').at).toBe('10:00')
  })
  it('캘린더를 맞추는 맥이 따로 있으면 여기서는 구글도 파일도 건드리지 않는다', async () => {
    S.sync.close(); S = start({ owner: 'mac-mini' }); write(md().replace('답장', `답장 ⏳ ${day()} <!-- at:09:00 -->`)); const was = md(), n = g.calls.length; await go(); await look()
    expect(g.calls.length).toBe(n); expect(md()).toBe(was); const d = S.data(day()); expect(d.cal.by).toBe('mac-mini'); expect(d.todos.find((t) => t.title === '메일')!.cal).toBeUndefined()
  })
  it('다른 맥이 방금 넣은 일은 다시 만들지 않는다 — 만들기 전에 늘 번호로 찾아본다', async () => {
    const dir2 = mkdtempSync(join(tmpdir(), 'fb-csd2-')); const S2 = start({ dir: dir2 })
    at('메일', 800); await go(); S2.sync.kick(); await S2.sync.idle(); at('강의안', 600); await go(1000); write(md().replace(/ <!-- gcal:ev2 -->/, '')); S.sync.close()
    clock += 1000; S2.sync.kick(); await S2.sync.idle(); S2.sync.close(); expect(g.live()).toHaveLength(2)
  })
  it('참석자가 있는 일정을 구글에서 옮기면 할 일이 따라가고, 할 일만 옮기면 다르다고 말한다', async () => {
    at('강의안', 600); await go(); clock += 1000; g.touch('ev1', { attendees: [{ email: 'a@b.c' }], start: { dateTime: rfc3339(day(), 900) }, end: { dateTime: rfc3339(day(), 940) } }); await look()
    const id = row('강의안').id!; expect(row('강의안').at).toBe('15:00'); expect(S.sync.mark(id)).toBe('ok'); expect(S.sync.news()[0].now!.at).toBe(900)
    const n = g.count('update'); at('강의안', 960); await go(1000); await look(); expect(g.count('update')).toBe(n); expect(S.sync.mark(id)).toBe('apart'); expect(S.sync.gids()).toEqual([]); expect(row('강의안').at).toBe('16:00')
    at('강의안', 900); await go(1000); expect(S.sync.mark(id)).toBe('ok'); expect(S.sync.gids()).toEqual(['ev1'])
  })
  it('못 쓰는 폴더가 하나 있어도 나머지는 들어간다', async () => {
    const two = join(root, '2. Area/잠긴'); mkdirSync(two, { recursive: true }); writeFileSync(join(two, 'todo.md'), `- [ ] 잠긴 일 ⏳ ${day()} <!-- at:09:00 -->\n`); S.sync.close(); S = start({ more: [bot('b2', '2. Area/잠긴')] }); chmodSync(two, 0o555)
    try { at('강의안', 600); await go(); expect(times().map((x) => x[0])).toEqual(['강의안']) } finally { chmodSync(two, 0o755) }
  })
  it('다시 넣다 답을 잃은 사이 시각을 떼도, 새로 들어간 일정까지 뺀다', async () => {
    at('강의안', 600); await go(); const keep = md(); write('# 할 일\n\n- [ ] 딴 일\n'); await go(1000); await go(MIN)
    g.mode = (a) => (a[1] === 'create' ? 'lost' : 'ok'); write(keep); await go(1000); expect(g.live()).toHaveLength(1)
    g.mode = (a) => (a[1] === 'event' || a[1] === 'events' ? 'fail' : 'ok'); await go(6000); at('강의안', null); await go(1000); g.mode = () => 'ok'; await go(11 * MIN); await go(11 * MIN); expect(g.live()).toEqual([])
  })
  it('넣다 답을 잃고 이름을 바꾼 줄을 오려 뒀다 붙이면, 구글의 제목도 새 이름이 된다', async () => {
    g.mode = (a) => (a[1] === 'create' ? 'lost' : 'ok'); at('강의안', 600); await go()
    g.mode = () => 'fail'; write(md().replace('강의안', '새 이름')); await go(6000); const keep = md()
    g.mode = (a) => (a[1] === 'delete' ? 'fail' : 'ok'); todoDelete(abs(), row('새 이름').line); await go(MIN); await go(MIN); await go(3 * MIN); expect(g.live()).toHaveLength(1)
    g.mode = () => 'ok'; write(keep); await go(1000); await go(11 * MIN); expect(times().map((x) => x[0])).toEqual(['새 이름'])
  })
  it('구글에서 지우거나 옮긴 뒤에 사람이 원래 시각으로 다시 정했으면 사람 것이 이긴다', async () => {
    at('강의안', 600); await go(); at('메일', 700); await go(1000); g.loggedOut = true; at('강의안', 660); at('메일', 760); await go(6 * MIN); clock += MIN
    g.touch('ev1', { status: 'cancelled' }); g.touch('ev2', { start: { dateTime: rfc3339(day(), 1000) }, end: { dateTime: rfc3339(day(), 1025) } }); clock += MIN
    at('강의안', 600); at('메일', 700); await go(1000); g.loggedOut = false; await go(6 * MIN)
    expect(times().sort()).toEqual([['강의안', rfc3339(day(), 600), rfc3339(day(), 640)], ['메일', rfc3339(day(), 700), rfc3339(day(), 725)]].sort()); expect(row('강의안').at).toBe('10:00'); expect(row('메일').at).toBe('11:40')
  })
})
