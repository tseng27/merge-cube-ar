// 學生作品雲端（Google 雲端硬碟 + Apps Script）
import { CLOUD_URL } from './config.js';

export function cloudUrl() {
  // 測試用：網址加 ?cloud_api=... 可暫時覆蓋
  try { const o = new URLSearchParams(location.search).get('cloud_api'); if (o) return o; } catch (e) { /* 忽略 */ }
  return CLOUD_URL;
}
export const cloudEnabled = () => !!cloudUrl();

async function getJSON(params) {
  const u = new URL(cloudUrl()); Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { redirect: 'follow' });
  if (!r.ok) throw new Error('雲端連線失敗（' + r.status + '）');
  return r.json();
}
/** POST 用 text/plain，避免瀏覽器跨網域預檢（Apps Script 不支援） */
export async function cloudPost(body) {
  const r = await fetch(cloudUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' });
  if (!r.ok) throw new Error('雲端連線失敗（' + r.status + '）');
  const j = await r.json();
  if (!j.ok && j.error) throw new Error(j.error);
  return j;
}
export async function cloudList() {
  if (!cloudEnabled()) return [];
  const j = await getJSON({ action: 'list', t: Date.now() });
  if (!j.ok) throw new Error(j.error || '讀取作品清單失敗');
  return j.works || [];
}
/** 下載雲端作品，回傳 File（交給 loadModel({files:[file]})） */
export async function cloudFile(work) {
  const u = new URL(cloudUrl()); u.searchParams.set('action', 'file'); u.searchParams.set('id', work.id);
  u.searchParams.set('v', work.updated || '');
  const r = await fetch(u, { redirect: 'follow' });
  if (!r.ok) throw new Error('作品下載失敗（' + r.status + '）');
  const text = (await r.text()).trim();
  if (text.startsWith('{')) { let j = {}; try { j = JSON.parse(text); } catch (e) { /* 忽略 */ } throw new Error(j.error || '作品下載失敗'); }
  const bin = atob(text); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], `${work.id}.${work.ext}`, { type: 'application/octet-stream' });
}
export function fileToBase64(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1] || '');
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(file);
  });
}
export const workLabel = (w) => `${w.cls} 班 ${w.seat} 號${w.author ? ' ' + w.author : ''}`;
