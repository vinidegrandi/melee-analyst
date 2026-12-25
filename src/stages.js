import GUIDE from "../conhecimento/fases.json" with { type: "json" };
import { STAGES } from "./clip/stages.js";

/** Nome que o slippi-js dá a cada fase usada em torneio. */
const IDS = { "Fountain of Dreams": 2, "Pokémon Stadium": 3, "Yoshi's Story": 8, "Dream Land N64": 28, Battlefield: 31, "Final Destination": 32 };

/** Medidas tiradas do contorno de cada fase, na unidade do jogo. */
function measure({ chao, plataformas, limites: [left, , right, top] }) {
  const xs = chao.filter((_, i) => i % 2 === 0 && chao[i + 1] > -10);
  const [from, to] = [Math.min(...xs), Math.max(...xs)];
  return { chao: Math.round(to - from), ateLateral: Math.round(Math.min(from - left, right - to)), ateTopo: Math.round(top), plataformas: plataformas.length };
}

/** Tudo o que a aba de fases mostra e que não depende das partidas. */
export function stageGuide() {
  const { regras, fases = {}, personagens = {}, confrontos = {}, _sobre } = GUIDE;
  return {
    regras, personagens, confrontos,
    fontes: (_sobre?.fontes ?? []).filter((u) => typeof u === "string" && u.startsWith("https://")),
    limites: _sobre?.limites,
    fases: Object.entries(IDS).map(([nome, id]) => ({ id, nome: fases[id]?.nome ?? nome, resumo: fases[id]?.resumo, favorece: fases[id]?.favorece ?? [], cuidados: fases[id]?.cuidados ?? [], ...measure(STAGES[id]) })),
  };
}

/** Somas por confronto e fase. A página junta as que precisar. */
export function stageResults(games) {
  const known = games.filter((g) => IDS[g.fase]);
  return [...Map.groupBy(known, (g) => [g.eu.personagem, g.oponente.personagem, g.fase].join("/")).values()].map((list) => {
    const sum = (key) => list.reduce((n, g) => n + g.meus[key], 0);
    return {
      eu: list[0].eu.personagem, oponente: list[0].oponente.personagem, fase: IDS[list[0].fase],
      partidas: list.length, vitorias: list.filter((g) => g.resultado === "vitória").length,
      mortes: sum("mortes"), mortesPercentual: sum("mortesPercentual"), kills: sum("kills"), killsPercentual: sum("killsPercentual"),
    };
  });
}
