import { moveName } from "./names.js";

const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const bullets = (items) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "- Nada marcante nesta partida.");
// Nomes de jogadores vêm do replay; sem isso poderiam virar formatação.
const plain = (text) => String(text ?? "").replace(/[\\`*_[\]<>#|]/g, "\\$&");

export function describeDeath(d) {
  const start = `${time(d.segundo)}, com ${d.percentual}%`;
  const zone = d.zona ? `, saindo por ${{ embaixo: "baixo", lateral: "um dos lados", topo: "cima" }[d.zona]}` : "";
  if (d.suicidio) return `${start}: caiu sem estar em um combo${zone}.`;
  const combo = d.golpesNoCombo > 1 ? `, ${d.golpesNoCombo}º golpe de uma sequência que começou com ${moveName(d.abertura)}` : "";
  // Demorar para morrer depois do último golpe, por baixo ou pelo lado, é não conseguir voltar.
  const failedReturn = d.zona !== "topo" && d.segundosAteMorrer >= 1.5 ? " Você foi jogado para fora e não conseguiu voltar." : "";
  return `${start}: ${moveName(d.golpe)}${combo}${zone}.${failedReturn}`;
}

export function toMarkdown(report) {
  const { eu, oponente, conselhos, explicacao } = report;
  const advice = (items, withDrill) =>
    bullets(items.map((i) => `**${i.titulo}.** ${i.evidencia}${withDrill && i.treino ? ` Treino: ${i.treino}` : ""}`));
  const notes = explicacao.notas;
  return `# ${eu.personagem} contra ${oponente.personagem}: ${report.resultado}

${plain(oponente.nome ?? oponente.codigo ?? "Oponente")} em ${report.fase}, ${time(report.duracao)} de jogo.${report.contraCpu ? " Partida contra a CPU." : ""}

## O que treinar agora

${advice(conselhos.prioridades, true)}

## O que você fez certo

${advice(conselhos.acertos, false)}

## O que explica o resultado

### Do seu lado

${bullets([...explicacao.seuLado, ...notes.seuLado])}

### Do lado do oponente

${bullets([...explicacao.ladoDele, ...notes.ladoDele, ...notes.golpes])}

## Como você morreu

${bullets(report.minhasMortes.map(describeDeath))}${notes.treino.length ? `\n\n## Para este confronto\n\n${bullets(notes.treino)}` : ""}
`;
}
