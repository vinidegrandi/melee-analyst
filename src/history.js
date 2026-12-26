import fs from "node:fs";
import path from "node:path";
import { analyzeReplay, VERSION } from "./analyze.js";
import { buildReport, Games } from "./coach.js";
import { toMarkdown } from "./markdown.js";

/** Guarda a análise de cada partida em disco, para comparar uma com a outra. */
export class History extends Games {
  constructor(folder) {
    super();
    this.folder = path.join(folder, "partidas");
    fs.mkdirSync(this.folder, { recursive: true });
    this.skipped = new Set();
    this.unreadable = new Set();
    for (const file of fs.readdirSync(this.folder).filter((f) => f.endsWith(".json"))) {
      try {
        const game = JSON.parse(fs.readFileSync(path.join(this.folder, file), "utf8"));
        this.games.set(game.arquivo, game);
      } catch {
        console.error(`Unreadable analysis, redoing it: ${file}`);
      }
    }
  }

  has(file) {
    const name = path.basename(file);
    // Análise de uma versão antiga é refeita se o replay ainda existir. Se não existir, a antiga fica valendo.
    return this.games.get(name)?.versao === VERSION || this.skipped.has(name);
  }

  /** Já foi lida, e não há mais nada a tirar dela. */
  isSettled(file) {
    return this.has(file) && !this.unreadable.has(path.basename(file));
  }

  /** Analisa e guarda. Devolve a partida, ou o motivo de ter sido ignorada. */
  add(file, code) {
    const name = path.basename(file);
    const result = analyzeReplay(file, code);
    if (result.ignorada) {
      if (!result.semCodigo) this.skipped.add(name);
      return result;
    }
    const game = { arquivo: name, ...result, data: result.data ?? fs.statSync(file).mtime.toISOString() };
    this.games.set(name, game);
    const base = path.join(this.folder, name.replace(/\.slp$/i, ""));
    fs.writeFileSync(`${base}.json`, JSON.stringify(game));
    fs.writeFileSync(`${base}.md`, toMarkdown(buildReport(game)));
    return game;
  }
}
