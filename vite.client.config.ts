import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { staged } from './scripts/sounds.mjs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// 소리 묶음 — 풀려 있을 때만 싣는다. 없으면 주소가 빈 글자라 화면이 스스로 소리를 만든다(`focusSound.ts`)
const snd = staged()

export default defineConfig(({ command }) => ({
  root: 'src/client',
  plugins: [react(), { name: 'fb-sounds', generateBundle() { if (snd) this.emitFile({ type: 'asset', fileName: snd.fileName, source: snd.source }) } }],
  define: { __FB_VERSION__: JSON.stringify(pkg.version), __FB_SOUNDS__: JSON.stringify(snd && command === 'build' ? `/${snd.fileName}` : '') },
  // ⚠ 화면이 둘이다 — 본 앱(`index.html`)과 **메뉴바 패널**(`tray.html`). 패널은 셸이 테두리 없는
  //    작은 창으로 띄워 앱 안과 **같은 `UsageCard`** 를 그린다(`tray.tsx` 머리말).
  build: { outDir: '../../dist/client', emptyOutDir: true, sourcemap: false, target: 'es2022', cssTarget: ['chrome108', 'safari15.4', 'firefox115'], rollupOptions: { input: { main: 'src/client/index.html', tray: 'src/client/tray.html' } } },
  server: { port: 5174, proxy: { '/api': 'http://127.0.0.1:7373' } }
}))
