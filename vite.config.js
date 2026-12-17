import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { validateEnvironment } from './config/validate-environment.js'

import { localLeads } from './config/local-leads.js'

const devMediaOrigin = 'https://dev.kohaus.pages.dev'

const localMediaProxy = {
  target: devMediaOrigin,
  changeOrigin: true,
  bypass(request) {
    const host = request.headers.host || ''
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)) return false
    if (new URL(request.url, 'http://localhost').pathname !== '/api/property-media') return false
    if (request.method === 'GET' || request.method === 'HEAD') return
    if (request.method !== 'POST' || request.headers.origin !== `http://${host}`
      || request.headers['content-type'] !== 'application/json') return false
  },
  configure(proxy) {
    proxy.on('proxyReq', (upstream, request) => {
      upstream.removeHeader('cookie')
      if (request.method === 'POST') upstream.setHeader('Origin', devMediaOrigin)
    })
  },
}

export default defineConfig(({ mode, command }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  validateEnvironment(env, {
    command,
    test: Boolean(process.env.VITEST),
  })
  return {
    plugins: [react(), !process.env.VITEST && localLeads(env.VITE_SUPABASE_URL)],
    server: {
      proxy: {
        '/api/mail': 'http://127.0.0.1:8788',
        ...(env.VITE_APP_ENV === 'development' && { '/api/property-media': localMediaProxy }),
      },
      fs: { deny: ['.env', '.env.*', '.dev.vars*', '*.{crt,pem,key}', '**/.git/**'] },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test/setup.js',
    },
  }
})
