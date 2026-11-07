import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import process from 'node:process';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_API_TARGET || env.VITE_API_URL || process.env.VITE_API_URL || 'http://127.0.0.1:8080';
  return {
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  // Pre-empaquetar las dependencias de módulos cargados de forma diferida evita que Vite
  // re-optimice en caliente y duplique React ("Invalid hook call") al abrir el avatar o el panel.
  optimizeDeps: {
    include: [
      'three',
      'three/examples/jsm/loaders/GLTFLoader.js',
      '@react-three/fiber',
      '@react-three/drei',
      '@pixiv/three-vrm',
      'kalidokit',
      'recharts',
      'onnxruntime-web/wasm',
      '@radix-ui/react-dialog',
      '@radix-ui/react-tooltip',
      '@tanstack/react-table',
      // Se importa solo desde el Web Worker (el escáner de Vite no lo ve): sin esto se descubre al
      // encender la cámara, Vite re-optimiza y recarga a mitad de sesión mezclando copias de React.
      '@mediapipe/tasks-vision',
    ],
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'icon-192.svg',
        'icon-512.svg',
        'icon-192.png',
        'icon-512.png',
        'apple-touch-icon.png',
      ],
      // El service worker en desarrollo servía módulos viejos tras cada cambio (UI desactualizada).
      // En producción (npm run build) el PWA sigue activo.
      devOptions: {
        enabled: false,
      },
      manifest: {
        name: 'SignBridge AI',
        short_name: 'SignBridge',
        description: 'Traductor de Lengua de Senas Boliviana',
        lang: 'es',
        start_url: '/app',
        scope: '/',
        theme_color: '#00c4a0',
        background_color: '#0d1117',
        display: 'standalone',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globIgnores: ['mediapipe/wasm/*.wasm', 'ort/*.wasm', 'assets/ort-wasm*.wasm'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/ws\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/mediapipe/wasm/') || url.pathname.endsWith('/holistic_landmarker.task'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'signbridge-vision-models',
              expiration: {
                maxEntries: 12,
                maxAgeSeconds: 60 * 60 * 24 * 180,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ request }) => ['script', 'style', 'image', 'font'].includes(request.destination),
            handler: 'CacheFirst',
            options: {
              cacheName: 'signbridge-static-assets',
              expiration: {
                maxEntries: 160,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
        ws: true,
      },
    },
  },
  };
});
