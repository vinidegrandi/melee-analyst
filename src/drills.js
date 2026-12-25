import { coach } from "./advice.js";

const TOP = 3;

/** Eventos do Training Mode do UnclePunch, com o nome que aparece no menu dele. */
const DRILLS = {
  "L-cancel": ["L-Cancel Training", "10 minutos com os aéreos que você mais usa. O oponente fica parado, então olhe só para o seu pouso. Aperte L, R ou Z até 7 quadros antes de tocar o chão."],
  "Continuar depois do primeiro acerto": ["Combo Training", "Escolha uma sequência só. Volte à posição salva e repita até sair 5 vezes seguidas."],
  "Demora para matar": ["Combo Training", "Comece com o oponente em 80% e treine sempre terminar com um golpe que mata."],
  "Rolamentos e esquivas demais": ["Wavedash Training", "5 minutos de wavedash para trás. É o que entra no lugar do rolamento."],
  "Começo das trocas": ["Wavedash Training", "Treine recuar e voltar logo em seguida, para fazer o golpe do oponente falhar."],
  "Saída da beirada previsível": ["Ledgedash Training", "Ganhe mais uma opção de volta. Troque de lado com o direcional digital."],
  "Volta ao palco": ["Ledge-Tech Training", "Treina sobreviver quando te acertam colado na beirada, um dos jeitos mais comuns de não voltar."],
  "Tech no chão": ["Amsah-Tech Training", "É difícil, mas treina o mesmo botão na hora certa. Comece com poucas tentativas por dia."],
  "Agarrões no vazio": ["Reversal Training", "Treine agarrar logo depois de defender, em vez de arriscar o agarrão no meio da tela."],
  "Morrendo cedo": ["SDI Training", "Treina escapar do uair do Fox com o Smash DI, para não morrer na primeira sequência."],
  "Marth: forward smash demais": ["Attack on Shield", "Veja o que acontece depois de cada golpe no escudo, e quais te deixam em segurança."],
  "Peach: down smash demais": ["Attack on Shield", "Treine os aéreos flutuando no escudo e compare com o down smash."],
  "Peach: pouca flutuação": ["Training Lab", "Flutue rente ao chão, ataque e caia. Repita sem parar até não precisar pensar no botão."],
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
