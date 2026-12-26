import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['test/unit/**/*.test.ts'], env: { FOLDERBOT_NO_KEYCHAIN: '1' } } })
