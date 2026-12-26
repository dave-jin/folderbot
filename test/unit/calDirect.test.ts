/** GC · 캘린더 맞추기의 검사를 구글에 직접 부르는 길로도 그대로 돌린다 — 길이 바뀌어도 규칙은 하나다 */
;(globalThis as { FB_VIA?: string }).FB_VIA = 'direct'
await import('./calRunner.test')
await import('./calChaos.test')
export {}
