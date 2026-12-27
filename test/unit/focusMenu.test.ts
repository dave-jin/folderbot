import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { clock, leftMs, overMs, pauseFocus, startFocus, type FocusTimer } from '../../src/core/focus'
import { CFG_DEFAULT } from '../../src/core/focusCfg'

/** FM · 메뉴 막대 글과 마이크 판정(셸). 셈이 화면(`core/focus.ts`)과 갈리면 두 시계가 서로 다르게 간다 */
const M = createRequire(import.meta.url)('../../desktop/focusMenu.js') as { menuText(f: FocusTimer | null, cfg: unknown, now: number): string; ticking(f: FocusTimer | null, cfg: unknown): boolean; micOn(t: string): boolean }
const T = 1_800_000_000_000, f = startFocus(T, { botId: 'b', line: 1, title: '강의안 고치기', len: 25 })
describe('메뉴 막대', () => {
  it('하는 일과 남은 시간 — 화면 시계와 같다', () => {
    for (const s of [0, 1, 61, 1499]) expect(M.menuText(f, CFG_DEFAULT, T + s * 1000)).toBe(`강의안 고치기 ${clock(leftMs(f, T + s * 1000))}`)
    const r = { ...f, rang: true }; expect(M.menuText(r, CFG_DEFAULT, T + 1_561_000)).toBe(`강의안 고치기 +${clock(overMs(r, T + 1_561_000))}`)
  })
  it('긴 이름은 자르고, 멈추면 세지 않는다', () => {
    expect(M.menuText({ ...f, title: '이름이 아주아주 길어서 막대를 다 차지하는 일' }, CFG_DEFAULT, T)).toBe('이름이 아주아주 길어서… 25:00')
    const p = pauseFocus(f, T + 60_000); expect(M.menuText(p, CFG_DEFAULT, T + 999_000)).toBe('강의안 고치기 멈춤'); expect(M.ticking(p, CFG_DEFAULT)).toBe(false); expect(M.ticking(f, CFG_DEFAULT)).toBe(true)
  })
  it('쉬는 중 · 고르는 중 · 껐을 때 · 옛 호스트', () => {
    expect(M.menuText({ ...f, phase: 'rest', restMin: 5, endsAt: T + 300_000 }, CFG_DEFAULT, T + 60_000)).toBe('쉬는 중 4:00')
    expect(M.menuText({ ...f, phase: 'pick' }, CFG_DEFAULT, T)).toBe(''); expect(M.menuText(f, { ...CFG_DEFAULT, menu: false }, T)).toBe(''); expect(M.menuText(null, CFG_DEFAULT, T)).toBe(''); expect(M.menuText(f, null, T)).toBe('')
  })
})
it('마이크 — 소리를 받는 앱만 본다', () => {
  expect(M.micOn('pid 300(coreaudiod): PreventUserIdleSystemSleep named: "com.apple.audio.BuiltInMicrophoneDevice.context.preventuseridlesleep"\n\tResources: audio-in BuiltInMicrophoneDevice')).toBe(true)
  expect(M.micOn('pid 300(coreaudiod): named: "com.apple.audio.BuiltInSpeakerDevice.context.preventuseridlesleep"\n\tResources: audio-out BuiltInSpeakerDevice')).toBe(false); expect(M.micOn('')).toBe(false)
})
it('패키지에 담긴다 — 빠지면 앱이 켜지지 않는다', () => { expect(readFileSync('desktop/electron-builder.yml', 'utf8')).toMatch(/- focusMenu\.js/) })
