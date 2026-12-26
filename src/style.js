import { metrics } from "./advice.js";
import { sumTotals } from "./analyze.js";

export const MIN_GAMES = 8;
const MIN_GAMES_PER_CHARACTER = 5;

const scale = (x, low, high) => Math.min(1, Math.max(0, ((x ?? low) - low) / (high - low)));

const LABELS = {
  iniciativa: ["waits for the opponent to act", "goes in first"],
  aereo: ["fights on the ground", "fights in the air"],
  movimento: ["moves little", "moves a lot"],
  velocidade: ["plays patiently", "plays fast"],
  agarrao: ["rarely grabs", "grabs a lot"],
  distancia: ["stays close to the opponent", "keeps distance"],
  defesa: ["rarely shields or dodges", "shields and dodges a lot"],
};

/** Quanto cada personagem pede de cada traço, de 0 a 1. Avaliação de coach, não medição. */
const PROFILES = {
  Marth: { iniciativa: 0.5, aereo: 0.45, movimento: 0.8, velocidade: 0.5, agarrao: 0.8, distancia: 0.6, defesa: 0.25 },
  Peach: { iniciativa: 0.35, aereo: 0.65, movimento: 0.25, velocidade: 0.35, agarrao: 0.35, distancia: 0.55, defesa: 0.5 },
  Fox: { iniciativa: 0.8, aereo: 0.65, movimento: 0.9, velocidade: 0.95, agarrao: 0.5, distancia: 0.5, defesa: 0.25 },
  Falco: { iniciativa: 0.75, aereo: 0.75, movimento: 0.6, velocidade: 0.85, agarrao: 0.25, distancia: 0.65, defesa: 0.25 },
  Sheik: { iniciativa: 0.45, aereo: 0.5, movimento: 0.5, velocidade: 0.4, agarrao: 0.75, distancia: 0.45, defesa: 0.4 },
  Jigglypuff: { iniciativa: 0.35, aereo: 0.95, movimento: 0.2, velocidade: 0.3, agarrao: 0.3, distancia: 0.55, defesa: 0.2 },
  "Captain Falcon": { iniciativa: 0.8, aereo: 0.7, movimento: 0.85, velocidade: 0.7, agarrao: 0.6, distancia: 0.55, defesa: 0.15 },
  Samus: { iniciativa: 0.2, aereo: 0.45, movimento: 0.45, velocidade: 0.4, agarrao: 0.2, distancia: 0.85, defesa: 0.55 },
  Luigi: { iniciativa: 0.65, aereo: 0.55, movimento: 0.8, velocidade: 0.55, agarrao: 0.4, distancia: 0.35, defesa: 0.35 },
  Ganondorf: { iniciativa: 0.4, aereo: 0.75, movimento: 0.35, velocidade: 0.25, agarrao: 0.4, distancia: 0.45, defesa: 0.4 },
};

function traits(t, m) {
  const grabs = t.agarroesOk + t.agarroesErro;
  return {
    iniciativa: scale(m.ataquesN / m.minutos, 10, 45),
    aereo: scale(m.aereos, 0.2, 0.8),
    movimento: scale(m.movimentoPorMinuto, 0, 20),
    velocidade: scale(m.inputsPorMinuto, 100, 400),
    agarrao: scale(grabs / Math.max(1, grabs + m.ataquesN), 0, 0.3),
    distancia: scale(m.distancia, 20, 70),
    defesa: scale((m.escudo ?? 0) + (m.esquivasPorMinuto ?? 0) / 100, 0, 0.25),
  };
}

function resultsByCharacter(games) {
  const groups = Map.groupBy(games, (g) => g.eu.personagem);
  return [...groups].map(([personagem, list]) => {
    const m = metrics(sumTotals(list.map((g) => g.meus)), sumTotals(list.map((g) => g.dele)));
    return {
      personagem,
      partidas: list.length,
      vitorias: list.filter((g) => g.resultado === "win").length,
      neutro: m.neutro,
      danoPorAbertura: m.danoPorAbertura,
    };
  }).sort((a, b) => b.partidas - a.partidas);
}

export function styleReport(games) {
  const resultados = resultsByCharacter(games);
  if (games.length < MIN_GAMES) return { pronto: false, faltam: MIN_GAMES - games.length, resultados };

  const t = sumTotals(games.map((g) => g.meus));
  const mine = traits(t, metrics(t));
  const ranking = Object.entries(PROFILES)
    .map(([personagem, profile]) => {
      const keys = Object.keys(profile);
      const gap = keys.reduce((sum, k) => sum + Math.abs(profile[k] - mine[k]), 0) / keys.length;
      return { personagem, afinidade: Math.round((1 - gap) * 100) };
    })
    .sort((a, b) => b.afinidade - a.afinidade);

  const tracos = Object.entries(mine)
    .filter(([, v]) => v <= 0.33 || v >= 0.67)
    .map(([k, v]) => LABELS[k][v >= 0.67 ? 1 : 0]);

  const get = (name) => ranking.find((r) => r.personagem === name).afinidade;
  const tested = (name) => resultados.find((r) => r.personagem === name)?.partidas >= MIN_GAMES_PER_CHARACTER;
  const comparacaoJusta = tested("Marth") && tested("Peach");
  return {
    pronto: true,
    partidas: games.length,
    tracos,
    ranking,
    marthOuPeach: { sugestao: get("Marth") >= get("Peach") ? "Marth" : "Peach", Marth: get("Marth"), Peach: get("Peach"), comparacaoJusta },
    resultados,
  };
}
