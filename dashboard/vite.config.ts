import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Base relatif: console di-serve dari root domain kustom
  // (forge.sbmedia.my.id) MAUPUN subpath GitHub Pages
  // (sakurabeatmedia-gif.github.io/Forgebase/) — aset harus relatif.
  base: './',
  server: { port: 5173 },
})
