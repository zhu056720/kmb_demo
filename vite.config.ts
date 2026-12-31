import path from 'path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // allowedHosts: true, // 雲端 Sandbox 先需要
    // 方案 B：只放行 GitHub 雲端預覽域名，本機依然安全
    allowedHosts: ['.github.dev', '.app.github.dev'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
