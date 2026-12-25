import { describe, expect, it } from 'vitest'
import { GONE_MS, HOLD_N, planSync, type Link, type Remote, type Want } from '../../src/core/calSync'

const now = new Date(2026, 11, 28, 10, 0).getTime(), D = '2026-12-28'
const S = { title: '강의안', day: D, at: 840, min: 30 }
const want = (o: Partial<Want> = {}): Want => ({ id: 'a', botId: 'b1', done: false, ...S, ...o })
const link = (o: Partial<Link> = {}): Link => ({ id: 'a', botId: 'b1', gid: 'g1', mark: 'ok', done: false, tries: 0, next: 0, changedAt: 0, updated: 100, ...S, ...o })
const rem = (o: Partial<Remote> = {}): Remote => ({ gid: 'g1', id: 'a', updated: 100, gone: false, locked: false, ...S, ...o })
const plan = (w: Want[], l: Link[], r: Remote[] | null = null, o: { seen?: string[]; read?: string[]; at?: number } = {}) =>
  planSync({ want: w, seen: new Set(o.seen ?? w.map((x) => x.id)), read: new Set(o.read ?? ['b1']), links: l, remote: r, now: o.at ?? now })
const kinds = (p: ReturnType<typeof planSync>) => p.ops.map((o) => o.k)

describe('CS · 파일에서 온 바뀜', () => {
  it('짝이 없으면 만든다', () => expect(plan([want()], []).ops).toEqual([{ k: 'create', id: 'a', slot: S, look: false }]))
  it('한 번 해 본 뒤 짝 번호가 없으면 먼저 찾아본다', () => expect(plan([want()], [link({ gid: undefined, tries: 1 })]).ops).toMatchObject([{ k: 'create', look: true }]))
  it.each([{ day: '2026-12-29' }, { at: 900 }, { min: 60 }, { title: '새 이름' }])('%o 가 다르면 고친다', (d) => expect(plan([want(d)], [link()]).ops).toEqual([{ k: 'update', id: 'a', gid: 'g1', slot: { ...S, ...d } }]))
  it('같으면 아무것도 안 한다', () => expect(plan([want()], [link()], [rem()]).ops).toEqual([]))
  it('다시 할 때가 아직이거나 로그인이 풀렸으면 기다린다', () => {
    expect(plan([want({ at: 900 })], [link({ next: now + 1 })]).ops).toEqual([])
    expect(plan([want({ at: 900 })], [link({ mark: 'auth' })]).ops).toEqual([])
  })
  it('시각을 뗀 줄은 바로 뺀다', () => expect(plan([], [link()], null, { seen: ['a'] }).ops).toEqual([{ k: 'remove', id: 'a', gid: 'g1' }]))
  it('끝낸 줄은 시각이 같으면 그대로 두고, 짝이 없어도 새로 만들지 않는다', () => {
    expect(plan([want({ done: true })], [link()]).ops).toEqual([]); expect(plan([want({ done: true })], []).ops).toEqual([])
  })
  it('지난 날의 시각은 새로 만들지 않지만, 오늘의 지난 시각은 만든다', () => {
    expect(plan([want({ day: '2026-12-27' })], []).ops).toEqual([]); expect(kinds(plan([want({ at: 480 })], []))).toEqual(['create'])
  })
  it('캘린더 표식만 있고 장부에 없는 옛 줄은 부르지 않고 잇는다', () => expect(plan([want({ gid: 'old' })], []).ops).toEqual([{ k: 'adopt', id: 'a', gid: 'old', slot: S }]))
})

describe('CS · 사라진 줄', () => {
  const gone = (l: Partial<Link> = {}, o = {}) => plan([], [link(l)], null, o)
  it('처음 봤을 때는 적어만 두고 10초 뒤에 뺀다', () => {
    const p = gone(); expect(p.ops).toEqual([]); expect(p.gone).toEqual({ a: now })
    const q = gone({ goneAt: now }, { at: now + GONE_MS - 1 }); expect(q.ops).toEqual([]); expect(q.gone).toEqual({ a: now })
    expect(gone({ goneAt: now }, { at: now + GONE_MS }).ops).toEqual([{ k: 'remove', id: 'a', gid: 'g1' }])
  })
  it('어제까지의 칸과 끝낸 일은 캘린더에 남기고, 오늘 지나간 칸은 뺀다', () => {
    expect(gone({ day: '2026-12-27', goneAt: 1 }).ops).toEqual([{ k: 'forget', id: 'a' }]); expect(kinds(gone({ at: 540, goneAt: 1 }))).toEqual(['remove']); expect(gone({ done: true, goneAt: 1 }).ops).toEqual([{ k: 'forget', id: 'a' }])
  })
  it('그 폴더를 못 읽었으면 아무것도 안 한다', () => { const p = gone({ goneAt: 1 }, { read: [] }); expect(p.ops).toEqual([]); expect(p.hold).toEqual([]) })
  it('폴더를 옮긴 줄은 사라진 것이 아니다', () => expect(plan([want({ botId: 'b2' })], [link({ goneAt: 1 })], null, { read: ['b1', 'b2'] })).toMatchObject({ ops: [], gone: {} }))
  it('해 본 적 없는 것은 잊고, 답을 못 받은 것은 찾아서 뺀다', () => {
    expect(kinds(gone({ gid: undefined, goneAt: 1 }))).toEqual(['forget']); expect(gone({ gid: undefined, tries: 1, goneAt: 1 }).ops).toEqual([{ k: 'remove', id: 'a' }])
  })
})

describe('CS · 한꺼번에 많이 지울 때', () => {
  const many = (n: number, o: Partial<Link> = {}) => Array.from({ length: n }, (_, i) => link({ id: `x${i}`, gid: `g${i}`, goneAt: 1, ...o }))
  it('다섯까지는 지우고 여섯부터는 묻는다', () => {
    expect(plan([], many(HOLD_N)).ops).toHaveLength(HOLD_N)
    const p = plan([], many(HOLD_N + 1)); expect(p.ops).toEqual([]); expect(p.hold).toHaveLength(HOLD_N + 1)
  })
  it('물어보는 중에 몇 개가 돌아와도 나머지를 멋대로 지우지 않는다', () => { const p = plan([], many(2, { held: true })); expect(p.ops).toEqual([]); expect(p.hold).toEqual(['x0', 'x1']) })
  it('빼라고 했으면 지운다', () => expect(plan([], many(8, { held: true, sure: true })).ops).toHaveLength(8))
})

describe('CS · 구글에서 온 바뀜', () => {
  it('구글에서 옮기면 파일이 따라간다', () => expect(plan([want()], [link()], [rem({ at: 870, updated: 200 })]).ops).toEqual([{ k: 'pull', id: 'a', botId: 'b1', day: D, at: 870, min: 30 }]))
  it('둘 다 바뀌면 나중 것을 따른다', () => {
    const r = [rem({ at: 870, updated: 200 })]
    expect(kinds(plan([want({ at: 900 })], [link({ changedAt: 150 })], r))).toEqual(['pull']); expect(kinds(plan([want({ at: 900 })], [link({ changedAt: 250 })], r))).toEqual(['update'])
  })
  it('우리가 쓰기 전의 낡은 읽기는 믿지 않는다', () => expect(plan([want()], [link({ updated: 300 })], [rem({ at: 870, updated: 200 })]).ops).toEqual([]))
  it('구글에서 지우면 시각을 떼고, 그 뒤 할 일을 옮겼으면 새로 만든다', () => {
    const r = [rem({ gone: true, updated: 200 })]
    expect(plan([want()], [link()], r).ops).toEqual([{ k: 'unplace', id: 'a', botId: 'b1' }]); expect(plan([want({ at: 900 })], [link({ changedAt: 250 })], r).ops).toMatchObject([{ k: 'create', look: false }])
    expect(kinds(plan([want({ done: true })], [link({ done: true })], r))).toEqual(['forget']); expect(kinds(plan([], [link()], r, { seen: ['a'] }))).toEqual(['forget'])
  })
  it('목록에 없을 뿐이면 그대로 둔다', () => expect(plan([want()], [link()], []).ops).toEqual([]))
  it('참석자나 반복이 있는 일정은 고치지도 지우지도 않는다', () => {
    const r = [rem({ locked: true })]
    expect(plan([want({ at: 900 })], [link()], r).ops).toEqual([]); expect(plan([want({ at: 900 })], [link({ locked: true })]).ops).toEqual([]); expect(kinds(plan([], [link({ locked: true })], null, { seen: ['a'] }))).toEqual(['forget'])
  })
  it('구글에서 제목만 바꾸면 그대로 둔다', () => expect(plan([want()], [link()], [rem({ title: '남의 이름', updated: 200 })]).ops).toEqual([]))
  it('답을 못 받았던 것이 목록에 있으면 만들지 않고 잇는다', () => expect(plan([want()], [link({ gid: undefined, tries: 1 })], [rem()]).ops).toEqual([{ k: 'adopt', id: 'a', gid: 'g1', slot: S }]))
})
