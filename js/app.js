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
    if (!mergeTarget && !params.get('cube') && !localStorageGet('cubeChosen')) {
      // 還沒登錄 Merge Cube 時，預設改用紙方塊，避免學生一按就失敗
      state.cube = 'paper'; refreshCubeUI(); return;
    }
    hint.innerHTML = mergeTarget
      ? (mergeTarget.from === 'site' ? '✅ 老師已設定好 Merge Cube，可以直接開始。' : '✅ 這台裝置已登錄 Merge Cube。')
      : '⚠️ 老師還沒登錄 Merge Cube 的六個面。請老師先到 <a href="setup.html">老師設定頁</a> 拍照登錄一次，或先改用紙方塊。';
  }
}
$('#cubeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  state.cube = b.dataset.cube; localStorageSet('cube', state.cube); localStorageSet('cubeChosen', '1'); refreshCubeUI();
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
  if (s.classList.contains('help')) { s.classList.remove('help'); s.innerHTML = '<div class="spinner"></div><span id="statusText"></span>'; }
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
  // 先自己試開相機，取得確切的錯誤原因，也選好可用的鏡頭
  let camId = null;
  try { camId = await cameraCheck(); } catch (err) { console.error(err); showCameraHelp(err); session = { stop() {} }; return; }
  const { MindARThree } = await import('mindar-image-three');
  const container = $('#arContainer');
  const mindar = new MindARThree({
    container, imageTargetSrc: target, maxTrack: 2, environmentDeviceId: camId,
    uiLoading: 'no', uiScanning: 'no', uiError: 'no',
    warmupTolerance: 3, missTolerance: 6,
    filterMinCF: 0.001, filterBeta: 50, // 降低 MindAR 本身的抖動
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
    container.innerHTML = '';
    showCameraHelp(err || { name: (!mindar.video || !mindar.video.srcObject) ? 'NotReadableError' : 'ARStartError' });
    session = { stop() { try { mindar.stop(); } catch (e) { /* 忽略 */ } renderer.setAnimationLoop(null); container.innerHTML = ''; } };
    return;
  }
  setStatus('把方塊對準鏡頭 📦');

  // 追蹤：把所有看得到的面各自推算出的方塊姿態「加權融合」，再做自適應平滑，減少跳動
  const tmp = new THREE.Matrix4();
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
  const sPos = new THREE.Vector3(), sQuat = new THREE.Quaternion(), sScl = new THREE.Vector3();
  const fPos = new THREE.Vector3(), fScl = new THREE.Vector3(), fQuat = new THREE.Quaternion();
  let has = false, lastSeen = 0, wantShot = false, shotResolve = null;
  let pending = 0; // 連續幾幀出現「大跳動」，用來分辨真的轉動和誤判
  const MIN_FACING = 0.3; // 太斜的面估得不準，不採用

  const facing = (m) => { // 該面法線朝向鏡頭的程度（1 = 正對）
    const e = m.elements; const len = Math.hypot(e[8], e[9], e[10]) || 1; return e[10] / len;
  };

  renderer.setAnimationLoop(() => {
    const now = performance.now();
    // 1. 每個看得到的面各估一次方塊姿態
    const cands = [];
    anchors.forEach((a, i) => {
      if (!a.group.visible) return;
      const f = facing(a.group.matrix);
      if (f < MIN_FACING) return;
      tmp.multiplyMatrices(a.group.matrix, FACE_TO_CUBE[i]);
      const c = { i, w: f * f * f, p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
      tmp.decompose(c.p, c.q, c.s);
      cands.push(c);
    });
    // 兩個面的估計互相矛盾時（通常是其中一面被誤判），只採用比較正對鏡頭的那一面
    let use = cands;
    if (cands.length > 1) {
      const top = cands.reduce((x, y) => (y.w > x.w ? y : x));
      use = cands.filter((c) => c === top || c.q.angleTo(top.q) < 0.35);
    }
    let best = use.length ? use.reduce((x, y) => (y.w > x.w ? y : x)).i : -1;
    if (use.length) {
      // 2. 加權融合（四元數先對齊正負號再加權平均）
      const ref = use.reduce((x, y) => (y.w > x.w ? y : x)).q;
      let W = 0; fPos.set(0, 0, 0); fScl.set(0, 0, 0);
      let qx = 0, qy = 0, qz = 0, qw = 0;
      use.forEach((c) => {
        const sgn = c.q.dot(ref) < 0 ? -1 : 1;
        qx += c.q.x * c.w * sgn; qy += c.q.y * c.w * sgn; qz += c.q.z * c.w * sgn; qw += c.q.w * c.w * sgn;
        fPos.addScaledVector(c.p, c.w); fScl.addScaledVector(c.s, c.w); W += c.w;
      });
      fPos.divideScalar(W); fScl.divideScalar(W); fQuat.set(qx, qy, qz, qw).normalize();

      if (!has || now - lastSeen > 400) {
        sPos.copy(fPos); sQuat.copy(fQuat); sScl.copy(fScl); pending = 0;
      } else {
        // 3. 突然大跳動：先等 3 幀確認不是誤判再跟上
        const jump = fQuat.angleTo(sQuat) > 0.7 || fPos.distanceTo(sPos) > sScl.x * 1.2;
        if (jump && ++pending < 3) {
          // 暫時忽略這一幀
        } else {
          if (!jump) pending = 0;
          // 4. 自適應平滑：小晃動用力抹平，大動作快速跟上
          const ang = fQuat.angleTo(sQuat), dist = fPos.distanceTo(sPos) / (sScl.x || 1);
          const speed = Math.max(ang / 0.25, dist / 0.15);
          const k = jump ? 1 : Math.min(0.85, 0.18 + 0.6 * speed);
          sPos.lerp(fPos, k); sQuat.slerp(fQuat, k); sScl.lerp(fScl, k);
          if (jump) pending = 0;
        }
      }
      has = true; lastSeen = now;
      cubeRoot.matrix.compose(sPos, sQuat, sScl);
      cubeRoot.matrixWorldNeedsUpdate = true;
      if (!cubeRoot.visible) { cubeRoot.visible = true; setStatus(''); }
    } else if (cubeRoot.visible && now - lastSeen > 600) {
      cubeRoot.visible = false; has = false;
      setStatus('把方塊對準鏡頭 📦', false);
    }
    window.__mcar = { visibleFace: best, cubeVisible: cubeRoot.visible, q: [sQuat.x, sQuat.y, sQuat.z, sQuat.w] };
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

// 試開相機：先要後鏡頭，不行就任何鏡頭；成功後立刻關掉，交給 AR 引擎使用
async function cameraCheck() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no mediaDevices'), { name: 'NoMediaDevices' });
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment' } });
  } catch (e) {
    if (e && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError' || e.name === 'NotReadableError')) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    } else throw e;
  }
  const track = stream.getVideoTracks()[0];
  const id = track && track.getSettings ? track.getSettings().deviceId || null : null;
  stream.getTracks().forEach((t) => t.stop());
  await new Promise((r) => setTimeout(r, 300)); // 部分 Android 手機關閉後要稍等才能再開
  return id;
}

// 相機打不開時的說明（依錯誤種類給不同建議）
function showCameraHelp(err) {
  const name = (err && err.name) || '';
  const isAndroid = /Android/i.test(navigator.userAgent);
  const inApp = /Line\/|FBAN|FBAV|Instagram|; wv\)/i.test(navigator.userAgent);
  const box = $('#status');
  box.hidden = false;
  box.classList.add('help');
  box.innerHTML = '';
  const h = document.createElement('div');
  const tips = [];
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') tips.push('網址必須是 https:// 開頭。');
  if (inApp) tips.push('你正在 App 內建的瀏覽器裡（例如 LINE、FB），這裡不能用相機。');
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    tips.push('這個網站的相機權限被封鎖了（之前按過「取消」或「封鎖」也會這樣）。請點網址列最左邊的圖示（⚙ 或 🔒）→「權限」→ 把「相機」改成「允許」，或按「重設權限」，再重新整理網頁。');
  } else if (name === 'NotReadableError' || name === 'AbortError') {
    tips.push('相機正被其他 App 使用中。請關掉相機、視訊通話、螢幕錄影、掃描 QR Code 等 App（也可以重新開機），再按「再試一次」。');
  } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    tips.push('找不到可以使用的鏡頭。');
  } else if (name === 'ARStartError') {
    tips.push('相機可以開，但 AR 引擎啟動失敗。請關掉其他分頁和 App 後重新整理；若仍不行，請換另一支手機或平板。');
  }
  tips.push('如果出現「這個網站無法要求你授予權限」：請先關掉螢幕上的浮動視窗或泡泡（例如聊天泡泡、螢幕錄影、護眼濾鏡、懸浮球），再按「再試一次」。');
  tips.push('從其他 App（Gmail、LINE、Claude 等）點開的網頁，請按右上角「⋮」選「在 Chrome 中開啟」，或 iPhone 選「用 Safari 開啟」。');
  tips.push('到手機「設定 → 應用程式 → 瀏覽器 → 權限」確認相機是「允許」。');
  h.innerHTML = '<b>相機打不開，請試試看：</b>';
  if (name) { const code = document.createElement('div'); code.style.cssText = 'opacity:.7;font-size:.8rem'; code.textContent = '錯誤代碼：' + name + (err && err.message ? '（' + String(err.message).slice(0, 80) + '）' : ''); h.appendChild(code); }
  const ol = document.createElement('ol'); ol.style.cssText = 'margin:8px 0 10px;padding-left:20px;text-align:left';
  tips.forEach((t) => { const li = document.createElement('li'); li.textContent = t; ol.appendChild(li); });
  h.appendChild(ol);
  const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center';
  const retry = document.createElement('button'); retry.className = 'primary'; retry.textContent = '再試一次';
  retry.onclick = () => { backHome(); startAR(); };
  row.appendChild(retry);
  if (isAndroid) {
    const a = document.createElement('a'); a.className = 'ghost'; a.style.color = '#fff'; a.style.textDecoration = 'none';
    a.textContent = '用 Chrome 開啟';
    a.href = 'intent://' + location.host + location.pathname + location.search + '#Intent;scheme=https;package=com.android.chrome;end';
    row.appendChild(a);
  }
  h.appendChild(row);
  box.appendChild(h);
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

window.__appReady = true;
