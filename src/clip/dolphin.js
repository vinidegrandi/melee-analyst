import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { launcherFolder, launcherSettings } from "../config.js";

/** Abre trechos no Dolphin de replays que o Slippi Launcher instala, usando o jogo da própria pessoa. */
export class PlaybackDolphin {
  constructor({ folder = launcherFolder(), settings = launcherSettings(), dataFolder }) {
    Object.assign(this, { folder, settings, comm: path.join(dataFolder, "dolphin.json"), lastWrite: 0 });
  }

  executable() {
    const dir = path.join(this.folder, this.settings.usePlaybackBeta ? "playback-beta" : "playback");
    if (!fs.existsSync(dir)) return undefined;
    const name = fs.readdirSync(dir).find((f) =>
      process.platform === "win32" ? f.endsWith("Dolphin.exe")
        : process.platform === "darwin" ? f.endsWith("Dolphin.app")
          : f.endsWith("AppImage") || f.endsWith("dolphin-emu"));
    if (!name) return undefined;
    return process.platform === "darwin" ? path.join(dir, name, "Contents", "MacOS", "Slippi Dolphin") : path.join(dir, name);
  }

  async play({ file, from, to }) {
    const exe = this.executable();
    if (!exe) throw new Error("Não achei o Dolphin de replays. Abra qualquer replay uma vez pelo Slippi Launcher para ele ser instalado.");
    if (!this.settings.isoPath) throw new Error("O Slippi Launcher ainda não sabe onde está o seu jogo. Escolha o arquivo em Settings, Game.");

    // O Dolphin só percebe mudanças no arquivo quando o segundo muda.
    const wait = 1000 - (Date.now() - this.lastWrite);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    fs.writeFileSync(this.comm, JSON.stringify({
      mode: "normal", replay: file, startFrame: from, endFrame: to, commandId: crypto.randomUUID(),
    }));
    this.lastWrite = Date.now();
    if (this.process) return;

    const child = spawn(exe, ["-b", "-e", this.settings.isoPath, "-i", this.comm], { stdio: "ignore" });
    await new Promise((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
    this.process = child;
    child.once("close", () => (this.process = undefined));
  }
}
