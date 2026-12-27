import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HabitBook } from '../../src/host/habits'
import { due, readPrefs } from '../../src/core/alarms'
import { channelSpawn } from '../../src/core/bridges'

const NOW = new Date(2026, 11, 27, 9, 0).getTime(), T = '2026-12-27'
function make(md = '') {
  const root = mkdtempSync(join(tmpdir(), 'fb-habit-')), dataDir = mkdtempSync(join(tmpdir(), 'fb-habit-data-')), clock = { now: NOW }; mkdirSync(join(root, '.folderbot'), { recursive: true }); if (md) writeFileSync(join(root, '.folderbot/habits.md'), md)
  const book = (host = 'mini.local') => new HabitBook({ root, dataDir, host: () => host, now: () => clock.now, changed: () => {}, names: (id) => (id === 'b1' ? ['모임_독서'] : []) })
  return { root, clock, book, b: book(), md: () => readFileSync(join(root, '.folderbot/habits.md'), 'utf8') }
}
const row = (b: HabitBook, name: string) => b.view().rows.find((r) => r.name === name)!

describe('HB · 습관 장부', () => {
  it('더하고 고치고 빼고 되돌린다 — 새 습관에는 번호와 시작한 날이 붙는다', () => {
    const { b, md } = make(), h = b.add('읽기 25분 월수금'); expect(h.id).toMatch(/^[a-z0-9]{5}$/); expect(md()).toContain(`- 읽기: 25분 · 월수금 <!-- h:${h.id} -->\n  - 시작: ${T}`)
    b.edit(h.id!, { why: '생각할 거리', alarms: ['22:00', '07:45'], tiny: '한 쪽', off: [[T, '']] }); expect(md()).toContain('  - 알림: 07:45 · 22:00'); expect(row(b, '읽기').stat.off).toBe(true)
    b.edit(h.id!, { why: null, off: null, name: '책: 읽기' }); expect(md()).not.toContain('생각할 거리'); expect(row(b, '책 읽기')).toMatchObject({ was: ['읽기'] })
    const k = b.remove(h.id!); expect(b.defs()).toEqual([]); b.restore(k); expect(row(b, '책 읽기').alarms).toEqual(['07:45', '22:00'])
    expect(() => b.add('책 읽기')).toThrow(/이미 있어요/); expect(() => b.edit(h.id!, { goal: 0 })).toThrow(); expect(() => b.edit(h.id!, { from: '2026-02-31' })).toThrow(/날짜/); expect(() => b.edit('zzz', {})).toThrow(/찾지 못했어요/)
  })
  it('🔴 다른 손이 그사이 고친 파일을 덮지 않는다', () => {
    const { b, root, md } = make('# 습관\n\n- 가 <!-- h:aaaa -->\n- 나: 10분\n'); b.view(); writeFileSync(join(root, '.folderbot/habits.md'), md().replace('- 나: 10분', '- 나: 30분\n  - 왜: 사람이 적음'))
    b.edit('aaaa', { goal: 2 }); expect(md()).toContain('- 나: 30분\n  - 왜: 사람이 적음'); expect(md()).toContain('- 가: 2번 <!-- h:aaaa -->')
  })
  it('칸 누르기는 빈 날 → 한 날 → 작게 → 빈 날이고, 되돌리기는 그 전 값으로 쓴다', () => {
    const { b, root } = make('- 가: 15분 <!-- h:aaaa -->\n  - 아주 작게: 한 동작\n  - 시작: 2026-12-01\n'), at = () => row(b, '가').stat.cells.slice(-3)[0]
    const u = b.turn('aaaa', '2026-12-25'); expect(u).toEqual({ key: 'aaaa', d: '2026-12-25', n: 0, small: false }); expect(at()).toBe('x'); const v = b.turn('aaaa', '2026-12-25'); expect(at()).toBe('s'); b.turn('aaaa', '2026-12-25'); expect(at()).toBe('.')
    b.put(v.key, v.d, v); expect(at()).toBe('x'); expect(() => b.turn('aaaa', '2026-12-28')).toThrow(/그 날짜/)
    const f = readdirSync(join(root, '.folderbot/habits')); expect(f).toEqual(['mini.jsonl']); expect(readFileSync(join(root, '.folderbot/habits', f[0]), 'utf8').trim().split('\n')).toHaveLength(5)   // 덧붙이기만 한다
  })
  it('두 맥의 기록을 더한다', () => {
    const { b, book } = make('- 운동: 주 3번 <!-- h:aaaa -->\n'); b.full('aaaa'); book('book.local').full('aaaa'); expect(row(b, '운동')).toMatchObject({ value: 2, done: false })
  })
  it('묶음은 아직인 것만 채우고 되돌릴 값을 준다 · 단계를 다 마치면 그날이 찬다', () => {
    const { b } = make('- 가: 묶음 아침 <!-- h:aaaa -->\n- 나: 15분 · 묶음 아침 <!-- h:bbbb -->\n- 다: 묶음 아침 · 월 <!-- h:cccc -->\n- 라 <!-- h:dddd -->\n  - 단계: 목 · 어깨\n'); b.full('aaaa')
    const u = b.group('아침'); expect(u.map((x) => x.key)).toEqual(['bbbb']); expect(row(b, '나').done).toBe(true); for (const x of u) b.put(x.key, x.d, x); expect(row(b, '나').done).toBe(false)
    b.step('dddd', '목', true); expect(row(b, '라')).toMatchObject({ done: false, ticked: ['목'] }); b.step('dddd', '어깨', true); expect(row(b, '라').done).toBe(true); expect(() => b.step('dddd', '허리', true)).toThrow()
  })
  it('집중한 시간은 그 습관이나 폴더가 이어진 습관에 — 한 번만', () => {
    const { b } = make('- 읽기: 주 240분 · 폴더 모임_독서 <!-- h:aaaa -->\n- 회고 <!-- h:bbbb -->\n'); expect(b.focused({ botId: 'b1', min: 25, from: NOW - 25 * 60_000, to: NOW, habit: 'aaaa' })).toEqual(['읽기']); expect(row(b, '읽기').value).toBe(25)
    expect(b.focused({ botId: 'inbox', min: 25, from: NOW - 25 * 60_000, to: NOW, habit: 'bbbb' })).toEqual(['회고']); expect(b.focused({ botId: 'inbox', min: 25, from: NOW - 25 * 60_000, to: NOW, habit: 'bbbb' })).toEqual([]); expect(b.focused({ botId: 'inbox', min: 9, from: NOW - 9 * 60_000, to: NOW })).toEqual([])
  })
  it('오늘 화면에는 네 주 비어 있던 습관을 띄우지 않고 수만 준다', () => {
    const { b } = make('- 가\n  - 시작: 2026-09-28\n- 나\n  - 시작: 2026-12-20\n'); expect(b.on(T)).toMatchObject({ habits: [{ name: '나', key: '나' }], idle: 1 })
  })
  it('제안에 답하면 목표가 줄거나 쉬거나 끝난다 — 답한 주에는 더 묻지 않는다', () => {
    const { b } = make('- 운동: 20분 <!-- h:aaaa -->\n  - 시작: 2026-09-28\n- 회고 <!-- h:bbbb -->\n  - 시작: 2026-09-28\n'); expect(b.view().ask).toMatchObject({ key: 'aaaa', cut: 5 }); b.answer('aaaa', 'cut')
    expect(row(b, '운동')).toMatchObject({ goal: 5, past: [{ to: '2026-12-26', goal: 20 }] }); expect(b.view().ask).toBeNull()
  })
})

describe('HB · 알림', () => {
  const ring = (b: HabitBook, now: number, since: number, fired: string[] = []) => due({ now, prefs: readPrefs(null), events: [], tasks: [], day: { todos: [], events: [] }, habits: b.alarms(), since: { event: () => now, other: since }, fired: (k) => fired.includes(k) }).rings.filter((r) => r.kind === 'habit')
  it('정한 시각에 울리고, 이미 했으면 안 울린다. 여러 시각을 놓쳤으면 하나만', () => {
    const { b } = make('- 호흡 <!-- h:aaaa -->\n  - 아주 작게: 한 세트\n  - 알림: 08:30 · 08:50 · 21:00\n'); const [r, ...more] = ring(b, NOW, NOW - 3_600_000); expect(more).toEqual([])
    expect(r).toMatchObject({ key: 'h:aaaa:2026-12-27:08:50', also: ['h:aaaa:2026-12-27:08:30'], title: '호흡', body: '오늘 할 습관 · 힘들면 한 세트만', silent: false }); expect(ring(b, NOW, NOW - 3_600_000, [r.key, ...r.also])).toEqual([])
    b.full('aaaa'); expect(ring(b, NOW, NOW - 3_600_000)).toEqual([])
  })
  it('다른 습관을 마친 뒤에 울린다', () => {
    const { b, clock } = make('- 호흡 <!-- h:aaaa -->\n- 스트레칭 <!-- h:bbbb -->\n  - 알림: 호흡 뒤\n'); expect(ring(b, NOW, NOW - 60_000)).toEqual([]); b.full('aaaa'); clock.now = NOW + 1000; expect(ring(b, NOW + 1000, NOW - 60_000)).toMatchObject([{ title: '스트레칭' }])
  })
})

describe('HB · 봇', () => {
  it('읽는 글은 화면과 같은 셈이고, 말한 것만 적는다', () => {
    const { b } = make('- 아침 스트레칭: 15분 <!-- h:aaaa -->\n  - 시작: 2026-09-28\n- 운동: 주 3번\n'); expect(b.botLog('스트레칭', {})).toContain('적었어요 · 아침 스트레칭 · 2026-12-27'); expect(b.text()).toMatch(/아침 스트레칭 — 15분 · 매일 \| 오늘 함 · 이번 주 1일 · 지난 28일 중 0일/)
    expect(b.botLog('아침 스트레칭', { undo: true })).toContain('뺐어요'); expect(row(b, '아침 스트레칭').done).toBe(false); expect(() => b.botLog('명상', {})).toThrow(/있는 습관: 아침 스트레칭 · 운동/)
  })
  it('🔴 바깥 상대의 채널에서는 읽지도 적지도 못한다', () => { for (const t of ['read', 'propose'] as const) { const a = channelSpawn(t).disallowed.join(); expect(a).toContain('habit_list'); expect(a).toContain('habit_log') } })
})
