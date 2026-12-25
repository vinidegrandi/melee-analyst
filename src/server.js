import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { setImmediate as nextTurn } from "node:timers/promises";
import { readCode, sameCode } from "./analyze.js";
import { buildReport } from "./coach.js";
import { History } from "./history.js";
import { buildClip } from "./clip/clip.js";
import { PlaybackDolphin } from "./clip/dolphin.js";
import { ROOT, saveConfig } from "./config.js";
import { characterMoves, charactersWithMoves } from "./moves.js";
import { readingGuide } from "./guide.js";
import { stageGuide } from "./stages.js";
import { listReplays, LiveWatcher } from "./live.js";
import { Cleanup } from "./cleanup.js";
import { CloudCopy, cloudFolder } from "./cloud.js";
import { Recorder } from "./recorder.js";
import { Recordings } from "./video.js";
import { PhoneAccess } from "./phone.js";

const PAGE = path.join(ROOT, "public", "index.html");
const FONT = path.join(ROOT, "public", "saira-condensed-800.woff2");
const BACKLOG = 200;

/** Vídeo com suporte a pedir só um pedaço, que os navegadores usam para avançar e voltar. */
function sendVideo(req, res, file) {
  const { size } = fs.statSync(file);
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
  const start = m ? Number(m[1]) : 0;
  const end = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end) return res.writeHead(416, { "content-range": `bytes */${size}` }).end();
  res.writeHead(m ? 206 : 200, {
    "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": end - start + 1,
    ...(m && { "content-range": `bytes ${start}-${end}/${size}` }),
  });
  fs.createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
}

export async function startServer(config, { persist = saveConfig, dolphin, addresses, recorder, cloud = cloudFolder() } = {}) {
  const history = new History(config.pastaDados);
  dolphin ??= new PlaybackDolphin({ dataFolder: config.pastaDados });
  const recordings = new Recordings({ dataFolder: config.pastaDados });
  if (config.gravar) recorder ??= new Recorder({ videos: recordings.folder, onStart: (ms) => recordings.noteStart(ms) });
  const clients = new Set();
  const state = { vivo: undefined, importando: 0, codigos: {} };

  const gigabytes = (folder) => Math.round(recordings.size(folder) / 1e8) / 10;
  const view = () => {
    return {
      codigo: config.codigo,
      pasta: config.pastaReplays,
      pastaExiste: fs.existsSync(config.pastaReplays),
      importando: state.importando,
      sugestoes: config.codigo ? [] : Object.entries(state.codigos).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c]) => c),
      vivo: state.vivo,
      gravacao: recorder?.state,
      gravacoes: { dias: cleanup.days, gb: gigabytes(recordings.folder), diasCortes: cleanup.clipDays, gbCortes: gigabytes(recordings.cuts) },
      ...history.summary(config.codigo),
    };
  };
  const send = (type, data) => {
    for (const res of clients) res.write(`event: ${type}\ndata: ${JSON.stringify(data ?? null)}\n\n`);
  };

  const analyze = (file) => {
    try {
      const result = history.add(file, config.codigo);
      if (result.semCodigo) {
        for (const p of result.jogadores) if (p.codigo) state.codigos[p.codigo] = (state.codigos[p.codigo] ?? 0) + 1;
      }
      return result;
    } catch (error) {
      history.skipped.add(path.basename(file));
      history.unreadable.add(path.basename(file));
      return { ignorada: `não consegui ler o replay (${error.message})` };
    }
  };

  let importing = false;
  const importBacklog = async () => {
    if (importing) return;
    importing = true;
    state.codigos = {};
    const pending = listReplays(config.pastaReplays)
      .filter((r) => !history.has(r.file) && r.file !== watcher.current?.file)
      .slice(0, BACKLOG);
    state.importando = pending.length;
    send("estado", view());
    for (const { file } of pending) {
      analyze(file);
      state.importando--;
      await nextTurn();
    }
    importing = false;
    send("estado", view());
  };

  const watcher = new LiveWatcher({ folder: config.pastaReplays, getCode: () => config.codigo, isKnown: (file) => history.has(file) });
  const replayFile = (arquivo) => listReplays(config.pastaReplays).find((r) => path.basename(r.file) === arquivo)?.file;
  const copies = new CloudCopy({
    folder: cloud, dataFolder: config.pastaDados, listGames: () => history.list(), isOld: (time) => cleanup.isOld(time), recordings, findReplay: replayFile, getCode: () => config.codigo, isBusy: () => Boolean(state.vivo),
  });
  const cleanup = new Cleanup({
    recordings, history, days: config.diasGravacao, clipDays: config.diasCortes, cloud: copies, getCode: () => config.codigo, isBusy: () => Boolean(state.vivo) || importing,
    listReplays: () => (fs.existsSync(config.pastaReplays) ? listReplays(config.pastaReplays) : undefined),
  });
  recorder?.on("estado", () => send("estado", view()));
  watcher.on("vivo", (live) => {
    state.vivo = live;
    send("vivo", live);
  });
  watcher.on("fim", (file) => {
    if (history.has(file)) return;
    const result = analyze(file);
    console.log(result.ignorada ? `Partida ignorada: ${result.ignorada}.` : `Relatório pronto: ${result.eu.personagem} contra ${result.oponente.personagem}, ${result.resultado}.`);
    if (!result.ignorada) copies.add(result);
    send("estado", view());
  });

  /** Só abre replays já analisados, procurados pelo nome dentro da pasta configurada. */
  const findClip = ({ arquivo, de, ate }) => {
    const game = history.games.get(arquivo);
    const file = game && replayFile(arquivo);
    const [from, to] = [Number(de), Number(ate)];
    if (!file) throw Object.assign(new Error("Não achei mais o arquivo deste replay."), { status: 404 });
    if (!Number.isInteger(from) || !Number.isInteger(to) || to <= from) throw Object.assign(new Error("trecho inválido"), { status: 400 });
    return { file, from, to, me: game.eu.indice };
  };

  async function readBody(req) {
    // Um site de fora não consegue mandar JSON para cá sem passar pela checagem do navegador.
    if (req.headers["content-type"] !== "application/json") throw Object.assign(new Error("envie JSON"), { status: 415 });
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 1000) throw Object.assign(new Error("grande demais"), { status: 413 });
    }
    try {
      return JSON.parse(body);
    } catch {
      throw Object.assign(new Error("JSON inválido"), { status: 400 });
    }
  }

  const respond = async (req, res, origin) => {
    try {
      await handle(req, res, origin);
    } catch (error) {
      if (res.headersSent) return res.end();
      res.writeHead(error.status ?? 500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ erro: error.message }));
    }
  };
  const server = http.createServer((req, res) => {
    // Só atende o próprio computador, mesmo que um site tente apontar um domínio para cá.
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    if (host === "localhost" || host === "127.0.0.1") return respond(req, res, { phone: false });
    res.writeHead(403).end();
  });

  async function handle(req, res, { phone }) {
    const json = (status, body) => {
      res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url, "http://localhost");

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(fs.readFileSync(PAGE));
    }
    if (req.method === "GET" && url.pathname === "/fonte.woff2") {
      res.writeHead(200, { "content-type": "font/woff2", "cache-control": "max-age=86400" });
      return res.end(fs.readFileSync(FONT));
    }
    if (req.method === "GET" && url.pathname === "/eventos") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      res.write(`event: aparelho\ndata: ${JSON.stringify({ celular: phone })}\n\n`);
      res.write(`event: estado\ndata: ${JSON.stringify(view())}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    if (req.method === "GET" && url.pathname === "/partidas") return json(200, history.index());
    if (req.method === "GET" && url.pathname === "/guia") return json(200, readingGuide());
    if (req.method === "GET" && url.pathname === "/fases") return json(200, stageGuide());
    if (req.method === "GET" && url.pathname === "/confronto") {
      const report = history.confront(config.codigo, url.searchParams.get("eu"), url.searchParams.get("oponente"));
      return report ? json(200, report) : json(404, { erro: "Você ainda não tem partidas deste confronto." });
    }
    if (req.method === "GET" && url.pathname === "/partida") {
      const game = history.games.get(url.searchParams.get("arquivo"));
      return game ? json(200, buildReport(game)) : json(404, { erro: "partida não encontrada" });
    }
    if (req.method === "POST" && url.pathname === "/codigo") {
      const code = readCode((await readBody(req)).codigo);
      if (!code) return json(400, { erro: "Use o formato ABCD#123." });
      if (!sameCode(code, config.codigo)) {
        config.codigo = code;
        persist({ codigo: code });
        importBacklog();
      }
      return json(200, { codigo: code });
    }
    if (req.method === "GET" && url.pathname === "/golpes") {
      return json(200, { personagens: charactersWithMoves(), golpes: characterMoves(url.searchParams.get("personagem") ?? "") });
    }
    if (req.method === "GET" && url.pathname === "/clipe") {
      return json(200, buildClip(findClip(Object.fromEntries(url.searchParams))));
    }
    if (req.method === "GET" && url.pathname === "/video") {
      const query = Object.fromEntries(url.searchParams);
      const { from, to } = findClip(query);
      const file = await recordings.cut({ arquivo: query.arquivo, gameStart: Date.parse(history.games.get(query.arquivo).data), from, to });
      return json(200, { url: `/corte/${path.basename(file)}`, ajuste: recordings.offset(query.arquivo) });
    }
    if (req.method === "GET" && url.pathname.startsWith("/corte/")) {
      const file = recordings.cutFile(url.pathname.slice("/corte/".length));
      return file ? sendVideo(req, res, file) : json(404, { erro: "não encontrado" });
    }
    if (req.method === "POST" && url.pathname === "/gravacoes") {
      const { dias = cleanup.days, diasCortes = cleanup.clipDays } = await readBody(req);
      if (![dias, diasCortes].every((n) => Number.isInteger(n) && n >= 0 && n <= 365)) return json(400, { erro: "prazo inválido" });
      cleanup.days = dias;
      cleanup.clipDays = diasCortes;
      persist({ diasGravacao: dias, diasCortes });
      send("estado", view());
      return json(200, { dias, diasCortes });
    }
    if (req.method === "POST" && url.pathname === "/ajuste") {
      const { arquivo, segundos } = await readBody(req);
      if (!history.games.has(arquivo) || !Number.isFinite(segundos)) return json(400, { erro: "ajuste inválido" });
      const { minhasMortes, minhasKills, data } = history.games.get(arquivo);
      const recorded = [...minhasMortes, ...minhasKills].some(({ trecho }) => recordings.source({ arquivo, gameStart: Date.parse(data), from: trecho.de, to: trecho.ate }));
      if (!recorded) return json(409, { erro: "A gravação desta partida já foi apagada, então o corte não pode mais mudar." });
      const ajuste = recordings.adjust(arquivo, segundos);
      copies.add(history.games.get(arquivo));
      return json(200, { ajuste });
    }
    const cloudInfo = () => ({ disponivel: Boolean(cloud), ligado: copies.enabled, pasta: cloud });
    if (!phone && req.method === "GET" && url.pathname === "/nuvem") return json(200, cloudInfo());
    if (!phone && req.method === "POST" && url.pathname === "/nuvem") {
      const { ligado } = await readBody(req);
      if (ligado && !cloud) return json(400, { erro: "Não achei o OneDrive neste computador." });
      if (ligado) copies.enable(history.list());
      else copies.disable();
      persist({ nuvem: Boolean(ligado) });
      return json(200, cloudInfo());
    }
    if (!phone && req.method === "GET" && url.pathname === "/celular") return json(200, phoneAccess.info());
    if (!phone && req.method === "POST" && url.pathname === "/celular") {
      const { ligado } = await readBody(req);
      if (ligado) await phoneAccess.start();
      else phoneAccess.stop();
      persist({ celular: ligado ? phoneAccess.key : undefined });
      return json(200, phoneAccess.info());
    }
    if (req.method === "POST" && url.pathname === "/abrir-no-jogo") {
      await dolphin.play(findClip(await readBody(req)));
      return json(200, { ok: true });
    }
    json(404, { erro: "não encontrado" });
  }

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.porta, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  const phoneAccess = new PhoneAccess({ port: config.porta && port + 1, handle: respond, addresses });
  if (config.celular) {
    await phoneAccess.start(config.celular).catch((error) => console.error(`O acesso pelo celular não abriu: ${error.message}`));
  }
  watcher.start();
  const imported = importBacklog().then(() => {
    if (config.nuvem && cloud) copies.enable(history.list());
    cleanup.start();
  });
  recorder?.start();
  return {
    url: `http://localhost:${port}`,
    history,
    imported,
    copies,
    async close() {
      watcher.stop();
      cleanup.stop();
      for (const res of clients) res.end();
      phoneAccess.stop();
      server.close();
      await recorder?.stop();
    },
  };
}

