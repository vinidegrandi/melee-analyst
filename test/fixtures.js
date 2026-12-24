import fs from "node:fs";
import path from "node:path";

// Replays de teste do slippi-js, presos em um commit para o resultado não mudar.
const COMMIT = "a11acabbed5c991b6c8d461926b90ee01688b4ef";
const FOLDER = path.join(import.meta.dirname, "replays");

export async function replay(name) {
  const file = path.join(FOLDER, path.basename(name));
  if (fs.existsSync(file)) return file;
  const res = await fetch(`https://raw.githubusercontent.com/project-slippi/slippi-js/${COMMIT}/slp/${name}`);
  if (!res.ok) throw new Error(`Não consegui baixar ${name}: ${res.status}`);
  fs.mkdirSync(FOLDER, { recursive: true });
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}
