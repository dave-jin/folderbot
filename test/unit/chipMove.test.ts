import { describe, it, expect } from 'vitest'
import { moveChip } from '../../src/core/chipMove'

// DX · 입력칸 칩 끌어 옮기기 — 글의 `@이름` 토큰을 빼서 놓은 자리에 넣는다
const N = ['a.png', 'b 회의록.txt']
describe('moveChip', () => {
  it('끝의 칩을 맨 앞으로 — 뺀 자리 공백을 거두고 넣는 자리에 공백을 채운다', () => {
    expect(moveChip('이거 봐 줘 @a.png ', N, 'a.png', 0, 0)).toEqual({ text: '@a.png 이거 봐 줘 ', caret: 7 })
  })
  it('앞의 칩을 글 가운데로 — 놓은 자리는 옮기기 전 글 기준', () => {
    const t = '@a.png 이거 봐 줘'
    const r = moveChip(t, N, 'a.png', 0, t.indexOf('봐'))
    expect(r?.text).toBe('이거 @a.png 봐 줘')
  })
  it('단어 한가운데에 놓으면 앞뒤를 띄운다', () => {
    const r = moveChip('가나다 @a.png', N, 'a.png', 0, 1)
    expect(r?.text).toBe('가 @a.png 나다')
    expect(moveChip(r!.text, N, 'a.png', 0, r!.text.length)?.text).toBe('가 나다 @a.png ')
  })
  it('공백이 든 이름 · 같은 이름이 둘이면 n 번째를 옮긴다', () => {
    const t = '@a.png 하나 @b 회의록.txt 둘 @a.png'
    expect(moveChip(t, N, 'b 회의록.txt', 0, 0)?.text).toBe('@b 회의록.txt @a.png 하나 둘 @a.png')
    expect(moveChip(t, N, 'a.png', 1, 0)?.text).toBe('@a.png @a.png 하나 @b 회의록.txt 둘')
  })
  it('제자리(칩 위)에 놓거나 없는 칩이면 null', () => {
    expect(moveChip('x @a.png y', N, 'a.png', 0, 4)).toBeNull()
    expect(moveChip('x y', N, 'a.png', 0, 0)).toBeNull()
  })
})
