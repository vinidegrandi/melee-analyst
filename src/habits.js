import { sumTotals } from "./analyze.js";

/** Menos que isto, uma opção preferida pode ser acaso. */
export const MIN_CHOICES = 10;
const MISSED = "missed tech";
const MIN_TRIES = 5;
const MAX_CLIPS = 8;

const GROUPS = [
  { titulo: "Knocked down (tech)", vezes: (t) => ({ ...t.techs, [MISSED]: t.techPerdido }), pego: "techsPego", clipes: "techPego" },
  { titulo: "Hanging on the ledge", vezes: (t) => t.beirada, pego: "beiradaPego", clipes: "beiradaPego" },
  { titulo: "Getting up after a missed tech", vezes: (t) => t.levantar, pego: "levantarPego", clipes: "levantarPego" },
];

function reading(options, total) {
  if (total < MIN_CHOICES) return [`Only ${total} ${total === 1 ? "time" : "times"} so far. From ${MIN_CHOICES} on, I can call it a habit.`];
  const out = [];
  const missed = options.find((o) => o.nome === MISSED)?.vezes ?? 0;
  if (missed) out.push(`You missed the tech ${missed} of ${total} times.`);
  const chosen = options.filter((o) => o.nome !== MISSED);
  const made = total - missed;
  const [top] = chosen;
  if (made >= MIN_CHOICES) out.push(top.vezes / made >= 0.5
    ? `You are readable: you pick “${top.nome}” ${top.vezes} of ${made} times.`
    : "You mix it up well. No option goes past half of the time.");
  const tried = chosen.filter((o) => o.vezes >= MIN_TRIES).sort((a, b) => b.pego / b.vezes - a.pego / a.vezes);
  const worst = tried[0];
  const best = tried.at(-1);
  if (worst && worst.pego / worst.vezes >= 0.4) out.push(`“${worst.nome}” costs you the most: you got hit right after it ${worst.pego} of ${worst.vezes} times.`);
  if (worst && best !== worst && best.pego / best.vezes <= worst.pego / worst.vezes - 0.2) out.push(`“${best.nome}” has worked better: you got hit ${best.pego} of ${best.vezes} times.`);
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
        trechos: usable.flatMap((g) => (g.momentos[clipes] ?? []).map((c) => ({ ...c, arquivo: g.arquivo, legenda: `vs ${g.oponente.personagem}` }))).slice(0, MAX_CLIPS),
      };
    }),
  };
}
