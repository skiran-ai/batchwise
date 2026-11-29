import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';
import tailwindcssPostcss from '@tailwindcss/postcss';
import postcssOklabFunction from '@csstools/postcss-oklab-function';
import postcssColorMixFunction from '@csstools/postcss-color-mix-function';
import postcssCascadeLayers from '@csstools/postcss-cascade-layers';

function googleSiteVerificationPlugin() {
  return {
    name: 'batchwise-google-site-verification',
    transformIndexHtml(html) {
      const token = (process.env.VITE_GOOGLE_SITE_VERIFICATION || '').trim();
      if (!token) return html;
      const safeToken = token.replace(/[^A-Za-z0-9_-]/g, '');
      if (!safeToken) return html;
      return html.replace(
        '</head>',
        `    <meta name="google-site-verification" content="${safeToken}" />\n  </head>`
      );
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    googleSiteVerificationPlugin(),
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
