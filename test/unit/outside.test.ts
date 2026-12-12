import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, symlinkSync, rmSync, readdirSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { absOfBotRel, isSecretPath, posixNorm, relFrom, rootOutAbs, tildePath } from '../../src/core/outside'
import { keepPrev, secretAt } from '../../src/host/outside'

const ROOT = '/Users/dave/Library/CloudStorage/Dropbox/PARA'
const BOT = `${ROOT}/2. Area/제품_FolderBot`

describe('루트 밖 경로 (RO)', () => {
  it('posixNorm 은 . · .. · 겹친 / 를 접고 맨 위 위로 못 올라간다', () => {
    expect(posixNorm('/a//b/./c/../d')).toBe('/a/b/d')
    expect(posixNorm('/../../x')).toBe('/x')
  })
  it('relFrom → absOfBotRel 은 되돌아온다', () => {
    const abs = '/Volumes/Dave HDD/dev/folderbot/docs/LAYOUT.md'
    const rel = relFrom(BOT, abs)
    expect(rel.startsWith('../')).toBe(true)
    expect(absOfBotRel(BOT, rel)).toBe(abs)
  })
  it('rootOutAbs — 볼트 밖만 절대 경로, 볼트 안·폴더 밖은 null', () => {
    expect(rootOutAbs(ROOT, BOT, relFrom(BOT, '/tmp/x.md'))).toBe('/tmp/x.md')
    expect(rootOutAbs(ROOT, BOT, '../../0. Inbox/a.md')).toBeNull()
    expect(rootOutAbs(ROOT, BOT, 'readme.md')).toBeNull()
    expect(rootOutAbs('', BOT, '../../../x')).toBeNull()
    // 이름이 볼트로 «시작» 만 하는 이웃 폴더는 밖이다
    expect(rootOutAbs(ROOT, BOT, relFrom(BOT, `${ROOT}-old/x.md`))).toBe(`${ROOT}-old/x.md`)
  })
  it('tildePath 는 홈 아래만 ~ 로', () => {
    expect(tildePath('/Users/dave/dev/a.md', '/Users/dave')).toBe('~/dev/a.md')
    expect(tildePath('/Volumes/x', '/Users/dave')).toBe('/Volumes/x')
  })
})

describe('비밀 자리 (RO)', () => {
  it.each([
    '/Users/dave/.ssh/id_ed25519', '/Users/dave/.ssh/config', '/Users/dave/.config/secrets/craft.env', '/Users/dave/.config/gh/hosts.yml',
    '/x/.env', '/x/.env.local', '/x/server.pem', '/x/tls.key', '/tmp/id_rsa', '/Users/dave/.netrc', '/Users/dave/.aws/credentials',
    '/Users/dave/Library/Keychains/login.keychain-db', '/Users/dave/Library/Application Support/folderbot/config.json',
    '/Users/dave/Library/Cookies/Cookies.binarycookies', '/Users/dave/.claude/.credentials.json',
  ])('막는다: %s', (p) => expect(isSecretPath(p)).toBe(true))
  it.each([
    '/Volumes/Dave HDD/dev/folderbot/docs/LAYOUT.md', '/Volumes/Dave HDD/dev/folderbot/src/host/env.ts', '/tmp/report.md',
    '/Users/dave/Downloads/설명서.pdf', '/Users/dave/.ssh.md', '/x/id_ed25519.pub', '/Users/dave/Library/CloudStorage/Dropbox/기타/a.md',
  ])('연다: %s', (p) => expect(isSecretPath(p)).toBe(false))
})

describe('호스트 — 심링크와 이전 판 (RO)', () => {
  let dir = ''
  const prevData = process.env.FOLDERBOT_DATA
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ro-')); process.env.FOLDERBOT_DATA = join(dir, 'data') })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); if (prevData === undefined) delete process.env.FOLDERBOT_DATA; else process.env.FOLDERBOT_DATA = prevData })

  it('비밀 자리로 가는 심링크도 막는다', () => {
    mkdirSync(join(dir, '.ssh')); writeFileSync(join(dir, '.ssh', 'id_ed25519'), 'KEY')
    symlinkSync(join(dir, '.ssh', 'id_ed25519'), join(dir, 'innocent.txt'))
    expect(secretAt(join(dir, 'innocent.txt'))).toBe(true)
    writeFileSync(join(dir, 'plain.md'), 'hi')
    expect(secretAt(join(dir, 'plain.md'))).toBe(false)
  })
  it('호스트 데이터 폴더는 이름과 상관없이 막는다', () => {
    expect(secretAt(join(dir, 'data', 'anything.json'))).toBe(true)
  })
  it('keepPrev 는 덮기 전 판을 데이터 폴더에 남기고 장부에 적는다', () => {
    const f = join(dir, 'doc.md'); writeFileSync(f, '옛 글')
    const copy = keepPrev(f, new Date('2026-12-12T12:34:56').getTime())!
    expect(readFileSync(copy, 'utf8')).toBe('옛 글')
    expect(copy).toContain(join('outside-prev', '2026-12-12'))
    expect(readFileSync(join(dir, 'data', 'outside-prev', 'log.jsonl'), 'utf8')).toContain('"abs"')
    expect(keepPrev(join(dir, 'none.md'))).toBeNull()
  })
  it('30일 지난 날짜 폴더는 치운다', () => {
    const f = join(dir, 'doc.md'); writeFileSync(f, 'a')
    keepPrev(f, new Date('2026-10-01T10:00:00').getTime())
    keepPrev(f, new Date('2026-12-12T10:00:00').getTime())
    expect(readdirSync(join(dir, 'data', 'outside-prev')).filter((n) => /^\d{4}/.test(n))).toEqual(['2026-12-12'])
  })
})
