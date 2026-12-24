import { SlippiGame } from "@slippi/slippi-js/node";
import { currentMove } from "../moves.js";
import ACTIONS from "./acoes.json" with { type: "json" };
import { STAGES } from "./stages.js";

const MAX_FRAMES = 60 * 20;
const FOD = 2;

const round = (x) => Math.round(x * 100) / 100;

// Da ação do jogo para a pose do boneco. A primeira regra que combina vale.
const POSES = [
  [/^(Dead|Sleep)/, "fora"],
  [/^Cliff(Catch|Wait)/, "beirada"],
  [/^Down(Bound|Wait|Damage)|^ShieldBreakDown/, "caido"],
  [/^(Damage|Capture|Thrown|Shouldered|ShieldBreakF|FuraFura)/, "atingido"],
  [/^(Escape|Passive|Down|CliffEscape)/, "rolando"],
  [/^Guard/, "escudo"],
  [/^(Catch|Throw)/, "agarrando"],
  [/^(Squat|KneeBend|Landing)/, "agachado"],
  [/^(Walk|Dash|Run)/, "correndo"],
];

function poseOf(post, move) {
  if (move) return "golpe";
  const action = ACTIONS[post.actionStateId] ?? "";
  return POSES.find(([rule]) => rule.test(action))?.[1] ?? (post.isAirborne ? "ar" : "parado");
}

/** Primeiro quadro da ação atual, de onde vem a direção. */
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

/** Quem voa girando aponta para onde está indo. */
function rotation(at, n) {
  const { post } = at(n);
  if (ACTIONS[post.actionStateId] !== "DamageFlyRoll") return 0;
  const before = at(n - 1)?.post ?? post;
  return (Math.atan2(post.positionY - before.positionY, post.positionX - before.positionX) * 180) / Math.PI - 90;
}

/** Recorta um trecho do replay com tudo o que a página precisa para desenhar. */
export function buildClip({ file, from, to, me }) {
  const game = new SlippiGame(file);
  const frames = game.getFrames();
  const settings = game.getSettings();
  const last = game.getLatestFrame()?.frame ?? 0;
  const start = Math.max(-39, Math.floor(from));
  const end = Math.min(last, Math.floor(to), start + MAX_FRAMES);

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
      const startOfAction = actionStart(at, n);
      const follows = ACTIONS[post.actionStateId]?.includes("Jump");
      const move = currentMove(post);
      const pose = poseOf(post, move);
      list.push({
        eu: index === me,
        x: round(post.positionX),
        y: round(post.positionY),
        lado: (follows ? post : at(startOfAction).post).facingDirection,
        giro: round(rotation(at, n)),
        pose,
        pct: Math.round(post.percent),
        vidas: post.stocksRemaining,
        escudo: pose === "escudo" ? round((post.shieldSize / 60) * 0.85 + 0.15) : undefined,
        intangivel: post.hurtboxCollisionState > 0 || undefined,
        golpe: move,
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
  return { fase: STAGES[settings.stageId], quadros };
}
