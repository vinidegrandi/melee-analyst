import fs from "node:fs";
import path from "node:path";
import { buildReport, reportClips } from "./coach.js";

export const DEFAULT_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

/** Apaga as gravações antigas que o próprio coach fez, mas só depois de guardar e conferir os cortes delas. */
export class Cleanup {
  constructor({ recordings, history, listReplays, getCode, isBusy, days = DEFAULT_DAYS }) {
    Object.assign(this, { recordings, history, listReplays, getCode, isBusy, days });
  }

  start() {
    const tick = () => this.run().catch((error) => console.error(`Não consegui limpar as gravações: ${error.message}`));
    tick();
    this.timer = setInterval(tick, 60 * 60 * 1000);
    this.timer.unref();
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
  }

  /** Uma limpeza por vez. Devolve os nomes do que apagou. */
  run(now = Date.now()) {
    this.running ??= this.clean(now).finally(() => (this.running = undefined));
    return this.running;
  }

  async clean(now) {
    const deleted = [];
    // Sem o código não dá para saber quais partidas são da pessoa, então nada é apagado.
    if (!this.days || !this.getCode()) return deleted;
    for (const recording of this.recordings.own()) {
      if (now - recording.end < this.days * DAY) continue;
      const reason = await this.keepReason(recording);
      // O prazo ou o código podem ter mudado durante a conferência.
      if (this.stopped || !this.days || now - recording.end < this.days * DAY) break;
      if (reason) {
        console.log(`Guardei a gravação ${path.basename(recording.file)}: ${reason}.`);
        continue;
      }
      try {
        fs.unlinkSync(recording.file);
        deleted.push(path.basename(recording.file));
        console.log(`Apaguei a gravação ${path.basename(recording.file)}. Os cortes dela estão guardados.`);
      } catch (error) {
        console.error(`Não consegui apagar ${path.basename(recording.file)}: ${error.message}`);
      }
    }
    return deleted;
  }

  /** O que ainda depende desta gravação, ou undefined se ela já pode ser apagada. */
  async keepReason(recording) {
    const replays = this.listReplays();
    if (!replays) return "não achei a pasta de replays";
    const during = replays.filter((r) => r.mtimeMs >= recording.start && r.mtimeMs <= recording.end + 60_000);
    if (during.some((r) => !this.history.isSettled(r.file))) return "há uma partida dela que ainda não foi analisada";
    for (const game of this.history.list()) {
      const gameStart = Date.parse(game.data);
      if (gameStart > recording.end || gameStart + game.duracao * 1000 + 10_000 < recording.start) continue;
      for (const { de, ate } of reportClips(buildReport(game))) {
        if (this.stopped || this.isBusy()) return "há uma partida em andamento, vou tentar depois";
        const clip = { arquivo: game.arquivo, gameStart, from: de, to: ate };
        // Um trecho que esta gravação não pegou não depende dela.
        if (this.recordings.source(clip)?.file !== recording.file) continue;
        try {
          await this.recordings.check(await this.recordings.cut(clip), ate - de + 1);
        } catch (error) {
          return `um corte de ${game.arquivo} não ficou bom (${error.message})`;
        }
      }
    }
    return undefined;
  }
}
