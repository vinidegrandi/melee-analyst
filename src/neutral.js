import { metrics } from "./advice.js";
import { sumTotals } from "./analyze.js";
import { moveName } from "./names.js";

/** Medianas por partida no slippi-ranked-stats, de Joey Farah (6,1 milhões de replays ranqueados, dez/2026). */
const MEDIANS = {
  Marth: { neutro: 0.5, aberturasPorKill: 6, danoPorAbertura: 21 },
  Peach: { neutro: 0.474, aberturasPorKill: 6.5, danoPorAbertura: 20.8 },
};

const openers = (map) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([move, vezes]) => ({ nome: moveName(move), vezes }));

/** Como começam as trocas e o que cada uma rende, dos dois lados. */
export function neutralOf(games, personagem) {
  const meus = sumTotals(games.map((g) => g.meus));
  const dele = sumTotals(games.map((g) => g.dele));
  const pick = ({ neutro, aberturasPorKill, danoPorAbertura, umGolpe }) => ({ neutro, aberturasPorKill, danoPorAbertura, umGolpe });
  return {
    voce: pick(metrics(meus, dele)),
    oponente: pick(metrics(dele, meus)),
    mediana: MEDIANS[personagem],
    trocas: meus.neutroGanho + meus.neutroPerdido,
    aberturas: meus.aberturas,
    kills: meus.kills,
    voceAbre: openers(meus.golpesQueAbrem),
    eleAbre: openers(dele.golpesQueAbrem),
  };
}
