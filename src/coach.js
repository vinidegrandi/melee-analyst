import { coach } from "./advice.js";
import { sameCode, sumTotals } from "./analyze.js";
import { confrontIndex, confrontReport } from "./confronts.js";
import { deathPatterns } from "./deaths.js";
import { trainingPlan } from "./drills.js";
import { habitsOf } from "./habits.js";
import { explainResult } from "./matchup.js";
import { neutralOf } from "./neutral.js";
import { moveName } from "./names.js";
import { moveCard } from "./moves.js";
import { stageResults } from "./stages.js";
import { progressOf } from "./progress.js";
import { styleReport } from "./style.js";
import { describeDeath } from "./markdown.js";

const RECENT = 20;
const LISTED = 50;

function clipsFor(item, momentos) {
  if (!item.momentos) return [];
  const [group, key] = item.momentos.split(".");
  return (key ? momentos[group]?.[key] : momentos[group]) ?? [];
}

/** Derrota em que nenhum número ficou ruim: resta estudar o que mais matou. */
function lossFallback({ dele, minhasMortes }) {
  const [move, count] = Object.entries(dele.golpesQueMatam).sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!move) return [];
  return [{
    tipo: "erro", titulo: "O golpe que mais te matou",
    evidencia: `Seus números foram bons, mas ${moveName(move)} tirou ${count} de ${minhasMortes.length} vidas.`,
    treino: "Assista a essas mortes e procure o que veio logo antes: de onde ele chegou e o que você estava fazendo.",
    trechos: minhasMortes.filter((d) => d.golpe === move).map((d) => d.trecho),
  }];
}

export function buildReport(game) {
  const conselhos = coach({ meus: game.meus, dele: game.dele, personagem: game.eu.personagem });
  for (const item of [...conselhos.erros, ...conselhos.acertos]) item.trechos = clipsFor(item, game.momentos);
  if (game.resultado === "derrota" && !conselhos.erros.length) conselhos.prioridades.push(...lossFallback(game));
  // Os golpes do oponente que mais pesaram, para a pessoa estudar com o frame data ao lado.
  const weight = { ...game.dele.golpesQueAbrem };
  for (const [move, n] of Object.entries(game.dele.golpesQueMatam)) weight[move] = (weight[move] ?? 0) + n * 3;
  const golpes = Object.entries(weight).sort((a, b) => b[1] - a[1]).map(([move]) => moveCard(game.oponente.personagem, move)).filter(Boolean).slice(0, 4);
  return { ...game, padroes: deathPatterns([game]), golpes, conselhos, explicacao: explainResult(game, conselhos), mortes: game.minhasMortes.map((d) => ({ texto: describeDeath(d), trecho: d.trecho })) };
}

/** Todos os trechos que o relatório mostra, sem repetir, começando pelas mortes. */
export function reportClips(report) {
  const { prioridades, acertos } = report.conselhos;
  const { techPego = [], beiradaPego = [], levantarPego = [] } = report.momentos;
  const all = [...report.mortes.map((m) => m.trecho), ...[...prioridades, ...acertos].flatMap((i) => i.trechos ?? []), ...techPego, ...beiradaPego, ...levantarPego];
  return [...new Map(all.map(({ de, ate }) => [`${de}-${ate}`, { de, ate }])).values()];
}

/** As partidas analisadas e o que elas dizem juntas. Quem guarda em disco ou no celular estende esta classe. */
export class Games {
  constructor() {
    this.games = new Map();
  }

  list() {
    return [...this.games.values()].sort((a, b) => new Date(b.data) - new Date(a.data));
  }

  /** Só partidas contra pessoas, e só da conta atual. */
  humanGames(code) {
    return this.list().filter((g) => !g.contraCpu && (!code || !g.eu.codigo || sameCode(g.eu.codigo, code)));
  }

  /** Uma linha por partida. */
  index() {
    return this.list().map((g) => ({
      arquivo: g.arquivo, data: g.data, fase: g.fase, resultado: g.resultado, contraCpu: g.contraCpu,
      eu: g.eu.personagem, oponente: g.oponente.personagem, nome: g.oponente.nome ?? g.oponente.codigo,
    }));
  }

  /** Tudo o que a página mostra fora da partida ao vivo. */
  summary(code) {
    const games = this.list();
    return {
      ultima: games[0] && buildReport(games[0]),
      partidas: this.index().slice(0, LISTED),
      totalPartidas: games.length,
      geral: this.overview(code),
    };
  }

  /** O relatório de um confronto, como Marth contra Fox, com todas as partidas guardadas. */
  confront(code, eu, oponente) {
    return confrontReport(this.humanGames(code), eu, oponente);
  }

  overview(code) {
    const games = this.humanGames(code);
    const recent = games.slice(0, RECENT);
    if (!recent.length) return undefined;
    const main = [...Map.groupBy(recent, (g) => g.eu.personagem)].sort((a, b) => b[1].length - a[1].length)[0];
    const [personagem, sameCharacter] = main;
    const summarize = (list) =>
      coach({ meus: sumTotals(list.map((g) => g.meus)), dele: sumTotals(list.map((g) => g.dele)), personagem });
    return {
      personagem,
      partidas: sameCharacter.length,
      vitorias: sameCharacter.filter((g) => g.resultado === "vitória").length,
      conselhos: summarize(sameCharacter),
      padroes: deathPatterns(sameCharacter),
      // Aqui entram todas as partidas guardadas, uma lista para cada personagem que a pessoa jogou.
      progresso: [...Map.groupBy(games, (g) => g.eu.personagem)].map(([name, list]) => progressOf(list, name))
        .sort((a, b) => (b.personagem === personagem) - (a.personagem === personagem) || b.partidas - a.partidas),
      confrontos: confrontIndex(games),
      fases: stageResults(games),
      neutro: neutralOf(sameCharacter, personagem),
      habitos: habitsOf(sameCharacter),
      plano: trainingPlan(sameCharacter, personagem),
      estilo: styleReport(recent),
    };
  }
}
