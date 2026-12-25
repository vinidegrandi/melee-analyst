import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..");
const CONFIG_FILE = path.join(ROOT, "config.json");

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

export function launcherFolder() {
  const home = os.homedir();
  const base =
    process.platform === "win32"
      ? process.env.APPDATA ?? path.join(home, "AppData", "Roaming")
      : process.platform === "darwin"
        ? path.join(home, "Library", "Application Support")
        : path.join(home, ".config");
  return path.join(base, "Slippi Launcher");
}

/** Configurações do Slippi Launcher, como a pasta de replays e o caminho do jogo. Nenhum dado de conta é lido. */
export const launcherSettings = () => readJson(path.join(launcherFolder(), "Settings"))?.settings ?? {};

function defaultReplayFolder() {
  const home = os.homedir();
  if (process.platform !== "win32") return path.join(home, "Slippi");
  const options = [path.join(home, "Documents", "Slippi"), path.join(home, "OneDrive", "Documents", "Slippi")];
  return options.find((dir) => fs.existsSync(dir)) ?? options[0];
}

export function loadConfig(overrides = {}) {
  const saved = readJson(CONFIG_FILE) ?? {};
  return {
    codigo: overrides.codigo ?? saved.codigo,
    pastaReplays: overrides.pastaReplays ?? saved.pastaReplays ?? launcherSettings().rootSlpPath ?? defaultReplayFolder(),
    porta: Number(overrides.porta ?? saved.porta ?? 4455),
    celular: saved.celular,
    nuvem: saved.nuvem === true,
    diasGravacao: saved.diasGravacao ?? 7,
    diasCortes: saved.diasCortes ?? 30,
    gravar: overrides.gravar ?? saved.gravar ?? true,
    pastaDados: overrides.pastaDados ?? path.join(ROOT, "dados"),
  };
}

export function saveConfig(changes) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify({ ...readJson(CONFIG_FILE), ...changes }, null, 2));
}
