import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./config.js";

const VERSION = "33.0.0";
const SHA256 = "3369a3ecd67b5669a8a08d77357f87cc786d1fba42fbbd1054d841a69f6271a7";
const URL_ZIP = `https://github.com/obsproject/obs-studio/releases/download/${VERSION}/OBS-Studio-${VERSION}-Windows-x64.zip`;
const target = path.join(ROOT, "obs");
const exe = path.join("bin", "64bit", "obs64.exe");

/** Põe uma cópia portátil do OBS na pasta do coach. Se a pessoa já tem o OBS, copia os programas dele, sem mexer nas configurações. */
async function install() {
  if (process.platform !== "win32") throw new Error("Automatic recording only works on Windows.");
  if (fs.existsSync(path.join(target, exe))) return "The coach's OBS is already installed.";
  const partial = `${target}.parcial`;
  fs.rmSync(partial, { recursive: true, force: true });
  const installed = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).map((p) => path.join(p, "obs-studio")).find((p) => fs.existsSync(path.join(p, exe)));
  if (installed) {
    const settings = path.join(installed, "config");
    fs.cpSync(installed, partial, { recursive: true, filter: (from) => from !== settings });
  } else {
    console.log(`Downloading OBS ${VERSION} from the official GitHub...`);
    const res = await fetch(URL_ZIP);
    if (!res.ok) throw new Error(`could not download OBS (${res.status})`);
    const zip = Buffer.from(await res.arrayBuffer());
    if (crypto.createHash("sha256").update(zip).digest("hex") !== SHA256) throw new Error("the downloaded file is not the expected one; nothing was installed");
    fs.mkdirSync(partial, { recursive: true });
    const file = path.join(partial, "obs.zip");
    fs.writeFileSync(file, zip);
    // O tar que vem com o Windows abre zip.
    execFileSync(path.join(process.env.SystemRoot, "System32", "tar.exe"), ["-xf", file, "-C", partial]);
    fs.rmSync(file);
  }
  fs.renameSync(partial, target);
  return `The coach's OBS is ready in ${target}.`;
}

try {
  console.log(await install());
} catch (error) {
  console.error(`OBS was not installed: ${error.message}`);
  process.exitCode = 1;
}
