import NOTES from "../conhecimento/matchups.json" with { type: "json" };
import { moveName } from "./names.js";

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function ranked(map, limit = 3) {
  return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, limit);
}

/** Explica o resultado pelos dois lados: o que você fez e o que o oponente fez com o personagem dele. */
export function explainResult(game, advice) {
  const { dele, eu, oponente, minhasMortes } = game;
  const notes = NOTES[eu.personagem]?.[oponente.personagem] ?? {};
  const theirs = advice.numerosDele;

  const ladoDele = [];
  const openers = ranked(dele.golpesQueAbrem);
  if (openers.length) {
    ladoDele.push(`Won neutral mostly with: ${openers.map(([m, n]) => `${moveName(m)}, ${n}x`).join("; ")}.`);
  }
  if (theirs.danoPorAbertura !== undefined) {
    ladoDele.push(`Dealt ${Math.round(theirs.danoPorAbertura)}% on average per opening on you.`);
  }
  const killers = ranked(dele.golpesQueMatam);
  if (killers.length) ladoDele.push(`Killed with: ${killers.map(([m, n]) => `${moveName(m)}, ${n}x`).join("; ")}.`);

  const seuLado = (game.resultado === "loss" ? advice.prioridades : advice.acertos)
    .slice(0, 3)
    .map((item) => `${item.titulo}: ${item.evidencia}`);
  const alone = minhasMortes.filter((d) => d.suicidio).length;
  if (alone && !seuLado.some((s) => s.startsWith("Self-destructs"))) {
    seuLado.push(`You lost ${count(alone, "stock", "stocks")} without being in a combo.`);
  }

  const seen = new Set([...openers, ...killers].map(([m]) => m));
  return {
    seuLado,
    ladoDele,
    notas: {
      seuLado: notes.seuLado ?? [],
      ladoDele: notes.ladoDele ?? [],
      golpes: Object.entries(notes.golpes ?? {}).filter(([m]) => seen.has(m)).map(([m, tip]) => `Against ${moveName(m)}: ${tip}`),
      treino: notes.treino ?? [],
    },
  };
}
