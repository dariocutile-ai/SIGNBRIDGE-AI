import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const packageWasmDirectory = resolve(scriptDirectory, '../node_modules/@mediapipe/tasks-vision/wasm');
const publicWasmDirectory = resolve(scriptDirectory, '../public/mediapipe/wasm');
const requiredFiles = [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_module_internal.js',
  'vision_wasm_module_internal.wasm',
  'vision_wasm_nosimd_internal.js',
  'vision_wasm_nosimd_internal.wasm',
];

await mkdir(publicWasmDirectory, { recursive: true });
for (const fileName of requiredFiles) {
  await copyFile(resolve(packageWasmDirectory, fileName), resolve(publicWasmDirectory, fileName));
}

console.log(`MediaPipe local runtime assets ready (${requiredFiles.length} files).`);
