import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FocusStore } from '../../src/host/focusStore'
import { FOCUS_MS, REST_MS } from '../../src/core/focus'

const T0 = 1_700_000_000_000
function make() {
  const data = mkdtempSync(join(tmpdir(), 'fb-focus-data-')), folder = mkdtempSync(join(tmpdir(), 'fb-focus-bot-'))
  const seen: string[] = []
  const deps = { dataDir: data, host: () => 'mac-mini.local', botAbs: (id: string) => (id === 'b1' ? folder : null), onChange: (_t: unknown, why: string) => { seen.push(why) } }
  return { data, folder, seen, deps, store: new FocusStore(deps, T0) }
}

describe('집중 타이머 장부 (FT · host/focusStore)', () => {
  it('25분이 지나면 «끝» 을 알리고, 고르면 그 폴더에 맥 이름 파일로 한 줄 남긴다', () => {
    const { store, seen, folder } = make()
    store.start('b1', 3, '강의 슬라이드', T0)
    store.tick(T0 + FOCUS_MS - 1)
    expect(store.get()!.phase).toBe('focus')
    store.tick(T0 + FOCUS_MS)
    expect(store.get()!.phase).toBe('pick')
    const r = store.pick('done', T0 + FOCUS_MS + 30_000)!
    expect(r.completeTodo).toBe(true)
    expect(store.get()!.phase).toBe('rest')
    expect(seen).toEqual(['start', 'end', 'pick'])
    const f = join(folder, '.folderbot', 'focus', 'mac-mini.jsonl')
    const line = JSON.parse(readFileSync(f, 'utf8').trim())
    expect(line).toMatchObject({ min: 25, title: '강의 슬라이드', line: 3, pick: 'done' })
    store.tick(T0 + FOCUS_MS + 30_000 + REST_MS)
    expect(store.get()).toBeNull()
    expect(seen.at(-1)).toBe('rest-end')
    store.dispose()
  })

  it('호스트가 다시 켜져도 이어 간다 — 꺼진 사이 끝났으면 켜질 때 고르기로', () => {
    const { store, deps } = make()
    store.start('b1', 3, 'x', T0)
    store.dispose()
    const again = new FocusStore(deps, T0 + min(5))
    expect(again.get()!.phase).toBe('focus')
    again.dispose()
    const late = new FocusStore(deps, T0 + FOCUS_MS + min(60))
    expect(late.get()!.phase).toBe('pick')
    expect(late.get()!.spentMin).toBe(25)
    late.dispose()
  })

  it('깨진 저장 파일이면 빈 장부로 시작한다', () => {
    const { data, deps } = make()
    writeFileSync(join(data, 'focus.json'), '{oops')
    const s = new FocusStore(deps, T0)
    expect(s.get()).toBeNull()
    s.dispose()
  })

  it('폴더를 못 찾으면 기록 없이 넘어간다(타이머는 계속)', () => {
    const { store, folder } = make()
    store.start('ghost', 1, 'x', T0)
    store.stop(T0 + min(3))
    const r = store.pick('stop', T0 + min(3))!
    expect(r.t).toBeNull()
    expect(existsSync(join(folder, '.folderbot'))).toBe(false)
    store.dispose()
  })
})

function min(n: number) { return n * 60_000 }
