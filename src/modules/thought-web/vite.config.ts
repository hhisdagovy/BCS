import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const repoRoot = resolve(__dirname, '../../..')
const deployDir = resolve(repoRoot, 'agents/thought-web')

function copyBuildToDeployDir() {
  const distDir = resolve(__dirname, 'dist')
  mkdirSync(deployDir, { recursive: true })

  for (const name of ['assets', 'index.prod.html']) {
    rmSync(resolve(deployDir, name), { force: true, recursive: true })
  }
  rmSync(resolve(deployDir, 'index.html'), { force: true })

  cpSync(distDir, deployDir, { recursive: true })
  cpSync(
    resolve(deployDir, 'index.prod.html'),
    resolve(deployDir, 'index.html'),
  )
}

export default defineConfig(({ command }) => {
  const isBuild = command === 'build'

  return {
    base: isBuild ? '/agents/thought-web/' : './',
    plugins: [
      react(),
      isBuild
        ? {
            name: 'copy-thought-web-to-agents',
            closeBundle() {
              copyBuildToDeployDir()
            },
          }
        : null,
    ].filter(Boolean),
    server: {
      fs: {
        allow: [repoRoot],
      },
      host: '127.0.0.1',
      port: 4178,
    },
    preview: {
      host: '127.0.0.1',
      port: 4178,
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: resolve(__dirname, isBuild ? 'index.prod.html' : 'index.html'),
      },
    },
  }
})
