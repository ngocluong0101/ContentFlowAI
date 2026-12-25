/** @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const backend = process.env.CONTENTFLOW_BACKEND ?? 'http://127.0.0.1:8790'

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { host: '127.0.0.1', port: 5290, strictPort: true, proxy: { '/api': backend } },
  build: { chunkSizeWarningLimit: 700 },
})
