// UN · 새 문서와 `@` 인용 (2026-12-26 Dave · docs/PRD.md §4.9) — 만들기 · 제목 = 파일 이름 · 볼트 전체 인용 · 없는 문서 · 한글 조합 · 폰. 실패면 exit 1.
import { phoneTab } from './fixtures/phone.mjs'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const t = (n) => mkdtempSync(join(tmpdir(), n))
const root = t('fb-nv-'), R = '2. Area/제품_시험', M = '2. Area/메일'
for (const d of ['0. Inbox', '1. Projects', `${R}/02_작업`, M, '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, R, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, R, 'readme.md'), '# 시험\n\n본문\n'); writeFileSync(join(root, R, 'todo.md'), '# todo\n\n- [ ] 하나\n')
writeFileSync(join(root, R, '02_작업/사전설문-정리.md'), '# 사전설문\n'); writeFileSync(join(root, R, '02_작업/강의안.md'), '# 강의안\n\n첫 줄\n\n[[없는-문서]] 와 [[2. Area/메일/readme|메일 안내]]\n')
writeFileSync(join(root, M, 'readme.md'), '# 메일\n'); writeFileSync(join(root, M, '뉴스레터-297호.md'), '# 297\n'); mkdirSync(join(root, '4. Archive/옛강의')); writeFileSync(join(root, '4. Archive/옛강의/강의 후기.md'), '# x\n')
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: t('fb-ch-'), FOLDERBOT_DATA: t('fb-cd-'), FOLDERBOT_NO_AUTH: '1', FOLDERBOT_NO_MAC_NOTIFY: '1', CLAUDE_CONFIG_DIR: t('fb-cc-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs') }
const PORT = 7482, base = `http://127.0.0.1:${PORT}`
execFileSync('node', ['bin/folderbot.mjs', 'init', root], { env, stdio: 'ignore' })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' })
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }
for (let i = 0; i < 60; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(150) } }
const bot = (await api('/bots/start', { rel: R })).j
const PW = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const br = await chromium.launch({ executablePath: PW, args: ['--no-sandbox'] })
let bad = 0; const ok = (n, v, d = '') => { if (!v) bad++; console.log(`${v ? '✅' : '🔴'} ${n}${v ? '' : ` — ${typeof d === 'string' ? d : JSON.stringify(d)}`}`) }
const errs = []
const open = async (o, seed = {}) => {
  const pg = await br.newPage(o); pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript((sd) => { localStorage.setItem('folderbot:token', 'x'); if (!localStorage.getItem('fb:pjtab')) localStorage.setItem('fb:pjtab', 'files'); localStorage.setItem('fb:theme', 'dark'); for (const [k, v] of Object.entries(sd)) if (!localStorage.getItem(k)) localStorage.setItem(k, v) }, seed)
  await pg.goto(`${base}/#bot=${bot.id}`); await pg.waitForSelector(o.isMobile ? '.app.phone' : '.composer .cin'); await wait(500); return pg
}
const file = (p) => readFileSync(join(root, R, p), 'utf8'), has = (p) => existsSync(join(root, R, p))
const pop = (pg) => pg.evaluate(() => [...document.querySelectorAll('.cm-tooltip-autocomplete ul li')].map((e) => e.querySelector('.cm-completionLabel').textContent))
const openFile = async (pg, dir, name) => { await pg.evaluate((d) => { const r = [...document.querySelectorAll('.trow.dir')].find((e) => e.dataset.rel === d); if (r && !document.querySelector(`.trow[data-rel^="${d}/"]`)) r.click() }, dir); await wait(400); await pg.click(`.trow[data-rel="${dir}/${name}"]`); await pg.waitForSelector('.docwrap .cm-content'); await wait(400) }
const endOf = async (pg, n) => { await pg.evaluate((n) => { const v = window.__fbEditor; const l = v.state.doc.line(n); v.dispatch({ selection: { anchor: l.to } }); v.focus() }, n) }
try {
  const pg = await open({ viewport: { width: 1500, height: 900 } }); const sh = async (n) => { if (process.env.SHOT) await pg.screenshot({ path: `${process.env.SHOT}/${n}.png` }) }
  // ── 새 문서 ──
  await pg.keyboard.press('Meta+e'); await pg.waitForSelector('[data-doctitle]'); await wait(300)
  ok('⌘E — 문서가 없으면 폴더 맨 위에 생기고 제목에 커서', has('제목 없음.md') && await pg.evaluate(() => document.activeElement?.hasAttribute('data-doctitle')))
  await sh('새-문서'); await pg.keyboard.type('준비물 / 확인'); await pg.keyboard.press('Enter'); await wait(700)
  ok('제목이 파일 이름 · 빗금은 줄로', has('준비물 - 확인.md') && !has('제목 없음.md'))
  ok('⏎ 뒤에는 본문에 커서', await pg.evaluate(() => !!document.activeElement?.closest('.cm-content'))); await pg.keyboard.type('노트북'); await wait(1100); ok('치는 대로 저장', file('준비물 - 확인.md') === '노트북', file('준비물 - 확인.md'))
  // 글을 치자마자 제목을 고쳐도 옛 이름이 되살아나지 않는다
  await pg.keyboard.type(' 두 대'); await pg.fill('[data-doctitle]', '준비물'); await pg.keyboard.press('Enter'); await wait(1500)
  ok('치던 글을 안고 이름이 바뀐다', has('준비물.md') && !has('준비물 - 확인.md') && file('준비물.md') === '노트북 두 대', { a: has('준비물 - 확인.md'), t: has('준비물.md') && file('준비물.md') })
  await openFile(pg, '02_작업', '강의안.md'); await pg.click('.tabs [data-newdoc]'); await wait(700); ok('보던 문서와 같은 폴더에', has('02_작업/제목 없음.md')); ok('다른 문서로 가면 제목 칸은 그 문서에만', await pg.locator('[data-doctitle]').count() === 1)
  await pg.click('.tabs [data-newdoc]'); await wait(700); ok('겹치면 숫자', has('02_작업/제목 없음 2.md'))
  await pg.hover('.trow.dir[data-rel="02_작업"]'); await pg.click('.trow.dir[data-rel="02_작업"] .tadd'); await wait(700); ok('폴더 줄의 더하기는 그 폴더에', has('02_작업/제목 없음 3.md'))
  // ── 인용 ──
  await openFile(pg, '02_작업', '강의안.md'); await wait(500)
  ok('지금 보는 탭이 통째로 보인다', await pg.evaluate(() => { const b = document.querySelector('.tabs .tab.on').getBoundingClientRect(), R = document.querySelector('.tabs .tab.on').parentElement.getBoundingClientRect(); return b.left >= R.left - 1 && b.right <= R.right + 1 }))
  const st = await pg.evaluate(() => [...document.querySelectorAll('.lp-wiki')].map((e) => [e.textContent, e.classList.contains('miss'), e.classList.contains('far')])); ok('없는 문서는 흐리게 · 다른 폴더는 폴더 그림 · 보이는 이름', JSON.stringify(st) === JSON.stringify([['없는-문서', true, false], ['메일 안내', false, true]]), st)
  await endOf(pg, 3); await pg.keyboard.type(' @'); await pg.waitForSelector('.cm-tooltip-autocomplete'); let l = await pop(pg); ok('@ — 이 폴더 문서부터', l.includes('사전설문-정리') && !l.includes('뉴스레터-297호'), l)
  await pg.keyboard.type('297'); await wait(500); l = await pop(pg); ok('볼트의 다른 폴더 문서도 찾는다', l[0] === '뉴스레터-297호', l); await sh('인용'); await pg.keyboard.press('Enter'); await wait(150); await pg.keyboard.type(' 참고'); await wait(1100)
  ok('이름 하나면 [[이름]]', file('02_작업/강의안.md').includes('첫 줄 [[뉴스레터-297호]] 참고'), file('02_작업/강의안.md'))
  await pg.keyboard.type(' @메일 read'); await wait(600); l = await pop(pg); await pg.keyboard.press('Enter'); await wait(1100); ok('같은 이름이 여럿이면 자리까지 · 보이는 이름은 짧게', file('02_작업/강의안.md').includes('[[2. Area/메일/readme|readme]]') && l[0] === 'readme', { l, f: file('02_작업/강의안.md') })
  await pg.keyboard.type(' @강의'); await wait(600); l = await pop(pg); ok('보관 문서는 맨 뒤에', l[0] === '강의안' && l.includes('강의 후기'), l); await pg.keyboard.press('Escape'); await wait(150); ok('⎋ 면 닫히고 글자는 남는다', !(await pg.$('.cm-tooltip-autocomplete')) && await pg.evaluate(() => /@강의/.test(window.__fbEditor.state.doc.toString())))
  await pg.keyboard.type(' a@b'); await wait(500); ok('이메일의 @ 에서는 안 뜬다', !(await pg.$('.cm-tooltip-autocomplete')))
  // 한글 조합 중 — 덜 만든 글자로도 찾고, 고르면 조합이 깨지지 않는다
  await pg.keyboard.type(' @'); await wait(300); const cdp = await pg.context().newCDPSession(pg); for (const c of ['ㅅ', '사', '삿', '사저', '사전']) { await cdp.send('Input.imeSetComposition', { text: c, selectionStart: c.length, selectionEnd: c.length }); await wait(180) }
  l = await pop(pg); ok('한글을 조합하는 동안에도 찾는다', l[0] === '사전설문-정리', l); await cdp.send('Input.insertText', { text: '사전' }); await wait(500); await pg.keyboard.press('Enter'); await wait(1100); ok('조합한 뒤 고르기', /a@b \[\[사전설문-정리\]\]/.test(file('02_작업/강의안.md')), file('02_작업/강의안.md'))
  await pg.keyboard.type(' @회의록'); await wait(600); l = await pop(pg); ok('없는 이름이면 새 문서', l.at(-1) === '「회의록」 새 문서', l); await pg.keyboard.press('Enter'); await wait(1300); ok('같은 폴더에 만들고 인용한다', has('02_작업/회의록.md') && file('02_작업/강의안.md').includes('[[회의록]]'), file('02_작업/강의안.md'))
  ok('방금 만든 문서는 흐리지 않다', await pg.evaluate(() => ![...document.querySelectorAll('.lp-wiki')].find((e) => e.textContent === '회의록')?.classList.contains('miss')))
  await sh('인용-뒤')
  await pg.locator('.lp-wiki', { hasText: '메일 안내' }).click(); await wait(800); ok('다른 폴더 문서는 읽기로 열린다', await pg.evaluate(() => /폴더 외 문서/.test(document.querySelector('.outband')?.textContent ?? '')))
  await openFile(pg, '02_작업', '강의안.md'); await wait(400); await pg.locator('.lp-wiki', { hasText: '없는-문서' }).click(); await wait(900); ok('없는 문서를 누르면 만든다', has('02_작업/없는-문서.md'))
  await pg.close()
  // ── 폰 ──
  const ph = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await phoneTab(ph, bot.id, 'files')
  await ph.locator('.panel [data-newdoc]').first().tap(); await ph.waitForSelector('[data-doctitle]'); await wait(400); await ph.keyboard.type('폰에서'); await ph.keyboard.press('Enter'); await wait(800); ok('폰에서 새 문서', has('폰에서.md'))
  await ph.keyboard.type('@'); await ph.waitForSelector('.cm-tooltip-autocomplete'); await wait(200); const li = await ph.evaluate(() => { const b = document.querySelector('.cm-tooltip-autocomplete').getBoundingClientRect(); return { h: document.querySelector('.cm-tooltip-autocomplete li').getBoundingClientRect().height, l: b.left, r: b.right } }); ok('폰 — 고르는 줄 44 · 화면 안', li.h >= 44 && li.l >= 0 && li.r <= 390, li)
  if (process.env.SHOT) await ph.screenshot({ path: `${process.env.SHOT}/폰-인용.png` })
  const nb = await ph.locator('.docwrap .hdr [data-newdoc]').boundingBox(); ok('폰 새 문서 단추 44', nb && nb.width >= 44 && nb.height >= 44 && nb.x + nb.width <= 390, nb)
  ok('화면 오류 0', !errs.length, errs)
} catch (e) { bad++; console.error('ERR', e) } finally { await br.close(); host.kill() }
console.log(bad ? `\n🔴 ${bad}개` : '\n✅ 새 문서 · 인용 모두 통과'); process.exit(bad ? 1 : 0)
