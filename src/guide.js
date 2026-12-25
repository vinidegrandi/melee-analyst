import GUIDE from "../conhecimento/guia.json" with { type: "json" };
import NOTES from "../conhecimento/matchups.json" with { type: "json" };
import { moveCard } from "./moves.js";
import { moveName } from "./names.js";

/** O guia para ler, com o frame data dos golpes já junto e as dicas de todos os confrontos. */
export function readingGuide() {
  const secoes = GUIDE.secoes.map((s) => ({
    ...s,
    blocos: s.blocos.map((b) => (b.golpes ? { golpes: b.golpes.itens.map(([move, uso]) => ({ ...moveCard(b.golpes.personagem, move), uso })) } : b)),
  }));
  const confrontos = Object.fromEntries(Object.entries(NOTES).map(([me, foes]) => [me, Object.fromEntries(Object.entries(foes).map(([foe, n]) => [foe, {
    seuLado: n.seuLado ?? [], ladoDele: n.ladoDele ?? [], treino: n.treino ?? [],
    golpes: Object.entries(n.golpes ?? {}).map(([move, tip]) => `**${moveName(move)}:** ${tip}`),
  }]))]));
  return { secoes, confrontos };
}
