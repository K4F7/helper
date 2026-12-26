import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const appVersion =
  process.env.APP_VERSION || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function versionManifestPlugin(version: string): Plugin {
  const payload = JSON.stringify({ version });
  return {
    name: 'app-version-manifest',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] === '/version.json') {
          res.setHeader('Cache-Control', 'no-store');
        }
        next();
      });
    },
    generateBundle() {
      if (this.environment && this.environment.name !== 'client') return;
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      });
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [react(), tailwindcss(), cloudflare(), versionManifestPlugin(appVersion)],
  resolve: {
    alias: {
      '@': decodeURIComponent(new URL('./src', import.meta.url).pathname),
    },
  },
});
