import { coach } from "./advice.js";

const TOP = 3;

/** Eventos do Training Mode do UnclePunch, com o nome que aparece no menu dele. */
const DRILLS = {
  "L-cancel": ["L-Cancel Training", "10 minutes with the aerials you use most. The opponent stands still, so only watch your landing. Press L, R or Z within the 7 frames before you land."],
  "Punish game": ["Combo Training", "Pick just one combo. Load the saved position and repeat until you land it 5 times in a row."],
  "Slow to close out stocks": ["Combo Training", "Start with the opponent at 80% and always practice ending with a move that kills."],
  "Too many rolls and spot dodges": ["Wavedash Training", "5 minutes of wavedash back. That is what replaces the roll."],
  "Neutral": ["Wavedash Training", "Practice moving out and right back in, to make the opponent whiff."],
  "Predictable ledge options": ["Ledgedash Training", "Add one more option from the ledge. Switch sides with the D-pad."],
  "Recovery": ["Ledge-Tech Training", "Practices surviving when you get hit right at the ledge, one of the most common ways to not make it back."],
  "Missed techs": ["Amsah-Tech Training", "It is hard, but it trains the same button at the right time. Start with a few tries a day."],
  "Whiffed grabs": ["Reversal Training", "Practice grabbing right after you shield, instead of gambling on a grab in neutral."],
  "Dying early": ["SDI Training", "Practices escaping Fox's uair with Smash DI, so you don't die to the first combo."],
  "Marth: too many fsmashes": ["Attack on Shield", "See what happens after each move on shield, and which ones keep you safe."],
  "Peach: too many dsmashes": ["Attack on Shield", "Practice float aerials on shield and compare them with dsmash."],
  "Peach: not enough floating": ["Training Lab", "Float just above the ground, attack and land. Keep repeating until you no longer think about the button."],
};

export const DRILL_TITLES = Object.keys(DRILLS);

/** Os erros que aparecem em mais partidas, cada um com o seu treino. */
export function trainingPlan(games, personagem) {
  const seen = new Map();
  for (const game of games) {
    for (const { titulo, treino, peso } of coach({ meus: game.meus, dele: game.dele, personagem }).erros) {
      const item = seen.get(titulo) ?? { titulo, treino, vezes: 0, peso: 0 };
      item.vezes++;
      item.peso += peso;
      seen.set(titulo, item);
    }
  }
  return [...seen.values()]
    .filter((i) => i.vezes >= 2)
    .sort((a, b) => b.vezes - a.vezes || b.peso - a.peso)
    .slice(0, TOP)
    .map(({ titulo, treino, vezes }) => ({ titulo, treino, vezes, partidas: games.length, evento: DRILLS[titulo]?.[0], como: DRILLS[titulo]?.[1] }));
}
