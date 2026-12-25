import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { buildReport, reportClips } from "./coach.js";
import { pack, unpack } from "./package.js";

const MAX_VIDEOS = 16;
const RECENT = 20;
/** Todos os relatórios, sem vídeo, em um arquivo só. */
export const HISTORY_FILE = "Progresso.coach";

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
  constructor({ folder, dataFolder, recordings, listGames, findReplay, getCode, isBusy, isOld = () => false }) {
    Object.assign(this, { folder, recordings, listGames, findReplay, getCode, isBusy, isOld, droppedFile: path.join(dataFolder, "nuvem-sem-video.json"), enabled: false, queue: [] });
  }

  enable(games) {
    this.enabled = true;
    fs.mkdirSync(this.folder, { recursive: true });
    for (const game of games.slice(0, RECENT)) if (!fs.existsSync(path.join(this.folder, packageName(game)))) this.queue.push(game);
    this.wake();
  }

  disable() {
    this.enabled = false;
    this.queue = [];
  }

  add(game) {
    if (!this.enabled) return;
    this.queue = this.queue.filter((g) => g.arquivo !== game.arquivo).concat(game);
    this.wake();
  }

  wake() {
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
    try {
      if (this.enabled) this.saveHistory();
    } catch (error) {
      console.error(`Não consegui copiar o histórico para a nuvem: ${error.message}`);
    }
  }

  async save(game) {
    const replay = this.findReplay(game.arquivo);
    if (!replay) return;
    const videos = [];
    const clips = this.isOld(Date.parse(game.data)) ? [] : reportClips(buildReport(game)).slice(0, MAX_VIDEOS);
    for (const { de, ate } of clips) {
      const file = await this.recordings.cut({ arquivo: game.arquivo, gameStart: Date.parse(game.data), from: de, to: ate }).catch(() => undefined);
      if (file) videos.push({ de, ate, bytes: fs.readFileSync(file) });
    }
    this.write(packageName(game), { codigo: this.getCode(), arquivo: game.arquivo, data: game.data, replay: fs.readFileSync(replay), videos });
  }

  write(name, content) {
    const out = path.join(this.folder, name);
    // A nuvem só vê o arquivo pronto.
    fs.writeFileSync(`${out}.parcial`, pack(content));
    fs.renameSync(`${out}.parcial`, out);
  }

  saveHistory() {
    const games = this.listGames();
    if (!games.length) return;
    this.write(HISTORY_FILE, { tipo: "historico", codigo: this.getCode(), replay: zlib.gzipSync(JSON.stringify(games)), videos: [] });
  }

  /** Refaz, sem os vídeos, os arquivos que esta classe criou para estas partidas. Cada um só precisa ser aberto uma vez. */
  async dropVideos(games) {
    if (!this.enabled) return;
    const done = new Set(fs.existsSync(this.droppedFile) ? JSON.parse(fs.readFileSync(this.droppedFile, "utf8")) : []);
    const before = done.size;
    for (const game of games) {
      if (this.isBusy()) break;
      const name = packageName(game);
      const file = path.join(this.folder, name);
      if (done.has(name) || !fs.existsSync(file)) continue;
      try {
        const bytes = fs.readFileSync(file);
        const packed = unpack(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
        if (packed?.arquivo !== game.arquivo) continue;
        if (packed.videos.length) {
          const { versao, ...content } = packed;
          this.write(name, { ...content, videos: [] });
        }
        done.add(name);
      } catch (error) {
        console.error(`Não consegui tirar os vídeos de ${name}: ${error.message}`);
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
    if (done.size > before) fs.writeFileSync(this.droppedFile, JSON.stringify([...done]));
  }
}
