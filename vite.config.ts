import { addonPlugin, defineAddonManifest } from '@pulsesync/addon-sdk/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import addonConfig from './addon.config.mjs'

export default defineConfig({
  plugins: [react(), addonPlugin({ manifest: defineAddonManifest(addonConfig) })],
  build: { cssMinify: false },
})
