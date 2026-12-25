import { SlippiGame, characters, moves, stages } from "@slippi/slippi-js/node";

const FPS = 60;
const TYPE_CPU = 1;

/** Distância do centro até a beirada, nas fases usadas em partidas competitivas. */
const EDGE_X = { 2: 63.35, 3: 87.75, 8: 56, 28: 77.27, 31: 68.4, 32: 85.57 };

const AERIAL_LANDINGS = { 70: "nair", 71: "fair", 72: "bair", 73: "uair", 74: "dair" };
const PEACH = 12;
const PEACH_FLOAT = 341;
const PEACH_FLOAT_AERIALS = { 344: "nair", 345: "fair", 346: "bair", 347: "uair", 348: "dair" };
const TURNIP_ITEM = 99;

/** Apanhar até este tempo depois de uma escolha conta como o oponente ter acertado a leitura. */
const READ_FRAMES = 60;

/** Tech no chão. Para dentro ou para fora é em relação ao oponente, como no slippi-js. */
function techOption(state, p, o) {
  if (state === 199) return "no lugar";
  if (state !== 200 && state !== 201) return undefined;
  const facing = p.facingDirection === (p.positionX > o.positionX ? -1 : 1);
  return facing === (state === 200) ? "na direção do oponente" : "para longe do oponente";
}

/** Cair deitado de costas ou de frente, sem tech. */
const MISSED_TECH = new Set([183, 191]);
/** Abaixo disso a queda é quase imediata e ninguém consegue reagir com um tech. */
const REACTABLE_AIR_FRAMES = 15;

const LEDGE_HANG = new Set([252, 253]);
const isDamaged = (s) => (s >= 75 && s <= 91) || s === 38;
const isDying = (s) => s <= 10;
const isShielding = (s) => s >= 178 && s <= 182;

function ledgeOption(state) {
  if (state === 254 || state === 255) return "subir";
  if (state === 256 || state === 257) return "ataque";
  if (state === 258 || state === 259) return "rolamento";
  if (state >= 260 && state <= 263) return "pulo";
  if (state >= 24 && state <= 37) return "soltar";
  return undefined;
}

function getupOption(state) {
  if (state === 186 || state === 194) return "levantar parado";
  if (state === 187 || state === 195) return "ataque";
  if (state === 188 || state === 196) return "rolar para frente";
  if (state === 189 || state === 197) return "rolar para trás";
  return undefined;
}

function blastZone(deathState) {
  if (deathState === 0) return "embaixo";
  if (deathState === 1 || deathState === 2) return "lateral";
  if (deathState >= 3 && deathState <= 10) return "topo";
  return undefined;
}

const MAX_MOMENTS = 5;
/** Trecho do replay que ilustra um conselho, com folga antes e depois. */
const moment = (from, to, before = 75, after = 60) => ({ de: Math.max(-39, from - before), ate: to + after });

const inc = (map, key, by = 1) => {
  map[key] = (map[key] ?? 0) + by;
};

const moveKey = (move) => (move ? moves.getMoveShortName(move.moveId) : "agarrão");

/** Tudo aqui é soma, para que várias partidas possam ser juntadas em um total só. */
export function emptyTotals() {
  return {
    partidas: 0, quadros: 0, inputs: 0, dano: 0,
    aberturas: 0, aberturasComUmGolpe: 0, neutroGanho: 0, neutroPerdido: 0, contraAtaques: 0,
    kills: 0, killsPercentual: 0, mortes: 0, mortesPercentual: 0, mortesCedo: 0, suicidios: 0,
    lcancelOk: 0, lcancelErro: 0, lcancelErroPorGolpe: {},
    recuperacoes: 0, recuperacoesOk: 0,
    techPerdido: 0, techs: {}, beirada: {}, levantar: {},
    techsPego: {}, beiradaPego: {}, levantarPego: {},
    rolamentos: 0, spotdodges: 0, wavedashes: 0, wavelands: 0, dashdances: 0,
    agarroesOk: 0, agarroesErro: 0,
    quadrosNoAr: 0, quadrosEscudo: 0, quadrosNoCentro: 0, quadrosComparados: 0, distancia: 0,
    ataques: {}, golpesQueAbrem: {}, golpesQueMatam: {},
    quadrosFlutuando: 0, nabos: 0,
  };
}

export function sumTotals(list) {
  const out = emptyTotals();
  for (const totals of list) {
    for (const [key, value] of Object.entries(totals)) {
      if (typeof value === "number") out[key] = (out[key] ?? 0) + value;
      else for (const [k, v] of Object.entries(value)) inc(out[key], k, v);
    }
  }
  return out;
}

function scanFrames(frames, me, opp, stageId, isPeach) {
  const moments = { lcancel: [], tech: [], recuperacaoOk: [], recuperacaoFalha: [], techPego: [], beiradaPego: [], levantarPego: [] };
  const edge = EDGE_X[stageId];
  const t = {
    quadrosNoAr: 0, quadrosEscudo: 0, quadrosNoCentro: 0, quadrosComparados: 0, distancia: 0,
    lcancelErroPorGolpe: {}, techs: {}, beirada: {}, levantar: {}, aereosFlutuando: {},
    techsPego: {}, beiradaPego: {}, levantarPego: {},
    quadrosFlutuando: 0, recuperacoes: 0, recuperacoesOk: 0, techPerdido: 0,
  };
  const turnips = new Set();
  let prev;
  let lastDamaged = -Infinity;
  let recovering = false;
  let recoveryStart = 0;
  let airStreak = 0;

  // Escolhas recentes, à espera de saber se a pessoa apanhou logo depois.
  let choices = [];
  const choose = (n, p, option, counts, clips) => choices.push({ n, option, counts, clips, percent: p.percent, stocks: p.stocksRemaining });

  const numbers = Object.keys(frames).map(Number).sort((a, b) => a - b);
  for (const n of numbers) {
    const frame = frames[n];
    if (isPeach) {
      for (const item of frame.items ?? []) {
        if (item.typeId === TURNIP_ITEM && item.owner === me) turnips.add(item.spawnId);
      }
    }
    const p = frame.players[me]?.post;
    const o = frame.players[opp]?.post;
    if (!p || !o || n < 0) continue;
    const s = p.actionStateId;
    const changed = prev && prev.actionStateId !== s;

    if (p.isAirborne) t.quadrosNoAr++;
    if (isShielding(s)) t.quadrosEscudo++;
    if (!isDying(s) && !isDying(o.actionStateId)) {
      t.quadrosComparados++;
      t.distancia += Math.hypot(p.positionX - o.positionX, p.positionY - o.positionY);
      if (Math.abs(p.positionX) < Math.abs(o.positionX)) t.quadrosNoCentro++;
    }
    if (isDamaged(s)) lastDamaged = n;

    choices = choices.filter((c) => {
      if (n - c.n > READ_FRAMES) return false;
      if (p.percent <= c.percent && p.stocksRemaining === c.stocks) return true;
      inc(t[c.counts], c.option);
      if (c.clips) moments[c.clips].push(moment(c.n, n, 45, 45));
      return false;
    });

    if (changed) {
      if (p.lCancelStatus === 2 && AERIAL_LANDINGS[s]) {
        inc(t.lcancelErroPorGolpe, AERIAL_LANDINGS[s]);
        moments.lcancel.push(moment(n, n, 45, 45));
      }
      if (LEDGE_HANG.has(prev.actionStateId)) {
        const option = ledgeOption(s);
        if (option) {
          inc(t.beirada, option);
          choose(n, p, option, "beiradaPego", "beiradaPego");
        }
      }
      if (MISSED_TECH.has(s) && airStreak >= REACTABLE_AIR_FRAMES) {
        t.techPerdido++;
        choose(n, p, "sem tech", "techsPego");
        moments.tech.push(moment(n, n, 60, 60));
      }
      const tech = techOption(s, p, o);
      if (tech) {
        inc(t.techs, tech);
        choose(n, p, tech, "techsPego", "techPego");
      }
      const getup = getupOption(s);
      if (getup) {
        inc(t.levantar, getup);
        choose(n, p, getup, "levantarPego", "levantarPego");
      }
      if (isPeach && PEACH_FLOAT_AERIALS[s]) inc(t.aereosFlutuando, PEACH_FLOAT_AERIALS[s]);
    }
    if (isPeach && (s === PEACH_FLOAT || PEACH_FLOAT_AERIALS[s])) t.quadrosFlutuando++;

    // Só conta como recuperação quando a pessoa foi jogada para fora, não quando saiu para atacar.
    if (edge) {
      const lostStock = prev && p.stocksRemaining < prev.stocksRemaining;
      if (recovering) {
        if (lostStock || isDying(s)) {
          recovering = false;
          moments.recuperacaoFalha.push(moment(recoveryStart, n, 45, 30));
        }
        else if (LEDGE_HANG.has(s) || Math.abs(p.positionX) < edge) {
          t.recuperacoesOk++;
          recovering = false;
          moments.recuperacaoOk.push(moment(recoveryStart, n, 45, 45));
        }
      } else if (p.isAirborne && !isDying(s) && Math.abs(p.positionX) > edge + 10 && n - lastDamaged <= 90) {
        t.recuperacoes++;
        recovering = true;
        recoveryStart = n;
      }
    }
    airStreak = p.isAirborne ? airStreak + 1 : 0;
    prev = p;
  }
  t.nabos = turnips.size;
  return { scan: t, moments };
}

/** Mortes de `victim`, com o golpe que matou ou a marca de suicídio. */
function listDeaths(stats, victim) {
  return stats.stocks
    .filter((stock) => stock.playerIndex === victim && stock.endFrame != null && stock.deathAnimation != null)
    .map((stock) => {
      const punish = stats.conversions.find(
        (c) => c.playerIndex === victim && c.didKill && Math.abs(c.endFrame - stock.endFrame) <= 2,
      );
      const lastHit = punish?.moves.at(-1);
      return {
        trecho: punish ? moment(punish.startFrame, stock.endFrame, 60, 45) : moment(stock.endFrame, stock.endFrame, 300, 30),
        segundo: Math.max(0, Math.round(stock.endFrame / FPS)),
        percentual: Math.round(stock.endPercent ?? stock.currentPercent ?? 0),
        zona: blastZone(stock.deathAnimation),
        suicidio: !punish,
        golpe: punish ? moveKey(lastHit) : undefined,
        abertura: punish ? moveKey(punish.moves[0]) : undefined,
        golpesNoCombo: punish?.moves.length ?? 0,
        segundosAteMorrer: lastHit ? Math.round(((stock.endFrame - lastHit.frame) / FPS) * 10) / 10 : undefined,
      };
    });
}

function playerTotals({ stats, frames, me, opp, stageId, characterId }) {
  const { scan, moments } = scanFrames(frames, me, opp, stageId, characterId === PEACH);
  const actions = stats.actionCounts.find((a) => a.playerIndex === me);
  const overall = stats.overall.find((o) => o.playerIndex === me);
  const mine = stats.conversions.filter((c) => c.playerIndex === opp);
  const theirs = stats.conversions.filter((c) => c.playerIndex === me);
  const deaths = listDeaths(stats, me);
  const kills = listDeaths(stats, opp).filter((d) => !d.suicidio);
  const { aereosFlutuando, ...frameTotals } = scan;

  const totals = {
    ...emptyTotals(),
    ...frameTotals,
    partidas: 1,
    quadros: stats.playableFrameCount,
    inputs: overall.inputCounts.total,
    dano: overall.totalDamage,
    aberturas: mine.length,
    aberturasComUmGolpe: mine.filter((c) => c.moves.length <= 1 && !c.didKill).length,
    neutroGanho: mine.filter((c) => c.openingType === "neutral-win").length,
    neutroPerdido: theirs.filter((c) => c.openingType === "neutral-win").length,
    contraAtaques: mine.filter((c) => c.openingType === "counter-attack").length,
    kills: kills.length,
    killsPercentual: kills.reduce((sum, d) => sum + d.percentual, 0),
    mortes: deaths.length,
    mortesPercentual: deaths.reduce((sum, d) => sum + d.percentual, 0),
    mortesCedo: deaths.filter((d) => !d.suicidio && d.percentual < 60).length,
    suicidios: deaths.filter((d) => d.suicidio).length,
    lcancelOk: actions.lCancelCount.success,
    lcancelErro: actions.lCancelCount.fail,
    rolamentos: actions.rollCount,
    spotdodges: actions.spotDodgeCount,
    wavedashes: actions.wavedashCount,
    wavelands: actions.wavelandCount,
    dashdances: actions.dashDanceCount,
    agarroesOk: actions.grabCount.success,
    agarroesErro: actions.grabCount.fail,
    ataques: { ...actions.attackCount },
  };
  // O slippi-js não conta os aéreos que a Peach faz flutuando.
  for (const [move, count] of Object.entries(aereosFlutuando)) inc(totals.ataques, move, count);
  for (const c of mine) if (c.openingType === "neutral-win") inc(totals.golpesQueAbrem, moveKey(c.moves[0]));
  for (const d of kills) inc(totals.golpesQueMatam, d.golpe);

  const clip = (c) => moment(c.startFrame, c.endFrame ?? c.moves.at(-1)?.frame ?? c.startFrame, 60, 30);
  const byDamage = (a, b) => b.endPercent - b.startPercent - (a.endPercent - a.startPercent);
  const finished = mine.filter((c) => c.endFrame != null);
  Object.assign(moments, {
    suicidio: deaths.filter((d) => d.suicidio).map((d) => d.trecho),
    mortes: deaths.map((d) => d.trecho),
    mortesCedo: deaths.filter((d) => !d.suicidio && d.percentual < 60).map((d) => d.trecho),
    kills: kills.map((d) => d.trecho),
    neutroPerdido: theirs.filter((c) => c.openingType === "neutral-win").sort(byDamage).map(clip),
    neutroGanho: mine.filter((c) => c.openingType === "neutral-win").map(clip),
    umGolpe: finished.filter((c) => c.moves.length === 1 && !c.didKill).map(clip),
    melhorDano: finished.filter((c) => c.moves.length > 1).sort(byDamage).map(clip),
  });
  for (const key of Object.keys(moments)) moments[key] = moments[key].slice(0, MAX_MOMENTS);
  return { totals, deaths, moments };
}

function describePlayer(player) {
  return {
    indice: player.playerIndex,
    codigo: player.connectCode || undefined,
    nome: player.displayName || player.nametag || undefined,
    personagemId: player.characterId,
    personagem: characters.getCharacterName(player.characterId),
    cpu: player.type === TYPE_CPU,
  };
}

export function readSetup(game) {
  const settings = game.getSettings();
  if (!settings?.players?.length) return undefined;
  return {
    fase: stages.getStageName(settings.stageId),
    faseId: settings.stageId,
    umContraUm: settings.players.length === 2 && !settings.isTeams,
    jogadores: settings.players.map(describePlayer),
  };
}

export const sameCode = (a, b) => Boolean(a && b) && a.toUpperCase() === b.toUpperCase();

/** Descobre quem é a pessoa: pelo código, ou por ser o único humano contra a CPU. */
export function findMe(players, code) {
  const byCode = players.find((p) => sameCode(p.codigo, code));
  if (byCode) return byCode;
  const humans = players.filter((p) => !p.cpu);
  return humans.length === 1 ? humans[0] : undefined;
}

function readResult(game, me, opp) {
  const winners = game.getWinners().map((w) => w.playerIndex);
  if (winners.length === 1) return winners[0] === me ? "vitória" : "derrota";
  // Versões antigas do Slippi não gravam a colocação final; sobra olhar as vidas.
  const last = game.getLatestFrame()?.players;
  const mine = last?.[me]?.post.stocksRemaining;
  const theirs = last?.[opp]?.post.stocksRemaining;
  if (mine === undefined || theirs === undefined) return "indefinido";
  if (mine === theirs) return mine === 0 ? "empate" : "indefinido";
  return mine > theirs ? "vitória" : "derrota";
}

/** Aumente quando a análise mudar, para o histórico ser refeito. */
export const VERSION = 2;

export const MIN_SECONDS = 30;

/** Devolve `{ ignorada: motivo }` quando a partida não serve para análise. */
/** Código do Slippi digitado pela pessoa, ou undefined se o formato estiver errado. */
export function readCode(text) {
  const code = String(text ?? "").trim().toUpperCase();
  return /^[^\s#]{1,8}#\d{1,4}$/.test(code) ? code : undefined;
}

export function analyzeReplay(file, code) {
  const game = new SlippiGame(file);
  const setup = readSetup(game);
  if (!setup) return { ignorada: "arquivo sem partida" };
  if (!setup.umContraUm) return { ignorada: "não é 1 contra 1" };
  const eu = findMe(setup.jogadores, code);
  if (!eu) return { ignorada: "não sei qual jogador é você", semCodigo: true, jogadores: setup.jogadores };
  const oponente = setup.jogadores.find((p) => p !== eu);

  const stats = game.getStats();
  if (!stats || stats.playableFrameCount < MIN_SECONDS * FPS) return { ignorada: "partida curta demais" };
  const frames = game.getFrames();
  const common = { stats, frames, stageId: setup.faseId };
  const mine = playerTotals({ ...common, me: eu.indice, opp: oponente.indice, characterId: eu.personagemId });
  const theirs = playerTotals({ ...common, me: oponente.indice, opp: eu.indice, characterId: oponente.personagemId });

  return {
    versao: VERSION,
    data: game.getMetadata()?.startAt ?? undefined,
    fase: setup.fase,
    eu,
    oponente,
    contraCpu: oponente.cpu,
    duracao: Math.round(stats.playableFrameCount / FPS),
    resultado: readResult(game, eu.indice, oponente.indice),
    meus: mine.totals,
    dele: theirs.totals,
    momentos: { ...mine.moments, dele: theirs.moments },
    minhasMortes: mine.deaths,
    minhasKills: theirs.deaths.filter((d) => !d.suicidio),
  };
}
