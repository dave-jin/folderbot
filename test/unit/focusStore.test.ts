import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FocusStore } from '../../src/host/focusStore'
import type { FocusLast } from '../../src/core/focus'
import { CFG_DEFAULT, type FocusCfg } from '../../src/core/focusCfg'

const T0 = 1_700_000_000_000
const min = (n: number) => n * 60_000
function make(cfg: Partial<FocusCfg> = {}) {
  const data = mkdtempSync(join(tmpdir(), 'fb-focus-data-')), folder = mkdtempSync(join(tmpdir(), 'fb-focus-bot-')), seen: string[] = [], ended: FocusLast[] = []
  const deps = { dataDir: data, host: () => 'mac-mini.local', botAbs: (id: string) => (id === 'b1' ? folder : null), cfg: () => ({ ...CFG_DEFAULT, ...cfg }), ended: (x: FocusLast) => { ended.push(x); return ['읽기'] }, onChange: (_t: unknown, why: string) => { seen.push(why) } }
  const file = join(folder, '.folderbot', 'focus', 'mac-mini.jsonl')
  return { data, folder, seen, ended, deps, lines: () => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []), store: new FocusStore(deps, T0) }
}
const one = { botId: 'b1', line: 3, title: '강의 슬라이드' }

describe('포커스 모드 장부 (FM · host/focusStore)', () => {
  it('🔴 끝나는 순간 한 줄 남고 저절로 쉰다. 고른 것과 «어디까지» 는 덧붙는다', () => {
    const { store, seen, lines, ended } = make(); store.start(one, T0); store.tick(T0 + min(25) - 1); expect(lines()).toEqual([])
    store.tick(T0 + min(25)); expect(store.get()!.phase).toBe('rest'); expect(lines()).toHaveLength(1); expect(lines()[0]).toMatchObject({ from: T0, min: 25, title: '강의 슬라이드', line: 3 }); expect(ended).toHaveLength(1)
    expect(store.lastOne(T0 + min(26))).toMatchObject({ habits: ['읽기'] })
    store.pick('done', '둘째 장까지', T0 + min(26)); expect(lines()[1]).toMatchObject({ ref: T0, pick: 'done', memo: '둘째 장까지' }); expect(store.lastOne(T0 + min(26))).toBeNull()
    store.tick(T0 + min(30)); expect(store.get()).toBeNull(); expect(seen).toEqual(['start', 'end', 'pick', 'rest-end'])
    expect(store.start(one, T0 + min(60)).memo).toBe('둘째 장까지'); store.dispose()
  })
  it('🔴 껐다 켜도 이어 가고, 꺼진 사이 끝났으면 켤 때 한 번만 남는다', () => {
    const { store, deps, lines } = make(); store.start(one, T0); store.dispose()
    const a = new FocusStore(deps, T0 + min(5)); expect(a.get()!.phase).toBe('focus'); a.dispose()
    const b = new FocusStore(deps, T0 + min(90)); expect(b.get()).toBeNull(); expect(lines()).toHaveLength(1); expect(lines()[0].min).toBe(25); b.dispose()
    const c = new FocusStore(deps, T0 + min(91)); expect(lines()).toHaveLength(1); expect(c.lastOne(T0 + min(91))!.min).toBe(25); expect(c.lastOne(T0 + min(600))).toBeNull(); c.dispose()
  })
  it('FA · 문서에 적은 할 일 — 기록에 문서가 남고 5분 더와 다시 켜기도 같은 문서', () => {
    const { store, deps, lines } = make(), rel = '회의록.md'; store.start({ ...one, rel }, T0); store.stop(T0 + min(10)); expect(lines()[0]).toMatchObject({ line: 3, rel }); expect(store.more(5, T0 + min(11))).toMatchObject({ rel, extra: true }); store.dispose()
    const a = new FocusStore(deps, T0 + min(12)); expect(a.get()).toMatchObject({ phase: 'focus', rel }); a.stop(T0 + min(13)); expect(a.pick('done', '', T0 + min(14))!.last.rel).toBe(rel); a.dispose()
  })
  it('1판의 파일을 이어받는다 — 고르기를 기다리던 것은 그때 기록한다', () => {
    const { data, deps, lines } = make(); const old = { ...one, startedAt: T0, endsAt: T0 + min(25), spentMin: 0, again: false }
    writeFileSync(join(data, 'focus.json'), JSON.stringify({ ...old, phase: 'focus' })); const a = new FocusStore(deps, T0 + min(3)); expect(a.get()).toMatchObject({ phase: 'focus', len: 25 }); a.dispose(); expect(lines()).toEqual([])
    writeFileSync(join(data, 'focus.json'), JSON.stringify({ ...old, phase: 'pick', endsAt: 0, spentMin: 12 })); const b = new FocusStore(deps, T0 + min(20)); expect(lines()).toHaveLength(1); expect(b.pick('stop', '', T0 + min(21))!.last.min).toBe(12); b.dispose()
    writeFileSync(join(data, 'focus.json'), '{oops'); const c = new FocusStore(deps, T0); expect(c.get()).toBeNull(); c.dispose()
  })
  it('네 번마다 길게 쉬고, 세 시간 넘게 비면 처음부터 센다', () => {
    const { store } = make(); let t = T0
    for (let i = 0; i < 4; i++) { store.start(one, t); t += min(25); store.tick(t); expect(store.get()!.restMin).toBe(i === 3 ? 15 : 5); store.skipRest(t); expect(store.get()).toBeNull() }
    for (let i = 0; i < 3; i++) { store.start(one, t); t += min(25); store.tick(t); store.skipRest(t) }
    t += min(200); store.start(one, t); store.tick(t + min(25)); expect(store.get()!.restMin).toBe(5); store.dispose()
  })
  it('5분 더 · 하던 일 바꾸기 · 들른 이유', () => {
    const { store, lines } = make(); store.start(one, T0); store.stop(T0 + min(10)); expect(store.more(5, T0 + min(11))).toMatchObject({ len: 5, extra: true, title: '강의 슬라이드' })
    store.visit('다른 폴더', '급한 답', T0 + min(12)); store.visit('다른 폴더', '', T0 + min(12)); expect(store.switchOff('마감이 바뀌어서', T0 + min(13))!.min).toBe(2); expect(store.get()).toBeNull()
    expect(lines().slice(1)).toMatchObject([{ visit: '다른 폴더', why: '급한 답' }, { min: 2 }, { pick: 'switch', why: '마감이 바뀌어서' }]); expect(store.pick('done')).toBeNull(); store.dispose()
  })
  it('멈춤은 시각을 미루고, 폴더를 못 찾으면 기록 없이 넘어간다', () => {
    const { store, folder } = make(); store.start({ ...one, botId: 'ghost' }, T0); store.pause(T0 + min(3)); store.tick(T0 + min(60)); expect(store.get()!.phase).toBe('focus')
    store.resume(T0 + min(60)); store.stop(T0 + min(61)); expect(store.lastOne(T0 + min(61))!.min).toBe(4); expect(existsSync(join(folder, '.folderbot'))).toBe(false); store.dispose()
  })
})
