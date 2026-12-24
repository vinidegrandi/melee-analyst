import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { analyzeReplay } from "../analyze.js";
import { buildClip } from "../clip/clip.js";
import { buildReport } from "../coach.js";
import { ROOT } from "../config.js";

const PUBLIC = path.join(ROOT, "public");
// Nada do que a pessoa abre pode sair do aparelho: a página só fala com ela mesma.
const POLICY = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";

/** Uma partida de teste do slippi-js, sem nome nem código de ninguém, com os trechos já prontos. */
function buildExample(file) {
  const game = { arquivo: "exemplo", ...analyzeReplay(file, "AITC#138") };
  for (const player of [game.eu, game.oponente]) Object.assign(player, { nome: undefined, codigo: undefined });
  const report = buildReport(game);
  const clips = [report.conselhos.prioridades, report.conselhos.acertos].flat().flatMap((i) => i.trechos ?? []).concat(report.mortes.map((m) => m.trecho));
  const clipes = {};
  for (const { de, ate } of clips) clipes[`${de}-${ate}`] ??= buildClip({ file, from: de, to: ate, me: game.eu.indice });
  return { partida: game, clipes };
}

export async function buildSite(out, exampleReplay) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  await build({
    entryPoints: [path.join(import.meta.dirname, "local.js")],
    outfile: path.join(out, "app.js"),
    alias: { "@slippi/slippi-js/node": "@slippi/slippi-js" },
    bundle: true, minify: true, format: "iife", target: "es2022", logLevel: "warning",
  });
  const page = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8")
    .replace("<title>", () => `<meta http-equiv="Content-Security-Policy" content="${POLICY}">\n<title>`)
    .replace("<script>", () => '<script src="app.js"></script>\n<script>');
  fs.writeFileSync(path.join(out, "index.html"), page);
  fs.copyFileSync(path.join(PUBLIC, "saira-condensed-800.woff2"), path.join(out, "fonte.woff2"));
  fs.copyFileSync(path.join(PUBLIC, "LICENSE-saira-condensed"), path.join(out, "LICENSE-saira-condensed"));
  fs.writeFileSync(path.join(out, "exemplo.json"), JSON.stringify(buildExample(exampleReplay)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { replay } = await import("../../test/fixtures.js");
  await buildSite(path.join(ROOT, "site"), await replay(process.argv[2]));
}
