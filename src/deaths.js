import NOTES from "../conhecimento/matchups.json" with { type: "json" };
import { moveCard } from "./moves.js";
import { moveName } from "./names.js";

const MAX_CLIPS = 12;
const UNNAMED = new Set(["misc", "unknown"]);
const EXITS = { embaixo: "off the bottom", lateral: "off the side", topo: "off the top" };

const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const capital = (text) => text[0].toUpperCase() + text.slice(1);

function mostCommon(values) {
  const [group] = [...Map.groupBy(values, (v) => v)].sort((a, b) => b[1].length - a[1].length);
  return { value: group[0], count: group[1].length };
}

/** O que essas mortes têm em comum. Só entra o que aconteceu em pelo menos metade delas, e mais de uma vez. */
function inCommon(deaths) {
  const facts = [];
  const add = (count, text) => count >= 2 && count >= deaths.length / 2 && facts.push(`${count === deaths.length ? "In all of them" : `In ${count} of ${deaths.length}`}, ${text}.`);
  const percents = deaths.map((d) => d.percentual).sort((a, b) => a - b);
  facts.push(percents[0] === percents.at(-1) ? `You were at ${percents[0]}%.` : `You were between ${percents[0]}% and ${percents.at(-1)}%.`);
  const exit = mostCommon(deaths.map((d) => d.zona));
  if (exit.value) add(exit.count, `you died ${EXITS[exit.value]}`);
  const combos = deaths.filter((d) => d.golpesNoCombo > 1);
  if (combos.length) {
    const opener = mostCommon(combos.map((d) => d.abertura));
    add(opener.count, `the combo started with ${moveName(opener.value)}`);
  }
  if (deaths[0].golpe) add(deaths.length - combos.length, "it was a single hit, with no combo before it");
  return facts;
}

/** Junta as mortes que se repetem, com o trecho de cada uma. Recebe as partidas da mais nova para a mais antiga. */
export function deathPatterns(games, { min = 2, max = 4 } = {}) {
  const deaths = games.flatMap((game) => game.minhasMortes.map((d) => ({ ...d, game })));
  return [...Map.groupBy(deaths.filter((d) => d.suicidio || !UNNAMED.has(d.golpe)), (d) => (d.suicidio ? "sozinho" : d.golpe))]
    .filter(([, list]) => list.length >= min)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, max)
    .map(([key, list]) => {
      const alone = key === "sozinho";
      const opponents = [...new Set(list.map((d) => d.game.oponente.personagem))];
      return {
        titulo: alone ? "Died without being in a combo" : capital(moveName(key)),
        mortes: list.length,
        total: deaths.length,
        partidas: new Set(list.map((d) => d.game)).size,
        oponentes: opponents,
        emComum: inCommon(list),
        // Dica e frame data só valem para um confronto, então só entram quando o golpe é de um personagem só.
        dica: !alone && opponents.length === 1 ? NOTES[list[0].game.eu.personagem]?.[opponents[0]]?.golpes?.[key] : undefined,
        golpe: !alone && opponents.length === 1 ? moveCard(opponents[0], key) : undefined,
        trechos: list.slice(0, MAX_CLIPS).map(({ game, trecho, segundo, percentual }) => ({
          ...trecho,
          arquivo: game.arquivo,
          legenda: `${opponents.length > 1 ? `${game.oponente.personagem}, ` : ""}${time(segundo)}, ${percentual}%`,
        })),
      };
    });
}
