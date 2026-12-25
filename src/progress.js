import { coach, metrics } from "./advice.js";
import { sumTotals } from "./analyze.js";
import { moveName } from "./names.js";

export const MIN_PROGRESS = 10;
const MAX_NOW = 20;
const MAX_BLOCKS = 12;

const ratio = (a, b) => (b > 0 ? a / b : undefined);
const total = (map) => Object.values(map).reduce((a, b) => a + b, 0);
/** Quanto pesa a opção mais usada. Perto de 100% é ser previsível. */
const habit = (map) => ratio(Math.max(0, ...Object.values(map)), total(map));
const share = (move) => ({ t }) => ratio(t.ataques[move] ?? 0, total(t.ataques));

/** O número que diz se cada erro melhorou, com o mesmo título do conselho. `sobe`: maior é melhor. */
const MEASURES = {
  "Vidas perdidas sozinho": { nome: "por partida", tipo: "numero", valor: ({ t }) => ratio(t.suicidios, t.partidas) },
  "Volta ao palco": { nome: "das voltas deram certo", sobe: true, valor: ({ m }) => m.recuperacao },
  "L-cancel": { nome: "de acerto", sobe: true, valor: ({ m }) => m.lcancel },
  "Começo das trocas": { nome: "das trocas começadas por você", sobe: true, valor: ({ m }) => m.neutro },
  "Continuar depois do primeiro acerto": { nome: "dos acertos pararam em um golpe", valor: ({ m }) => m.umGolpe },
  "Demora para matar": { nome: "de dano no oponente ao morrer", tipo: "dano", valor: ({ m }) => m.percentualKill },
  "Impedir a volta do oponente": { nome: "das voltas dele impedidas", sobe: true, valor: ({ m }) => m.edgeguard },
  "Tech no chão": { nome: "de techs perdidos", valor: ({ m }) => m.techPerdido },
  "Tech previsível": { nome: "na mesma opção", valor: ({ t }) => habit(t.techs) },
  "Saída da beirada previsível": { nome: "na mesma opção", valor: ({ t }) => habit(t.beirada) },
  "Levantar previsível": { nome: "na mesma opção", valor: ({ t }) => habit(t.levantar) },
  "Rolamentos e esquivas demais": { nome: "por minuto", tipo: "numero", valor: ({ m }) => m.esquivasPorMinuto },
  "Agarrões no vazio": { nome: "dos agarrões pegaram", sobe: true, valor: ({ m }) => m.agarrao },
  "Posição no palco": { nome: "do tempo mais perto do centro", sobe: true, valor: ({ m }) => m.centro },
  "Morrendo cedo": { nome: "das mortes antes de 60%", valor: ({ t }) => ratio(t.mortesCedo, t.mortes) },
  "Marth: forward smash demais": { nome: "dos golpes", valor: share("fsmash") },
  "Marth: poucos agarrões": { nome: "dos ataques são agarrões", sobe: true, valor: ({ m }) => ratio(m.agarraoN, m.ataquesN + m.agarraoN) },
  "Peach: down smash demais": { nome: "dos golpes", valor: share("dsmash") },
  "Peach: pouca flutuação": { nome: "do tempo flutuando", sobe: true, valor: ({ t }) => ratio(t.quadrosFlutuando, t.quadros) },
  "Peach: poucos nabos": { nome: "por minuto", tipo: "numero", sobe: true, valor: ({ t, m }) => ratio(t.nabos, m.minutos) },
};

function study(games, personagem) {
  const t = sumTotals(games.map((g) => g.meus));
  const dele = sumTotals(games.map((g) => g.dele));
  return { games, t, m: metrics(t, dele), erros: new Map(coach({ meus: t, dele, personagem }).erros.map((e) => [e.titulo, e])) };
}

const deathsBy = (games, move) => games.reduce((n, g) => n + g.minhasMortes.filter((d) => d.golpe === move).length, 0);

/** Compara antes e agora. `margem` é a mudança mínima, em proporção, para não chamar acaso de melhora. */
function judge({ era, ainda, antes, agora, sobe, margem }) {
  if (antes === undefined || agora === undefined) return undefined;
  const gain = sobe ? agora - antes : antes - agora;
  const enough = Math.abs(gain) >= margem * Math.max(antes, agora);
  if (!ainda) return era && enough && gain > 0 ? "sumiu" : undefined;
  if (!era) return "novo";
  return !enough ? "continua" : gain > 0 ? "melhorou" : "piorou";
}

const ORDER = ["piorou", "novo", "continua", "melhorou", "sumiu"];

/** Como cada erro mudou, das primeiras partidas até as últimas, com um personagem. Recebe da mais nova para a mais antiga. */
export function progressOf(newestFirst, personagem) {
  const games = newestFirst.toReversed();
  if (games.length < MIN_PROGRESS) return { personagem, partidas: games.length, faltam: MIN_PROGRESS - games.length };
  const recent = Math.min(MAX_NOW, Math.floor(games.length / 2));
  const before = study(games.slice(0, -recent), personagem);
  const now = study(games.slice(-recent), personagem);

  // Blocos do mesmo período, para desenhar a linha do tempo sem misturar antes com agora.
  const size = Math.max(5, Math.ceil(games.length / MAX_BLOCKS));
  const split = (list) => {
    const count = Math.max(1, Math.round(list.length / size));
    return Array.from({ length: count }, (_, i) => study(list.slice(Math.round((i * list.length) / count), Math.round(((i + 1) * list.length) / count)), personagem));
  };
  const old = split(before.games);
  const blocks = [...old, ...split(now.games)];

  const errors = Object.entries(MEASURES).map(([titulo, { valor, ...medida }]) => {
    const has = (s) => s.erros.has(titulo);
    const antes = valor(before);
    const agora = valor(now);
    // Um erro antigo conta mesmo que tenha sumido no meio do caminho.
    const era = has(before) || old.filter(has).length >= Math.max(1, old.length / 4);
    return { titulo, ...medida, antes, agora, linha: blocks.map(has), treino: now.erros.get(titulo)?.treino, status: judge({ era, ainda: has(now), antes, agora, sobe: medida.sobe, margem: 0.1 }) };
  });

  const moves = new Set(games.flatMap((g) => g.minhasMortes.map((d) => d.golpe)).filter((m) => m && m !== "misc" && m !== "unknown"));
  const often = (list, n) => n >= 2 && n / list.length >= 0.4;
  const deaths = [...moves].map((move) => {
    const [a, b] = [before, now].map((s) => deathsBy(s.games, move));
    const antes = a / before.games.length;
    const agora = b / now.games.length;
    return {
      titulo: `Morrer para ${moveName(move)}`, nome: "por partida", tipo: "numero", antes, agora,
      linha: blocks.map((s) => often(s.games, deathsBy(s.games, move))),
      status: judge({ era: often(before.games, a), ainda: often(now.games, b), antes, agora, margem: 0.3 }),
    };
  });

  const wins = (list) => list.filter((g) => g.resultado === "vitória").length / list.length;
  return {
    personagem,
    partidas: games.length,
    desde: games[0].data,
    corte: now.games[0].data,
    recentes: recent,
    antigos: old.length,
    antes: { ...before.m, vitorias: wins(before.games) },
    agora: { ...now.m, vitorias: wins(now.games) },
    itens: [...errors, ...deaths].filter((i) => i.status).sort((x, y) => ORDER.indexOf(x.status) - ORDER.indexOf(y.status)),
  };
}
