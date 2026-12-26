import { moveName } from "./names.js";

const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const bullets = (items) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "- Nothing stood out in this match.");
// Nomes de jogadores vêm do replay; sem isso poderiam virar formatação.
const plain = (text) => String(text ?? "").replace(/[\\`*_[\]<>#|]/g, "\\$&");

export function describeDeath(d) {
  const start = `${time(d.segundo)}, at ${d.percentual}%`;
  const zone = d.zona ? `, dying off the ${{ embaixo: "bottom", lateral: "side", topo: "top" }[d.zona]}` : "";
  if (d.suicidio) return `${start}: died without being in a combo${zone}.`;
  const combo = d.golpesNoCombo > 1 ? `, hit ${d.golpesNoCombo} of a combo that started with ${moveName(d.abertura)}` : "";
  // Demorar para morrer depois do último golpe, por baixo ou pelo lado, é não conseguir voltar.
  const failedReturn = d.zona !== "topo" && d.segundosAteMorrer >= 1.5 ? " You were sent offstage and could not make it back." : "";
  return `${start}: ${moveName(d.golpe)}${combo}${zone}.${failedReturn}`;
}

/** Dicas gerais do confronto, separadas do que foi medido nesta partida. */
function matchupSection(notes, mine, theirs) {
  const parts = [
    [`What ${mine} wants`, notes.seuLado],
    [`What ${theirs} wants`, notes.ladoDele],
    ["Moves that caught you", notes.golpes],
    ["Drills", notes.treino],
  ].filter(([, items]) => items.length);
  if (!parts.length) return "";
  return `\n\n## Tips for ${mine} vs ${theirs}\n\n${parts.map(([title, items]) => `### ${title}\n\n${bullets(items)}`).join("\n\n")}`;
}

export function toMarkdown(report) {
  const { eu, oponente, conselhos, explicacao } = report;
  const advice = (items, withDrill) =>
    bullets(items.map((i) => `**${i.titulo}.** ${i.evidencia}${withDrill && i.treino ? ` Drill: ${i.treino}` : ""}`));
  const notes = explicacao.notas;
  return `# ${eu.personagem} vs ${oponente.personagem}: ${report.resultado}

${plain(oponente.nome ?? oponente.codigo ?? "Opponent")} on ${report.fase}, ${time(report.duracao)} long.${report.contraCpu ? " Match against the CPU." : ""}

## What to practice now

${advice(conselhos.prioridades, true)}

## What you did right

${advice(conselhos.acertos, false)}

## What explains the result

### On your side

${bullets(explicacao.seuLado)}

### On the opponent's side

${bullets(explicacao.ladoDele)}

${report.padroes.length ? `## What killed you most

${bullets(report.padroes.map((p) => `**${p.titulo}**, ${p.mortes} of ${p.total} deaths. ${p.emComum.join(" ")}`))}

` : ""}## How you died

${bullets(report.minhasMortes.map(describeDeath))}${matchupSection(notes, eu.personagem, oponente.personagem)}
`;
}
