import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative asset paths, so the site works from a sub-path such as https://<user>.github.io/<repo>/
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022'
  }
})
