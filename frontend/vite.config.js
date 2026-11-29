import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';
import tailwindcssPostcss from '@tailwindcss/postcss';
import postcssOklabFunction from '@csstools/postcss-oklab-function';
import postcssColorMixFunction from '@csstools/postcss-color-mix-function';
import postcssCascadeLayers from '@csstools/postcss-cascade-layers';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    legacy({
      targets: [
        'defaults',
        'chrome >= 60',
        'safari >= 12',
        'ios_saf >= 12',
        'android >= 60',
        'samsung >= 8',
        'edge >= 79',
        'firefox >= 60',
      ],
      modernTargets: [
        'chrome >= 64',
        'safari >= 13',
        'ios_saf >= 13',
        'firefox >= 67',
        'edge >= 79',
      ],
      modernPolyfills: true,
    }),
  ],
  css: {
    postcss: {
      plugins: [
        tailwindcssPostcss(),
        postcssOklabFunction({ preserve: true }),
        postcssColorMixFunction({ preserve: true }),
        postcssCascadeLayers(),
      ],
    },
  },
  build: {
    cssTarget: ['chrome64', 'safari13', 'firefox67', 'edge79'],
  },
});
