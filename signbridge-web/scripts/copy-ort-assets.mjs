// Copia el runtime WASM de onnxruntime-web a public/ort para servirlo localmente (sin CDN, funciona sin conexión).
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const source = resolve(scriptDirectory, '../node_modules/onnxruntime-web/dist');
const target = resolve(scriptDirectory, '../public/ort');
const files = ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs'];

await mkdir(target, { recursive: true });
for (const file of files) {
  await copyFile(resolve(source, file), resolve(target, file));
}

console.log(`ONNX Runtime local assets ready (${files.length} files).`);
