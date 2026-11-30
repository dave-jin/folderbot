import { describe, expect, it } from 'vitest'
import { decodeClip, encodeClip, planPaste, plainOf } from '../../src/core/chipClip'

const known = {
  '스크린샷_2241.png': { abs: '/v/봇/첨부/스크린샷_2241.png' },
  '자료 (최종).pdf': { abs: '/v/봇/자료 (최종).pdf' },
  '01_기획': { abs: '/v/봇/01_기획', dir: true },
  '올리는중.png': { abs: '', busy: true },
}

describe('DY · 칩 복사 — 바깥에는 경로, 안에는 칩', () => {
  it('바깥 글은 칩 자리에 절대 경로(폴더는 끝 /)', () => {
    expect(plainOf('이거 @스크린샷_2241.png 봐 줘 @01_기획', known)).toBe('이거 /v/봇/첨부/스크린샷_2241.png 봐 줘 /v/봇/01_기획/')
  })
  it('공백 든 이름도 칩으로 싣는다', () => {
    const r = encodeClip('@자료 (최종).pdf 요약', known)
    expect(r.plain).toBe('/v/봇/자료 (최종).pdf 요약')
    expect(r.data.chips).toEqual([{ name: '자료 (최종).pdf', abs: '/v/봇/자료 (최종).pdf' }])
  })
  it('칩 하나만 골라 복사해도 실린다 · 같은 칩 둘은 한 번', () => {
    const r = encodeClip('@스크린샷_2241.png @스크린샷_2241.png', known)
    expect(r.data).toEqual({ v: 1, text: '@스크린샷_2241.png @스크린샷_2241.png', chips: [{ name: '스크린샷_2241.png', abs: '/v/봇/첨부/스크린샷_2241.png' }] })
  })
  it('올리는 중인 칩은 칩으로 싣지 않는다', () => {
    const r = encodeClip('@올리는중.png', known)
    expect(r.data.chips).toEqual([])
    expect(r.plain).toBe('@올리는중.png')
  })
})

describe('DY · 붙여넣기', () => {
  const clip = encodeClip('봐 줘 @스크린샷_2241.png', known).data
  it('왕복 — 인코딩한 것을 그대로 읽는다', () => {
    expect(decodeClip(JSON.stringify(clip))).toEqual(clip)
  })
  it('모양이 틀리면 null — 상대 경로·빈 이름·깨진 JSON', () => {
    expect(decodeClip('{')).toBeNull()
    expect(decodeClip(JSON.stringify({ v: 1, text: 'x', chips: [{ name: 'a', abs: 'rel/a' }] }))).toBeNull()
    expect(decodeClip(JSON.stringify({ v: 1, text: 'x', chips: [{ name: '', abs: '/a' }] }))).toBeNull()
    expect(decodeClip(JSON.stringify({ v: 2, text: 'x', chips: [] }))).toBeNull()
  })
  it('잘라낸 뒤(칸이 칩을 잊음) 붙이면 첨부로 다시 들인다', () => {
    expect(planPaste(clip, {})).toEqual({ text: '봐 줘 @스크린샷_2241.png', adopt: [{ name: '스크린샷_2241.png', abs: '/v/봇/첨부/스크린샷_2241.png' }] })
  })
  it('이미 아는 같은 파일이면 토큰만', () => {
    expect(planPaste(clip, known)).toEqual({ text: '봐 줘 @스크린샷_2241.png', adopt: [] })
  })
  it('이름이 같은 다른 파일이면 칩 대신 경로', () => {
    expect(planPaste(clip, { '스크린샷_2241.png': { abs: '/v/딴봇/첨부/스크린샷_2241.png' } })).toEqual({ text: '봐 줘 /v/봇/첨부/스크린샷_2241.png', adopt: [] })
  })
})
