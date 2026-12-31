import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Bot } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import { GONE_MS } from '../../src/host/docTodos'
import { Gcal } from '../../src/host/gcal'
import { ymd } from '../../src/core/due'
import { FakeGoogle } from '../fixtures/fake-google'

const today = ymd(new Date()), T = '<!-- t:abcd1234 -->', DOC = '02_작업/회의록.md'
let root: string, day: DayService, g: FakeGoogle, clock: number
const F = '1. Projects/강의', at = (rel: string) => join(root, F, rel), read = (rel = DOC) => readFileSync(at(rel), 'utf8')
const bot = (id: string, rel: string, orch = false) => ({ id, rel, name: rel.split('/').pop() || 'root', abs: join(root, rel), orchestrator: orch }) as unknown as Bot
beforeEach(async () => {
  clock = Date.now(); root = mkdtempSync(join(tmpdir(), 'fb-doc-')); g = new FakeGoogle(() => clock)
  mkdirSync(join(root, '0. Inbox')); mkdirSync(join(root, F, '02_작업'), { recursive: true }); mkdirSync(join(root, F, '안쪽'), { recursive: true })
  writeFileSync(at('todo.md'), '- [ ] 원래 일\n'); writeFileSync(at(DOC), `# 회의\n\n- [ ] 견적 보내기: 두 안 ${T}\n- [ ] 물 챙기기\n\n끝\n`); writeFileSync(at('안쪽/메모.md'), '- [ ] 남의 일 <!-- t:other000 -->\n')
  const dataDir = mkdtempSync(join(tmpdir(), 'fb-dd-')), gcal = new Gcal({ dataDir, changed: () => {}, bin: () => '/x', run: g.run })
  day = new DayService({ root, dataDir, host: () => 'mac', bots: () => [bot('orch', '', true), bot('b1', F), bot('b2', `${F}/안쪽`)], inboxRel: () => '0. Inbox', broadcast: () => {}, noteTitle: () => {}, gcal, now: () => clock })
  await day.docs.all()
})
afterEach(() => day.sync.close())
const row = (t = '견적 보내기') => day.tasks(today, 7).todos.find((x) => x.title === t)
const K = `b1|${DOC}`

describe('UN · 문서 속 할 일 — 모으기', () => {
  it('번호가 붙은 줄만 todo.md 옆에 선다 · 안쪽 봇의 문서는 그 봇 것', () => {
    const l = day.tasks(today, 7); expect(l.todos.map((t) => [t.botId, t.rel, t.title])).toEqual([['b1', undefined, '원래 일'], ['b1', DOC, '견적 보내기'], ['b2', '메모.md', '남의 일']])
    expect(l.folders.find((f) => f.id === 'b1')).toMatchObject({ open: 2 })
  })
  it('FA · 한 곳의 할 일만 읽는다 — 색인에 없는 문서나 볼트 밖 경로는 빈 목록', () => {
    const l = (id: string, rel?: string) => day.items(id, rel).map((t) => t.title); expect(l('b1')).toEqual(['원래 일']); expect(l('b1', DOC)).toEqual(['견적 보내기'])
    expect(l('b1', '안쪽/메모.md')).toEqual([]); expect(l('b1', '../../0. Inbox/todo.md')).toEqual([]); expect(l('ghost')).toEqual([])
  })
  it('밖에서 고친 문서는 다시 훑으면 보인다', async () => { writeFileSync(at('새글.md'), '- [ ] 새 일 <!-- t:new00000 -->\n'); await day.docs.walk('b1'); expect(row('새 일')?.rel).toBe('새글.md') })
})
describe('UN · 문서 속 할 일 — 고치기', () => {
  it('할 날을 정하면 그 줄만 바뀌고 오늘에 선다', () => {
    day.plan(K, 2, '견적 보내기', today, null)
    expect(read()).toBe(`# 회의\n\n- [ ] 견적 보내기: 두 안 ⏳ ${today} ${T}\n- [ ] 물 챙기기\n\n끝\n`); expect(day.data().todos.map((t) => t.title)).toEqual(['견적 보내기'])
  })
  it('끝내면 제자리에서 체크되고 끝낸 날이 붙는다', () => { day.done(K, 2, '견적 보내기', true); expect(read()).toContain(`- [x] 견적 보내기: 두 안 ✅ ${today} ${T}\n- [ ] 물`); expect(row()?.done).toBe(true) })
  it('지우고 되돌리면 있던 줄에', () => {
    const key = day.remove(K, 2, '견적 보내기'); expect(read()).toBe('# 회의\n\n- [ ] 물 챙기기\n\n끝\n')
    day.restore(key); expect(read().split('\n')[2]).toMatch(/^- \[ \] 견적 보내기: 두 안 <!-- t:[a-z0-9]{8} -->$/)
  })
  it('줄이 밀렸으면 409 · 모르는 문서는 404 · 폴더는 못 옮긴다', () => {
    expect(() => day.plan(K, 3, '견적 보내기', today, null)).toThrow(/그사이/); expect(() => day.plan('b1|../../0. Inbox/x.md', 0, 'x', today, null)).toThrow(/문서를 찾지/)
    expect(() => day.assign(2, '견적 보내기', 'b2', K)).toThrow(/문서와 함께/)
  })
})
describe('UN · 문서 속 할 일 — 캘린더', () => {
  const settle = async () => { day.sync.kick(); await day.sync.idle() }
  const live = () => g.live()
  it('시각을 정하면 들어가고, 문서 이름을 바꿔도 한 칸이고, 문서를 지우면 잠시 뒤 빠진다', async () => {
    day.gcal.connect('a@b.c'); await settle()
    const tm = ymd(new Date(clock + 86_400_000)); day.plan(K, 2, '견적 보내기', tm, 600); await settle(); expect(live()).toHaveLength(1)
    renameSync(at(DOC), at('02_작업/새이름.md')); await day.docs.walk('b1'); await settle(); expect(live()).toHaveLength(1); expect(row()?.rel).toBe('02_작업/새이름.md')
    rmSync(at('02_작업/새이름.md')); await day.docs.walk('b1'); await settle(); expect(live()).toHaveLength(1)
    clock += GONE_MS + 1000; await settle(); clock += GONE_MS; await settle(); expect(live()).toHaveLength(0)   // 줄이 없어진 뒤에도 맞추기가 한 번 더 기다린다
  })
})
