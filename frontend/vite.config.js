import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// 390 x 844 手机竖屏 H5。--host 让同一局域网下手机浏览器可直接打开。
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: loadEnv(mode, process.cwd(), 'KANSHAN_').KANSHAN_DEV_API_TARGET || 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
}))
