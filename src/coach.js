import fs from "node:fs";
import path from "node:path";
import { coach } from "./advice.js";
import { analyzeReplay, sameCode, sumTotals, VERSION } from "./analyze.js";
import { explainResult } from "./matchup.js";
import { moveName } from "./names.js";
import { moveCard } from "./moves.js";
import { styleReport } from "./style.js";
import { describeDeath, toMarkdown } from "./markdown.js";

const RECENT = 20;

function clipsFor(item, momentos) {
  if (!item.momentos) return [];
  const [group, key] = item.momentos.split(".");
  return (key ? momentos[group]?.[key] : momentos[group]) ?? [];
}

/** Derrota em que nenhum número ficou ruim: resta estudar o que mais matou. */
function lossFallback({ dele, minhasMortes }) {
  const [move, count] = Object.entries(dele.golpesQueMatam).sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!move) return [];
  return [{
    tipo: "erro", titulo: "O golpe que mais te matou",
    evidencia: `Seus números foram bons, mas ${moveName(move)} tirou ${count} de ${minhasMortes.length} vidas.`,
    treino: "Assista a essas mortes e procure o que veio logo antes: de onde ele chegou e o que você estava fazendo.",
    trechos: minhasMortes.filter((d) => d.golpe === move).map((d) => d.trecho),
  }];
}

export function buildReport(game) {
  const conselhos = coach({ meus: game.meus, dele: game.dele, personagem: game.eu.personagem });
  for (const item of [...conselhos.erros, ...conselhos.acertos]) item.trechos = clipsFor(item, game.momentos);
  if (game.resultado === "derrota" && !conselhos.erros.length) conselhos.prioridades.push(...lossFallback(game));
  // Os golpes do oponente que mais pesaram, para a pessoa estudar com o frame data ao lado.
  const weight = { ...game.dele.golpesQueAbrem };
  for (const [move, n] of Object.entries(game.dele.golpesQueMatam)) weight[move] = (weight[move] ?? 0) + n * 3;
  const golpes = Object.entries(weight).sort((a, b) => b[1] - a[1]).map(([move]) => moveCard(game.oponente.personagem, move)).filter(Boolean).slice(0, 4);
  return { ...game, golpes, conselhos, explicacao: explainResult(game, conselhos), mortes: game.minhasMortes.map((d) => ({ texto: describeDeath(d), trecho: d.trecho })) };
}

/** Guarda a análise de cada partida em disco, para comparar uma com a outra. */
export class History {
  constructor(folder) {
    this.folder = path.join(folder, "partidas");
    fs.mkdirSync(this.folder, { recursive: true });
    this.games = new Map();
    this.skipped = new Set();
    for (const file of fs.readdirSync(this.folder).filter((f) => f.endsWith(".json"))) {
      try {
        const game = JSON.parse(fs.readFileSync(path.join(this.folder, file), "utf8"));
        // Análise de uma versão antiga: fica de fora e é refeita a partir do replay.
        if (game.versao === VERSION) this.games.set(game.arquivo, game);
      } catch {
        console.error(`Análise ilegível, vou refazer: ${file}`);
      }
    }
  }

  has(file) {
    const name = path.basename(file);
    return this.games.has(name) || this.skipped.has(name);
  }

  /** Analisa e guarda. Devolve a partida, ou o motivo de ter sido ignorada. */
  add(file, code) {
    const name = path.basename(file);
    const result = analyzeReplay(file, code);
    if (result.ignorada) {
      if (!result.semCodigo) this.skipped.add(name);
      return result;
    }
    const game = { arquivo: name, ...result, data: result.data ?? fs.statSync(file).mtime.toISOString() };
    this.games.set(name, game);
    const base = path.join(this.folder, name.replace(/\.slp$/i, ""));
    fs.writeFileSync(`${base}.json`, JSON.stringify(game));
    fs.writeFileSync(`${base}.md`, toMarkdown(buildReport(game)));
    return game;
  }

  list() {
    return [...this.games.values()].sort((a, b) => new Date(b.data) - new Date(a.data));
  }

  /** Só partidas contra pessoas, e só da conta atual. */
  humanGames(code) {
    return this.list().filter((g) => !g.contraCpu && (!code || !g.eu.codigo || sameCode(g.eu.codigo, code)));
  }

  overview(code) {
    const games = this.humanGames(code);
    const recent = games.slice(0, RECENT);
    if (!recent.length) return undefined;
    const main = [...Map.groupBy(recent, (g) => g.eu.personagem)].sort((a, b) => b[1].length - a[1].length)[0];
    const [personagem, sameCharacter] = main;
    const half = Math.floor(sameCharacter.length / 2);
    const summarize = (list) =>
      coach({ meus: sumTotals(list.map((g) => g.meus)), dele: sumTotals(list.map((g) => g.dele)), personagem });
    return {
      personagem,
      partidas: sameCharacter.length,
      vitorias: sameCharacter.filter((g) => g.resultado === "vitória").length,
      conselhos: summarize(sameCharacter),
      // Compara a metade mais nova com a mais antiga.
      evolucao: half >= 3
        ? { agora: summarize(sameCharacter.slice(0, half)).numeros, antes: summarize(sameCharacter.slice(half)).numeros }
        : undefined,
      estilo: styleReport(recent),
    };
  }
}
