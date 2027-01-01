// Runs under launchd on the home Mac, outside the website build. No server
// socket, GitHub checkout or bot token required. Runtime lives beside this file.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { body, suggest, vocabulary } from "./rank.mjs";

const site = "https://tanvibhakta.in";
const [mode, file, ...examples] = process.argv.slice(2);
if (!["seed", "watch", "trial", "check"].includes(mode))
  throw Error("Use seed, watch, trial <index> <paths...>, or check");
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
function save(file, data) {
  writeFileSync(file + ".new", JSON.stringify(data), { mode: 0o600 });
  renameSync(file + ".new", file);
}
async function send(request) {
  const response = await fetch(site + "/api/tag-review", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: {
      "Content-Type": "application/json",
      authorization: "Bearer " + readFileSync("review.key", "utf8").trim(),
    },
    body: JSON.stringify(request),
  });
  if (!response.ok || !(await response.json()).ok)
    throw Error("Review API failed " + response.status);
}
let llama, model, context;
let cache;
const normalize = (v) => {
  const length = Math.hypot(...v);
  if (!length) throw Error("Empty embedding");
  return v.map((x) => x / length);
};
async function embed(text) {
  const key = createHash("sha256").update(text).digest("hex");
  if (cache.has(key)) return cache.get(key);
  if (!context) {
    const { getLlama } = await import("node-llama-cpp");
    llama = await getLlama({ gpu: false, build: "never" });
    model = await llama.loadModel({ modelPath: resolve("qwen.gguf") });
    context = await model.createEmbeddingContext({
      contextSize: 1024,
      batchSize: 1024,
      threads: 3,
    });
  }
  // Some long entries exceed one context. Include every token, and weight
  // the final partial chunk by length when averaging unit vectors.
  const tokens = model.tokenize(text);
  let sum;
  for (let offset = 0; offset < tokens.length; offset += 1020) {
    const chunk = tokens.slice(offset, offset + 1020);
    const v = normalize((await context.getEmbeddingFor(chunk)).vector);
    sum = v.map((x, i) => (sum?.[i] ?? 0) + x * chunk.length);
  }
  const result = normalize(sum);
  cache.set(key, result);
  return result;
}

async function run() {
  if (mode === "check") {
    await send({ check: true });
    console.log("Review API ready");
    return;
  }
  if (mode === "watch" && !existsSync("state.json"))
    throw Error("Seed the published archive first");
  if (mode === "seed" && existsSync("state.json"))
    throw Error("Already seeded");
  const state = mode === "watch" ? read("state.json") : { seen: [] };
  let index;
  if (mode === "trial") index = read(file);
  else {
    const response = await fetch(site + "/search.json", {
      signal: AbortSignal.timeout(30000),
      headers: state.etag ? { "If-None-Match": state.etag } : {},
    });
    if (response.status === 304) return;
    if (!response.ok) throw Error("Index failed " + response.status);
    index = await response.json();
    state.etag = response.headers.get("etag");
  }
  const posts = index.docs.filter((p) => p.source && Array.isArray(p.tags));
  if (!posts.length) throw Error("No published sources in index");
  if (mode === "seed") {
    state.seen = posts.map((p) => p.source);
    save("state.json", state);
    console.log("Seeded", state.seen.length, "published posts");
    return;
  }
  const vocab = vocabulary(
    posts,
    readFileSync("/usr/share/dict/connectives", "utf8"),
  );
  const pending = posts.filter((p) =>
    mode === "trial"
      ? examples.includes(p.source)
      : !state.seen.includes(p.source),
  );
  if (mode === "trial" && !pending.length) throw Error("No matching posts");
  if (pending.length)
    cache = new Map(existsSync("vectors.json") ? read("vectors.json") : []);
  const etag = state.etag;
  delete state.etag;
  for (const post of pending) {
    const result = await suggest(post, vocab, embed);
    save("vectors.json", [...cache]);
    if (mode === "trial") {
      console.log(post.source, result);
      continue;
    }
    if (result.tags.length) await send({ source: post.source, ...result });
    console.log(
      new Date().toISOString(),
      post.source,
      body(post) ? result.tags.length : "no text",
    );
    state.seen.push(post.source);
    save("state.json", state);
  }
  if (mode === "watch") save("state.json", { ...state, etag });
}
try {
  await run();
} finally {
  await llama?.dispose();
}
