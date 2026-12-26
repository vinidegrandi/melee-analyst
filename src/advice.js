/**
 * Transforma números em conselhos. Dano por abertura, trocas, porcentagem ao matar, volta ao palco e
 * edgeguard ficam perto dos quartis de Marth e Peach no slippi-ranked-stats, de Joey Farah (6,1 milhões
 * de replays ranqueados, dez/2026). Os outros limites são critérios de treino. Cada regra exige uma quantidade mínima de situações para
 * não tirar conclusão de um acaso.
 */

import { moveName } from "./names.js";

const ratio = (a, b) => (b > 0 ? a / b : undefined);
const pct = (x) => `${Math.round(x * 100)}%`;
const num = (x, digits = 1) => x.toFixed(digits);
const total = (map) => Object.values(map).reduce((a, b) => a + b, 0);
const top = (map) => Object.entries(map).sort((a, b) => b[1] - a[1])[0];

export function metrics(t, opp) {
  const minutes = t.quadros / 3600;
  const attacks = total(t.ataques);
  const aerials = ["nair", "fair", "bair", "uair", "dair"].reduce((sum, m) => sum + (t.ataques[m] ?? 0), 0);
  const techTries = total(t.techs) + t.techPerdido;
  return {
    minutos: minutes,
    lcancel: ratio(t.lcancelOk, t.lcancelOk + t.lcancelErro),
    lcancelN: t.lcancelOk + t.lcancelErro,
    neutro: ratio(t.neutroGanho, t.neutroGanho + t.neutroPerdido),
    neutroN: t.neutroGanho + t.neutroPerdido,
    danoPorAbertura: ratio(t.dano, t.aberturas),
    aberturasPorKill: ratio(t.aberturas, t.kills),
    umGolpe: ratio(t.aberturasComUmGolpe, t.aberturas),
    percentualKill: ratio(t.killsPercentual, t.kills),
    percentualMorte: ratio(t.mortesPercentual, t.mortes),
    recuperacao: ratio(t.recuperacoesOk, t.recuperacoes),
    edgeguard: opp ? ratio(opp.recuperacoes - opp.recuperacoesOk, opp.recuperacoes) : undefined,
    techPerdido: ratio(t.techPerdido, techTries),
    techN: techTries,
    agarrao: ratio(t.agarroesOk, t.agarroesOk + t.agarroesErro),
    agarraoN: t.agarroesOk + t.agarroesErro,
    centro: ratio(t.quadrosNoCentro, t.quadrosComparados),
    distancia: ratio(t.distancia, t.quadrosComparados),
    noAr: ratio(t.quadrosNoAr, t.quadros),
    escudo: ratio(t.quadrosEscudo, t.quadros),
    aereos: ratio(aerials, attacks),
    ataquesN: attacks,
    inputsPorMinuto: ratio(t.inputs, minutes),
    esquivasPorMinuto: ratio(t.rolamentos + t.spotdodges, minutes),
    movimentoPorMinuto: ratio(t.wavedashes + t.wavelands + t.dashdances, minutes),
  };
}

const TM = "In UnclePunch's Training Mode";

function habit(map, minimum = 5, share = 0.65) {
  const n = total(map);
  if (n < minimum) return undefined;
  const [name, count] = top(map);
  return count / n >= share ? { name, count, n } : undefined;
}

const RULES = [
  ({ t }) => t.suicidios > 0 && {
    tipo: "erro", peso: 60 + 25 * (t.suicidios / t.partidas),
    titulo: "Self-destructs", momentos: "suicidio",
    evidencia: `${t.suicidios} of ${t.mortes} deaths came without the opponent having you in a combo.`,
    treino: "Before you go offstage, decide how you will get back. Save your double jump for the recovery and, when in doubt, stay on stage.",
  },
  ({ t, m }) => t.recuperacoes >= 4 && m.recuperacao < 0.7 && {
    tipo: "erro", peso: 75 * (1.2 - m.recuperacao),
    titulo: "Recovery", momentos: "recuperacaoFalha",
    evidencia: `You made it back ${t.recuperacoesOk} of the ${t.recuperacoes} times you were knocked offstage.`,
    treino: "Mix up your recovery: sometimes straight to the ledge, sometimes high onto the stage. Use your double jump as late as you can.",
  },
  ({ t, m }) => t.recuperacoes >= 5 && m.recuperacao >= 0.9 && {
    tipo: "acerto", peso: 60,
    titulo: "Recovery", momentos: "recuperacaoOk",
    evidencia: `You made it back ${t.recuperacoesOk} of the ${t.recuperacoes} times you were knocked offstage.`,
  },
  ({ t, m }) => m.lcancelN >= 8 && m.lcancel < 0.75 && {
    tipo: "erro", peso: 90 * (1 - m.lcancel) + 25,
    titulo: "L-cancel", momentos: "lcancel",
    evidencia: `You hit ${pct(m.lcancel)} (${t.lcancelOk} of ${m.lcancelN}).${
      total(t.lcancelErroPorGolpe) ? ` You missed it most on ${moveName(top(t.lcancelErroPorGolpe)[0])}.` : ""}`,
    treino: `${TM}, run L-Cancel Training for 10 minutes. Press L, R or Z within the 7 frames before you land.`,
  },
  ({ t, m }) => m.lcancelN >= 8 && m.lcancel >= 0.85 && {
    tipo: "acerto", peso: 70 * m.lcancel,
    titulo: "L-cancel",
    evidencia: `You hit ${pct(m.lcancel)} (${t.lcancelOk} of ${m.lcancelN}).`,
  },
  ({ t, m, o }) => m.neutroN >= 8 && m.neutro < 0.4 && {
    tipo: "erro", peso: 80 * (1.1 - m.neutro),
    titulo: "Neutral", momentos: "neutroPerdido",
    evidencia: `You landed the first hit in ${t.neutroGanho} of ${m.neutroN} neutral exchanges.${
      total(o.golpesQueAbrem) ? ` What caught you most: ${moveName(top(o.golpesQueAbrem)[0])}.` : ""}`,
    treino: "Stay just outside their range, wait for the opponent to whiff, and only then go in.",
  },
  ({ t, m }) => m.neutroN >= 8 && m.neutro >= 0.57 && {
    tipo: "acerto", peso: 100 * m.neutro,
    titulo: "Neutral", momentos: "neutroGanho",
    evidencia: `You landed the first hit in ${t.neutroGanho} of ${m.neutroN} neutral exchanges${
      total(t.golpesQueAbrem) ? `, mostly with ${moveName(top(t.golpesQueAbrem)[0])}` : ""}.`,
  },
  ({ t, m }) => t.aberturas >= 8 && m.umGolpe > 0.6 && {
    tipo: "erro", peso: 70 * m.umGolpe + 10,
    titulo: "Punish game", momentos: "umGolpe",
    evidencia: `${pct(m.umGolpe)} of your openings stopped at a single hit. You averaged ${num(m.danoPorAbertura)}% damage per opening.`,
    treino: `${TM}, use Training Lab or Combo Training and repeat one single combo with your character until it is automatic.`,
  },
  ({ t, m }) => t.aberturas >= 8 && m.danoPorAbertura >= 25 && {
    tipo: "acerto", peso: 2.5 * Math.min(m.danoPorAbertura, 35),
    titulo: "Damage per opening", momentos: "melhorDano",
    evidencia: `Each time you got an opening, you dealt ${num(m.danoPorAbertura)}% on average.`,
  },
  ({ t, m }) => t.kills >= 2 && m.percentualKill > 135 && {
    tipo: "erro", peso: 50 + (m.percentualKill - 135) / 2,
    titulo: "Slow to close out stocks", momentos: "kills",
    evidencia: `The opponent died at ${Math.round(m.percentualKill)}% on average.`,
    treino: "From around 80%, stop looking for damage and look for the hit that sends them offstage. Then go to the ledge and edgeguard.",
  },
  ({ o, m }) => o.recuperacoes >= 8 && m.edgeguard < 0.08 && {
    tipo: "erro", peso: 55,
    titulo: "Edgeguarding", momentos: "dele.recuperacaoOk",
    evidencia: `The opponent went offstage ${o.recuperacoes} times and made it back ${o.recuperacoesOk}.`,
    treino: "When they go offstage, run to the ledge. Just grabbing the ledge at the right time already kills many characters.",
  },
  ({ o, m }) => o.recuperacoes >= 4 && m.edgeguard >= 0.3 && {
    tipo: "acerto", peso: 80 * m.edgeguard,
    titulo: "Edgeguarding", momentos: "dele.recuperacaoFalha",
    evidencia: `Of the ${o.recuperacoes} times they went offstage, ${o.recuperacoes - o.recuperacoesOk} ended in a stock.`,
  },
  ({ t, m }) => m.techN >= 5 && m.techPerdido > 0.5 && {
    tipo: "erro", peso: 65 * m.techPerdido + 20,
    titulo: "Missed techs", momentos: "tech",
    evidencia: `You missed the tech on ${t.techPerdido} of the ${m.techN} knockdowns where you had time to react.`,
    treino: "As soon as you get launched, get ready for the ground: press L or R within the 20 frames before you hit it.",
  },
  ({ t }) => {
    const h = habit(t.techs);
    return h && {
      tipo: "erro", peso: 45, titulo: "Predictable techs", momentos: "techPego",
      evidencia: `On ${h.count} of ${h.n} techs you chose: ${h.name}. An attentive opponent waits for that.`,
      treino: "Pick the direction by looking at where the opponent is, and mix all three options.",
    };
  },
  ({ t }) => {
    const h = habit(t.beirada);
    return h && {
      tipo: "erro", peso: 48, titulo: "Predictable ledge options", momentos: "beiradaPego",
      evidencia: `On ${h.count} of ${h.n} times at the ledge you chose: ${h.name}.`,
      treino: `Mix getup, roll, jump and dropping into a double jump. ${TM}, Ledgedash Training comes after that.`,
    };
  },
  ({ t }) => {
    const h = habit(t.levantar);
    return h && {
      tipo: "erro", peso: 42, titulo: "Predictable getups", momentos: "levantarPego",
      evidencia: `Knocked down, you chose "${h.name}" on ${h.count} of ${h.n} times.`,
      treino: "Alternate between standing up in place, getup attack and rolling both ways.",
    };
  },
  ({ t, m }) => m.minutos >= 1 && m.esquivasPorMinuto > 7 && {
    tipo: "erro", peso: 40 + m.esquivasPorMinuto,
    titulo: "Too many rolls and spot dodges",
    evidencia: `You did ${t.rolamentos + t.spotdodges}, or ${num(m.esquivasPorMinuto)} per minute.`,
    treino: "Replace some of those rolls with a wavedash back. UnclePunch has a Wavedash Training event.",
  },
  ({ m }) => m.agarraoN >= 6 && m.agarrao < 0.35 && {
    tipo: "erro", peso: 48, titulo: "Whiffed grabs",
    evidencia: `Only ${pct(m.agarrao)} of ${m.agarraoN} grab attempts connected.`,
    treino: "Grab after the opponent shields or whiffs a move, not in the hope that they stand still.",
  },
  ({ m }) => m.minutos >= 1 && m.centro < 0.38 && {
    tipo: "erro", peso: 60 * (1 - m.centro), titulo: "Stage control",
    evidencia: `You were closer to center stage than the opponent only ${pct(m.centro)} of the time.`,
    treino: "When you gain space, walk to center stage before you attack again.",
  },
  ({ m }) => m.minutos >= 1 && m.centro > 0.58 && {
    tipo: "acerto", peso: 80 * m.centro, titulo: "Stage control",
    evidencia: `You were closer to center stage than the opponent ${pct(m.centro)} of the time.`,
  },
  ({ t }) => t.mortes >= 3 && t.mortesCedo / t.mortes >= 0.5 && {
    tipo: "erro", peso: 62, titulo: "Dying early", momentos: "mortesCedo",
    evidencia: `${t.mortesCedo} of ${t.mortes} deaths came before 60%.`,
    treino: "Use survival DI: against moves that send you sideways, hold up and in, toward the stage.",
  },
  ({ t, personagem }) => {
    if (personagem !== "Marth") return undefined;
    const n = total(t.ataques);
    const fsmash = t.ataques.fsmash ?? 0;
    return n >= 25 && fsmash / n > 0.2 && {
      tipo: "erro", peso: 52, titulo: "Marth: too many fsmashes",
      evidencia: `${fsmash} of ${n} attacks were fsmash, which leaves you stuck if it whiffs.`,
      treino: "Save it for when the opponent is stuck. The rest of the time, use fair, dtilt and grab.",
    };
  },
  ({ t, m, personagem }) => personagem === "Marth" && m.ataquesN >= 25 && m.agarraoN / (m.ataquesN + m.agarraoN) < 0.08 && {
    tipo: "erro", peso: 50, titulo: "Marth: too few grabs",
    evidencia: `You tried ${m.agarraoN} grabs against ${m.ataquesN} attacks.`,
    treino: "Marth's grab has some of the longest range in the game and starts his best combos. Look for it more often.",
  },
  ({ t, personagem }) => {
    if (personagem !== "Peach") return undefined;
    const n = total(t.ataques);
    const dsmash = t.ataques.dsmash ?? 0;
    return n >= 25 && dsmash / n > 0.25 && {
      tipo: "erro", peso: 52, titulo: "Peach: too many dsmashes",
      evidencia: `${dsmash} of ${n} attacks were dsmash.`,
      treino: "It is strong, but better opponents shield it and punish. Open more often with float aerials and turnips.",
    };
  },
  ({ t, m, personagem }) => personagem === "Peach" && m.minutos >= 1 && t.quadrosFlutuando / t.quadros < 0.05 && {
    tipo: "erro", peso: 58, titulo: "Peach: not enough floating",
    evidencia: `You were floating ${pct(t.quadrosFlutuando / t.quadros)} of the time.`,
    treino: "Hold down and jump to float just above the ground, and attack from there. It is the core of the character.",
  },
  ({ t, m, personagem }) => personagem === "Peach" && m.minutos >= 1 && t.nabos / m.minutos < 1 && {
    tipo: "erro", peso: 44, titulo: "Peach: too few turnips",
    evidencia: `You pulled ${t.nabos} in ${num(m.minutos)} minutes.`,
    treino: "Pull a turnip whenever the opponent is far away or recovering.",
  },
];

/** `meus` e `dele` podem ser de uma partida ou da soma de várias. */
export function coach({ meus, dele, personagem }) {
  const context = { t: meus, o: dele, m: metrics(meus, dele), personagem };
  const found = RULES.map((rule) => rule(context)).filter(Boolean).sort((a, b) => b.peso - a.peso);
  const errors = found.filter((f) => f.tipo === "erro");
  return {
    numeros: context.m,
    numerosDele: metrics(dele, meus),
    erros: errors,
    acertos: found.filter((f) => f.tipo === "acerto"),
    prioridades: errors.slice(0, 3),
  };
}
