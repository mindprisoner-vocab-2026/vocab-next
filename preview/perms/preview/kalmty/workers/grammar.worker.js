// workers/grammar.worker.js — الموديل هنا، بره الـ main thread.
// المسارات نسبة لملف الـ worker: /workers/../vendor/ و /workers/../models/
import { pipeline, env, TextStreamer } from '../vendor/transformers.min.js';

env.allowLocalModels = true;
env.allowRemoteModels = true;            // الموديل من GitHub Release / CDN
env.localModelPath = new URL('../models/', self.location.href).href;
env.backends.onnx.wasm.wasmPaths = new URL('../vendor/', self.location.href).href;
env.backends.onnx.wasm.numThreads = 1;   // GitHub Pages مفيهوش COOP/COEP

let gen = null;
let cfg = null;

async function load(config) {
  cfg = config;
  const m = config.model || {};
  // لو الموديل على GitHub Release: remoteHost + remotePathTemplate في ai-config.json
  if (m.remote_host) {
    // الموديل من عندنا: worker بيقدم ملفات الـRelease بمسارات المكتبة. بنقفل المحلي عشان مفيش طلب فاشل الأول.
    env.allowLocalModels = false;
    env.remoteHost = m.remote_host;
    env.remotePathTemplate = m.remote_path_template || '{model}/';
  }
  const t0 = performance.now();
  gen = await pipeline(m.task || 'text2text-generation', m.repo, {
    dtype: m.dtype || 'q8',
    device: 'wasm',
    progress_callback: (p) => {
      if (p && p.status === 'progress' && p.total) postMessage({ type: 'progress', pct: Math.round((p.loaded / p.total) * 100), file: p.file });
    },
  });
  postMessage({ type: 'ready', loadMs: Math.round(performance.now() - t0) });
}

async function correct(id, text, maxNewIn) {
  if (!gen) return postMessage({ type: 'error', id, error: 'model not loaded' });
  const passes = Math.max(1, (cfg.prompt && cfg.prompt.passes) || 1);
  const prefix = (cfg.prompt && cfg.prompt.prefix) || '';
  const cap = (cfg.prompt && cfg.prompt.max_new_tokens) || 48;
  const maxNew = Math.min(cap, Number(maxNewIn) || cap); // جملة واحدة = توليد أقصر
  let cur = String(text || '').trim();
  let ttft = null;
  const t0 = performance.now();
  for (let p = 0; p < passes; p++) {
    let first = true;
    const streamer = new TextStreamer(gen.tokenizer, {
      skip_prompt: true, skip_special_tokens: true,
      callback_function: (t) => { if (first && String(t).trim()) { if (ttft === null) ttft = Math.round(performance.now() - t0); first = false; } },
    });
    const out = await gen(prefix + cur, { max_new_tokens: maxNew, do_sample: false, streamer });
    const next = String((out && out[0] && out[0].generated_text) || '').trim();
    if (!next || next === cur) break;
    cur = next;
  }
  postMessage({ type: 'result', id, corrected: cur, ttftMs: ttft, totalMs: Math.round(performance.now() - t0) });
}

self.onmessage = async (e) => {
  const d = e.data || {};
  try {
    if (d.type === 'load') await load(d.config);
    else if (d.type === 'correct') await correct(d.id, d.text, d.maxNew);
  } catch (err) {
    postMessage({ type: 'error', id: d.id, error: String((err && err.message) || err) });
  }
};
