// OT · 2027-01-02 — 폰에서 «그 프로젝트의 그 탭» 까지 손가락으로 가는 길. 아래 탭이 셋(오늘 · 모든 일 · 프로젝트)이 되면서 파일과 할 일은 프로젝트 안으로 들어갔다.
// 어느 화면에서 불러도 된다 — 문서나 대화가 덮고 있으면 머리의 ‹ 로 물러나고, 목록이면 그 프로젝트를 누른다. 길이 또 바뀌면 여기만 고친다.
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const NAME = { todo: '할 일', files: '파일', info: '정보' }
export const phoneTab = async (ph, botId, tab) => {
  const at = () => ph.evaluate((id) => {
    const on = (s) => { const e = [...document.querySelectorAll(s)].find((x) => { const r = x.getBoundingClientRect(); return r.width && r.left >= 0 && r.right <= innerWidth + 1 && x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }); return !!e }
    return on('.pj-v button') ? 'in' : on(`.drawer.left .mrow[data-bot="${id}"]`) ? 'list' : on('.tabbar [data-tab="proj"]') ? 'tabs' : on('[data-th-back], .hb-menu') ? 'back' : on('.docwrap .hdr .rb') ? 'doc' : ''
  }, botId)
  for (let i = 0; i < 12; i++) {
    const w = await at()
    if (w === 'in') { await ph.locator('.pj-v button', { hasText: NAME[tab] }).tap(); await wait(350); return }
    if (w === 'list') await ph.locator(`.drawer.left .mrow[data-bot="${botId}"]`).tap()
    else if (w === 'tabs') await ph.locator('.tabbar [data-tab="proj"]').tap()
    else if (w === 'back') await ph.locator('[data-th-back]:visible, .hb-menu:visible').first().tap()
    else if (w === 'doc') await ph.locator('.docwrap .hdr .rb').first().tap()
    await wait(500)
  }
  throw new Error(`폰에서 프로젝트 «${NAME[tab]}» 탭까지 못 갔다 — ${await at()}`)
}
/** 폰의 프로젝트 목록까지 — 어디서 불러도 ‹ 로 물러나 아래 탭 «프로젝트» 를 누른다 */
export const phoneList = async (ph) => {
  const at = () => ph.evaluate(() => {
    const on = (s) => [...document.querySelectorAll(s)].some((x) => { const r = x.getBoundingClientRect(); return r.width && r.left >= 0 && r.right <= innerWidth + 1 && x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) })
    return on('.mhome .mfbar') ? 'in' : on('.tabbar [data-tab="proj"]') ? 'tabs' : on('[data-th-back], .hb-menu') ? 'back' : on('.docwrap .hdr .rb') ? 'doc' : on('.rpwrap .rb') ? 'panel' : ''
  })
  for (let i = 0; i < 12; i++) {
    const w = await at()
    if (w === 'in') return
    if (w === 'tabs') await ph.locator('.tabbar [data-tab="proj"]').tap()
    else if (w === 'back') await ph.locator('[data-th-back]:visible, .hb-menu:visible').last().tap()
    else if (w === 'doc') await ph.locator('.docwrap .hdr .rb').first().tap()
    else if (w === 'panel') await ph.locator('.rpwrap .rb').first().tap()
    await wait(500)
  }
  throw new Error(`폰에서 프로젝트 목록까지 못 갔다 — ${await at()}`)
}
/** 폰의 «관리자» 에서 한 줄 — 얼굴 단추는 «오늘» 과 프로젝트 목록의 머리에 있다. 화면 밖에 그려 둔 것도 있어 «있나» 가 아니라 자리를 옮긴 뒤 누른다 */
export const phoneAdmin = async (ph, key) => {
  if (!(await ph.$('[data-admin]:visible'))) {
    await phoneList(ph); await ph.locator('.tabbar [data-tab="today"]').tap(); await wait(500)
    const n = await ph.evaluate(() => [...document.querySelectorAll('[data-nav="admin"]')].findIndex((x) => { const r = x.getBoundingClientRect(); return r.width && x.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }))
    if (n < 0) throw new Error('폰 «오늘» 에 관리자 단추가 안 보인다')
    await ph.locator('[data-nav="admin"]').nth(n).tap(); await ph.waitForSelector('[data-admin]:visible', { timeout: 6000 }); await wait(300)
  }
  await ph.locator(`[data-admin] [data-ad="${key}"]:visible`).first().tap()
}
