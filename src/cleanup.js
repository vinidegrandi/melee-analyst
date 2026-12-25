import fs from "node:fs";
import path from "node:path";
import { buildReport, reportClips } from "./coach.js";

export const DEFAULT_DAYS = 7;
export const DEFAULT_CLIP_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

/**
 * Libera espaço em dois passos. As gravações inteiras saem primeiro, só depois de guardar e conferir os cortes delas.
 * Mais tarde saem os cortes. Os relatórios e os replays nunca são apagados.
 */
export class Cleanup {
  constructor({ recordings, history, listReplays, getCode, isBusy, days = DEFAULT_DAYS, clipDays = DEFAULT_CLIP_DAYS, cloud }) {
    Object.assign(this, { recordings, history, listReplays, getCode, isBusy, days, clipDays, cloud });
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
    this.running ??= this.clean(now).then(async (deleted) => {
      await this.cleanClips(now);
      return deleted;
    }).finally(() => (this.running = undefined));
    return this.running;
  }

  async clean(now) {
    const deleted = [];
    // Sem o código não dá para saber quais partidas são da pessoa, então nada é apagado.
    if (!this.days || !this.getCode()) return deleted;
    for (const recording of this.recordings.own()) {
      if (now - recording.end < this.days * DAY) continue;
      const reason = await this.keepReason(recording, now);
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

  isOld = (time, now = Date.now()) => Boolean(this.clipDays) && now - time >= this.clipDays * DAY;

  /** Apaga os cortes das partidas antigas, aqui e na cópia da nuvem. */
  async cleanClips(now) {
    if (!this.clipDays || this.stopped || this.isBusy()) return;
    const old = (game) => this.isOld(Date.parse(game.data), now);
    for (const { name, arquivo, madeAt } of this.recordings.clips()) {
      // Um corte refeito há pouco pode estar aberto na tela.
      if (now - madeAt < DAY) continue;
      const game = this.history.games.get(arquivo);
      if (!(game ? old(game) : this.isOld(madeAt, now))) continue;
      try {
        this.recordings.deleteClip(name);
      } catch (error) {
        console.error(`Não consegui apagar um corte antigo: ${error.message}`);
      }
    }
    await this.cloud?.dropVideos(this.history.list().filter(old));
  }

  /** O que ainda depende desta gravação, ou undefined se ela já pode ser apagada. */
  async keepReason(recording, now) {
    const replays = this.listReplays();
    if (!replays) return "não achei a pasta de replays";
    const during = replays.filter((r) => r.mtimeMs >= recording.start && r.mtimeMs <= recording.end + 60_000);
    if (during.some((r) => !this.history.isSettled(r.file))) return "há uma partida dela que ainda não foi analisada";
    for (const game of this.history.list()) {
      const gameStart = Date.parse(game.data);
      if (gameStart > recording.end || gameStart + game.duracao * 1000 + 10_000 < recording.start) continue;
      // Os cortes desta partida já passaram do prazo deles.
      if (this.isOld(gameStart, now)) continue;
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
