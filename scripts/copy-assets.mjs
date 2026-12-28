// Copies the hand-tracking runtime out of node_modules so the site serves it itself.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/mediapipe', { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  cpSync(`node_modules/@mediapipe/tasks-vision/wasm/${f}`, `public/mediapipe/${f}`);
}
cpSync('node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.worker.js', 'public/aac-worker.js');
