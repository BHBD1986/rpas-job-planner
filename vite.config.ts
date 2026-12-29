import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'zustand', 'zod', 'idb'],
          'vendor-map': ['leaflet', '@geoman-io/leaflet-geoman-free'],
          'vendor-charts': ['recharts'],
          'vendor-gis': ['@turf/turf', 'shpjs', 'jszip', 'fast-xml-parser', 'papaparse'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});
