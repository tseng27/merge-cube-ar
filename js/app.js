import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  FACES, FACE_TO_CUBE, loadModel, normalizeModel, demoModel, addLights, loadGallery, findMergeTarget,
} from './common.js';
import { cloudEnabled, cloudList, cloudFile, workLabel } from './cloud.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);

/* ---------------- 狀態 ---------------- */
const state = {
  cube: localStorageGet('cube') || 'merge',
  source: null,            // {url,name} | {files} | null(範例)
  loaded: null,            // {object, animations, name}
  size: 1.2,
  rot: new THREE.Euler(),
  top: false,
};
if (params.get('cube') === 'paper' || params.get('cube') === 'merge') state.cube = params.get('cube');
const wantWork = params.get('work'); // 雲端作品 id（QR Code 用）
if (params.get('model')) {
  const u = params.get('model');
  state.source = { url: u, name: params.get('name') || u.split('/').pop() };
}

function localStorageGet(k) { try { return localStorage.getItem('mcar:' + k); } catch (e) { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem('mcar:' + k, v); } catch (e) { /* 忽略 */ } }

/* ---------------- 首頁 ---------------- */
let mergeTarget = null;
async function refreshCubeUI() {
  document.querySelectorAll('#cubeSeg button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cube === state.cube)));
  const hint = $('#cubeHint');
  if (state.cube === 'paper') {
    hint.innerHTML = '用 <a href="print.html">紙方塊展開圖</a> 印出、剪下、黏好即可（建議用厚一點的紙）。';
  } else {
    hint.textContent = '檢查 Merge Cube 設定中…';
    mergeTarget = await findMergeTarget();
    if (state.cube !== 'merge') return;
    hint.innerHTML = mergeTarget
      ? (mergeTarget.from === 'site' ? '✅ 老師已設定好 Merge Cube，可以直接開始。' : '✅ 這台裝置已登錄 Merge Cube。')
      : '⚠️ 老師還沒登錄 Merge Cube 的六個面。請老師先到 <a href="setup.html">老師設定頁</a> 拍照登錄一次，或先改用紙方塊。';
  }
}
$('#cubeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  state.cube = b.dataset.cube; localStorageSet('cube', state.cube); refreshCubeUI();
});

$('#fileInput').addEventListener('change', (e) => {
  if (!e.target.files.length) return;
  state.source = { files: e.target.files }; state.key = null;
  state.loaded = null;
  const main = Array.from(e.target.files).find((f) => /\.(glb|gltf|obj|stl)$/i.test(f.name));
  $('#chosenName').textContent = main ? main.name : '（沒有可用的 3D 檔）';
  document.querySelectorAll('.gallery .item').forEach((x) => x.classList.remove('on'));
});

let galleryItems = [];
let classFilter = localStorageGet('class') || '';
async function renderGallery() {
  const g = $('#gallery');
  const list = (await loadGallery()).map((it) => ({ ...it, key: 'url:' + it.url, source: { url: it.url, name: it.name } }));
  let cloudErr = '';
  if (cloudEnabled()) {
    try {
      (await cloudList()).forEach((w) => list.push({
        name: w.title, author: workLabel(w), cls: w.cls, key: 'cloud:' + w.id, source: { cloud: w },
      }));
    } catch (e) { cloudErr = e.message; }
  }
  galleryItems = list;
  if (wantWork && !state.source) {
    const hit = list.find((x) => x.key === 'cloud:' + wantWork);
    if (hit) pick(hit);
  }
  drawGallery(cloudErr);
}
function pick(it) {
  state.source = it.source; state.loaded = null; state.key = it.key;
  $('#chosenName').textContent = it.name + (it.author ? `（${it.author}）` : '');
}
function drawGallery(cloudErr = '') {
  const g = $('#gallery');
  const classes = [...new Set(galleryItems.filter((x) => x.cls).map((x) => x.cls))];
  const bar = $('#classBar');
  bar.innerHTML = '';
  if (classes.length > 1 || (classes.length && galleryItems.some((x) => !x.cls))) {
    ['', ...classes].forEach((c) => {
      const b = document.createElement('button');
      b.textContent = c ? c + ' 班' : '全部';
      b.setAttribute('aria-pressed', String(c === classFilter));
      b.onclick = () => { classFilter = c; localStorageSet('class', c); drawGallery(cloudErr); };
      bar.appendChild(b);
    });
  }
  const shown = galleryItems.filter((x) => !classFilter || x.cls === classFilter || !classes.includes(classFilter));
  g.innerHTML = '';
  if (cloudErr) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = '⚠️ 雲端作品讀取失敗：' + cloudErr; g.appendChild(p); }
  if (!shown.length) {
    g.insertAdjacentHTML('beforeend', '<p class="hint">作品庫還是空的。同學可以到「<a href="upload.html">上傳我的作品</a>」把作品放上來。</p>');
    return;
  }
  shown.forEach((it) => {
    const b = document.createElement('button');
    b.className = 'item';
    b.innerHTML = `<span class="ic">🧊</span><span class="nm"></span><span class="au"></span>`;
    b.querySelector('.nm').textContent = it.name;
    b.querySelector('.au').textContent = it.author || '';
    if (state.key === it.key || (state.source && state.source.url && state.source.url === it.source.url)) b.classList.add('on');
    b.onclick = () => { pick(it); g.querySelectorAll('.item').forEach((x) => x.classList.toggle('on', x === b)); };
    g.appendChild(b);
  });
}

if (state.source && state.source.url) $('#chosenName').textContent = state.source.name.replace(/\.(glb|gltf|obj|stl)$/i, '');
refreshCubeUI();
renderGallery();

/* ---------------- 共用：模型 ---------------- */
async function getModel() {
  if (state.loaded) return state.loaded;
  if (!state.source) state.loaded = demoModel();
  else if (state.source.cloud) {
    const w = state.source.cloud;
    const loaded = await loadModel({ files: [await cloudFile(w)] });
    loaded.name = w.title;
    state.loaded = loaded;
  } else state.loaded = await loadModel(state.source);
  return state.loaded;
}

let holder = null;       // 正規化後的模型容器
let mixer = null;
function buildHolder(parent) {
  if (holder) holder.parent && holder.parent.remove(holder);
  const { object, animations } = state.loaded;
  holder = normalizeModel(object, { zUp: !!object.userData.zUp, extraRot: state.rot });
  mixer = null;
  if (animations && animations.length) {
    mixer = new THREE.AnimationMixer(object);
    animations.forEach((a) => mixer.clipAction(a).play());
  }
  applyTransform();
  parent.add(holder);
}
function applyTransform() {
  if (!holder) return;
  holder.scale.setScalar(state.size);
  holder.position.set(0, state.top ? 0.5 + (holder.userData.height * state.size) / 2 + 0.005 : 0, 0);
  $('#place').textContent = state.top ? '⬇ 放中間' : '⬆ 放上面';
}
let rebuildParent = null;
function rotate(axis) {
  state.rot[axis] += Math.PI / 2;
  if (rebuildParent) buildHolder(rebuildParent);
}
$('#size').addEventListener('input', (e) => { state.size = parseFloat(e.target.value); applyTransform(); });
$('#rotX').onclick = () => rotate('x');
$('#rotY').onclick = () => rotate('y');
$('#rotZ').onclick = () => rotate('z');
$('#place').onclick = () => { state.top = !state.top; applyTransform(); };

function setStatus(text, spin = true) {
  const s = $('#status');
  if (!text) { s.hidden = true; return; }
  s.hidden = false; $('#statusText').textContent = text;
  s.querySelector('.spinner').style.display = spin ? '' : 'none';
}
function toast(text, ms = 2500) {
  const t = $('#toast'); t.textContent = text; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms);
}

/* ---------------- AR ---------------- */
let session = null; // { stop() , shot() }
const clock = new THREE.Clock();

async function startAR() {
  let target;
  if (state.cube === 'paper') target = 'targets/paper-cube.mind';
  else {
    mergeTarget = mergeTarget || await findMergeTarget();
    if (!mergeTarget) { alert('老師還沒登錄 Merge Cube。請先到「老師設定頁」拍照登錄，或改用列印的紙方塊。'); return; }
    target = mergeTarget.url;
  }
  showStage();
  setStatus('讀取作品中…');
  try { await getModel(); } catch (err) { setStatus(err.message, false); return; }
  $('#modelPill').textContent = state.loaded.name;

  setStatus('開啟相機中…（請按「允許」）');
  const { MindARThree } = await import('mindar-image-three');
  const container = $('#arContainer');
  const mindar = new MindARThree({
    container, imageTargetSrc: target, maxTrack: 2,
    uiLoading: 'no', uiScanning: 'no', uiError: 'no',
    warmupTolerance: 2, missTolerance: 6,
  });
  const { renderer, scene, camera } = mindar;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  addLights(scene);
  const anchors = FACES.map((_, i) => mindar.addAnchor(i));
  const cubeRoot = new THREE.Group();
  cubeRoot.matrixAutoUpdate = false;
  cubeRoot.visible = false;
  scene.add(cubeRoot);
  if (params.has('debug')) { // 除錯：畫出方塊外框，檢查對位
    cubeRoot.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: 0xff00ff })));
  }
  rebuildParent = cubeRoot;
  buildHolder(cubeRoot);

  try {
    await mindar.start();
  } catch (err) {
    console.error(err);
    setStatus(location.protocol !== 'https:' && location.hostname !== 'localhost'
      ? '無法開啟相機：網址必須是 https:// 開頭' : '無法開啟相機。請確認瀏覽器已允許使用相機，然後重新整理。', false);
    session = { stop() { try { mindar.stop(); } catch (e) { /* 忽略 */ } renderer.setAnimationLoop(null); } };
    return;
  }
  setStatus('把方塊對準鏡頭 📦');

  // 追蹤：從看得到的面推算整個方塊的姿態，並做平滑
  const tmp = new THREE.Matrix4();
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
  const sPos = new THREE.Vector3(), sQuat = new THREE.Quaternion(), sScl = new THREE.Vector3();
  let current = -1, has = false, lastSeen = 0, wantShot = false, shotResolve = null;

  const facing = (m) => { // 該面法線朝向鏡頭的程度（1 = 正對）
    const e = m.elements; const len = Math.hypot(e[8], e[9], e[10]) || 1; return e[10] / len;
  };

  renderer.setAnimationLoop(() => {
    const now = performance.now();
    let best = -1, bestScore = -2;
    anchors.forEach((a, i) => {
      if (!a.group.visible) return;
      const sc = facing(a.group.matrix) + (i === current ? 0.15 : 0); // 避免在兩面之間跳來跳去
      if (sc > bestScore) { bestScore = sc; best = i; }
    });
    if (best >= 0) {
      current = best;
      tmp.multiplyMatrices(anchors[best].group.matrix, FACE_TO_CUBE[best]);
      tmp.decompose(pos, quat, scl);
      if (!has || now - lastSeen > 400) { sPos.copy(pos); sQuat.copy(quat); sScl.copy(scl); }
      else { sPos.lerp(pos, 0.5); sQuat.slerp(quat, 0.5); sScl.lerp(scl, 0.5); }
      has = true; lastSeen = now;
      cubeRoot.matrix.compose(sPos, sQuat, sScl);
      cubeRoot.matrixWorldNeedsUpdate = true;
      if (!cubeRoot.visible) { cubeRoot.visible = true; setStatus(''); }
    } else if (cubeRoot.visible && now - lastSeen > 500) {
      cubeRoot.visible = false; current = -1;
      setStatus('把方塊對準鏡頭 📦', false);
    }
    window.__mcar = { visibleFace: best, cubeVisible: cubeRoot.visible };
    if (mixer) mixer.update(clock.getDelta());
    renderer.render(scene, camera);
    if (wantShot) { wantShot = false; shotResolve(composite(mindar)); }
  });

  session = {
    stop() {
      renderer.setAnimationLoop(null);
      try { mindar.stop(); } catch (e) { /* 忽略 */ }
      container.innerHTML = '';
    },
    shot() { return new Promise((r) => { shotResolve = r; wantShot = true; }); },
  };
}

// 把相機畫面和 3D 畫面合成一張照片
function composite(mindar) {
  const c = $('#arContainer');
  const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cv = document.createElement('canvas');
  cv.width = w * dpr; cv.height = h * dpr;
  const ctx = cv.getContext('2d');
  const v = mindar.video;
  ctx.drawImage(v, parseFloat(v.style.left) * dpr, parseFloat(v.style.top) * dpr,
    parseFloat(v.style.width) * dpr, parseFloat(v.style.height) * dpr);
  ctx.drawImage(mindar.renderer.domElement, 0, 0, cv.width, cv.height);
  return cv;
}

/* ---------------- 3D 預覽（不用相機） ---------------- */
async function startPreview() {
  showStage(true);
  setStatus('讀取作品中…');
  try { await getModel(); } catch (err) { setStatus(err.message, false); return; }
  setStatus('');
  $('#modelPill').textContent = state.loaded.name;
  const container = $('#arContainer');
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(getComputedStyle(document.body).getPropertyValue('--preview-bg').trim() || '#e9eef3');
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
  camera.position.set(1.8, 1.4, 2.6);
  addLights(scene);
  // 方塊示意（紙方塊圖案，半透明）
  const tl = new THREE.TextureLoader();
  const order = [1, 3, 4, 5, 0, 2]; // three.js BoxGeometry 面順序：+x,-x,+y,-y,+z,-z → 對應我們的 R,L,U,D,F,B
  const mats = order.map((fi) => {
    const t = tl.load(`targets/face${fi + 1}.png`); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: 0.25, depthWrite: false });
  });
  // BoxGeometry 的 +y / -y 面貼圖方向與我們的定義相同（+y 面影像上方 = -z；-y 面影像上方 = +z）
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats);
  scene.add(cube);
  const root = new THREE.Group(); scene.add(root);
  rebuildParent = root;
  buildHolder(root);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
    const k = Math.max(1, 1.15 / Math.sqrt(camera.aspect)); // 直式螢幕把鏡頭拉遠
    camera.position.set(1.8, 1.4, 2.6).multiplyScalar(k); controls.update();
  };
  resize(); window.addEventListener('resize', resize);
  renderer.setAnimationLoop(() => {
    controls.update();
    if (mixer) mixer.update(clock.getDelta());
    renderer.render(scene, camera);
  });
  session = {
    stop() { renderer.setAnimationLoop(null); window.removeEventListener('resize', resize); renderer.dispose(); container.innerHTML = ''; },
    shot() { return Promise.resolve(renderer.domElement); },
  };
}

/* ---------------- 畫面切換 ---------------- */
function showStage() {
  $('#home').hidden = true; $('#stage').hidden = false;
  document.body.classList.add('staged');
}
function backHome() {
  if (session) session.stop();
  session = null; holder = null; rebuildParent = null;
  $('#stage').hidden = true; $('#home').hidden = false;
  document.body.classList.remove('staged');
  setStatus('');
}
$('#btnAR').onclick = startAR;
$('#btnPreview').onclick = startPreview;
$('#btnBack').onclick = backHome;
$('#btnShot').onclick = async () => {
  if (!session || !session.shot) return;
  const cv = await session.shot();
  cv.toBlob((blob) => {
    const name = `${(state.loaded && state.loaded.name) || '作品'}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(() => {});
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      toast('照片已下載');
    }
  }, 'image/png');
};

// 透過 QR code 開啟（網址帶 &go=ar）時直接進入 AR
if (params.get('go') === 'ar') { $('#btnAR').classList.add('pulse'); }
