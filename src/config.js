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

/** Lê só a pasta de replays das configurações do Slippi Launcher; nenhum dado de conta é lido. */
function replayFolderFromLauncher() {
  const home = os.homedir();
  const base =
    process.platform === "win32"
      ? process.env.APPDATA ?? path.join(home, "AppData", "Roaming")
      : process.platform === "darwin"
        ? path.join(home, "Library", "Application Support")
        : path.join(home, ".config");
  return readJson(path.join(base, "Slippi Launcher", "Settings"))?.settings?.rootSlpPath;
}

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
    pastaReplays: overrides.pastaReplays ?? saved.pastaReplays ?? replayFolderFromLauncher() ?? defaultReplayFolder(),
    porta: Number(overrides.porta ?? saved.porta ?? 4455),
    pastaDados: overrides.pastaDados ?? path.join(ROOT, "dados"),
  };
}

export function saveConfig(changes) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify({ ...readJson(CONFIG_FILE), ...changes }, null, 2));
}
