const NAMES = {
  jab: "jab", "rapid-jabs": "jabs rápidos", dash: "ataque correndo",
  ftilt: "tilt para frente (ftilt)", utilt: "tilt para cima (utilt)", dtilt: "tilt para baixo (dtilt)",
  fsmash: "smash para frente (fsmash)", usmash: "smash para cima (usmash)", dsmash: "smash para baixo (dsmash)",
  nair: "aéreo neutro (nair)", fair: "aéreo para frente (fair)", bair: "aéreo para trás (bair)",
  uair: "aéreo para cima (uair)", dair: "aéreo para baixo (dair)",
  "neutral-b": "B neutro", "side-b": "B lateral", "up-b": "B para cima", "down-b": "B para baixo",
  getup: "ataque ao levantar", "getup-slow": "ataque ao levantar", edge: "ataque da beirada", "edge-slow": "ataque da beirada",
  pummel: "golpe durante o agarrão", fthrow: "arremesso para frente", bthrow: "arremesso para trás",
  uthrow: "arremesso para cima", dthrow: "arremesso para baixo", misc: "outro golpe ou item", unknown: "golpe desconhecido",
};

export const moveName = (key) => NAMES[key] ?? key;
