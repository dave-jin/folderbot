import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HabitBook, readHabitPatch } from '../../src/host/habits'
import { FocusStore } from '../../src/host/focusStore'
import { addYmd, parseHabitInput, parseHabits, readHabitLog, type HabitLog } from '../../src/core/habit'
import { statOf } from '../../src/core/habitStat'
import { CFG_DEFAULT } from '../../src/core/focusCfg'
import { channelSpawn } from '../../src/core/bridges'

/** HB · FM 배포 전 독립 검토(2026-12-27)에서 나온 결함 — 하나씩 재현한다 */
const T = '2026-12-27', NOW = new Date(2026, 11, 27, 9, 0).getTime(), day = (n: number) => addYmd(T, -n)
const log = (h: string, days: number[], n = 1): HabitLog[] => days.map((d) => ({ d: day(d), h, n }))
const one = (md: string) => parseHabits(md)[0]
function make(md: string, logs: object[] = [], now = NOW) {
  const root = mkdtempSync(join(tmpdir(), 'fb-hs-')), clock = { now }; mkdirSync(join(root, '.folderbot/habits'), { recursive: true }); writeFileSync(join(root, '.folderbot/habits.md'), md)
  const put = (f: string, l: object[]) => writeFileSync(join(root, '.folderbot/habits', f), l.map((x) => JSON.stringify(x)).join('\n') + '\n'); if (logs.length) put('other.jsonl', logs)
  const b = new HabitBook({ root, dataDir: mkdtempSync(join(tmpdir(), 'fb-hsd-')), host: () => 'mini', now: () => clock.now, changed: () => {}, names: () => [] })
  return { b, clock, put, md: () => readFileSync(join(root, '.folderbot/habits.md'), 'utf8'), row: (n: string) => b.view().rows.find((r) => r.name === n)! }
}

describe('손으로 적은 글을 잃지 않는다', () => {
  const HAND = '# 습관\n\n- [ ] 읽기: 25분 · 매일 <!-- 메모: 지우지 말 것 -->\n  - 왜: 하나\n\n  - 왜: 둘\n  - 알림: 07:45 · 점심 먹고\n  - 쉬기: 2026-12-01~2026-12-03 여행 · 2026-12-10\n  - 메모: 사람 줄\n끝말\n'
  it('🔴 한 칸을 바꾸면 그 줄만 바뀐다', () => {
    const { b, md } = make(HAND); b.edit('읽기', { when: '저녁' }); const id = /h:(\w+)/.exec(md())![1]
    expect(md()).toBe(HAND.replace('- [ ] 읽기: 25분 · 매일 <!-- 메모: 지우지 말 것 -->', `- [ ] 읽기: 25분 · 저녁 <!-- 메모: 지우지 말 것 --> <!-- h:${id} -->`))
    b.edit(id, { alarms: ['08:00'] }); expect(md()).toContain('  - 알림: 08:00 · 점심 먹고\n'); b.edit(id, { why: '셋' }); expect(md()).toContain('  - 왜: 셋\n\n  - 왜: 둘\n'); b.edit(id, { tiny: '한 쪽' }); expect(md()).toContain('  - 아주 작게: 한 쪽\n'); expect(md()).toContain('여행 · 2026-12-10\n  - 메모: 사람 줄\n끝말\n')
    b.edit(id, { why: null }); expect(md()).not.toContain('왜: 셋'); expect(md()).toContain('왜: 둘')
  })
  it('쉬는 날에 붙인 말도 읽고 남긴다', () => {
    expect(one(HAND).off!.map((x) => x.slice(0, 2))).toEqual([['2026-12-01', '2026-12-03'], ['2026-12-10', '2026-12-10']])
    const { b, md } = make(HAND); b.edit('읽기', { off: [...one(HAND).off!, [T, '']] }); expect(md()).toContain(`  - 쉬기: 2026-12-01~2026-12-03 여행 · 2026-12-10 · ${T}~\n`)
  })
  it('지웠다 되돌려도 적힌 그대로다', () => { const { b, md } = make(HAND); b.restore(b.remove('읽기')); expect(md()).toContain(HAND.slice(HAND.indexOf('- [ ]'), HAND.indexOf('끝말'))) })
  it('🔴 이름 속 가운뎃점은 그대로 두고, 이름을 바꿔도 기록이 이어진다', () => {
    const { b, md, row } = make('- 요가·명상\n- 물\n  - 알림: 요가·명상 뒤\n', [{ d: day(1), h: '요가·명상', n: 1 }]); expect(row('물').after).toBe('요가·명상')
    b.edit('요가·명상', { name: '요가·명상' }); expect(md()).toContain('- 요가·명상 <!--'); b.edit('요가·명상', { name: '요가 · 호흡' }); expect(row('요가·호흡').was).toEqual(['요가·명상']); expect(row('요가·호흡').stat.days).toBe(1); expect(row('물').after).toBe('요가·호흡')
    b.edit('요가·호흡', { name: '몸: 풀기' }); expect(row('몸 풀기').was).toEqual(['요가·명상', '요가·호흡']); expect(readHabitPatch({ steps: ['목·어깨', '허리 · 다리'] }).steps).toEqual(['목·어깨', '허리·다리']); expect(parseHabitInput('요가·명상 20분')).toMatchObject({ name: '요가·명상', goal: 20 })
  })
  it('🔴 옛 앱이 이름에 번호까지 넣어 적은 기록도 읽는다', () => { expect(readHabitLog('{"d":"2026-12-26","h":"물 <!-- h","n":1}')[0].h).toBe('물') })
  it('설정 줄은 습관이 되지 않는다 — 같은 이름이 둘이거나 사이에 글이 끼어도', () => {
    expect(parseHabits('- 운동\n- 운동: 20분\n  - 왜: 건강\n  - 메모: 줄\n- 물\n사람 글\n  - 왜: 목마름\n  - 딸린 줄\n').map((h) => h.name)).toEqual(['운동', '물']); expect(parseHabits('  - 가\n    - 왜: 그냥\n  - 나: 5분\n')).toMatchObject([{ name: '가', why: '그냥' }, { name: '나', goal: 5 }])
  })
  it('목표는 처음 적은 것 하나만', () => { expect(one('- 운동: 20분 · 7시')).toMatchObject({ goal: 20, unit: 'min', extra: ['7시'] }); expect(one('- 물: 30분 · 3단계')).toMatchObject({ goal: 30, unit: 'min' }) })
})

describe('달성률이 조용히 달라지지 않는다', () => {
  const md = (s: string, from = 200) => `${s}\n  - 시작: ${day(from)}`
  it('🔴 한 달에 한 번 하는 습관을 비어 있다고 하지 않는다', () => {
    const at = (d: string) => statOf(one('- 회고: 매달 1일\n  - 시작: 2026-08-01'), ['2026-10-01', '2026-11-01', '2026-12-01'].map((x) => ({ d: x, h: '회고', n: 1 })), d)
    expect(at('2027-01-01').idle).toBe(false); expect(at('2026-12-17').lull).toBe(false); expect(at('2027-02-02').idle).toBe(true)
    const m = one('- 회고: 달 1번\n  - 시작: 2026-08-01'); expect(statOf(m, [{ d: '2026-11-02', h: '회고', n: 1 }], '2026-12-27').idle).toBe(false); expect(statOf(m, [{ d: '2026-10-02', h: '회고', n: 1 }], '2027-01-02').idle).toBe(true)
    const { b } = make('- 회고: 매달 1일\n  - 시작: 2026-08-01\n', [{ d: '2026-12-01', h: '회고', n: 1 }], new Date(2027, 0, 1, 9).getTime()); expect(b.on('2027-01-01').habits).toHaveLength(1)
  })
  it('🔴 그만뒀다 다시 시작하거나 오래 쉬고 돌아오면 오늘 목록에 있다', () => {
    const { b, row } = make(`${md('- 가')}\n  - 끝: ${day(59)}\n${md('- 나')}\n  - 쉬기: ${day(30)}~${day(1)}\n`); b.edit('가', { until: null, total: null })
    expect(b.on(T).habits.map((h) => h.name)).toEqual(['가', '나']); expect(row('가').off).toEqual([[day(58), day(1)]]); expect(row('가').stat.last.of).toBe(0); expect(b.view().ask).toBeNull()
    const t = make(`${md('- 다')}\n  - 끝: 모두 2번\n`, log('다', [40, 41])); t.b.edit('다', { total: null }); expect(t.row('다').off).toEqual([[day(39), day(1)]])
  })
  it('그만두기를 바로 되돌리면 아무 흔적이 없다', () => { const { b, md: file } = make(`${md('- 가 <!-- h:aaaa -->')}\n`), was = file(); b.edit('aaaa', { until: day(1) }); b.edit('aaaa', { until: null }); expect(file()).toBe(was) })
  it('🔴 하기로 안 한 날에 조금 한 것은 달성률을 깎지 않는다', () => {
    const h = one(`${md('- 읽기: 25분 · 월수금')}`), due = Array.from({ length: 28 }, (_, i) => i + 1).filter((n) => [1, 3, 5].includes(new Date(`${day(n)}T00:00`).getDay()))
    const s = statOf(h, [...log('읽기', due, 25), ...log('읽기', [1, 5], 10)], T); expect(s.last).toEqual({ did: 12, of: 12 }); expect(s.streak).toBe(12)
  })
  it('목표의 기간을 바꾸면 옛 기간은 새 목표로 세지 않는다', () => {
    const w = one(`${md('- 가: 주 3번')}\n  - 지난 설정: ${day(1)}까지 1번 · 매일`); expect(statOf(w, log('가', [3, 10, 17, 24, 31]), T)).toMatchObject({ streak: 0, last: { of: 0 } })
    const d = one(`${md('- 가')}\n  - 지난 설정: ${day(1)}까지 주 3번`); expect(statOf(d, log('가', [2, 4]), T).last).toEqual({ did: 2, of: 2 })
  })
  it('며칠마다로 바꿔도 지난 기록이 셈에 남는다', () => { const { b, row } = make('- 가 <!-- h:aaaa -->\n', log('가', Array.from({ length: 14 }, (_, i) => i * 2 + 1))); expect(row('가').stat.last).toEqual({ did: 14, of: 27 }); b.edit('aaaa', { every: 2 }); expect(row('가').stat.last).toEqual({ did: 14, of: 27 }) })
})

describe('두 맥에서 함께 쓴다', () => {
  it('🔴 둘이 같은 날을 빼도 다시 체크된다', () => {
    const d = T, { b, row } = make('- 물 <!-- h:aaaa -->\n- 산책 <!-- h:bbbb -->\n  - 아주 작게: 5분\n  - 단계: 신발\n', [1, -1, -1].map((n) => ({ d, h: '물', n }))); b.full('aaaa'); expect(row('물').done).toBe(true); b.put('aaaa', d, { n: 0 }); b.log('aaaa', 1); expect(row('물').value).toBe(1)
    const x = make('- 산책 <!-- h:bbbb -->\n  - 단계: 신발\n', [1, 1].map((s) => ({ d, h: '산책', n: 0, s })).concat([-1, -1].map((s) => ({ d, h: '산책', n: 0, s, t: '신발' })) as never)); expect(x.row('산책').small).toBe(true); x.b.put('bbbb', d, { small: false }); expect(x.row('산책').small).toBe(false); x.b.step('bbbb', '신발', true); expect(x.row('산책').ticked).toEqual(['신발'])
  })
  it('🔴 집중하는 사이 습관을 고쳐도 시간이 더해진다 — 자정을 넘기면 시작한 날에', () => {
    const { b, row } = make('- 독서: 25분\n'); b.edit('독서', { name: '책 읽기', goal: 30 }); expect(b.focused({ botId: 'x', min: 25, from: NOW - 25 * 60_000, to: NOW, habit: '독서' })).toEqual(['책 읽기']); expect(row('책 읽기').value).toBe(25)
    const mid = new Date(2026, 11, 27, 0, 15).getTime(); b.focused({ botId: 'x', min: 25, from: mid - 25 * 60_000, to: mid, habit: '독서' }); expect(b.logs().at(-1)!.d).toBe('2026-12-26')
  })
  it('다른 맥에서 늦게 온 기록에도 이어서 알린다', () => {
    const { b, clock, put } = make('- 호흡 <!-- h:aaaa -->\n- 스트레칭 <!-- h:bbbb -->\n  - 알림: 호흡 뒤\n'); expect(b.alarms()[0].ats).toEqual([])
    clock.now = NOW + 300_000; put('book.jsonl', [{ d: T, h: '호흡', n: 1, at: new Date(NOW + 60_000).toISOString() }]); expect(b.alarms()[0].ats).toEqual([{ id: 'after', at: NOW + 300_000 }]); clock.now += 60_000; expect(b.alarms()[0].ats[0].at).toBe(NOW + 300_000)
  })
})

describe('포커스 타이머', () => {
  const deps = () => { const data = mkdtempSync(join(tmpdir(), 'fb-hsf-')), seen: unknown[] = []; return { data, seen, d: { dataDir: data, host: () => 'mini', botAbs: () => data, cfg: () => ({ ...CFG_DEFAULT, end: 'ask' as const }), ended: (x: unknown) => { seen.push(x); return [] }, onChange: () => {} } } }
  it('🔴 «끝나면 묻기» 는 밤을 넘겨도 고를 수 있다', () => { const { d } = deps(), h = 3_600_000, s = new FocusStore(d, NOW); s.start({ botId: 'b', line: 0, title: '가' }, NOW); s.tick(NOW + 25 * 60_000); expect(s.lastOne(NOW + 9 * h)).not.toBeNull(); expect(s.pick('stop', '', NOW + 9 * h)!.last.title).toBe('가'); expect(s.get()).toBeNull(); s.dispose() })
  it('🔴 옛 판의 고르기는 한 번만 기록한다', () => {
    const { data, seen, d } = deps(); writeFileSync(join(data, 'focus.json'), JSON.stringify({ botId: 'b', line: 0, title: '가', phase: 'pick', startedAt: NOW, endsAt: 0, spentMin: 25, again: false })); for (let i = 1; i < 4; i++) new FocusStore(d, NOW + i * 60_000).dispose(); expect(seen).toHaveLength(1)
  })
  it('바깥 상대의 채널은 습관 파일도 못 읽는다', () => { for (const t of ['read', 'propose'] as const) expect(channelSpawn(t).disallowed.filter((x) => /habits/.test(x)).length).toBeGreaterThan(0) })
})
