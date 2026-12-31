// The brain: a small language model on the graphics card (WebGPU), through Transformers.js.
import { env, pipeline, TextStreamer, InterruptableStoppingCriteria } from "./vendor/transformers.min.js";
const at = f => new URL("./vendor/" + f, import.meta.url).href;
env.allowLocalModels = false;
env.useWasmCache = false; // sw.js already keeps the runtime
env.backends.onnx.wasm.wasmPaths = { mjs: at("ort-wasm-simd-threaded.asyncify.mjs"), wasm: at("ort-wasm-simd-threaded.asyncify.wasm") };

const MODEL = "onnx-community/Qwen3.5-0.8B-Text-ONNX", REVISION = "25cdf33f386b487a25f3d743e86442517bdb77ff";
const SYSTEM = "You are a friendly voice assistant. Your words are read aloud, so answer in one or two short, plain sentences. Never use lists, numbering, markdown, or emoji. If you do not know, say so.";
const stopper = new InterruptableStoppingCriteria();
let gen, chain = Promise.resolve();

async function init() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("This browser has no WebGPU. Use a current Chrome or Edge on a computer with a graphics chip.");
  const files = {};
  gen = await pipeline("text-generation", MODEL, {
    revision: REVISION, dtype: "q4f16", device: "webgpu",
    progress_callback: p => {
      if (p.status !== "progress") return;
      files[p.file] = [p.loaded, p.total];
      const v = Object.values(files);
      postMessage({ type: "progress", got: v.reduce((a, f) => a + f[0], 0), total: v.reduce((a, f) => a + f[1], 0) });
    },
  });
  await gen([{ role: "user", content: "Hi" }], { max_new_tokens: 2 }); // compile the GPU programs now, not in the first reply
  postMessage({ type: "ready", gpu: [adapter.info?.vendor, adapter.info?.architecture].filter(Boolean).join(" ") });
}
async function reply({ id, messages }) {
  stopper.reset();
  const t = performance.now(); let first = 0, tokens = 0;
  const streamer = new TextStreamer(gen.tokenizer, {
    skip_prompt: true, skip_special_tokens: true,
    token_callback_function: () => { first ||= performance.now(); tokens++; },
    callback_function: text => postMessage({ type: "text", id, text }),
  });
  await gen([{ role: "system", content: SYSTEM }, ...messages], { max_new_tokens: 100, do_sample: false, repetition_penalty: 1.1, streamer, stopping_criteria: stopper });
  postMessage({ type: "done", id, firstMs: first - t, tps: tokens > 1 ? (tokens - 1) / ((performance.now() - first) / 1000) : 0 });
}
onmessage = ({ data: m }) => {
  if (m.type !== "init") stopper.interrupt(); // "stop", or a newer question that replaces the running answer
  if (m.type === "stop") return;
  chain = chain.then(() => m.type === "init" ? init() : reply(m)).catch(e => postMessage({ type: "error", text: String(e?.message || e) }));
};
