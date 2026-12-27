/**
 * FM · 포커스 모드의 셸 쪽 (2026-12-27) — 메뉴 막대의 «하는 일 24:59» 와, 마이크를 쓰는 중인지 보는 일.
 * 셈은 `src/core/focus.ts` 의 `leftMs`·`overMs` 와 같다(셸은 그 파일을 못 부른다 — `focusMenu.test.ts` 가 두 셈을 견준다).
 */
const MIN = 60_000
/** 글자 수 — 메뉴 막대는 좁고, 노치가 있는 맥에서는 길면 통째로 사라진다 */
const MAX = 14
const clip = (s) => { const l = [...String(s || '').replace(/\s+/g, ' ').trim()]; return l.length > MAX ? `${l.slice(0, MAX - 1).join('').trimEnd()}…` : l.join('') }
const clock = (ms) => { const s = Math.ceil(Math.max(0, ms) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** 메뉴 막대에 적을 글. 포커스 모드가 아니거나 설정에서 껐으면 빈 글 */
function menuText(f, cfg, now) {
  if (!f || !cfg || cfg.menu === false || f.phase === 'pick') return ''
  const t = f.pausedAt || now
  if (f.phase === 'rest') return `쉬는 중 ${clock(Math.min(f.restMin * MIN, f.endsAt - now))}`
  if (f.rang) return `${clip(f.title)} +${clock(t - f.startedAt - f.paused - f.len * MIN)}`
  return `${clip(f.title)} ${f.pausedAt ? '멈춤' : clock(Math.min(f.len * MIN, f.endsAt - t))}`
}
/** 1초마다 고쳐 적어야 하나 — 멈춰 있거나 없으면 쉰다 */
const ticking = (f, cfg) => !!menuText(f, cfg, 0) && !f.pausedAt
/** `pmset -g assertions` 글에서 지금 소리를 받는 앱이 있나. 소리를 내기만 하는 것(audio-out)은 아니다 */
const micOn = (text) => /\baudio-in\b|Microphone\w*\.context/i.test(String(text || ''))

module.exports = { menuText, ticking, micOn }
