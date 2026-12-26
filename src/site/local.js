import { analyzeReplay, readCode, sameCode, VERSION } from "../analyze.js";
import { buildClip } from "../clip/clip.js";
import { buildReport, Games } from "../coach.js";
import { readingGuide } from "../guide.js";
import { stageGuide } from "../stages.js";
import { unpack } from "../package.js";
import { characterMoves, charactersWithMoves } from "../moves.js";

// A versão publicada do coach: responde no próprio aparelho o que, no computador, o servidor responde.
const events = new EventTarget();
const games = new Games();
let code, message, example, videoUrl;
// Análises que vieram do arquivo de histórico do computador, sem replay nem vídeo.
let past = [];
let codes = new Set();

const store = new Promise((resolve, reject) => {
  const opening = indexedDB.open("coach", 2);
  opening.onupgradeneeded = () => {
    for (const name of ["replays", "ajustes", "videos"]) {
      if (!opening.result.objectStoreNames.contains(name)) opening.result.createObjectStore(name);
    }
  };
  opening.onsuccess = () => resolve(opening.result);
  opening.onerror = () => reject(opening.error);
});
const run = async (name, mode, action) => {
  const db = await store;
  return new Promise((resolve, reject) => {
    const request = action(db.transaction(name, mode).objectStore(name));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};
const read = (name, key) => run(name, "readonly", (s) => s.get(key));
const write = (name, key, value) => run(name, "readwrite", (s) => s.put(value, key));

const emit = (type, data) => events.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) }));
function emitState() {
  const own = example
    ? { ultima: buildReport(example.partida), partidas: [], exemplo: true }
    : games.summary(code);
  emit("estado", { codigo: code, sugestoes: code ? [] : [...codes].slice(0, 6), importando: 0, aviso: message, ...own });
}

/** Analisa um replay já guardado. Devolve o motivo quando não dá para usar. */
function analyze(name, { bytes, date }) {
  let result;
  try {
    result = analyzeReplay(bytes, code);
  } catch {
    return "it is not a Slippi replay I can read";
  }
  if (result.semCodigo) {
    for (const p of result.jogadores) if (p.codigo) codes.add(p.codigo);
    return undefined;
  }
  if (result.ignorada) return result.ignorada;
  games.games.set(name, { arquivo: name, ...result, data: result.data ?? date });
  return undefined;
}

async function addHistory(bytes) {
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  past = [...new Map([...past, ...JSON.parse(text)].map((g) => [g.arquivo, g])).values()];
  await write("ajustes", "historico", past);
}

/** O que foi lido de um replay neste aparelho vale mais que a cópia do histórico. */
function includePast() {
  for (const game of past) if (!games.games.has(game.arquivo) && (!game.eu.codigo || sameCode(game.eu.codigo, code))) games.games.set(game.arquivo, game);
}

async function open(files) {
  example = undefined;
  const problems = [];
  let saved = true;
  for (const [i, file] of files.entries()) {
    message = `Reading ${i + 1} of ${files.length}…`;
    emitState();
    await new Promise((resolve) => setTimeout(resolve));
    let name = file.name;
    let replay = { bytes: await file.arrayBuffer(), date: new Date(file.lastModified).toISOString() };
    let problem;
    try {
      // Arquivo que o coach do computador deixou na nuvem: traz o replay, os cortes e o código da pessoa.
      const packed = unpack(replay.bytes);
      if (packed) {
        name = packed.arquivo;
        const isHistory = packed.tipo === "historico";
        replay = { bytes: packed.replay, date: packed.data };
        if (!code && packed.codigo) {
          code = readCode(packed.codigo);
          await write("ajustes", "codigo", code).catch(() => {});
          await reanalyzeAll();
        }
        if (isHistory) {
          await addHistory(packed.replay).catch((error) => {
            if (!past.length) throw error;
            saved = false;
          });
          includePast();
          continue;
        }
        for (const { de, ate, bytes } of packed.videos) {
          const key = `${name}/${de}-${ate}`;
          videos.set(key, bytes);
          await write("videos", key, bytes).then(() => videos.delete(key), () => (saved = false));
        }
      }
      problem = analyze(name, replay);
    } catch (error) {
      problem = error.message;
    }
    if (problem) {
      problems.push(`${file.name}: ${problem}.`);
      continue;
    }
    memory.set(name, replay);
    await write("replays", name, replay).catch(() => (saved = false));
  }
  const ok = files.length - problems.length;
  message = [
    ok && `${ok === 1 ? "1 file opened" : `${ok} files opened`}.`,
    ok && !code && "You still need to enter your Slippi code, above.",
    !saved && "The browser did not allow saving, so they disappear when you close the page.",
    ...problems,
  ].filter(Boolean).join(" ");
  emitState();
}

// Replays desta visita, caso o navegador não deixe guardar.
const memory = new Map();
const videos = new Map();

async function reanalyzeAll() {
  games.games.clear();
  codes = new Set();
  past = (await read("ajustes", "historico").catch(() => undefined)) ?? past;
  const names = await run("replays", "readonly", (s) => s.getAllKeys()).catch(() => []);
  for (const name of new Set([...names, ...memory.keys()])) analyze(name, memory.get(name) ?? (await read("replays", name)));
  includePast();
}

async function clear() {
  await run("replays", "readwrite", (s) => s.clear()).catch(() => {});
  await run("ajustes", "readwrite", (s) => s.clear()).catch(() => {});
  await run("videos", "readwrite", (s) => s.clear()).catch(() => {});
  memory.clear();
  videos.clear();
  past = [];
  games.games.clear();
  codes = new Set();
  code = undefined;
  message = "Everything was deleted from this device.";
  emitState();
}

async function answer(url, { method = "GET", body } = {}) {
  const { pathname, searchParams } = new URL(url, "http://local");
  const query = Object.fromEntries(searchParams);
  if (pathname === "/golpes") return { personagens: charactersWithMoves(), golpes: characterMoves(query.personagem) };
  if (pathname === "/partidas") return games.index();
  if (pathname === "/guia") return readingGuide();
  if (pathname === "/fases") return stageGuide();
  if (pathname === "/confronto") {
    const report = games.confront(code, query.eu, query.oponente);
    if (report) return report;
  }
  if (pathname === "/partida" && games.games.has(query.arquivo)) return buildReport(games.games.get(query.arquivo));
  if (pathname === "/clipe") {
    if (example) return example.clipes[`${query.de}-${query.ate}`];
    const replay = memory.get(query.arquivo) ?? (await read("replays", query.arquivo));
    if (!replay) throw new Error("This report came from the history, without the replay. To see the clip, open this match's file too.");
    return buildClip({ file: replay.bytes, from: Number(query.de), to: Number(query.ate), me: games.games.get(query.arquivo).eu.indice });
  }
  if (pathname === "/video") {
    const key = `${query.arquivo}/${query.de}-${query.ate}`;
    const bytes = example ? undefined : videos.get(key) ?? (await read("videos", key).catch(() => undefined));
    if (!bytes) throw new Error("This match has no recording.");
    URL.revokeObjectURL(videoUrl);
    videoUrl = URL.createObjectURL(new Blob([bytes], { type: "video/mp4" }));
    return { url: videoUrl };
  }
  if (pathname === "/codigo" && method === "POST") {
    const next = readCode(JSON.parse(body).codigo);
    if (!next) throw new Error("Use the format ABCD#123.");
    if (!sameCode(next, code)) {
      code = next;
      message = undefined;
      await write("ajustes", "codigo", code).catch(() => {});
      await reanalyzeAll();
      emitState();
    }
    return { codigo: code };
  }
  throw new Error("not found");
}

window.coachLocal = {
  events,
  open,
  clear,
  async ask(url, options) {
    try {
      const body = await answer(url, options);
      return { ok: true, json: async () => body };
    } catch (error) {
      return { ok: false, json: async () => ({ erro: error.message }) };
    }
  },
  async example() {
    const loaded = await (await fetch("exemplo.json")).json();
    if (loaded.partida.versao !== VERSION) throw new Error("outdated sample");
    example = loaded;
    emitState();
  },
};

addEventListener("DOMContentLoaded", async () => {
  emit("aparelho", { celular: true });
  code = await read("ajustes", "codigo").catch(() => undefined);
  await reanalyzeAll();
  emitState();
});
