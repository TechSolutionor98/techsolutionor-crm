import { defineConfig } from 'vitest/config';
import { config } from 'dotenv';

config({ path: '.env' });

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
});
