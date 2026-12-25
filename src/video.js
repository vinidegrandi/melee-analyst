import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const VIDEO = /\.(mkv|mp4|mov)$/i;
const FPS = 60;
const FIRST_FRAME = -123;
const MAX_SECONDS = 20;

function defaultFfmpeg() {
  try {
    const file = createRequire(import.meta.url)("ffmpeg-static");
    return file && fs.existsSync(file) ? file : undefined;
  } catch {
    return undefined; // dependência opcional que não instalou
  }
}

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
};
const missing = (message) => Object.assign(new Error(message), { status: 404 });

/** O OBS põe no nome do arquivo a hora local em que a gravação começou. */
function startFromName(name) {
  const m = name.match(/(\d{4})-(\d\d)-(\d\d)[ _T](\d\d)-(\d\d)-(\d\d)/);
  return m ? new Date(m[1], m[2] - 1, m[3], m[4], m[5], m[6]).getTime() : undefined;
}

/** Acha, nas gravações da tela que a própria pessoa fez, o momento de um trecho do replay e recorta. */
export class Recordings {
  constructor({ dataFolder, ffmpeg = defaultFfmpeg() }) {
    this.folder = path.join(dataFolder, "gravacoes");
    this.cuts = path.join(dataFolder, "cortes");
    this.startsFile = path.join(dataFolder, "gravacoes.json");
    this.offsetsFile = path.join(dataFolder, "ajustes.json");
    this.savedFile = path.join(dataFolder, "cortes.json");
    this.ffmpeg = ffmpeg;
    this.running = new Map();
    fs.mkdirSync(this.folder, { recursive: true });
    fs.mkdirSync(this.cuts, { recursive: true });
  }

  /** Hora exata em que uma gravação começou, em milissegundos. O nome do arquivo só tem os segundos. */
  noteStart(ms) {
    fs.writeFileSync(this.startsFile, JSON.stringify([...readJson(this.startsFile, []), ms].slice(-500)));
  }

  offset = (arquivo) => readJson(this.offsetsFile, {})[arquivo] ?? 0;

  adjust(arquivo, seconds) {
    const value = Math.max(-30, Math.min(30, Math.round((this.offset(arquivo) + seconds) * 100) / 100));
    fs.writeFileSync(this.offsetsFile, JSON.stringify({ ...readJson(this.offsetsFile, {}), [arquivo]: value }));
    return value;
  }

  find(from, to) {
    const starts = readJson(this.startsFile, []);
    for (const name of fs.readdirSync(this.folder).filter((f) => VIDEO.test(f))) {
      const file = path.join(this.folder, name);
      const named = startFromName(name);
      if (named === undefined) continue;
      const start = starts.find((ms) => Math.abs(ms - named) <= 2500) ?? named;
      if (start <= from && fs.statSync(file).mtimeMs >= to) return { file, start };
    }
    return undefined;
  }

  /** Só as gravações que o próprio coach começou: o nome é do OBS dele e a hora bate com a que ele anotou. */
  own() {
    const starts = readJson(this.startsFile, []);
    return fs.readdirSync(this.folder).filter((f) => /^\d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.mkv$/.test(f)).flatMap((name) => {
      const file = path.join(this.folder, name);
      const start = starts.find((ms) => Math.abs(ms - startFromName(name)) <= 2500);
      return start === undefined ? [] : [{ file, start, end: fs.statSync(file).mtimeMs }];
    });
  }

  moment = ({ arquivo, gameStart }, frame) => gameStart + ((frame - FIRST_FRAME) / FPS + this.offset(arquivo)) * 1000;
  source = (clip) => this.find(this.moment(clip, clip.from), this.moment(clip, clip.to));

  /** Lê o corte inteiro e confere se ele tem os quadros que deveria. */
  async check(file, frames) {
    const expected = Math.min(frames, MAX_SECONDS * FPS);
    const found = await new Promise((resolve, reject) => {
      execFile(this.ffmpeg, ["-v", "error", "-xerror", "-i", file, "-map", "0:v:0", "-f", "framemd5", "-"], { timeout: 120_000, windowsHide: true, maxBuffer: 1e7 }, (error, out, stderr) =>
        error || stderr ? reject(new Error("o vídeo não abre")) : resolve(out.split("\n").filter((line) => line && !line.startsWith("#")).length));
    }).catch((error) => {
      fs.rmSync(file, { force: true }); // para ser refeito na próxima vez
      throw error;
    });
    if (found < expected - 3) {
      fs.rmSync(file, { force: true });
      throw new Error("o vídeo está incompleto");
    }
  }

  /** Devolve o caminho do corte. `gameStart` é a hora em que a partida começou. */
  async cut({ arquivo, gameStart, from, to }) {
    if (!this.ffmpeg) throw missing("O cortador de vídeo não foi instalado.");
    const clip = { arquivo, gameStart, from, to };
    const key = `${arquivo}/${from}-${to}`;
    const recording = this.source(clip);
    if (!recording) {
      // A gravação já foi apagada, mas o corte ficou.
      const saved = this.cutFile(readJson(this.savedFile, {})[key] ?? "");
      if (saved) return saved;
      throw missing("Esta partida não tem gravação.");
    }
    const seconds = Math.min(MAX_SECONDS, (to - from + 1) / FPS);
    const skip = (this.moment(clip, from) - recording.start) / 1000;
    const id = crypto.createHash("sha256").update(JSON.stringify([recording.file, skip, seconds])).digest("hex").slice(0, 24);
    const out = path.join(this.cuts, `${id}.mp4`);
    if (fs.existsSync(out)) return this.remember(key, out);
    if (!this.running.has(id)) this.running.set(id, this.run(recording.file, skip, seconds, out).finally(() => this.running.delete(id)));
    await this.running.get(id);
    return this.remember(key, out);
  }

  remember(key, out) {
    const saved = readJson(this.savedFile, {});
    if (saved[key] !== path.basename(out)) {
      fs.writeFileSync(`${this.savedFile}.parcial`, JSON.stringify({ ...saved, [key]: path.basename(out) }));
      fs.renameSync(`${this.savedFile}.parcial`, this.savedFile);
    }
    return out;
  }

  /** Os cortes guardados, com o replay de onde cada um saiu. Só entram arquivos com o nome que esta classe dá. */
  clips() {
    const owner = new Map(Object.entries(readJson(this.savedFile, {})).map(([key, name]) => [name, key.slice(0, key.lastIndexOf("/"))]));
    return fs.readdirSync(this.cuts).filter((name) => this.cutFile(name))
      .map((name) => ({ name, arquivo: owner.get(name), madeAt: fs.statSync(path.join(this.cuts, name)).mtimeMs }));
  }

  deleteClip(name) {
    const file = this.cutFile(name);
    if (!file) return;
    fs.unlinkSync(file);
    const saved = Object.entries(readJson(this.savedFile, {})).filter(([, value]) => value !== name);
    fs.writeFileSync(`${this.savedFile}.parcial`, JSON.stringify(Object.fromEntries(saved)));
    fs.renameSync(`${this.savedFile}.parcial`, this.savedFile);
  }

  /** Espaço que as gravações e os cortes ocupam, em bytes. */
  size = (folder = this.folder) => fs.readdirSync(folder).reduce((total, name) => total + fs.statSync(path.join(folder, name)).size, 0);

  async run(file, skip, seconds, out) {
    const partial = `${out}.parcial`;
    const args = ["-v", "error", "-y", "-ss", skip.toFixed(3), "-i", file, "-t", seconds.toFixed(3),
      "-vf", "scale=-2:'min(720,ih)',fps=60", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p", "-threads", "2",
      "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-f", "mp4", partial];
    await new Promise((resolve, reject) => {
      const child = execFile(this.ffmpeg, args, { timeout: 120_000, windowsHide: true }, (error, _, stderr) =>
        error ? reject(new Error(`Não consegui cortar a gravação. ${stderr.trim().split("\n").at(-1) ?? ""}`.trim())) : resolve());
      // O jogo tem preferência sobre o corte.
      try {
        os.setPriority(child.pid, os.constants.priority.PRIORITY_LOW);
      } catch { /* já terminou */ }
    });
    fs.renameSync(partial, out);
  }

  /** Só entrega cortes feitos por esta classe. */
  cutFile(name) {
    const file = path.join(this.cuts, path.basename(name));
    return /^[0-9a-f]{24}\.mp4$/.test(name) && fs.existsSync(file) ? file : undefined;
  }
}
