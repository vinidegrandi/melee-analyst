import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./config.js";
import { moveName } from "./names.js";

const FILE = path.join(ROOT, "conhecimento", "matchups.json");

function loadNotes() {
  if (!fs.existsSync(FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch (error) {
    console.error(`Não consegui ler ${FILE}: ${error.message}`);
    return {};
  }
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function ranked(map, limit = 3) {
  return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, limit);
}

/** Explica o resultado pelos dois lados: o que você fez e o que o oponente fez com o personagem dele. */
export function explainResult(game, advice) {
  const { dele, eu, oponente, minhasMortes } = game;
  const notes = loadNotes()[eu.personagem]?.[oponente.personagem] ?? {};
  const theirs = advice.numerosDele;

  const ladoDele = [];
  const openers = ranked(dele.golpesQueAbrem);
  if (openers.length) {
    ladoDele.push(`Começou as trocas principalmente com: ${openers.map(([m, n]) => `${moveName(m)}, ${n}x`).join("; ")}.`);
  }
  if (theirs.danoPorAbertura !== undefined) {
    ladoDele.push(`Tirou em média ${Math.round(theirs.danoPorAbertura)}% cada vez que te acertou.`);
  }
  const killers = ranked(dele.golpesQueMatam);
  if (killers.length) ladoDele.push(`Matou com: ${killers.map(([m, n]) => `${moveName(m)}, ${n}x`).join("; ")}.`);

  const seuLado = (game.resultado === "derrota" ? advice.prioridades : advice.acertos)
    .slice(0, 3)
    .map((item) => `${item.titulo}: ${item.evidencia}`);
  const alone = minhasMortes.filter((d) => d.suicidio).length;
  if (alone && !seuLado.some((s) => s.startsWith("Vidas perdidas"))) {
    seuLado.push(`Você perdeu ${count(alone, "vida", "vidas")} sem estar em um combo.`);
  }

  const seen = new Set([...openers, ...killers].map(([m]) => m));
  return {
    seuLado,
    ladoDele,
    notas: {
      seuLado: notes.seuLado ?? [],
      ladoDele: notes.ladoDele ?? [],
      golpes: Object.entries(notes.golpes ?? {}).filter(([m]) => seen.has(m)).map(([m, tip]) => `Contra ${moveName(m)}: ${tip}`),
      treino: notes.treino ?? [],
    },
  };
}
