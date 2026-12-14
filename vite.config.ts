import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages serves the app from /<repo-name>/. The deploy workflow sets
  // BASE_PATH; locally it stays at the site root.
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
  // Pre-bundle up front so the dev server never reloads the page mid-session.
  optimizeDeps: { include: ['pdf-lib', 'pdfjs-dist', 'jspdf', 'svg2pdf.js', 'konva', 'react-konva'] },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
} as any);
