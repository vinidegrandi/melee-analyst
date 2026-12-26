const NAMES = {
  jab: "jab", "rapid-jabs": "rapid jabs", dash: "dash attack",
  ftilt: "ftilt", utilt: "utilt", dtilt: "dtilt",
  fsmash: "fsmash", usmash: "usmash", dsmash: "dsmash",
  nair: "nair", fair: "fair", bair: "bair",
  uair: "uair", dair: "dair",
  "neutral-b": "neutral B", "side-b": "side B", "up-b": "up B", "down-b": "down B",
  getup: "getup attack", "getup-slow": "getup attack", edge: "ledge attack", "edge-slow": "ledge attack",
  "agarrão": "grab", pummel: "pummel", fthrow: "fthrow", bthrow: "bthrow",
  uthrow: "uthrow", dthrow: "dthrow", misc: "other move or item", unknown: "unknown move",
};

export const moveName = (key) => NAMES[key] ?? key;
