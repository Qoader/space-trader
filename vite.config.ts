import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// GitHub Pages serves the site from /<repository>/.
export const BASE_PATH = '/space-trader/';

export default defineConfig({ base: BASE_PATH, plugins: [svelte()] });
