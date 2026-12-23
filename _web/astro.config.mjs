import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import finish from './scripts/finish.mjs';

export default defineConfig({
  site: 'https://onchainprops.xyz',
  build: { inlineStylesheets: 'always' },
  compressHTML: true,
  integrations: [{ name: 'finish', hooks: { 'astro:build:done': ({ dir }) => finish(fileURLToPath(dir)) } }],
});
