import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const arabpayClientId = env.VITE_ARABPAY_CLIENT_ID || env.ARABPAY_CLIENT_ID || '';
  return {
    define: {
      'import.meta.env.VITE_ARABPAY_CLIENT_ID': JSON.stringify(arabpayClientId),
    },
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          entryFileNames: `assets/[name]-[hash]-${Date.now()}.js`,
          chunkFileNames: `assets/[name]-[hash]-${Date.now()}.js`,
          assetFileNames: `assets/[name]-[hash]-${Date.now()}[extname]`
        }
      }
    },
    server: {
      proxy: {
        '/api': {
          target: 'http://localhost:3006',
          changeOrigin: true,
          secure: false,
        }
      },
      watch: {
        ignored: ['**/server.ts', '**/.env*']
      },
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
