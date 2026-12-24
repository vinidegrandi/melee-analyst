import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { setImmediate as nextTurn } from "node:timers/promises";
import { sameCode } from "./analyze.js";
import { buildReport, History } from "./coach.js";
import { Animations } from "./clip/animations.js";
import { buildClip } from "./clip/clip.js";
import { PlaybackDolphin } from "./clip/dolphin.js";
import { ROOT, saveConfig } from "./config.js";
import { characterMoves, charactersWithMoves } from "./moves.js";
import { listReplays, LiveWatcher } from "./live.js";

const PAGE = path.join(ROOT, "public", "index.html");
const BACKLOG = 200;

export async function startServer(config, { persist = saveConfig, dolphin } = {}) {
  const history = new History(config.pastaDados);
  const animations = new Animations(config.pastaDados);
  dolphin ??= new PlaybackDolphin({ dataFolder: config.pastaDados });
  const clients = new Set();
  const state = { vivo: undefined, importando: 0, codigos: {} };

  const view = () => {
    const games = history.list();
    return {
      codigo: config.codigo,
      pasta: config.pastaReplays,
      pastaExiste: fs.existsSync(config.pastaReplays),
      importando: state.importando,
      sugestoes: config.codigo ? [] : Object.entries(state.codigos).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c]) => c),
      vivo: state.vivo,
      ultima: games[0] && buildReport(games[0]),
      partidas: games.slice(0, 50).map((g) => ({
        arquivo: g.arquivo, data: g.data, fase: g.fase, resultado: g.resultado, contraCpu: g.contraCpu,
        eu: g.eu.personagem, oponente: g.oponente.personagem, nome: g.oponente.nome ?? g.oponente.codigo,
      })),
      geral: history.overview(config.codigo),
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
  watcher.on("vivo", (live) => {
    state.vivo = live;
    send("vivo", live);
  });
  watcher.on("fim", (file) => {
    if (history.has(file)) return;
    const result = analyze(file);
    console.log(result.ignorada ? `Partida ignorada: ${result.ignorada}.` : `Relatório pronto: ${result.eu.personagem} contra ${result.oponente.personagem}, ${result.resultado}.`);
    send("estado", view());
  });

  /** Só abre replays já analisados, procurados pelo nome dentro da pasta configurada. */
  const findClip = ({ arquivo, de, ate }) => {
    const game = history.games.get(arquivo);
    const found = game && listReplays(config.pastaReplays).find((r) => path.basename(r.file) === arquivo);
    const [from, to] = [Number(de), Number(ate)];
    if (!found) throw Object.assign(new Error("Não achei mais o arquivo deste replay."), { status: 404 });
    if (!Number.isInteger(from) || !Number.isInteger(to) || to <= from) throw Object.assign(new Error("trecho inválido"), { status: 400 });
    return { file: found.file, from, to, me: game.eu.indice };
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

  const server = http.createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch (error) {
      if (res.headersSent) return res.end();
      res.writeHead(error.status ?? 500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ erro: error.message }));
    }
  });

  async function handle(req, res) {
    const json = (status, body) => {
      res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    };
    // Só atende o próprio computador, mesmo que um site tente apontar um domínio para cá.
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    if (host !== "localhost" && host !== "127.0.0.1") return json(403, { erro: "acesso negado" });
    const url = new URL(req.url, "http://localhost");

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(fs.readFileSync(PAGE));
    }
    if (req.method === "GET" && url.pathname === "/eventos") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      res.write(`event: estado\ndata: ${JSON.stringify(view())}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    if (req.method === "GET" && url.pathname === "/partida") {
      const game = history.games.get(url.searchParams.get("arquivo"));
      return game ? json(200, buildReport(game)) : json(404, { erro: "partida não encontrada" });
    }
    if (req.method === "POST" && url.pathname === "/codigo") {
      const code = String((await readBody(req)).codigo ?? "").trim().toUpperCase();
      if (!/^[^\s#]{1,8}#\d{1,4}$/.test(code)) return json(400, { erro: "Use o formato ABCD#123." });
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
      return json(200, await buildClip({ ...findClip(Object.fromEntries(url.searchParams)), animations }));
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
  watcher.start();
  const imported = importBacklog();
  return {
    url: `http://localhost:${server.address().port}`,
    history,
    imported,
    close() {
      watcher.stop();
      for (const res of clients) res.end();
      server.close();
    },
  };
}

