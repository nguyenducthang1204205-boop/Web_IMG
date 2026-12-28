import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// Hai header này cho phép AI chạy đa luồng. Khi đưa lên mạng, public/_headers làm việc tương tự (Cloudflare Pages, Netlify).
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
// base './': đặt ở tên miền riêng hay thư mục con (GitHub Pages) đều chạy
export default defineConfig({ base: './', plugins: [react()], server: { headers }, preview: { headers }, worker: { format: 'es' }, build: { target: 'es2022', chunkSizeWarningLimit: 900 } })
