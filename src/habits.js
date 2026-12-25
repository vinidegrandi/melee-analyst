import { sumTotals } from "./analyze.js";

/** Menos que isto, uma opção preferida pode ser acaso. */
export const MIN_CHOICES = 10;
const MISSED = "sem tech";
const MIN_TRIES = 5;
const MAX_CLIPS = 8;

const GROUPS = [
  { titulo: "Ao cair no chão (tech)", vezes: (t) => ({ ...t.techs, [MISSED]: t.techPerdido }), pego: "techsPego", clipes: "techPego" },
  { titulo: "Pendurado na beirada", vezes: (t) => t.beirada, pego: "beiradaPego", clipes: "beiradaPego" },
  { titulo: "Caído, ao levantar", vezes: (t) => t.levantar, pego: "levantarPego", clipes: "levantarPego" },
];

function reading(options, total) {
  if (total < MIN_CHOICES) return [`Ainda são só ${total} ${total === 1 ? "vez" : "vezes"}. A partir de ${MIN_CHOICES} dá para falar em hábito.`];
  const out = [];
  const missed = options.find((o) => o.nome === MISSED)?.vezes ?? 0;
  if (missed) out.push(`Você caiu sem fazer o tech em ${missed} de ${total} vezes.`);
  const chosen = options.filter((o) => o.nome !== MISSED);
  const made = total - missed;
  const [top] = chosen;
  if (made >= MIN_CHOICES) out.push(top.vezes / made >= 0.5
    ? `Dá para prever: você escolhe “${top.nome}” em ${top.vezes} de ${made} vezes.`
    : "Você varia bem. Nenhuma opção passa da metade das vezes.");
  const tried = chosen.filter((o) => o.vezes >= MIN_TRIES).sort((a, b) => b.pego / b.vezes - a.pego / a.vezes);
  const worst = tried[0];
  const best = tried.at(-1);
  if (worst && worst.pego / worst.vezes >= 0.4) out.push(`“${worst.nome}” é a que mais te custa: você apanhou logo depois em ${worst.pego} de ${worst.vezes}.`);
  if (worst && best !== worst && best.pego / best.vezes <= worst.pego / worst.vezes - 0.2) out.push(`“${best.nome}” tem dado mais certo: apanhou em ${best.pego} de ${best.vezes}.`);
  return out;
}

/** O que a pessoa escolhe em cada situação que o oponente pode ler, e quantas vezes apanhou logo depois. */
export function habitsOf(games) {
  // Análises antigas não sabem se a pessoa apanhou.
  const usable = games.filter((g) => g.meus.techsPego);
  const t = sumTotals(usable.map((g) => g.meus));
  return {
    partidas: usable.length,
    grupos: GROUPS.map(({ titulo, vezes, pego, clipes }) => {
      const opcoes = Object.entries(vezes(t)).filter(([, n]) => n).map(([nome, n]) => ({ nome, vezes: n, pego: t[pego][nome] ?? 0 })).sort((a, b) => b.vezes - a.vezes);
      const total = opcoes.reduce((sum, o) => sum + o.vezes, 0);
      return {
        titulo, total, opcoes, leitura: total ? reading(opcoes, total) : [],
        trechos: usable.flatMap((g) => (g.momentos[clipes] ?? []).map((c) => ({ ...c, arquivo: g.arquivo, legenda: `contra ${g.oponente.personagem}` }))).slice(0, MAX_CLIPS),
      };
    }),
  };
}
