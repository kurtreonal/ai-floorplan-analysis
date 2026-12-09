import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Pin the env the suite asserts against so results do not depend on a
  // developer's untracked .env.local (see .env.example).
  test: {
    env: {
      VITE_API_BASE_URL: 'http://localhost:8000',
      VITE_AUTH_ENABLED: 'true',
    },
  },
})
