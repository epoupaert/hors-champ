import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build is one self-contained index.html, pictures included, that opens with a double-click.
export default defineConfig({
  plugins: [viteSingleFile()],
  test: { include: ['tests/**/*.test.ts'] },
});
