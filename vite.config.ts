import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// singlefile: everything is inlined into dist/index.html so it opens straight from disk (file://)
// and can be uploaded to GitHub Pages as one file.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: './',
});
