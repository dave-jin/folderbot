import { useEffect, type RefObject } from 'react'

/**
 * «그 글의 그 줄로» (NT · 2026-12-21) — 찾은 글을 누르면 문서가 열린 뒤에 그 줄로 옮긴다.
 * 문서는 늦게 뜬다(봇을 바꾸고 · 파일을 받고 · 편집기를 내려받는다). 그래서 갈 곳을 여기 한 번 적어 두고,
 * 그 문서의 편집기가 준비됐을 때 집어 간다. 이미 열려 있으면 바로 옮긴다. 15초 안에 아무도 안 집으면 버린다.
 */
export type GoToLine = (n: number, o?: { words?: string[] }) => boolean
export interface EditorApi { goToLine: GoToLine; /** 아직 안 낸 글을 지금 낸다 — 파일 이름을 바꾸기 직전에 */ flush: () => void; /** UN · 그 줄의 글을 바꾼다(할 일 칩의 메뉴) */ setLine: (n: number, f: (text: string) => string) => void }
let want: { key: string; line: number; words: string[]; t: number } | null = null
const EV = 'fb:jump'
export function askJump(key: string, line: number, words: string[]): void { want = { key, line, words, t: Date.now() }; window.dispatchEvent(new Event(EV)) }
/** 이 문서로 온 부탁이면 옮긴다 — 편집기가 못 받았으면(사라지는 중) 그대로 남겨 다음 편집기가 집는다 */
export function takeJump(key: string, api: EditorApi | null): void {
  if (!want || want.key !== key || !api) return
  if (Date.now() - want.t > 15_000) { want = null; return }
  if (api.goToLine(want.line, { words: want.words })) want = null
}
export function useJump(key: string, api: RefObject<EditorApi | null>): void {
  useEffect(() => { const f = () => takeJump(key, api.current); f(); window.addEventListener(EV, f); return () => window.removeEventListener(EV, f) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
}
