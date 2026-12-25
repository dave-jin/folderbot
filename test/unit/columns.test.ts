import { describe, it, expect } from 'vitest'
import { COL_DEFAULT, colDivs, dropCol, fitCols, readCols, stepCol, tabOrder } from '../../src/core/columns'

/** UN · 칸 순서 (2026-12-26 Dave «폴더 > 할일 > 문서 > 대화» · docs/PRD.md §4.9) */
describe('칸 순서 읽기', () => {
  it('처음 값은 폴더 · 할 일 · 문서 · 대화', () => { expect(COL_DEFAULT).toBe('ftdc'); expect(readCols(undefined)).toBe('ftdc') })
  it('넷이 한 번씩 든 글만 받는다', () => {
    expect(readCols('fdct')).toBe('fdct')
    for (const bad of ['', 'ftd', 'ftdd', 'ftdcx', 'abcd', 7, null, ['f', 't', 'd', 'c']]) expect(readCols(bad)).toBe('ftdc')
  })
  it('한 칸씩 옮기고, 끝에서는 그대로다', () => {
    expect(stepCol('ftdc', 't', 1)).toBe('fdtc'); expect(stepCol('ftdc', 't', -1)).toBe('tfdc')
    expect(stepCol('ftdc', 'f', -1)).toBe('ftdc'); expect(stepCol('ftdc', 'c', 1)).toBe('ftdc')
  })
  it('폰 아래 탭도 같은 차례다', () => { expect(tabOrder('ftdc')).toEqual(['files', 'todo', 'doc', 'chat']); expect(tabOrder('cdtf')).toEqual(['chat', 'doc', 'todo', 'files']) })
})

describe('칸 사이 선', () => {
  it('늘어나는 칸에서 먼 쪽 칸의 폭을 바꾼다', () => {
    expect(colDivs('ftdc', 'ftdc', 'd')).toEqual([{ id: 'ft', order: 1, k: 'f', dir: 1 }, { id: 'td', order: 3, k: 't', dir: 1 }, { id: 'dc', order: 5, k: 'c', dir: -1 }])
  })
  it('안 보이는 칸은 건너뛴다', () => {
    expect(colDivs('ftdc', 'ftc', 'c').map((d) => [d.id, d.k, d.dir])).toEqual([['ft', 'f', 1], ['tc', 't', 1]])
    expect(colDivs('cdtf', 'fc', 'c').map((d) => [d.id, d.k, d.dir])).toEqual([['cf', 'f', -1]])
  })
})

describe('창에 맞춘 폭', () => {
  const w = { f: 250, t: 328, c: 396 }
  it('넉넉하면 저장된 폭 그대로이고 문서가 나머지를 채운다', () => {
    const r = fitCols(1600, w, { f: true, t: true, d: true }); expect([r.f, r.t, r.c]).toEqual([250, 328, 396]); expect(r.f + r.t + r.c + r.d + 3).toBe(1600)
  })
  it('모자라면 대화 → 할 일 → 폴더 차례로 줄고 문서 최소 폭이 산다', () => {
    const r = fitCols(1300, w, { f: true, t: true, d: true }); expect(r.c).toBe(360); expect(r.d).toBeGreaterThanOrEqual(380); expect(r.t).toBeLessThan(328)
  })
  it('1200 에서 넷이 모두 최소 폭 안에 든다', () => {
    const r = fitCols(1200, { f: 480, t: 480, c: 640 }, { f: true, t: true, d: true }); expect(r.f + r.t + r.c + r.d + 3).toBe(1200); expect(r.d).toBeGreaterThanOrEqual(380); expect(r.c).toBeGreaterThanOrEqual(360); expect(r.f).toBeGreaterThanOrEqual(200); expect(r.t).toBeGreaterThanOrEqual(240)
  })
  it('문서가 없으면 대화가 나머지를 채우고, 접은 칸은 띠만 남는다', () => {
    const r = fitCols(1440, w, { f: true, t: false, d: false }); expect(r.t).toBe(44); expect(r.d).toBe(0); expect(r.f + r.t + r.c + 2).toBe(1440)
  })
  it('칸이 아예 없으면(할 일 화면) 자리도 선도 안 먹는다', () => {
    const r = fitCols(1440, w, { f: true, t: null, d: false }); expect(r.t).toBe(0); expect(r.f + r.c + 1).toBe(1440)
  })
})

describe('끌어 놓을 자리', () => {
  const w = { f: 250, t: 328, d: 460, c: 396 }
  it('끌고 있는 칸의 왼쪽 끝이 가장 가까운 자리로 간다', () => {
    expect(dropCol('ftdc', 't', 250, w)).toBe('ftdc')
    expect(dropCol('ftdc', 't', 10, w)).toBe('tfdc')
    expect(dropCol('ftdc', 't', 700, w)).toBe('fdtc')
    expect(dropCol('ftdc', 't', 1100, w)).toBe('fdct')
  })
  it('안 보이는 칸(폭 0)과는 자리를 바꾸지 않는다', () => { expect(dropCol('ftdc', 't', 250, { ...w, d: 0 })).toBe('ftdc') })
})
