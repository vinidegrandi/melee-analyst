import NOTES from "../conhecimento/matchups.json" with { type: "json" };
import { coach } from "./advice.js";
import { sumTotals } from "./analyze.js";
import { deathPatterns } from "./deaths.js";
import { habitsOf } from "./habits.js";
import { moveCard } from "./moves.js";
import { moveName } from "./names.js";

/** Com menos partidas que isto, o relatório avisa que é só um começo. */
export const FEW_GAMES = 5;

const wins = (games) => games.filter((g) => g.resultado === "vitória").length;
const ranking = (map, limit = 5) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([move, vezes]) => ({ nome: moveName(move), vezes }));

/** Cada par de personagens que a pessoa já jogou, do mais jogado para o menos. */
export function confrontIndex(games) {
  return [...Map.groupBy(games, (g) => `${g.eu.personagem}/${g.oponente.personagem}`).values()]
    .map((list) => ({ eu: list[0].eu.personagem, oponente: list[0].oponente.personagem, partidas: list.length, vitorias: wins(list) }))
    .sort((a, b) => b.partidas - a.partidas);
}

/** Tudo o que as partidas deste confronto dizem juntas. Recebe da mais nova para a mais antiga. */
export function confrontReport(all, eu, oponente) {
  const games = all.filter((g) => g.eu.personagem === eu && g.oponente.personagem === oponente);
  if (!games.length) return undefined;
  const meus = sumTotals(games.map((g) => g.meus));
  const dele = sumTotals(games.map((g) => g.dele));
  const notes = NOTES[eu]?.[oponente] ?? {};
  const theirs = [...new Set([...Object.entries(dele.golpesQueMatam), ...Object.entries(dele.golpesQueAbrem)].sort((a, b) => b[1] - a[1]).map(([move]) => move))];
  return {
    eu, oponente,
    partidas: games.length,
    vitorias: wins(games),
    poucas: games.length < FEW_GAMES,
    desde: games.at(-1).data,
    conselhos: coach({ meus, dele, personagem: eu }),
    padroes: deathPatterns(games),
    mortes: meus.mortes,
    kills: dele.mortes,
    eleMata: ranking(dele.golpesQueMatam),
    eleAbre: ranking(dele.golpesQueAbrem),
    voceMata: ranking(meus.golpesQueMatam),
    voceAbre: ranking(meus.golpesQueAbrem),
    habitos: habitsOf(games),
    golpes: theirs.map((move) => moveCard(oponente, move)).filter(Boolean).slice(0, 4),
    notas: {
      seuLado: notes.seuLado ?? [],
      ladoDele: notes.ladoDele ?? [],
      golpes: theirs.filter((m) => notes.golpes?.[m]).slice(0, 4).map((m) => `Contra ${moveName(m)}: ${notes.golpes[m]}`),
      treino: notes.treino ?? [],
    },
  };
}
