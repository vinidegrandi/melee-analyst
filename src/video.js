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

  /** Devolve o caminho do corte. `gameStart` é a hora em que a partida começou. */
  async cut({ arquivo, gameStart, from, to }) {
    if (!this.ffmpeg) throw missing("O cortador de vídeo não foi instalado.");
    const at = (frame) => gameStart + ((frame - FIRST_FRAME) / FPS + this.offset(arquivo)) * 1000;
    const recording = this.find(at(from), at(to));
    if (!recording) throw missing("Esta partida não tem gravação.");
    const seconds = Math.min(MAX_SECONDS, (to - from + 1) / FPS);
    const skip = (at(from) - recording.start) / 1000;
    const id = crypto.createHash("sha256").update(JSON.stringify([recording.file, skip, seconds])).digest("hex").slice(0, 24);
    const out = path.join(this.cuts, `${id}.mp4`);
    if (fs.existsSync(out)) return out;
    if (!this.running.has(id)) this.running.set(id, this.run(recording.file, skip, seconds, out).finally(() => this.running.delete(id)));
    await this.running.get(id);
    return out;
  }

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
