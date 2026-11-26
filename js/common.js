// 共用：方塊六面幾何、模型載入、作品庫、裝置儲存
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// 支援壓縮過的 .glb（Draco、Meshopt，很多線上工具與 AI 3D 產生器會用）
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/gltf/');

/* ---------- 方塊六面 ----------
 * 方塊座標：中心為原點、邊長 1；+X 右、+Y 上、+Z 朝向觀看者（正面）。
 * 每一面的影像目標在 MindAR 中：影像中心為原點、寬 = 1、影像右方 = +x、影像上方 = +y、法線 +z。
 * 下表列出每一面「影像右方 / 影像上方 / 法線」在方塊座標中的方向。
 * 順序就是登錄與列印的順序：1 正面、2 右面、3 背面、4 左面、5 上面、6 底面。
 * 與拍照方式一致：從正面開始，向左轉 90° 依序拍右、背、左；
 * 回到正面後把方塊朝自己翻（上面朝鏡頭）拍上面，再往反方向翻拍底面。 */
export const FACES = [
  { key: 'F', name: '正面', right: [1, 0, 0],  up: [0, 1, 0],  n: [0, 0, 1] },
  { key: 'R', name: '右面', right: [0, 0, -1], up: [0, 1, 0],  n: [1, 0, 0] },
  { key: 'B', name: '背面', right: [-1, 0, 0], up: [0, 1, 0],  n: [0, 0, -1] },
  { key: 'L', name: '左面', right: [0, 0, 1],  up: [0, 1, 0],  n: [-1, 0, 0] },
  { key: 'U', name: '上面', right: [1, 0, 0],  up: [0, 0, -1], n: [0, 1, 0] },
  { key: 'D', name: '底面', right: [1, 0, 0],  up: [0, 0, 1],  n: [0, -1, 0] },
];

/** 面在方塊座標中的轉換矩陣 */
export function faceMatrix(i) {
  const f = FACES[i];
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...f.right), new THREE.Vector3(...f.up), new THREE.Vector3(...f.n));
  m.setPosition(new THREE.Vector3(...f.n).multiplyScalar(0.5));
  return m;
}
/** 由「面的姿態」換算成「方塊的姿態」所需的矩陣：cube = face * inverse(faceMatrix) */
export const FACE_TO_CUBE = FACES.map((_, i) => faceMatrix(i).invert());

/* ---------- 模型載入 ---------- */
export const MODEL_EXT = ['glb', 'gltf', 'obj', 'stl'];
const extOf = (name) => (name.split('?')[0].split('.').pop() || '').toLowerCase();

const DEFAULT_MAT = () => new THREE.MeshStandardMaterial({ color: 0x4f9dde, roughness: 0.55, metalness: 0.05 });

/**
 * 載入模型。
 * source: { url, name } 或 { files: FileList/File[] }（可一次選 .obj + .mtl + 貼圖，或 .gltf + .bin + 貼圖）
 * 回傳 THREE.Object3D 與 animations
 */
export async function loadModel(source) {
  const manager = new THREE.LoadingManager();
  let url, name, blobMap = null;
  if (source.files) {
    const files = Array.from(source.files);
    blobMap = new Map(files.map((f) => [f.name.toLowerCase(), URL.createObjectURL(f)]));
    const main = files.find((f) => MODEL_EXT.includes(extOf(f.name)) && extOf(f.name) !== 'mtl')
      || files.find((f) => MODEL_EXT.includes(extOf(f.name)));
    if (!main) throw new Error('沒有找到可用的 3D 檔（支援 .glb .gltf .obj .stl）');
    name = main.name;
    url = blobMap.get(main.name.toLowerCase());
    // 讓 .gltf / .obj 引用到的 .bin、.mtl、貼圖都能從使用者選的檔案中找到
    manager.setURLModifier((u) => {
      const base = decodeURIComponent(u.split('/').pop().split('?')[0]).toLowerCase();
      return blobMap.get(base) || u;
    });
  } else {
    url = source.url;
    name = source.name || url.split('/').pop();
  }
  const ext = source.files ? extOf(name) : (extOf(url) || extOf(name));
  let object, animations = [];
  try {
    if (ext === 'glb' || ext === 'gltf') {
      const gltf = await new GLTFLoader(manager).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
      object = gltf.scene; animations = gltf.animations || [];
    } else if (ext === 'obj') {
      const loader = new OBJLoader(manager);
      let materials = null;
      try {
        if (blobMap) {
          const key = [...blobMap.keys()].find((k) => k.endsWith('.mtl'));
          if (key) materials = await new MTLLoader(manager).loadAsync(blobMap.get(key));
        } else {
          materials = await new MTLLoader(manager).loadAsync(url.replace(/\.obj(\?.*)?$/i, '.mtl'));
        }
      } catch (e) { materials = null; }
      if (materials) { materials.preload(); loader.setMaterials(materials); }
      object = await loader.loadAsync(url);
      if (!materials) object.traverse((o) => { if (o.isMesh) o.material = DEFAULT_MAT(); });
    } else if (ext === 'stl') {
      const geo = await new STLLoader(manager).loadAsync(url);
      geo.computeVertexNormals();
      const mat = geo.hasColors
        ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })
        : DEFAULT_MAT();
      object = new THREE.Group();
      object.add(new THREE.Mesh(geo, mat));
      object.userData.zUp = true; // STL 多半是 Z 軸朝上（Tinkercad、3D 列印軟體）
    } else {
      throw new Error(`不支援的檔案格式：.${ext}（請用 .glb .gltf .obj .stl）`);
    }
  } catch (err) {
    if (err && err.message && /不支援|沒有找到/.test(err.message)) throw err;
    console.error(err);
    throw new Error('模型讀取失敗，檔案可能損壞或缺少相關檔案（.gltf 需搭配 .bin 與貼圖，建議改用 .glb）');
  }
  object.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => { if (m) m.side = THREE.DoubleSide; });
    }
  });
  return { object, animations, name: prettyName(name) };
}

export function prettyName(file) {
  return decodeURIComponent(String(file).split('/').pop()).replace(/\.(glb|gltf|obj|stl)$/i, '');
}

/**
 * 把模型包在一個容器中，置中並縮放到「最長邊 = 1」，方便之後再用 scale 調整大小。
 * extraRot：使用者調整的轉向（Euler，弧度）
 */
export function normalizeModel(object, { zUp = false, extraRot = new THREE.Euler() } = {}) {
  const holder = new THREE.Group();
  const orient = new THREE.Group();
  orient.add(object);
  if (zUp) orient.rotation.x = -Math.PI / 2;
  orient.rotation.x += extraRot.x; orient.rotation.y += extraRot.y; orient.rotation.z += extraRot.z;
  holder.add(orient);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(orient);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const s = 1 / maxDim;
  orient.position.sub(center); // 移到中心
  const scaler = new THREE.Group();
  scaler.add(orient);
  scaler.scale.setScalar(s);
  holder.add(scaler);
  holder.userData.height = size.y * s; // 正規化後高度
  return holder;
}

/** 沒有選模型時的示範物件：一棵小樹＋一顆星（全部由程式產生） */
export function demoModel() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.35, 12),
    new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 }));
  trunk.position.y = -0.3; g.add(trunk);
  const greens = [0x2a9d8f, 0x3fb68b, 0x52c27a];
  [[0.36, 0.32, -0.08], [0.28, 0.28, 0.12], [0.2, 0.24, 0.3]].forEach(([r, h, y], i) => {
    const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), new THREE.MeshStandardMaterial({ color: greens[i], flatShading: true }));
    c.position.y = y; g.add(c);
  });
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), new THREE.MeshStandardMaterial({ color: 0xf4c95d, emissive: 0x553300 }));
  star.position.y = 0.48; g.add(star);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 24), new THREE.MeshStandardMaterial({ color: 0xe9e4d8 }));
  base.position.y = -0.48; g.add(base);
  return { object: g, animations: [], name: '範例：小樹' };
}

export function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
  const d = new THREE.DirectionalLight(0xffffff, 1.6);
  d.position.set(0.5, 1, 0.8);
  scene.add(d);
  const d2 = new THREE.DirectionalLight(0xffffff, 0.6);
  d2.position.set(-0.7, -0.3, -0.5);
  scene.add(d2);
}

/* ---------- 班級作品庫 ---------- */
/**
 * 先讀 models/models.json；若沒有內容且網站架在 GitHub Pages，
 * 就直接列出儲存庫 models 資料夾裡的檔案（老師只要把檔案拖進資料夾即可）。
 */
export async function loadGallery() {
  let list = [];
  try {
    const r = await fetch('models/models.json', { cache: 'no-store' });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j)) {
        list = j.filter((x) => x && x.file).map((x) => ({
          name: x.name || prettyName(x.file),
          author: x.author || '',
          url: /^https?:|^\//.test(x.file) ? x.file : 'models/' + x.file,
        }));
      }
    }
  } catch (e) { /* 忽略 */ }
  // 架在 GitHub Pages 時，自動加入 models 資料夾裡、但 models.json 沒寫到的檔案
  const extra = await listGithubModels();
  const known = new Set(list.map((x) => decodeURIComponent(x.url)));
  extra.forEach((x) => { if (!known.has(decodeURIComponent(x.url))) list.push(x); });
  return list;
}

async function listGithubModels() {
  const gh = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (!gh) return [];
  const owner = gh[1];
  const seg = location.pathname.split('/').filter(Boolean)[0];
  const repos = [];
  if (seg && !/\.html?$/i.test(seg)) repos.push(seg);
  repos.push(`${owner}.github.io`);
  const cacheKey = 'gallery:' + owner + '/' + repos[0];
  try {
    const c = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
    if (c && Date.now() - c.t < 5 * 60 * 1000) return c.list;
  } catch (e) { /* 忽略 */ }
  for (const repo of repos) {
    try {
      const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/models`);
      if (!r.ok) continue;
      const items = await r.json();
      const list = items
        .filter((it) => it.type === 'file' && ['glb', 'gltf', 'obj', 'stl'].includes(extOf(it.name)))
        .map((it) => ({ name: prettyName(it.name), author: '', url: 'models/' + encodeURIComponent(it.name) }));
      try { sessionStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), list })); } catch (e) { /* 忽略 */ }
      return list;
    } catch (e) { /* 試下一個 */ }
  }
  return [];
}

/* ---------- 本機儲存（IndexedDB） ---------- */
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('merge-cube-ar', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function idbGet(key) {
  try {
    const d = await db();
    return await new Promise((res, rej) => {
      const q = d.transaction('kv').objectStore('kv').get(key);
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
  } catch (e) { return undefined; }
}
export async function idbSet(key, val) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').put(val, key);
    t.oncomplete = () => res(); t.onerror = () => rej(t.error);
  });
}

/** 找 Merge Cube 的目標檔：先找網站上的 targets/merge-cube.mind，再找這台裝置登錄過的 */
export async function findMergeTarget() {
  try {
    const r = await fetch('targets/merge-cube.mind', { method: 'HEAD', cache: 'no-store' });
    if (r.ok) return { url: 'targets/merge-cube.mind', from: 'site' };
  } catch (e) { /* 忽略 */ }
  const buf = await idbGet('merge-cube.mind');
  if (buf) return { url: URL.createObjectURL(new Blob([buf])), from: 'device' };
  return null;
}
