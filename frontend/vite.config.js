import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 390 x 844 手机竖屏 H5。--host 让同一局域网下手机浏览器可直接打开。
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5174,
    strictPort: true,
    // E 负责 server/，前端通过 /api 代理过去；联调前先走本地 mock
    proxy: {
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
})
