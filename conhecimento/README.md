# Matchup knowledge

`matchups.json` is optional. The coach reads this file and shows the notes in the report, for both sides of the match:

```json
{
  "Marth": {
    "Fox": {
      "seuLado": ["What Marth should look for."],
      "ladoDele": ["What Fox is trying to do."],
      "golpes": { "usmash": "How to avoid or punish this move." },
      "treino": ["What to practice."]
    }
  }
}
```

The first key is your character and the second is the opponent's. Names and moves follow `slippi-js`.

# Frame data

`golpes.json` has the moves of all 26 characters, built from the data published by [FightCore](https://www.fightcore.gg) (GPL-3.0). `noEscudo` and `agachar` were calculated and don't come from there. Hitbox animations are links to FightCore; none was copied here.
