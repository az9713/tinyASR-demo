// States: off -> loading -> listening -> thinking -> speaking -> listening ...
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const asr = new Worker("asr-worker.js"), llm = new Worker("llm-worker.js", { type: "module" });
let state = "off", level = 0, said = "", past = [], replyId = 0, answer = "", unspoken = "", llmDone = false, talking = 0, turnEnd = 0, from = 0, to = 0, mic = null, card = null, voice = null, sid = 0, fed = 0;
const beam = () => +document.querySelector("[name=beam]:checked").value;

const LABEL = { off: "", loading: "Getting ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking" };
function set(s) { state = s; document.body.dataset.state = s; $("state").textContent = LABEL[s]; $("cut").textContent = s === "listening" ? "Send now" : "Stop talking"; }
function fail(text) { $("error").textContent = text; $("error").hidden = false; }

// ---- loading ----
const ready = { asr: false, llm: false };
const mb = n => (n / 1e6).toFixed(0);
function progress(which, m) {
  const el = $("load-" + which);
  el.querySelector("progress").value = m.total ? m.got / m.total : 0;
  el.querySelector("span").textContent = m.got < m.total ? `${mb(m.got)} of ${mb(m.total)} MB` : "Starting";
}
function loaded(which, note) {
  ready[which] = true;
  const el = $("load-" + which); el.querySelector("progress").value = 1; el.querySelector("span").textContent = note;
  if (which === "asr") { $("loading").hidden = true; $("talk").hidden = false; listen(); } // TinyASR works while the AI model still loads
  else el.hidden = true;
}
$("start").onclick = async () => {
  $("intro").hidden = true; $("loading").hidden = false; set("loading");
  navigator.storage?.persist?.(); // ask the browser not to clear the 500 MB
  speechSynthesis.speak(new SpeechSynthesisUtterance("")); // unlocks speech while we are inside the click
  try { params.has("clip") ? playClip() : mic = await openMic(true); }
  catch (e) { fail(`Microphone: ${e.message}. Allow the microphone for this page, then reload.`); return; }
  asr.postMessage({ type: "init", threads: self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1 });
  llm.postMessage({ type: "init" });
};

// ---- ears ----
let heardPeak = 0, heardN = 0, raw = true;
function onAudio(x) {
  let p = 0; for (const v of x) p = Math.max(p, Math.abs(v));
  level = Math.max(level * 0.8, p);
  if (mic) { // some microphones only give sound with the browser's own processing: reopen that way after 2 s of zeros
    heardPeak = Math.max(heardPeak, p); heardN += x.length;
    if (raw && heardN > 32000 && heardPeak < 0.001) { raw = false; mic.close(); openMic(false).then(m => mic = m, e => fail("Microphone: " + e.message)); }
  }
  // Half duplex: nothing is heard while the assistant speaks, so it never answers itself.
  if (state === "listening" || state === "thinking") asr.postMessage({ type: "audio", x }, [x.buffer]);
}
// Raw audio at the device's own rate, resampled to 16 kHz in the worklet (from the TinyASR web demo, Apache 2.0)
async function openMic(raw) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: raw ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : true });
  const ctx = new AudioContext();
  const proc = `class P extends AudioWorkletProcessor{constructor(){super();this.r=sampleRate/16000;this.t=0;this.p=0;this.q=0;this.o=[]}
process(i){const c=i[0][0];if(!c)return true;const r=this.r,n=c.length,x=new Float32Array(n);
for(let j=0;j<n;j++){const a=j>0?c[j-1]:this.p,b=c[j],d=j+1<n?c[j+1]:c[j];x[j]=r>=2?(a+b+d)/3:b}
let t=this.t;while(t<n-1){const k=Math.floor(t),f=t-k,a=k<0?this.q:x[k];this.o.push(a+(x[k+1]-a)*f);t+=r}
this.t=t-n;this.p=c[n-1];this.q=x[n-1];
if(this.o.length>=640){const o=Float32Array.from(this.o);this.o=[];this.port.postMessage(o,[o.buffer])}return true}}
registerProcessor("p",P)`;
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([proc], { type: "text/javascript" })));
  const node = new AudioWorkletNode(ctx, "p");
  node.port.onmessage = ev => onAudio(ev.data);
  ctx.createMediaStreamSource(stream).connect(node);
  if (ctx.state === "suspended") await ctx.resume();
  return { close() { stream.getTracks().forEach(t => t.stop()); ctx.close(); } };
}
// Test without a microphone: ?clip=test/q1.wav,test/q2.wav plays one 16 kHz WAV per turn through the same path, in real time
async function playClip() {
  const clips = await Promise.all(params.get("clip").split(",").filter(u => /^test\/\w+\.wav$/.test(u)).map(async u => {
    const b = await (await fetch(u)).arrayBuffer(), i = new Int16Array(b.slice(46, 46 + ((b.byteLength - 46) & ~1)));
    return Float32Array.from(i, v => v / 32768);
  }));
  let at = 0, cur = null, t0 = performance.now(), n = 0;
  setInterval(() => {
    if (state === "listening" && !cur && !said && clips.length && fed === $("log").children.length) { cur = clips.shift(); at = 0; fed++; }
    for (; n < (performance.now() - t0) / 40; n++) {
      const x = new Float32Array(640);
      if (cur) { x.set(cur.subarray(at, at + 640)); at += 640; if (at >= cur.length) cur = null; }
      onAudio(x);
    }
  }, 20);
}

function listen() { said = ""; from = to = 0; answer = ""; card = null; $("live").textContent = ""; $("eou").value = 0; $("eou-p").textContent = ""; asr.postMessage({ type: "start", sid: ++sid, beam: beam() }); set("listening"); }
const words = ws => ws.map(w => w.text).join(" ").replace(/\s*\n+\s*/g, " ");

asr.onmessage = ({ data: m }) => {
  if (m.type === "progress") progress("asr", m);
  else if (m.type === "ready") loaded("asr", `Ready, ${m.threads} thread${m.threads > 1 ? "s" : ""}`);
  else if (m.type === "error") fail("Speech engine: " + m.text);
  else if (m.type === "compare") { if (m.id === replyId && state === "thinking") { if (m.greedy) showRace(m); card.scrollIntoView({ block: "end" }); ask(); } }
  else if (m.sid !== sid) return; // words from before "Start over"
  else if (m.type === "finished") { if (state === "listening" && !said) listen(); } // "Send now" with nothing said
  else if (m.type === "events" && (state === "listening" || state === "thinking")) for (const e of m.ev) {
    if (e.type === "partial") {
      const t = words([...e.open, ...e.tail]);
      $("live").textContent = [said, t].filter(Boolean).join(" ");
      if (t && state === "thinking") { llm.postMessage({ type: "stop" }); replyId++; card?.remove(); card = null; set("listening"); } // you went on talking
    } else if (e.type === "eou") { $("eou").value = e.p; $("eou-p").textContent = e.p.toFixed(2); }
    else if (e.type === "commit") { const t = words(e.words); if (/[\p{L}\p{N}]/u.test(t)) { if (!said) from = e.words[0].start; to = e.words.at(-1).end; said = [said, t].filter(Boolean).join(" "); think(); } }
  }
};

// ---- brain ----
function think() {
  set("thinking"); $("live").textContent = "";
  card?.remove();
  card = $("turn").content.firstElementChild.cloneNode(true);
  card.querySelector(".you").textContent = said;
  $("log").append(card); card.scrollIntoView({ block: "end" });
  answer = unspoken = ""; llmDone = false;
  asr.postMessage({ type: "compare", id: ++replyId, from, to }); // first the bars, then the AI model: they do not slow each other
}
function ask() {
  if (!ready.llm) {
    card.querySelector(".it").textContent = "No reply yet: the AI model is still loading.";
    const id = replyId; setTimeout(() => { if (id === replyId && state === "thinking") listen(); }, 300);
    return;
  }
  turnEnd = performance.now();
  llm.postMessage({ type: "reply", id: replyId, messages: [...past.slice(-8), { role: "user", content: said }] });
}
llm.onmessage = ({ data: m }) => {
  if (m.type === "progress") progress("llm", m);
  else if (m.type === "ready") { $("gpu").textContent = m.gpu; loaded("llm", "Ready"); }
  else if (m.type === "error") { fail("Language model: " + m.text); if (state === "thinking") listen(); }
  else if (m.id !== replyId) return; // an answer that was replaced
  else if (m.type === "text") {
    answer += m.text; unspoken += m.text; card.querySelector(".it").textContent = plain(answer);
    for (let k; (k = unspoken.search(/[.!?]\s|(?<=.{40})[,;:]\s/)) >= 0;) { say(unspoken.slice(0, k + 1)); unspoken = unspoken.slice(k + 2); }
    card.scrollIntoView({ block: "end" });
  } else if (m.type === "done") {
    llmDone = true; say(unspoken); unspoken = "";
    card.querySelector(".speed").textContent = `AI model: first word after ${(m.firstMs / 1000).toFixed(2)} s, ${m.tps.toFixed(0)} tokens per second`;
    card.scrollIntoView({ block: "end" });
    maybeListen();
  }
};

// ---- mouth: the computer's own voices; localService means the voice works without a network ----
function pickVoice() {
  const v = speechSynthesis.getVoices().filter(v => v.localService && v.lang.startsWith("en"));
  voice = v.find(v => /zira|samantha/i.test(v.name)) || v[0] || null;
  $("voice").textContent = voice ? voice.name.replace(/ - .*/, "") : "no offline voice found: replies are text only";
}
speechSynthesis.onvoiceschanged = pickVoice; pickVoice();
const plain = t => t.replace(/[*_#`]/g, "").trim(); // the model sometimes writes markdown anyway
function say(text) {
  text = plain(text);
  if (!text) return;
  if (state === "thinking") { set("speaking"); $("live").textContent = ""; asr.postMessage({ type: "stop" }); }
  if (!voice) return;
  const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.rate = 1.05;
  talking++; const id = replyId;
  u.onstart = () => { if (turnEnd) { $("lag").textContent = `${((performance.now() - turnEnd) / 1000).toFixed(1)} s`; turnEnd = 0; } };
  u.onend = u.onerror = () => { if (id === replyId) { talking--; maybeListen(); } };
  speechSynthesis.speak(u);
}
function maybeListen() {
  if (!llmDone || talking) return;
  if (state === "thinking") asr.postMessage({ type: "stop" }); // the model answered with nothing
  if (state !== "thinking" && state !== "speaking") return;
  finishTurn();
}
function finishTurn() {
  past.push({ role: "user", content: said }, { role: "assistant", content: answer.trim() || "..." });
  const id = replyId; setTimeout(() => { if (id === replyId && state !== "listening") listen(); }, 300); // let the speaker fall silent
}
function cut() {
  if (state === "listening") asr.postMessage({ type: "finish" });
  else if (state === "speaking" || state === "thinking") {
    llm.postMessage({ type: "stop" }); replyId++; talking = 0; speechSynthesis.cancel(); finishTurn();
  }
}
$("cut").onclick = cut;
$("reset").onclick = () => { // forget the conversation; both models stay loaded
  llm.postMessage({ type: "stop" }); replyId++; talking = turnEnd = fed = 0; speechSynthesis.cancel();
  past = []; $("log").replaceChildren(); $("lag").textContent = ""; $("error").hidden = true;
  listen(); $("cut").focus(); // so that the space bar does not press "Start over" again
};
addEventListener("keydown", e => { if (e.code === "Space" && !e.target.closest("button,input,summary")) { e.preventDefault(); cut(); } });

// ---- how fast TinyASR is: your speaking time and both modes, as bars on one scale ----
function showRace(m) {
  const row = (cls, name, sec) => {
    const d = document.createElement("div"); d.className = cls;
    for (const t of [name, "", `${sec.toFixed(sec < 1 ? 2 : 1)} s`, cls === "voice" ? "" : `${(m.seconds / sec).toFixed(0)}x faster`]) { const s = document.createElement("span"); s.textContent = t; d.append(s); }
    d.children[1].style.width = `${Math.min(100, 100 * sec / m.seconds)}%`;
    return d;
  };
  card.querySelector(".race").append(row("voice", "You spoke", m.seconds), row("greedy", "Greedy", m.greedy.ms / 1000), row("beam", "Beam 4", m.beam.ms / 1000));
  const strip = w => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, ""), a = m.greedy.text.split(" "), b = m.beam.text.split(" ");
  const same = a.map(strip).join(" ") === b.map(strip).join(" ");
  card.querySelector(".note").textContent = `Time to transcribe the finished recording. ${same ? "Both modes heard the same words." : "The two modes disagree."}`;
  const large = said.split(" ").map(strip).join(" "), differs = ![a, b].some(l => l.map(strip).join(" ") === large);
  card.querySelector(".ears").textContent = `Live, while you spoke: ${(m.live / 1000).toFixed(1)} s of work, because TinyASR rewrites the sentence as it hears more.${differs ? " The large text was written live, so it differs from the repeat on the finished recording." : ""}`;
  if (same && !differs) return;
  const line = (cls, name, mine, other) => {
    const p = document.createElement("p"), i = document.createElement("i"); p.className = cls; i.textContent = name; p.append(i);
    const has = new Set(other.map(strip)); // ponytail: word-set difference, use an alignment if repeated words matter
    for (const w of mine) { const s = document.createElement(has.has(strip(w)) ? "span" : "mark"); s.textContent = w; p.append(s, " "); }
    return p;
  };
  card.querySelector(".modes").append(line("greedy", "Greedy", a, b), line("beam", "Beam 4", b, a));
}

// ---- level line and network badge ----
const cv = $("wave"), g = cv.getContext("2d"), bars = new Array(64).fill(0);
const COLOR = { listening: "#2dd4bf", thinking: "#94a3b8", speaking: "#fb923c" };
setInterval(() => {
  bars.shift(); bars.push(state === "speaking" ? (talking ? 0.15 + 0.35 * Math.random() : 0) : level); level *= 0.7;
  const w = cv.width = cv.clientWidth * devicePixelRatio, h = cv.height = cv.clientHeight * devicePixelRatio, s = w / bars.length;
  g.fillStyle = COLOR[state] || "#334155";
  bars.forEach((v, i) => { const b = Math.max(2 * devicePixelRatio, Math.min(1, v * 1.6) * h); g.fillRect(i * s, (h - b) / 2, s * 0.55, b); });
}, 60);
const net = () => { $("net").textContent = navigator.onLine ? "Online" : "Offline"; document.body.dataset.net = navigator.onLine ? "on" : "off"; };
addEventListener("online", net); addEventListener("offline", net); net();

// ---- offline files and threads: the first visit reloads once, when sw.js is in control ----
$("start").disabled = true;
navigator.serviceWorker?.register("sw.js").then(() => navigator.serviceWorker.ready).then(() => {
  if (!self.crossOriginIsolated && !sessionStorage.reloaded) { sessionStorage.reloaded = 1; location.reload(); return; }
  $("start").disabled = false;
}).catch(e => { fail("Offline use is not available: " + e.message); $("start").disabled = false; });
if (!navigator.serviceWorker) { fail("Open this page at http://localhost or over https."); }
