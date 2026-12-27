/**
 * 여러 맥 — 맥마다 연결(SSE) 하나 (2026-11-19).
 *
 * 종전 `main.js` 의 `startSse`·`syncState`·`onFrame`·`recount` 를 맥 수만큼 늘린 것이다. 연결은 배지·알림의 유일한 출처라,
 * 보고 있지 않은 맥도 여기서 연결을 열어 둔다(«다른 맥 봇이 내 답을 기다리면 놓치지 않는다»).
 * 🔴 401 이면 다시 붙지 않는다 — 상대 맥에서 이 기기를 지웠다는 뜻이다. 5초마다 두드리면 상대 로그만 더럽힌다.
 *    다음 `sync` 에서 토큰이 바뀌면(다시 페어링) 그때 다시 연다.
 */
const http = require('node:http')
const https = require('node:https')

function createLinks(opt) {
  const retryMs = opt.retryMs ?? 5000
  // 🔴 말없이 끊긴 연결(정전·망 끊김 — FIN 이 안 온다)을 알아챈다(11/19 검토). 호스트는 25초마다 «: ping» 을 보낸다.
  //    심박을 한 번이라도 받은 연결만 idleMs 동안 조용하면 끊는다 — 심박을 모르는 옛 호스트는 조용해도 정상이다.
  const idleMs = opt.idleMs ?? 90000
  // 대답 없는 주소(Tailscale 에서 꺼진 맥은 패킷이 버려져 TCP 가 75초 걸린다) — 머리말이 이 안에 안 오면 «닿지 않음»
  const connectMs = opt.connectMs ?? 8000
  const links = new Map() // id → { url, token, req, timer, states: Map, reach: bool|null, auth: bool, dead: bool }
  const mod = (url) => (url.startsWith('https') ? https : http)

  const setReach = (L, id, ok) => { if (L.reach !== ok) { L.reach = ok; opt.onReach(id, ok) } }
  const lost = (L, id) => { if (L.auth) return; L.auth = true; L.dead = true; try { L.req?.destroy() } catch {} opt.onAuthLost(id) }
  const retry = (L, id) => { if (L.dead || L.timer) return; L.timer = setTimeout(() => { L.timer = null; open(L, id) }, retryMs) }

  // 🔴 상태 답은 다른 연결로 와서 신호(SSE)보다 늦을 수 있다. 묻고 답이 오는 사이에 온 신호가 더 새것이다 —
  //    그대로 덮으면 «답 대기» 가 지워져 배지가 안 떴다(12/23). 묻는 동안 온 신호를 모아 두었다가 상태 위에 얹는다.
  const put = (L, sid, st) => { L.states.set(sid, st); for (const m of L.asking) m.set(sid, st) }
  function syncState(L, id) {
    L.focusNew = false
    const newer = new Map(); L.asking.add(newer); const done = () => L.asking.delete(newer)
    const req = mod(L.url).get(L.url + '/api/state', { headers: { authorization: `Bearer ${L.token}` } }, (r) => {
      r.on('close', done)
      if (r.statusCode === 401) { r.resume(); lost(L, id); return }
      if (r.statusCode !== 200) { r.resume(); return }
      let s = ''; r.setEncoding('utf8'); r.on('data', (d) => (s += d))
      r.on('end', () => {
        if (L.dead) return
        try {
          const st = JSON.parse(s); L.states.clear()
          for (const list of Object.values(st.sessionsByBot || {})) for (const x of list) L.states.set(x.id, x.state)
          for (const [sid, x] of newer) L.states.set(sid, x)
          opt.onState(id, { hostName: st.hostName, version: st.version, auth: st.auth && st.auth.verdict })
          if (!L.focusNew) { L.focus = st.focus || null; L.focusCfg = st.focusCfg || null; opt.onFocus?.(id) }
          opt.onChange(id)
        } catch {}
      })
    })
    req.on('error', done)
  }

  function onFrame(L, id, f) {
    if (f.ev === 'state') { put(L, f.sessionId, f.state); opt.onChange(id) }
    if (f.ev === 'sessions') { for (const x of f.sessions) put(L, x.id, x.bg ? 'running' : x.state); opt.onChange(id) }
    // FM · 메뉴 막대의 «하는 일 24:59» — 묻는 사이에 온 신호가 상태 답보다 새것이다
    if (f.ev === 'focus') { L.focus = f.focus || null; L.focusNew = true; opt.onFocus?.(id) }
    if (f.ev === 'focuscfg') { L.focusCfg = f.cfg || null; opt.onFocus?.(id) }
    if (f.ev === 'notify') opt.onNotify(id, f.n)
    if (f.ev === 'hello') syncState(L, id)
  }

  function open(L, id) {
    if (L.dead) return
    const req = mod(L.url).get(L.url + '/api/events', { headers: { authorization: `Bearer ${L.token}`, accept: 'text/event-stream' } }, (res) => {
      req.setTimeout(0)
      if (res.statusCode === 401) { res.resume(); lost(L, id); return }
      if (res.statusCode !== 200) { res.resume(); setReach(L, id, false); retry(L, id); return }
      setReach(L, id, true)
      let buf = '', pinged = false, idle = null
      const kick = () => { clearTimeout(idle); if (pinged && !L.dead) idle = setTimeout(() => { try { req.destroy() } catch {} }, idleMs) }
      res.setEncoding('utf8')
      res.on('data', (d) => {
        if (!pinged && d.includes(': ping')) pinged = true
        kick()
        buf += d; let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const c = buf.slice(0, i); buf = buf.slice(i + 2)
          for (const l of c.split('\n')) if (l.startsWith('data: ')) { try { onFrame(L, id, JSON.parse(l.slice(6))) } catch {} }
        }
      })
      const down = () => { clearTimeout(idle); if (L.req !== req || L.dead) return; setReach(L, id, false); retry(L, id) }
      res.on('end', down); res.on('error', down); res.on('close', down)
      syncState(L, id)
    })
    req.setTimeout(connectMs, () => { try { req.destroy(new Error('connect timeout')) } catch {} })
    req.on('error', () => { if (L.req !== req || L.dead) return; setReach(L, id, false); retry(L, id) })
    L.req = req
  }

  function close(L) { L.dead = true; clearTimeout(L.timer); L.timer = null; try { L.req?.destroy() } catch {} }

  const count = (id, pred) => { const L = links.get(id); if (!L) return 0; let n = 0; for (const s of L.states.values()) if (pred(s)) n++; return n }

  return {
    sync(macs, tokenOf) {
      const want = new Map(macs.map((m) => [m.id, m]))
      for (const [id, L] of links) if (!want.has(id) || want.get(id).url !== L.url || tokenOf(id) !== L.token) { close(L); links.delete(id) }
      for (const m of macs) {
        if (links.has(m.id)) continue
        const token = tokenOf(m.id); if (!token) continue
        const L = { url: m.url.replace(/\/$/, ''), token, req: null, timer: null, states: new Map(), asking: new Set(), reach: null, auth: false, dead: false }
        links.set(m.id, L); open(L, m.id)
      }
    },
    waiting: (id) => count(id, (s) => s === 'awaiting_input'),
    working: (id) => count(id, (s) => s === 'running'),
    busy: (id) => count(id, (s) => s === 'running' || s === 'awaiting_input'),
    focus: (id) => { const L = links.get(id); return L && L.reach ? { f: L.focus || null, cfg: L.focusCfg || null } : { f: null, cfg: null } },
    reachable: (id) => !!links.get(id)?.reach,
    authLost: (id) => !!links.get(id)?.auth,
    stopAll() { for (const L of links.values()) close(L); links.clear() }
  }
}

module.exports = { createLinks }
