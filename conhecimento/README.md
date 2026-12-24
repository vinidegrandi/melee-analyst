# Conhecimento de matchups

`matchups.json` é opcional. O coach lê esse arquivo e mostra as notas no relatório, dos dois lados da partida:

```json
{
  "Marth": {
    "Fox": {
      "seuLado": ["O que o Marth deve buscar."],
      "ladoDele": ["O que o Fox está tentando fazer."],
      "golpes": { "usmash": "Como evitar ou punir este golpe do oponente." },
      "treino": ["O que praticar."]
    }
  }
}
```

A primeira chave é o seu personagem e a segunda é a do oponente. Os nomes e golpes seguem o `slippi-js`.

# Frame data

`golpes.json` traz os golpes dos 26 personagens, montado a partir dos dados publicados pelo [FightCore](https://www.fightcore.gg) (GPL-3.0). `noEscudo` e `agachar` foram calculados, não vêm de lá. As animações de hitbox são links para o FightCore; nenhuma foi copiada para cá.
