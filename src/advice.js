/**
 * Transforma números em conselhos. Dano por abertura, trocas, porcentagem ao matar, volta ao palco e
 * edgeguard ficam perto dos quartis de Marth e Peach no slippi-ranked-stats, de Joey Farah (6,1 milhões
 * de replays ranqueados, dez/2026). Os outros limites são critérios de treino. Cada regra exige uma quantidade mínima de situações para
 * não tirar conclusão de um acaso.
 */

import { moveName } from "./names.js";

const ratio = (a, b) => (b > 0 ? a / b : undefined);
const pct = (x) => `${Math.round(x * 100)}%`;
const num = (x, digits = 1) => x.toFixed(digits).replace(".", ",");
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

const TM = "No Training Mode do UnclePunch";

function habit(map, minimum = 5, share = 0.65) {
  const n = total(map);
  if (n < minimum) return undefined;
  const [name, count] = top(map);
  return count / n >= share ? { name, count, n } : undefined;
}

const RULES = [
  ({ t }) => t.suicidios > 0 && {
    tipo: "erro", peso: 60 + 25 * (t.suicidios / t.partidas),
    titulo: "Vidas perdidas sozinho", momentos: "suicidio",
    evidencia: `${t.suicidios} de ${t.mortes} mortes vieram sem o oponente estar em um combo em você.`,
    treino: "Antes de sair do palco, decida como vai voltar. Guarde o pulo duplo para a volta e, na dúvida, fique no palco.",
  },
  ({ t, m }) => t.recuperacoes >= 4 && m.recuperacao < 0.7 && {
    tipo: "erro", peso: 75 * (1.2 - m.recuperacao),
    titulo: "Volta ao palco", momentos: "recuperacaoFalha",
    evidencia: `Você voltou em ${t.recuperacoesOk} de ${t.recuperacoes} vezes em que foi jogado para fora.`,
    treino: "Varie a volta: às vezes direto na beirada, às vezes alto no palco. Use o pulo duplo o mais tarde que der.",
  },
  ({ t, m }) => t.recuperacoes >= 5 && m.recuperacao >= 0.9 && {
    tipo: "acerto", peso: 60,
    titulo: "Volta ao palco", momentos: "recuperacaoOk",
    evidencia: `Você voltou em ${t.recuperacoesOk} de ${t.recuperacoes} vezes em que foi jogado para fora.`,
  },
  ({ t, m }) => m.lcancelN >= 8 && m.lcancel < 0.75 && {
    tipo: "erro", peso: 90 * (1 - m.lcancel) + 25,
    titulo: "L-cancel", momentos: "lcancel",
    evidencia: `Você acertou ${pct(m.lcancel)} (${t.lcancelOk} de ${m.lcancelN}).${
      total(t.lcancelErroPorGolpe) ? ` O golpe em que mais errou foi o ${moveName(top(t.lcancelErroPorGolpe)[0])}.` : ""}`,
    treino: `${TM}, abra o L-Cancel Training por 10 minutos. Aperte L, R ou Z até 7 quadros antes de tocar o chão.`,
  },
  ({ t, m }) => m.lcancelN >= 8 && m.lcancel >= 0.85 && {
    tipo: "acerto", peso: 70 * m.lcancel,
    titulo: "L-cancel",
    evidencia: `Você acertou ${pct(m.lcancel)} (${t.lcancelOk} de ${m.lcancelN}).`,
  },
  ({ t, m, o }) => m.neutroN >= 8 && m.neutro < 0.4 && {
    tipo: "erro", peso: 80 * (1.1 - m.neutro),
    titulo: "Começo das trocas", momentos: "neutroPerdido",
    evidencia: `Você acertou primeiro em ${t.neutroGanho} de ${m.neutroN} trocas.${
      total(o.golpesQueAbrem) ? ` O que mais te pegou foi: ${moveName(top(o.golpesQueAbrem)[0])}.` : ""}`,
    treino: "Fique um pouco fora do alcance, espere o golpe do oponente falhar e só então entre.",
  },
  ({ t, m }) => m.neutroN >= 8 && m.neutro >= 0.57 && {
    tipo: "acerto", peso: 100 * m.neutro,
    titulo: "Começo das trocas", momentos: "neutroGanho",
    evidencia: `Você acertou primeiro em ${t.neutroGanho} de ${m.neutroN} trocas${
      total(t.golpesQueAbrem) ? `, principalmente com ${moveName(top(t.golpesQueAbrem)[0])}` : ""}.`,
  },
  ({ t, m }) => t.aberturas >= 8 && m.umGolpe > 0.6 && {
    tipo: "erro", peso: 70 * m.umGolpe + 10,
    titulo: "Continuar depois do primeiro acerto", momentos: "umGolpe",
    evidencia: `${pct(m.umGolpe)} dos seus acertos pararam em um golpe só. Média de ${num(m.danoPorAbertura)}% de dano por abertura.`,
    treino: `${TM}, use o Training Lab ou o Combo Training e repita uma única sequência do seu personagem até ela sair sem pensar.`,
  },
  ({ t, m }) => t.aberturas >= 8 && m.danoPorAbertura >= 25 && {
    tipo: "acerto", peso: 2.5 * Math.min(m.danoPorAbertura, 35),
    titulo: "Dano por abertura", momentos: "melhorDano",
    evidencia: `Cada vez que você acertou, tirou em média ${num(m.danoPorAbertura)}%.`,
  },
  ({ t, m }) => t.kills >= 2 && m.percentualKill > 135 && {
    tipo: "erro", peso: 50 + (m.percentualKill - 135) / 2,
    titulo: "Demora para matar", momentos: "kills",
    evidencia: `O oponente morreu com ${Math.round(m.percentualKill)}% em média.`,
    treino: "A partir de uns 80%, pare de buscar dano e procure o golpe que manda para fora. Depois, vá até a beirada impedir a volta.",
  },
  ({ o, m }) => o.recuperacoes >= 8 && m.edgeguard < 0.08 && {
    tipo: "erro", peso: 55,
    titulo: "Impedir a volta do oponente", momentos: "dele.recuperacaoOk",
    evidencia: `O oponente saiu do palco ${o.recuperacoes} vezes e voltou em ${o.recuperacoesOk}.`,
    treino: "Quando ele sair, corra para a beirada. Só segurar a beirada na hora certa já mata muitos personagens.",
  },
  ({ o, m }) => o.recuperacoes >= 4 && m.edgeguard >= 0.3 && {
    tipo: "acerto", peso: 80 * m.edgeguard,
    titulo: "Impedir a volta do oponente", momentos: "dele.recuperacaoFalha",
    evidencia: `De ${o.recuperacoes} vezes que ele saiu do palco, ${o.recuperacoes - o.recuperacoesOk} terminaram em morte.`,
  },
  ({ t, m }) => m.techN >= 5 && m.techPerdido > 0.5 && {
    tipo: "erro", peso: 65 * m.techPerdido + 20,
    titulo: "Tech no chão", momentos: "tech",
    evidencia: `Você caiu sem fazer o tech em ${t.techPerdido} de ${m.techN} quedas em que dava tempo.`,
    treino: "Quando for lançado, já espere o chão: aperte L ou R até 20 quadros antes de bater nele.",
  },
  ({ t }) => {
    const h = habit(t.techs);
    return h && {
      tipo: "erro", peso: 45, titulo: "Tech previsível", momentos: "techPego",
      evidencia: `Em ${h.count} de ${h.n} techs você foi ${h.name}. Um oponente atento espera ali.`,
      treino: "Escolha a direção olhando onde o oponente está, e misture as três opções.",
    };
  },
  ({ t }) => {
    const h = habit(t.beirada);
    return h && {
      tipo: "erro", peso: 48, titulo: "Saída da beirada previsível", momentos: "beiradaPego",
      evidencia: `Em ${h.count} de ${h.n} saídas da beirada você escolheu: ${h.name}.`,
      treino: `Misture subir, rolar, pular e soltar com pulo duplo. ${TM}, o Ledgedash Training vem depois disso.`,
    };
  },
  ({ t }) => {
    const h = habit(t.levantar);
    return h && {
      tipo: "erro", peso: 42, titulo: "Levantar previsível", momentos: "levantarPego",
      evidencia: `Caído no chão, você escolheu "${h.name}" em ${h.count} de ${h.n} vezes.`,
      treino: "Alterne entre levantar parado, atacar e rolar para os dois lados.",
    };
  },
  ({ t, m }) => m.minutos >= 1 && m.esquivasPorMinuto > 7 && {
    tipo: "erro", peso: 40 + m.esquivasPorMinuto,
    titulo: "Rolamentos e esquivas demais",
    evidencia: `Foram ${t.rolamentos + t.spotdodges}, ou ${num(m.esquivasPorMinuto)} por minuto.`,
    treino: "Troque parte dos rolamentos por wavedash para trás. No UnclePunch há um Wavedash Training.",
  },
  ({ m }) => m.agarraoN >= 6 && m.agarrao < 0.35 && {
    tipo: "erro", peso: 48, titulo: "Agarrões no vazio",
    evidencia: `Só ${pct(m.agarrao)} de ${m.agarraoN} tentativas pegaram.`,
    treino: "Agarre depois que o oponente levantar o escudo ou errar um golpe, não na esperança de que ele fique parado.",
  },
  ({ m }) => m.minutos >= 1 && m.centro < 0.38 && {
    tipo: "erro", peso: 60 * (1 - m.centro), titulo: "Posição no palco",
    evidencia: `Você esteve mais perto do centro que o oponente em só ${pct(m.centro)} do tempo.`,
    treino: "Quando ganhar espaço, caminhe para o centro antes de atacar de novo.",
  },
  ({ m }) => m.minutos >= 1 && m.centro > 0.58 && {
    tipo: "acerto", peso: 80 * m.centro, titulo: "Posição no palco",
    evidencia: `Você esteve mais perto do centro que o oponente em ${pct(m.centro)} do tempo.`,
  },
  ({ t }) => t.mortes >= 3 && t.mortesCedo / t.mortes >= 0.5 && {
    tipo: "erro", peso: 62, titulo: "Morrendo cedo", momentos: "mortesCedo",
    evidencia: `${t.mortesCedo} de ${t.mortes} mortes vieram antes de 60%.`,
    treino: "Segure o direcional para sobreviver: contra golpes que jogam para o lado, para cima e na direção do palco.",
  },
  ({ t, personagem }) => {
    if (personagem !== "Marth") return undefined;
    const n = total(t.ataques);
    const fsmash = t.ataques.fsmash ?? 0;
    return n >= 25 && fsmash / n > 0.2 && {
      tipo: "erro", peso: 52, titulo: "Marth: forward smash demais",
      evidencia: `${fsmash} de ${n} golpes foram forward smash, que deixa você parado se errar.`,
      treino: "Guarde para quando o oponente estiver preso. No resto, use fair, dtilt e agarrão.",
    };
  },
  ({ t, m, personagem }) => personagem === "Marth" && m.ataquesN >= 25 && m.agarraoN / (m.ataquesN + m.agarraoN) < 0.08 && {
    tipo: "erro", peso: 50, titulo: "Marth: poucos agarrões",
    evidencia: `Foram ${m.agarraoN} tentativas de agarrão para ${m.ataquesN} golpes.`,
    treino: "O agarrão do Marth tem um dos maiores alcances do jogo e começa seus melhores combos. Procure mais por ele.",
  },
  ({ t, personagem }) => {
    if (personagem !== "Peach") return undefined;
    const n = total(t.ataques);
    const dsmash = t.ataques.dsmash ?? 0;
    return n >= 25 && dsmash / n > 0.25 && {
      tipo: "erro", peso: 52, titulo: "Peach: down smash demais",
      evidencia: `${dsmash} de ${n} golpes foram down smash.`,
      treino: "Ele é forte, mas oponentes melhores bloqueiam e punem. Abra mais com aéreos flutuando e nabos.",
    };
  },
  ({ t, m, personagem }) => personagem === "Peach" && m.minutos >= 1 && t.quadrosFlutuando / t.quadros < 0.05 && {
    tipo: "erro", peso: 58, titulo: "Peach: pouca flutuação",
    evidencia: `Você flutuou em ${pct(t.quadrosFlutuando / t.quadros)} do tempo.`,
    treino: "Segure para baixo e o pulo para flutuar rente ao chão, e ataque dali. É a base da personagem.",
  },
  ({ t, m, personagem }) => personagem === "Peach" && m.minutos >= 1 && t.nabos / m.minutos < 1 && {
    tipo: "erro", peso: 44, titulo: "Peach: poucos nabos",
    evidencia: `Você puxou ${t.nabos} em ${num(m.minutos)} minutos.`,
    treino: "Puxe um nabo sempre que o oponente estiver longe ou voltando ao palco.",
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
