// OCR via Tesseract.js 5.1.1, served from this site (assets/ocr/); the service worker caches it for offline reuse.
const BASE = new URL('../assets/ocr/', import.meta.url).href; // self-hosted: no CDN, so no third party sees the user's IP
const SRC = BASE + 'tesseract.min.js';
let loading;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!loading) loading = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = SRC; s.onload = () => res(window.Tesseract); s.onerror = () => { loading = null; rej(new Error('ocr-load')); };
    document.head.append(s);
  });
  return loading;
}
export async function recognizeImage(file, onProgress = () => {}) {
  let T;
  try { T = await loadTesseract(); } catch { throw new Error('The text-recognition engine could not be loaded. Connect to the internet once to download it, or paste the text instead.'); }
  const { data } = await T.recognize(file, 'eng', { workerPath: BASE + 'worker.min.js', corePath: BASE, langPath: BASE, logger: (m) => { if (m.status) onProgress(m.status, m.progress || 0); } });
  return data.text || '';
}
