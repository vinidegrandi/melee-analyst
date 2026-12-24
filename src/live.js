import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { SlippiGame } from "@slippi/slippi-js/node";
import { findMe, readSetup } from "./analyze.js";

const RECENT_MS = 30_000;
// Folga para uma pausa longa em partida local não ser confundida com o Slippi ter fechado.
const STALE_MS = 120_000;

/** Procura replays na pasta e nas subpastas mensais. "Spectate" guarda partidas de outras pessoas. */
export function listReplays(folder) {
  const out = [];
  const visit = (dir, depth) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < 2 && entry.name.toLowerCase() !== "spectate") visit(full, depth + 1);
      } else if (entry.name.toLowerCase().endsWith(".slp")) {
        try {
          const { mtimeMs, size } = fs.statSync(full);
          out.push({ file: full, mtimeMs, size });
        } catch {
          // O arquivo sumiu entre a listagem e a leitura.
        }
      }
    }
  };
  visit(folder, 0);
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function snapshot(game, code) {
  const setup = readSetup(game);
  if (!setup) return undefined;
  const latest = game.getLatestFrame();
  const me = findMe(setup.jogadores, code);
  const stats = setup.umContraUm ? game.getStats() : undefined;
  return {
    fase: setup.fase,
    segundo: Math.max(0, Math.floor((latest?.frame ?? 0) / 60)),
    jogadores: setup.jogadores.map((p) => {
      const post = latest?.players[p.indice]?.post;
      const actions = stats?.actionCounts.find((a) => a.playerIndex === p.indice);
      const overall = stats?.overall.find((o) => o.playerIndex === p.indice);
      const lc = actions?.lCancelCount;
      return {
        ...p,
        voce: p === me,
        vidas: post?.stocksRemaining,
        percentual: post ? Math.round(post.percent) : undefined,
        aberturas: overall?.conversionCount,
        dano: overall ? Math.round(overall.totalDamage) : undefined,
        lcancel: lc && lc.success + lc.fail ? lc.success / (lc.success + lc.fail) : undefined,
      };
    }),
  };
}

/** Emite "vivo" enquanto a partida acontece e "fim" quando o arquivo está completo. */
export class LiveWatcher extends EventEmitter {
  constructor({ folder, getCode, isKnown = () => false, intervalMs = 1000 }) {
    super();
    Object.assign(this, { folder, getCode, isKnown, intervalMs, current: undefined, finished: new Set() });
  }

  start() {
    // O que já existia antes de abrir o coach é tratado como histórico.
    this.startedAt = Date.now() - RECENT_MS;
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  stop() {
    clearInterval(this.timer);
  }

  tick() {
    const newest = listReplays(this.folder).find((r) => r.mtimeMs >= this.startedAt && !this.finished.has(r.file) && !this.isKnown(r.file));
    if (this.current && newest?.file !== this.current.file) this.finish(this.current.file);
    if (!newest) return;
    if (!this.current) {
      this.current = { file: newest.file, size: -1, game: new SlippiGame(newest.file, { processOnTheFly: true }) };
    }
    if (newest.size === this.current.size) {
      // O Slippi fechou no meio: o arquivo parou de crescer sem marcar o fim.
      if (Date.now() - newest.mtimeMs > STALE_MS) this.finish(newest.file);
      return;
    }
    this.current.size = newest.size;
    try {
      const view = snapshot(this.current.game, this.getCode());
      if (view) this.emit("vivo", view);
      if (this.current.game.getGameEnd()) this.finish(newest.file);
    } catch (error) {
      // No começo o arquivo ainda não tem o cabeçalho inteiro; recomeça na próxima leitura.
      this.current = undefined;
      this.lastError = error;
    }
  }

  finish(file) {
    this.finished.add(file);
    this.current = undefined;
    this.emit("vivo", undefined);
    // Dá tempo para o Slippi gravar os dados finais do arquivo.
    setTimeout(() => this.emit("fim", file), 1500);
  }
}
