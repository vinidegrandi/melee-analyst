import fs from "node:fs";
import path from "node:path";
import { SlippiGame } from "@slippi/slippi-js/node";
import { currentMove } from "../moves.js";
import { STAGES } from "./stages.js";

const DATA = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "personagens.json"), "utf8"));
const MAX_FRAMES = 60 * 20;
const SPACIES = new Set([1, 22]);
const FOD = 2;

const round = (x) => Math.round(x * 100) / 100;

function animationName(post) {
  const action = DATA.acoes[post.actionStateId];
  const character = DATA.personagens[post.internalCharacterId];
  return character?.animacoes[action] ?? character?.especiais[post.actionStateId] ?? action;
}

/** Primeiro quadro da ação atual, de onde vêm a direção e o ângulo de alguns golpes. */
function actionStart(at, n) {
  let start = n;
  for (;;) {
    const now = at(start);
    const before = at(start - 1);
    if (!before || before.post.actionStateId !== now.post.actionStateId) return start;
    if (before.post.actionStateCounter > now.post.actionStateCounter) return start;
    start--;
  }
}

function rotation(at, n, start, name) {
  const { post } = at(n);
  if (name === "DamageFlyRoll") {
    const before = at(n - 1)?.post ?? post;
    return (Math.atan2(post.positionY - before.positionY, post.positionX - before.positionX) * 180) / Math.PI - 90;
  }
  if (SPACIES.has(post.internalCharacterId) && (post.actionStateId === 355 || post.actionStateId === 356)) {
    const { pre, post: first } = at(start);
    const angle = pre.joystickX || pre.joystickY ? Math.atan2(pre.joystickY, pre.joystickX) : Math.PI / 2;
    return (angle * 180) / Math.PI - (first.facingDirection === -1 ? 180 : 0);
  }
  return 0;
}

/** Recorta um trecho do replay com tudo o que a página precisa para desenhar. */
export async function buildClip({ file, from, to, me, animations }) {
  const game = new SlippiGame(file);
  const frames = game.getFrames();
  const settings = game.getSettings();
  const last = game.getLatestFrame()?.frame ?? 0;
  const start = Math.max(-39, Math.floor(from));
  const end = Math.min(last, Math.floor(to), start + MAX_FRAMES);

  const drawings = [];
  const drawingIndex = new Map();
  const fighters = settings.players.flatMap((p) => ["players", "followers"].map((group) => ({ group, index: p.playerIndex })));
  const quadros = [];
  const platforms = { 0: 22.125, 1: 16.125 };
  if (settings.stageId === FOD) {
    for (let n = -123; n < start; n++) for (const e of frames[n]?.stageEvents ?? []) if (e.height !== undefined) platforms[e.platform] = e.height * 0.80625;
  }

  for (let n = start; n <= end; n++) {
    if (!frames[n]) continue;
    const list = [];
    for (const { group, index } of fighters) {
      const at = (k) => frames[k]?.[group]?.[index];
      const now = at(n);
      if (!now) continue;
      const { post } = now;
      const character = DATA.personagens[post.internalCharacterId];
      const name = animationName(post);
      let drawing = -1;
      if (character && name) {
        const all = await animations.get(character.zip, name);
        if (all?.length) {
          const i = Math.floor(Math.max(0, post.actionStateCounter)) % all.length;
          const key = `${character.zip}/${name}/${i}`;
          if (!drawingIndex.has(key)) drawingIndex.set(key, drawings.push(all[i]) - 1);
          drawing = drawingIndex.get(key);
        }
      }
      const startOfAction = actionStart(at, n);
      const follows = name?.includes("Jump") || name === "SpecialHi" || name === "SpecialAirHi";
      const shielding = post.actionStateId >= 178 && post.actionStateId <= 182 && post.actionStateId !== 180;
      list.push({
        eu: index === me,
        x: round(post.positionX),
        y: round(post.positionY),
        lado: (follows ? post : at(startOfAction).post).facingDirection,
        giro: round(rotation(at, n, startOfAction, name)),
        escala: character?.escala ?? 1,
        d: drawing,
        pct: Math.round(post.percent),
        vidas: post.stocksRemaining,
        escudo: shielding && character
          ? [character.escudo[0], character.escudo[1], round(character.escudo[2] * ((post.shieldSize / 60) * 0.85 + 0.15))]
          : undefined,
        intangivel: post.hurtboxCollisionState > 0 || undefined,
        golpe: currentMove(post),
        lcancelErrado: at(startOfAction).post.lCancelStatus === 2 || undefined,
      });
    }
    const frame = { n, l: list };
    if (settings.stageId === FOD) {
      for (const e of frames[n].stageEvents ?? []) if (e.height !== undefined) platforms[e.platform] = e.height * 0.80625;
      frame.p = [round(platforms[1]), round(platforms[0])];
    }
    if (frames[n].items?.length) frame.i = frames[n].items.map((it) => [round(it.positionX), round(it.positionY)]);
    quadros.push(frame);
  }
  return { fase: STAGES[settings.stageId], desenhos: drawings, quadros };
}
