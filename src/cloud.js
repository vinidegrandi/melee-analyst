import fs from "node:fs";
import path from "node:path";
import { buildReport, reportClips } from "./coach.js";
import { pack } from "./package.js";

const MAX_VIDEOS = 16;
const RECENT = 20;

/** A pasta do coach dentro do OneDrive da própria pessoa, se o OneDrive existir neste computador. */
export function cloudFolder(env = process.env) {
  const base = env.OneDriveConsumer || env.OneDrive;
  return base && fs.existsSync(base) ? path.join(base, "Coach de Melee") : undefined;
}

export function packageName(game) {
  const d = new Date(game.data);
  const two = (n) => String(n).padStart(2, "0");
  const when = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}h${two(d.getMinutes())}m${two(d.getSeconds())}`;
  return `${when} ${game.eu.personagem} contra ${game.oponente.personagem}, ${game.resultado}.coach`.replace(/[\\/:*?"<>|]/g, "");
}

/** Copia para a nuvem da pessoa um arquivo por partida. Fica desligado até ela pedir, e só trabalha entre partidas. */
export class CloudCopy {
  constructor({ folder, recordings, findReplay, getCode, isBusy }) {
    Object.assign(this, { folder, recordings, findReplay, getCode, isBusy, enabled: false, queue: [] });
  }

  enable(games) {
    this.enabled = true;
    fs.mkdirSync(this.folder, { recursive: true });
    for (const game of games.slice(0, RECENT)) if (!fs.existsSync(path.join(this.folder, packageName(game)))) this.add(game);
  }

  disable() {
    this.enabled = false;
    this.queue = [];
  }

  add(game) {
    if (!this.enabled) return;
    this.queue = this.queue.filter((g) => g.arquivo !== game.arquivo).concat(game);
    this.working ??= this.work().finally(() => (this.working = undefined));
  }

  async work() {
    while (this.queue.length) {
      if (this.isBusy()) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      const game = this.queue.shift();
      try {
        await this.save(game);
      } catch (error) {
        console.error(`Não consegui copiar ${game.arquivo} para a nuvem: ${error.message}`);
      }
    }
  }

  async save(game) {
    const replay = this.findReplay(game.arquivo);
    if (!replay) return;
    const videos = [];
    for (const { de, ate } of reportClips(buildReport(game)).slice(0, MAX_VIDEOS)) {
      const file = await this.recordings.cut({ arquivo: game.arquivo, gameStart: Date.parse(game.data), from: de, to: ate }).catch(() => undefined);
      if (file) videos.push({ de, ate, bytes: fs.readFileSync(file) });
    }
    const out = path.join(this.folder, packageName(game));
    // A nuvem só vê o arquivo pronto.
    fs.writeFileSync(`${out}.parcial`, pack({ codigo: this.getCode(), arquivo: game.arquivo, data: game.data, replay: fs.readFileSync(replay), videos }));
    fs.renameSync(`${out}.parcial`, out);
  }
}
