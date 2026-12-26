/**
 * 구글에서 돌아온 주소 받기 (GC · 2026-12-26) — 메인이 아닌 맥에서 로그인하면 브라우저는 **이 맥의** `127.0.0.1` 로 돌아온다.
 * 메인이 정해 준 그 포트를 잠깐 열어 돌아온 주소를 받고, 화면이 그것을 메인에 넘긴다. 열쇠로 바꾸는 일은 메인이 한다(PKCE) — 이 맥에는 아무것도 남지 않는다.
 *
 * - `state` 가 맞는 요청 하나만 받는다. 한 번에 하나, 10분 뒤 닫는다.
 * - 이 맥이 메인이면 그 포트는 이미 메인이 열어 두었다 → `own` 을 돌려주고 비켜선다.
 */
const http = require('node:http')
const PAGE = '<!doctype html><html lang="ko"><meta charset="utf-8"><title>Folder Bot</title><style>body{font:16px/1.6 -apple-system,system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#1d1d1f;background:#fbfbfa}main{text-align:center}h1{font-size:20px;margin:0 0 6px}p{margin:0;color:#6b6b70}@media(prefers-color-scheme:dark){body{background:#1c1c1e;color:#f2f2f4}p{color:#a0a0a6}}</style><main><h1>Folder Bot 으로 돌아가세요</h1><p>잇는 일은 Folder Bot 에서 끝나요. 이 창은 닫아도 돼요.</p></main></html>'
let cur = null
function stop() { const c = cur; cur = null; if (c) { clearTimeout(c.timer); c.srv.close(); c.done({ ok: false }) } }
function catchLogin(port, state, ms = 10 * 60_000) {
  stop()
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || typeof state !== 'string' || state.length < 16) return Promise.resolve({ ok: false })
  return new Promise((resolve) => {
    let said = false; const done = (r) => { if (!said) { said = true; resolve(r) } }
    const srv = http.createServer((req, res) => {
      let u; try { u = new URL(req.url || '/', `http://127.0.0.1:${port}`) } catch { u = null }
      if (!u || req.method !== 'GET' || u.pathname !== '/' || u.searchParams.get('state') !== state) { res.writeHead(404, { connection: 'close' }); res.end(); return }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', connection: 'close' }); res.end(PAGE)
      done({ ok: true, back: u.href }); if (cur && cur.srv === srv) stop()
    })
    srv.once('error', (e) => { if (cur && cur.srv === srv) { clearTimeout(cur.timer); cur = null } done({ ok: false, own: e.code === 'EADDRINUSE' }) })
    const timer = setTimeout(() => { if (cur && cur.srv === srv) stop() }, ms); if (timer.unref) timer.unref()
    cur = { srv, timer, done }; srv.listen(port, '127.0.0.1')
  })
}
module.exports = { catchLogin, stopLogin: stop }
