import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readDesc, toMin } from '../../src/core/day'
import { ymd } from '../../src/core/due'
import type { Bot, TodoItem } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import { Gcal, rfc3339, toRemote } from '../../src/host/gcal'
import { readTodo, todoDelete, todoEdit } from '../../src/host/todoStore'
import { FakeGoogle } from '../fixtures/fake-google'

/**
 * CS · 마구 섞어 돌려 보기 — 사람 · 봇 · 구글이 아무 차례로나 고치고, 세 번에 한 번은 구글이 끊기거나 답을 잃고, 스무 번마다 앱이 다시 켜진다.
 * 마지막에 조용해지면 할 일과 캘린더가 같아야 하고, 남의 일정은 한 글자도 안 바뀌어야 한다.
 * ⛔ 빨간 씨앗이 나오면 씨앗을 빼지 않는다 — 까닭을 고치고 씨앗은 `SEEDS` 에 남긴다. 많이 돌려 보려면 `CHAOS=500 npx vitest run test/unit/calChaos.test.ts`
 */
const MIN = 60_000, STEPS = 200
const SEEDS = process.env.CHAOS ? Array.from({ length: Number(process.env.CHAOS) }, (_, i) => i + 1 + Number(process.env.CHAOS_FROM ?? 0)) : [1, 2, 7, 9, 22, 26, 52, 66, 185, 251, 62, 250, 552, 1251, 5117, 6082, 6461]   // 만들면서 빨갰던 것들
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

async function chaos(seed: number) {
  const r = rng(seed), int = (n: number) => Math.floor(r() * n), pick = <T,>(a: T[]): T => a[int(a.length)]
  const rid = rng(seed + 9999); vi.spyOn(crypto, 'getRandomValues').mockImplementation((b) => { const u = b as unknown as Uint8Array; for (let i = 0; i < u.length; i++) u[i] = Math.floor(rid() * 256); return b })   // 번호까지 같아야 빨간 씨앗을 다시 따라갈 수 있다
  const root = mkdtempSync(join(tmpdir(), 'fb-cc-')), dataDir = mkdtempSync(join(tmpdir(), 'fb-ccd-')), log: string[] = []
  const d0 = new Date(); let clock = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), 6).getTime()
  const today = ymd(new Date(clock)), day = (n: number) => ymd(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + n))
  const DIRS: [string, string][] = [['inbox', '0. Inbox'], ['b1', '1. Projects/강의'], ['b2', '2. Area/제품']], abs = (id: string) => join(root, DIRS.find((x) => x[0] === id)![1])
  for (const [id] of DIRS) { mkdirSync(abs(id), { recursive: true }); writeFileSync(join(abs(id), 'todo.md'), '# 할 일\n\n- [ ] 늘 있는 일\n') }
  const bot = (id: string, rel: string) => ({ id, rel, name: rel.split('/').pop() || 'root', abs: join(root, rel), orchestrator: !rel }) as unknown as Bot
  const g = new FakeGoogle(() => clock)
  // 남의 일정 — 제목이 같아도, 시각이 같아도 손대면 안 된다
  for (let i = 0; i < 6; i++) g.evs.set(`other${i}`, { id: `other${i}`, summary: i % 2 ? `일 ${i}` : '점심 약속', status: 'confirmed', start: { dateTime: rfc3339(day(i % 3), 600 + i * 30) }, end: { dateTime: rfc3339(day(i % 3), 660 + i * 30) }, updated: g.stamp(), htmlLink: '' })
  const others = () => [...g.evs.values()].filter((e) => e.id.startsWith('other')).map((e) => JSON.stringify(e)), before = others()
  const make = () => { const s = new DayService({ root, dataDir, now: () => clock, host: () => 'mac', bots: () => [bot('orch', ''), bot('b1', DIRS[1][1]), bot('b2', DIRS[2][1])], inboxRel: () => '0. Inbox', broadcast: () => {}, noteTitle: () => {}, gcal: new Gcal({ dataDir, changed: () => {}, bin: () => '/x', run: g.run }) }); return s }
  let S = make(); S.gcal.connect('me@example.com')
  const all = () => DIRS.flatMap(([id]) => readTodo(abs(id)).map((t) => ({ id, t })))
  const mine = () => g.live().filter((e) => e.extendedProperties?.private?.folderbot === '1')
  const go = async (ms: number) => { clock += ms; S.sync.kick(); await S.sync.idle() }
  /** 끝낸 채로 줄을 지운 일 — 캘린더에는 기록으로 남는 것이 맞다 */
  const kept = new Set<string>(); let n = 0
  /** 사람이 시각을 떼거나 구글에서 지운 일 — 여기 없는데 시각이 사라졌으면 앱이 잃은 것이다 */
  const bare = new Set<string>(), timed = new Set<string>()
  const put = (x: { id: string; t: TodoItem }) => { const d = day(int(4)), m = 480 + int(40) * 15; if (x.t.id && !(x.t.sched === d && toMin(x.t.at) === m)) bare.delete(x.t.id); S.plan(x.id, x.t.line, x.t.title, d, m); const id = all().find((y) => y.id === x.id && y.t.line === x.t.line)?.t.id; if (id) timed.add(id) }
  const bad = () => { const x = r(); return x < 0.2 ? 'fail' : x < 0.34 ? 'lost' : 'ok' }
  g.mode = bad
  const cut = (id: string, t: TodoItem) => { if (t.done && t.id) kept.add(t.id); todoDelete(abs(id), t.line) }

  const acts: Record<string, () => void | Promise<void>> = {
    넣기: () => { S.add(`일 ${++n}: 하기 — 약 ${pick([15, 25, 40, 90])}분`, pick(DIRS)[0]); put(all().find((y) => y.t.title === `일 ${n}`)!) },
    옮기기: () => put(pick(all())),
    길이: () => { const x = pick(all()); S.len(x.id, x.t.line, x.t.title, pick([15, 30, 45, 120])) },
    이름: () => { const x = pick(all()); todoEdit(abs(x.id), x.t.line, `이름 ${++n}`, x.t.desc) },
    빼기: () => { const x = pick(all()); if (x.t.id) bare.add(x.t.id); S.plan(x.id, x.t.line, x.t.title, x.t.sched ?? today, null) },
    지우기: () => { const x = pick(all()); cut(x.id, x.t) },
    끝냄: async () => { const x = pick(all()); S.done(x.id, x.t.line, x.t.title, !x.t.done); await go(0) },   // 앱은 제 손으로 고친 것을 0.4초 안에 본다
    '폴더 옮기기': () => { const x = all().find((y) => y.id === 'inbox' && !y.t.done); if (x) S.assign(x.t.line, x.t.title, pick(['b1', 'b2'])) },
    '손으로 옮기기': async () => {   // 오려 낸 뒤 잠깐, 또는 몇 분 있다가 붙인다
      const x = pick(all()), to = pick(DIRS)[0], from = join(abs(x.id), 'todo.md'), ls = readFileSync(from, 'utf8').split('\n'), [row] = ls.splice(x.t.line, 1)
      writeFileSync(from, ls.join('\n')); await go(1000); await go(int(pick([7000, 3 * MIN]))); const f = join(abs(to), 'todo.md'); writeFileSync(f, `${readFileSync(f, 'utf8').trimEnd()}\n${row}\n`)
    },
    '줄 복사': async () => { const x = pick(all()), f = join(abs(x.id), 'todo.md'), ls = readFileSync(f, 'utf8').split('\n'); ls.splice(x.t.line, 0, ls[x.t.line]); writeFileSync(f, ls.join('\n')); await go(0) },
    '파일이 잠깐 빔': async () => { const f = join(abs(pick(DIRS)[0]), 'todo.md'), s = readFileSync(f, 'utf8'); writeFileSync(f, ''); await go(int(5 * MIN)); writeFileSync(f, s) },
    '구글에서 옮기기': () => { const e = mine(); if (!e.length) return; const x = pick(e), at = 480 + int(40) * 15, dd = day(int(4)); g.touch(x.id, { start: { dateTime: rfc3339(dd, at) }, end: { dateTime: rfc3339(dd, at + pick([15, 30, 60])) } }) },
    '구글에서 지우기': () => { const e = mine(); if (!e.length) return; const x = pick(e); bare.add(x.extendedProperties!.private!.fbid); g.touch(x.id, { status: 'cancelled' }) },
    '로그인 풀림': () => { g.loggedOut = !g.loggedOut },
  }
  const weigh = ['넣기', '넣기', '넣기', '넣기', '옮기기', '옮기기', '옮기기', '길이', '이름', '빼기', '지우기', '끝냄', '폴더 옮기기', '손으로 옮기기', '줄 복사', '파일이 잠깐 빔', '구글에서 옮기기', '구글에서 옮기기', '구글에서 지우기', '로그인 풀림']
  for (let i = 1; i <= STEPS; i++) {
    const k = all().length ? pick(weigh) : '넣기'; log.push(k); clock += 1000; await acts[k](); clock += 1000
    if (r() < 0.75) await go(int(4 * MIN))
    if (S.sync.held().length) S.sync.release(true)
    if (i % 20 === 0) { S.sync.close(); S = make() }
  }
  // 조용해질 때까지 — 절반은 사람이 [다시 잇기] 를 누르지 않아도 저절로 이어져야 한다
  g.mode = () => 'ok'; g.loggedOut = false; if (seed % 2) S.sync.retry()
  for (let i = 0; i < 6; i++) { await go(11 * MIN); if (S.sync.held().length) S.sync.release(true) }
  S.sync.close()

  const ledger = new Map((JSON.parse(readFileSync(join(dataDir, 'gcal-links.json'), 'utf8')) as { links: { id: string; mark: string }[] }).links.map((l) => [l.id, l]))
  const rows = all(), evs = mine().map((e) => toRemote(e)!), byId = (id?: string) => evs.filter((e) => e.id === id)
  const show = (e: { title: string; day: string; at: number; min: number }) => `${e.title} ${e.day} ${e.at} ${e.min}`
  const wrong = rows.filter(({ t }) => t.at && !t.done && t.sched! >= today).flatMap(({ t }) => { const a = show({ title: t.title, day: t.sched!, at: toMin(t.at)!, min: readDesc(t.desc).min }), b = byId(t.id).map(show).join(' + '); return a === b ? [] : [`${t.id} 할 일 «${a}» 캘린더 «${b}»`] })
  const twice = [...new Set(evs.map((e) => e.id!))].filter((id) => byId(id).length > 1)
  const orphan = evs.filter((e) => e.day >= today && !kept.has(e.id!) && !rows.some(({ t }) => t.id === e.id && t.at)).map((e) => `${e.id} ${show(e)}`)
  const ids = rows.flatMap(({ t }) => t.id ?? []), same = ids.filter((x, i) => ids.indexOf(x) !== i)
  vi.restoreAllMocks()
  for (const d of [root, dataDir]) rmSync(d, { recursive: true, force: true })
  const lost = rows.filter(({ t }) => t.id && timed.has(t.id) && !t.at && !bare.has(t.id)).map(({ t }) => `${t.id} ${t.title}`)
  return { wrong, lost, twice, orphan, same, left: [...ledger.values()].filter((l) => l.mark !== 'ok').map((l) => `${l.id} ${l.mark}`), before, after: others(), timed: rows.filter(({ t }) => t.at).length, log }
}

describe('CS · 마구 섞어 돌려 보기', () => {
  it.each(SEEDS)('씨앗 %i — 끝에는 할 일과 캘린더가 같고 남의 일정은 그대로다', async (seed) => {
    const x = await chaos(seed)
    expect(x.wrong).toEqual([])
    expect(x.lost).toEqual([])
    expect(x.twice).toEqual([])
    expect(x.orphan).toEqual([])
    expect(x.same).toEqual([])
    expect(x.left).toEqual([])
    expect(x.after).toEqual(x.before)
    expect(x.timed).toBeGreaterThan(3)   // 아무 일도 안 해서 통과하는 것을 막는다
  }, 60_000)
})
