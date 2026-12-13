import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
const directory = path.dirname(fileURLToPath(import.meta.url));
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const isCloudflare = process.env.CLOUDFLARE_TARGET === 'true';
  return {
    plugins: [
      ...(isCloudflare ? [cloudflare()] : []),
      react(),
      tailwindcss(),
      ...(isCloudflare
        ? [
            {
              name: 'juru-website-cf-head',
              transformIndexHtml: {
                order: 'pre' as const,
                handler(html: string) {
                  let out = html;
                  if (!out.includes('google-adsense-account')) {
                    out = out.replace(
                      '</head>',
                      '    <meta name="google-adsense-account" content="ca-pub-5580181273559034" />\n' +
                        '    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5580181273559034" crossorigin="anonymous"></script>\n' +
                        '  </head>',
                    );
                  }
                  if (!out.includes('privacy-v1.js')) {
                    out = out.replace(
                      '</head>',
                      '  <script defer src="/_juru/privacy-v1.js?v=ff3324c7"></script></head>',
                    );
                  }
                  return out;
                },
              },
            },
          ]
        : []),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(directory, 'dist');
          const srcAssets = path.resolve(directory, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(directory, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name(moduleId) {
                  if (!moduleId.includes('node_modules')) return null;
                  if (moduleId.includes('lucide-react') || moduleId.includes('motion')) return 'ui-vendor';
                  return 'vendor';
                },
              },
            ],
          },
        },
      },
    },
    server: {
      // Vite 8's standalone WS transport bypasses the authenticated Express middleware.
      // hmr:false alone does not disable it; neither transport may be re-enabled by env.
      ws: false as const,
      hmr: false,
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
