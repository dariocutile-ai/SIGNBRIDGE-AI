// Genera un avatar VRM 1.0 neutro (maniquí) sin depender de herramientas externas.
// Uso: node scripts/generate-avatar.mjs  ->  public/models/avatar.vrm
// Los huesos son nodos rígidos con mallas hijas (sin skinning), suficiente para animar con three-vrm.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BoxGeometry, CapsuleGeometry, Color, CylinderGeometry, Mesh, MeshStandardMaterial,
  Object3D, Scene, SphereGeometry,
} from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// GLTFExporter usa FileReader del navegador para empaquetar el binario.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`;
      this.onloadend?.();
    });
  }
};

const here = dirname(fileURLToPath(import.meta.url));
const outFile = resolve(here, '../public/models/avatar.vrm');

const skin = new MeshStandardMaterial({ color: new Color('#d9b8a0'), roughness: 0.75, name: 'skin' });
const cloth = new MeshStandardMaterial({ color: new Color('#5b6f8f'), roughness: 0.85, name: 'cloth' });
const dark = new MeshStandardMaterial({ color: new Color('#2b2f3a'), roughness: 0.6, name: 'dark' });

const bones = {};
const bone = (name, parent, x, y, z) => {
  const node = new Object3D();
  node.name = `J_${name}`;
  node.position.set(x, y, z);
  parent.add(node);
  bones[name] = node;
  return node;
};
const attach = (node, mesh, name) => { mesh.name = `M_${name}`; node.add(mesh); return mesh; };

// Segmento tipo cápsula que parte del origen del hueso hacia `dir` ('x', '-x' o '-y') con largo `length`.
const segment = (radius, length, dir, material) => {
  const geometry = new CapsuleGeometry(radius, Math.max(0.001, length - radius * 2), 4, 10);
  if (dir === 'x') { geometry.rotateZ(-Math.PI / 2); geometry.translate(length / 2, 0, 0); }
  if (dir === '-x') { geometry.rotateZ(Math.PI / 2); geometry.translate(-length / 2, 0, 0); }
  if (dir === '-y') geometry.translate(0, -length / 2, 0);
  if (dir === 'y') geometry.translate(0, length / 2, 0);
  return new Mesh(geometry, material);
};

const scene = new Scene();
scene.name = 'SignBridgeAvatar';

const hips = bone('hips', scene, 0, 0.95, 0);
attach(hips, new Mesh(new BoxGeometry(0.30, 0.16, 0.18), cloth), 'pelvis');
const spine = bone('spine', hips, 0, 0.08, 0);
attach(spine, segment(0.12, 0.2, 'y', cloth), 'abdomen');
const chest = bone('chest', spine, 0, 0.14, 0);
const torso = new Mesh(new BoxGeometry(0.40, 0.30, 0.20), cloth);
torso.position.set(0, 0.10, 0);
attach(chest, torso, 'torso');
const neck = bone('neck', chest, 0, 0.26, 0);
attach(neck, new Mesh(new CylinderGeometry(0.04, 0.045, 0.08, 14), skin), 'neck');
const head = bone('head', neck, 0, 0.07, 0);
const skull = new Mesh(new SphereGeometry(0.105, 24, 18), skin);
skull.scale.set(0.92, 1.08, 0.98);
skull.position.set(0, 0.10, 0);
attach(head, skull, 'skull');
[-0.036, 0.036].forEach((x, index) => {
  const eye = new Mesh(new SphereGeometry(0.014, 12, 10), dark);
  eye.position.set(x, 0.115, 0.094);
  attach(head, eye, `eye${index}`);
});
const nose = new Mesh(new SphereGeometry(0.012, 10, 8), skin);
nose.position.set(0, 0.092, 0.104);
attach(head, nose, 'nose');
const mouth = new Mesh(new BoxGeometry(0.04, 0.006, 0.006), dark);
mouth.position.set(0, 0.058, 0.098);
attach(head, mouth, 'mouth');

// Brazos y manos. side=+1 -> izquierda del personaje (+X), side=-1 -> derecha.
const buildArm = (side) => {
  const S = side > 0 ? 'left' : 'right';
  const dir = side > 0 ? 'x' : '-x';
  const upper = bone(`${S}UpperArm`, chest, side * 0.21, 0.20, 0);
  attach(upper, segment(0.04, 0.28, dir, skin), `${S}UpperArm`);
  attach(upper, new Mesh(new SphereGeometry(0.052, 16, 12), cloth), `${S}Shoulder`);
  const lower = bone(`${S}LowerArm`, upper, side * 0.28, 0, 0);
  attach(lower, segment(0.034, 0.26, dir, skin), `${S}LowerArm`);
  const hand = bone(`${S}Hand`, lower, side * 0.26, 0, 0);
  const palm = new Mesh(new BoxGeometry(0.085, 0.014, 0.085), skin);
  palm.position.set(side * 0.045, 0, 0);
  attach(hand, palm, `${S}Palm`);

  const finger = (name, z, lengths, startX) => {
    let parent = hand;
    let x = startX;
    ['Proximal', 'Intermediate', 'Distal'].forEach((joint, index) => {
      const len = lengths[index];
      const node = bone(`${S}${name}${joint}`, parent, side * x, 0, index === 0 ? z : 0);
      attach(node, segment(0.0085, len, dir, skin), `${S}${name}${joint}`);
      parent = node;
      x = len;
    });
  };
  finger('Index', 0.032, [0.040, 0.024, 0.020], 0.085);
  finger('Middle', 0.011, [0.045, 0.028, 0.021], 0.088);
  finger('Ring', -0.011, [0.041, 0.026, 0.020], 0.085);
  finger('Little', -0.032, [0.032, 0.020, 0.018], 0.078);

  // Pulgar (VRM 1.0): metacarpal -> proximal -> distal, apuntando adelante y hacia afuera.
  let parent = hand;
  let x = 0.020;
  [['Metacarpal', 0.030, 0.034], ['Proximal', 0.0, 0.030], ['Distal', 0.0, 0.024]].forEach(([joint, z, len], index) => {
    const node = bone(`${S}Thumb${joint}`, parent, side * (index === 0 ? 0.015 : x), index === 0 ? -0.004 : 0, z);
    attach(node, segment(0.0095, len, dir, skin), `${S}Thumb${joint}`);
    parent = node;
    x = len;
  });
};
buildArm(1);
buildArm(-1);

// Piernas.
[1, -1].forEach((side) => {
  const S = side > 0 ? 'left' : 'right';
  const upper = bone(`${S}UpperLeg`, hips, side * 0.085, -0.06, 0);
  attach(upper, segment(0.062, 0.44, '-y', cloth), `${S}UpperLeg`);
  const lower = bone(`${S}LowerLeg`, upper, 0, -0.44, 0);
  attach(lower, segment(0.048, 0.42, '-y', cloth), `${S}LowerLeg`);
  const foot = bone(`${S}Foot`, lower, 0, -0.42, 0);
  const shoe = new Mesh(new BoxGeometry(0.09, 0.06, 0.2), dark);
  shoe.position.set(0, -0.02, 0.04);
  attach(foot, shoe, `${S}Shoe`);
});

const humanBoneNames = [
  'hips', 'spine', 'chest', 'neck', 'head',
  ...['left', 'right'].flatMap((S) => [
    `${S}UpperArm`, `${S}LowerArm`, `${S}Hand`,
    `${S}UpperLeg`, `${S}LowerLeg`, `${S}Foot`,
    ...['Index', 'Middle', 'Ring', 'Little'].flatMap((f) => ['Proximal', 'Intermediate', 'Distal'].map((j) => `${S}${f}${j}`)),
    ...['Metacarpal', 'Proximal', 'Distal'].map((j) => `${S}Thumb${j}`),
  ]),
];

const exporter = new GLTFExporter();
const glb = await new Promise((resolveExport, reject) => {
  exporter.parse(scene, resolveExport, reject, { binary: true });
});

// Parchea el GLB para agregar la extensión VRMC_vrm.
const view = new DataView(glb);
const jsonLength = view.getUint32(12, true);
const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, jsonLength)));
const nodeIndex = (name) => {
  const index = json.nodes.findIndex((node) => node.name === `J_${name}`);
  if (index < 0) throw new Error(`Falta el nodo ${name}`);
  return index;
};
const humanBones = {};
humanBoneNames.forEach((name) => {
  const key = name.replace(/^(left|right)([A-Z])/, (_, side, letter) => `${side}${letter}`);
  humanBones[key.charAt(0).toLowerCase() + key.slice(1)] = { node: nodeIndex(name) };
});
json.extensionsUsed = [...(json.extensionsUsed || []), 'VRMC_vrm'];
json.extensions = {
  ...(json.extensions || {}),
  VRMC_vrm: {
    specVersion: '1.0',
    meta: {
      name: 'SignBridge Maniquí',
      version: '1.0',
      authors: ['SignBridge AI'],
      licenseUrl: 'https://vrm.dev/licenses/1.0/',
      avatarPermission: 'everyone',
      commercialUsage: 'personalNonProfit',
      creditNotation: 'unnecessary',
      allowRedistribution: 'permitted',
      modification: 'permitted',
    },
    humanoid: { humanBones },
  },
};

const encoded = new TextEncoder().encode(JSON.stringify(json));
const paddedJsonLength = Math.ceil(encoded.length / 4) * 4;
const jsonChunk = new Uint8Array(paddedJsonLength).fill(0x20);
jsonChunk.set(encoded);
const binOffset = 20 + jsonLength;
const binChunk = new Uint8Array(glb, binOffset); // cabecera de chunk BIN (8 bytes) + datos
const total = 12 + 8 + paddedJsonLength + binChunk.length;
const out = new Uint8Array(total);
const outView = new DataView(out.buffer);
outView.setUint32(0, 0x46546c67, true);
outView.setUint32(4, 2, true);
outView.setUint32(8, total, true);
outView.setUint32(12, paddedJsonLength, true);
outView.setUint32(16, 0x4e4f534a, true);
out.set(jsonChunk, 20);
out.set(binChunk, 20 + paddedJsonLength);

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, out);
console.log(`Avatar generado: ${outFile} (${(total / 1024).toFixed(1)} KB, ${humanBoneNames.length} huesos)`);
