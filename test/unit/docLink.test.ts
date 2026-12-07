import { describe, expect, it } from 'vitest'
import { DOC_LINK_SCRIPT, docLinkRel, withDocLinkScript } from '../../src/core/docLink'

// DL · 12/8 Dave «바로 열리게 해줘» — 문서 칸 html(볼트 folder-board 대시보드) 안의 상대 링크를 문서 칸에서 연다
const BOT = '2. Area/제품_FolderBot'

describe('문서 칸 링크 — 봇 기준 경로로 풀기', () => {
  it('대시보드의 파일 링크(인코딩된 한글·공백)는 봇 폴더 안 경로', () => {
    expect(docLinkRel(BOT, 'index.html', 'state.md')).toBe('state.md')
    expect(docLinkRel(BOT, 'index.html', encodeURIComponent('01_기획') + '/' + encodeURIComponent('설계 메모.md'))).toBe('01_기획/설계 메모.md')
    expect(docLinkRel(BOT, '02_작업/r.html', '../todo.md')).toBe('todo.md')
  })
  it('«← 볼트 홈»(../../index.html) 은 폴더 밖 경로로 그대로', () => {
    expect(docLinkRel(BOT, 'index.html', '../../index.html')).toBe('../../index.html')
  })
  it('볼트 홈에서 다른 폴더·자기 폴더 대시보드로', () => {
    expect(docLinkRel(BOT, '../../index.html', encodeURI('2. Area/사업_당근메일/index.html'))).toBe('../사업_당근메일/index.html')
    expect(docLinkRel(BOT, '../../index.html', encodeURI('2. Area/제품_FolderBot/index.html'))).toBe('index.html')
    expect(docLinkRel(BOT, '../../index.html', encodeURI('1. Projects/2026-12-11_강의-X/index.html'))).toBe('../../1. Projects/2026-12-11_강의-X/index.html')
  })
  it('끝이 / 면 그 폴더의 index.html · 쿼리와 #는 뗀다', () => {
    expect(docLinkRel(BOT, 'index.html', '02_작업/')).toBe('02_작업/index.html')
    expect(docLinkRel(BOT, 'index.html', 'readme.md#지도')).toBe('readme.md')
    expect(docLinkRel(BOT, 'index.html', 'a.html?x=1')).toBe('a.html')
  })
  it('자모가 분리된(NFD) 링크도 같은 폴더로 본다', () => {
    expect(docLinkRel(BOT, '../../index.html', encodeURI('2. Area/제품_FolderBot/state.md'.normalize('NFD')))).toBe('state.md')
  })
  it('볼트 밖·절대 주소·스킴·깨진 글자·숨은 / 는 안 연다', () => {
    expect(docLinkRel(BOT, 'index.html', '../../../etc/passwd')).toBeNull()
    expect(docLinkRel(BOT, 'index.html', '/etc/passwd')).toBeNull()
    expect(docLinkRel(BOT, 'index.html', 'https://example.com/a.md')).toBeNull()
    expect(docLinkRel(BOT, 'index.html', 'javascript:alert(1)')).toBeNull()
    expect(docLinkRel(BOT, 'index.html', '#top')).toBeNull()
    expect(docLinkRel(BOT, 'index.html', '%E0%A4%A')).toBeNull()
    expect(docLinkRel(BOT, 'index.html', '..%2F..%2F..%2Fx')).toBeNull()
    expect(docLinkRel(BOT, 'index.html', '')).toBeNull()
    expect(docLinkRel(BOT, 'index.html', '../..')).toBeNull()
  })
})

describe('문서 칸 링크 — 스크립트 끼우기', () => {
  it('<head> 바로 뒤에 한 번', () => {
    const out = withDocLinkScript('<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body>x</body></html>')
    expect(out).toBe(`<!doctype html><html lang="ko"><head>${DOC_LINK_SCRIPT}<meta charset="utf-8"></head><body>x</body></html>`)
  })
  it('<head> 가 없으면 <html> 뒤, 그것도 없으면 맨 앞', () => {
    expect(withDocLinkScript('<html><body>x</body></html>')).toBe(`<html>${DOC_LINK_SCRIPT}<body>x</body></html>`)
    expect(withDocLinkScript('<p>x</p>')).toBe(`${DOC_LINK_SCRIPT}<p>x</p>`)
  })
  it('<header> 를 <head> 로 잘못 집지 않는다', () => {
    expect(withDocLinkScript('<html><body><header>h</header></body></html>')).toBe(`<html>${DOC_LINK_SCRIPT}<body><header>h</header></body></html>`)
  })
})
