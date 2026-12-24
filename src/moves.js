import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./config.js";
import { moveName } from "./names.js";

const FILE = path.join(ROOT, "conhecimento", "golpes.json");
const DATA = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {};

const INTERNAL_NAMES = [
  "Mario", "Fox", "Captain Falcon", "Donkey Kong", "Kirby", "Bowser", "Link", "Sheik", "Ness", "Peach", "Ice Climbers",
  "Ice Climbers", "Pikachu", "Samus", "Yoshi", "Jigglypuff", "Mewtwo", "Luigi", "Marth", "Zelda", "Young Link",
  "Dr. Mario", "Falco", "Pichu", "Mr. Game & Watch", "Ganondorf", "Roy",
];

const ORDER = [
  "jab", "dash", "ftilt", "utilt", "dtilt", "fsmash", "usmash", "dsmash", "nair", "fair", "bair", "uair", "dair",
  "neutral-b", "side-b", "up-b", "down-b", "agarrão", "pummel", "fthrow", "bthrow", "uthrow", "dthrow",
];

function stateMove(name, state) {
  if (name === "Peach" && state >= 344 && state <= 348) return ["nair", "fair", "bair", "uair", "dair"][state - 344];
  if (state === 44) return "jab";
  if (state === 50) return "dash";
  if (state >= 51 && state <= 55) return "ftilt";
  if (state === 56) return "utilt";
  if (state === 57) return "dtilt";
  if (state >= 58 && state <= 62) return "fsmash";
  if (state === 63) return "usmash";
  if (state === 64) return "dsmash";
  if (state >= 65 && state <= 69) return ["nair", "fair", "bair", "uair", "dair"][state - 65];
  if (state === 212) return "agarrão";
  return undefined;
}

export function moveCard(character, key) {
  const m = DATA[character]?.[key];
  if (!m || m.inicio === undefined || m.fim === undefined) return undefined;
  const { inicio, fim, total, aterrissagem, noEscudo, dano, imagem, fonte } = m;
  // Os links vêm de um arquivo de dados; só passam endereços https.
  const link = [imagem, fonte].find((u) => typeof u === "string" && u.startsWith("https://"));
  return { chave: key, nome: moveName(key), personagem: character, inicio, fim, total, aterrissagem, noEscudo, dano, link };
}

export const characterMoves = (character) => ORDER.map((key) => moveCard(character, key)).filter(Boolean);
export const charactersWithMoves = () => Object.keys(DATA).sort();

/** O golpe que o personagem está dando neste quadro do replay e em que ponto dele está. */
export function currentMove(post) {
  const character = INTERNAL_NAMES[post.internalCharacterId];
  const card = moveCard(character, stateMove(character, post.actionStateId));
  if (!card) return undefined;
  const quadro = Math.floor(post.actionStateCounter);
  return { nome: card.nome, quadro, inicio: card.inicio, fim: card.fim, total: card.total, ativo: quadro >= card.inicio && quadro <= card.fim };
}
