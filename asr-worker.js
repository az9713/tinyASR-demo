// The ears: TinyASR in WebAssembly. The thread setup comes from the TinyASR web demo (Apache 2.0, see engine/LICENSE).
let x, MEM, M = 0, S = 0, H = 0, ctl, turn = [], work = [], heard = 0, sid = 0; // work: [audio time in s, ms TinyASR needed] per push; heard: samples
const SPIN = 2000, now = () => performance.now() / 1000;
const mem = () => new Uint8Array(MEM.buffer);
function str(p) { if (!p) return null; const m = mem(); let e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); }
function put(b) { const p = x.tinyasr_alloc(b.length); mem().set(b, p); return [p, b.length]; }
const free = ([p, n]) => x.tinyasr_dealloc(p, n);

function parallel_for(n, task, ctx) {
  ctl[1] = n; ctl[4] = task; ctl[5] = ctx; Atomics.store(ctl, 2, 0); Atomics.store(ctl, 3, 0);
  Atomics.add(ctl, 0, 1); Atomics.notify(ctl, 0);
  for (;;) { const i = Atomics.add(ctl, 2, 1); if (i >= n) break; x.tinyasr_web_task(task, ctx, i); }
  for (let k = 0, done; (done = Atomics.load(ctl, 3)) < H; k++) if (k > SPIN) Atomics.wait(ctl, 3, done, 1);
}

async function get(url, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const total = +r.headers.get("content-length"), parts = [], rd = r.body.getReader(); let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(got, total); }
  const blob = new Blob(parts);
  return url.endsWith(".gz") ? new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : blob.arrayBuffer();
}
async function engine(name) {
  const b = await get(`engine/${name}-relaxed.wasm`);
  return new WebAssembly.Module(WebAssembly.validate(b) ? b : await get(`engine/${name}.wasm`));
}
async function startThreads(threads) {
  const helpers = [];
  try {
    const mod = await engine("tinyasr-mt"), STACK = 1 << 20;
    MEM = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true });
    ctl = new Int32Array(new SharedArrayBuffer(64)); // step, n, next task, helpers done, task, ctx
    x = new WebAssembly.Instance(mod, { env: { memory: MEM, now, parallel_for } }).exports;
    await new Promise((ok, no) => {
      let up = 0; setTimeout(() => no(new Error("threads did not start")), 10000);
      for (let k = 1; k < threads; k++) {
        const w = new Worker("helper.js"); helpers.push(w); w.onerror = no; w.onmessage = () => { if (++up === threads - 1) ok(); };
        w.postMessage({ mod, memory: MEM, ctl, top: x.tinyasr_alloc(STACK) + STACK, tls: x.tinyasr_alloc(x.__tls_size.value), spin: SPIN });
      }
    });
    H = helpers.length;
  } catch (e) { helpers.forEach(w => w.terminate()); x = null; console.warn("speech engine: one thread only", e); }
}
async function init(threads) {
  if (threads > 1) await startThreads(threads);
  if (!x) { x = new WebAssembly.Instance(await engine("tinyasr"), { env: { now } }).exports; MEM = x.memory; }
  const [pack, vad] = await Promise.all([
    get("models/en-ru-uk.tzf.gz", (got, total) => postMessage({ type: "progress", got, total })),
    get("models/silero_vad.onnx.gz")]);
  const a = put(new Uint8Array(pack)), v = put(new Uint8Array(vad)), err = x.tinyasr_alloc(256);
  M = x.tinyasr_load(...a, ...v, err, 256); free(a); free(v);
  if (!M) throw new Error(str(err));
  if (H) x.tinyasr_set_parallel_for(M, x.tinyasr_web_parallel_for(), 0, H + 1);
  postMessage({ type: "ready", threads: H + 1 });
}

// beam 1 = greedy, beam 4 = the library's default. The first draft of the newest words is greedy; the passes that rewrite the open sentence use beam.
function create(make) {
  const l = put(new TextEncoder().encode("en\0")), err = x.tinyasr_alloc(512); mem()[err] = 0;
  const p = make(l[0], err), e = str(err); free(l); x.tinyasr_dealloc(err, 512);
  if (!p) throw new Error(e || "could not start recognition");
  return p;
}
function push(fn, obj, a) {
  const p = x.tinyasr_alloc(a.length * 4); new Float32Array(MEM.buffer, p, a.length).set(a);
  const r = fn(obj, p, a.length); x.tinyasr_dealloc(p, a.length * 4); return r;
}
function events(run) {
  const t = performance.now(), p = run(); work.push([heard / 16000, performance.now() - t]);
  const ev = JSON.parse(str(p)); if (ev.length) postMessage({ type: "events", sid, ev });
}
function stop() { if (S) { x.tinyasr_session_free(S); S = 0; } }

// Transcribe the finished turn, seconds from..to, once per mode, one after the other so the two times are comparable.
function compare({ id, from, to }) {
  if (to - from > 30) return postMessage({ type: "compare", id }); // this blocks the ears: keep it short
  let n = 0; for (const c of turn) n += c.length;
  let pcm = new Float32Array(n), o = 0; for (const c of turn) { pcm.set(c, o); o += c.length; }
  pcm = pcm.slice(Math.max(0, Math.round((from - 0.5) * 16000)), Math.round((to + 0.5) * 16000));
  const run = beam => {
    const t = performance.now(), f = create((l, err) => x.tinyasr_file_new(M, l, beam, err, 512)), words = [];
    const drain = () => { for (let r; (r = x.tinyasr_file_next(f));) words.push(...JSON.parse(str(r)).map(w => w.text)); };
    push(x.tinyasr_file_push, f, pcm); drain(); x.tinyasr_file_finish(f); drain(); x.tinyasr_file_free(f);
    return { text: words.join(" "), ms: performance.now() - t };
  };
  const live = work.reduce((ms, [at, w]) => at >= from ? ms + w : ms, 0); // from the first word on: the silence before it is not speech
  postMessage({ type: "compare", id, seconds: to - from, live, greedy: run(1), beam: run(4) });
}

onmessage = async ({ data: m }) => {
  try {
    if (m.type === "init") await init(m.threads);
    else if (m.type === "start") { stop(); sid = m.sid; turn = []; work = []; heard = 0; S = create((l, err) => x.tinyasr_session_new(M, l, x.tinyasr_clock(), m.beam, 0, err, 512)); }
    else if (m.type === "audio") { if (S) { turn.push(m.x); heard += m.x.length; events(() => push(x.tinyasr_session_push, S, m.x)); } }
    else if (m.type === "finish") { if (S) { events(() => x.tinyasr_session_finish(S)); stop(); } postMessage({ type: "finished", sid }); }
    else if (m.type === "stop") stop();
    else if (m.type === "compare") compare(m);
  } catch (e) { postMessage({ type: "error", text: String(e?.message || e) }); }
};
