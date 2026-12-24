# melee-analyst

Coach de Super Smash Bros. Melee para o Slippi. Ele acompanha a partida enquanto você joga e, quando ela acaba, mostra um relatório em português: o que treinar, o que você fez certo, o que explica o resultado dos dois lados e como você perdeu cada vida. Com o tempo, mostra sua evolução e qual personagem combina com o seu estilo.

Ele só lê os replays que o Slippi grava. Não mexe no jogo, e tudo fica no seu computador.

## Usar no Windows

1. Instale o [Node.js](https://nodejs.org) LTS (22 ou mais novo).
2. Baixe este repositório e abra `Iniciar coach.bat`.
3. Na página que abrir, informe seu código do Slippi (`ABCD#123`).
4. Jogue. Deixe a janela preta aberta; o relatório aparece sozinho.

A pasta de replays vem das configurações do Slippi Launcher. Para usar outra: `npm start -- --pasta "C:\caminho"`.

Para um replay só: `npm run relatorio -- partida.slp --codigo ABCD#123`.

As análises ficam em `dados/partidas`, em `.md` e em `.json`. Se uma regra de medição mudar, apague essa pasta para o coach refazer tudo a partir dos replays.

## O que os números significam

- **Abertura**: cada vez que alguém acerta e começa uma sequência. **Acertou primeiro** é a parte das trocas neutras que você ganhou.
- **Vida perdida sozinho**: você morreu sem estar em uma sequência do oponente.
- **Tech perdido**: só conta quando você ficou pelo menos 15 quadros no ar.
- **Volta ao palco**: só conta quando você foi jogado para fora.

## Limites

- Os limites que separam certo de errado (`src/advice.js`) e os perfis de personagem (`src/style.js`) são critérios de coach, não estatísticas oficiais.
- Só analisa partidas 1 contra 1 com mais de 30 segundos. Partidas contra a CPU ganham relatório, mas não entram na evolução nem no estilo.
- O coach não mede DI, Smash DI nem a parte da espada que acertou.
- O estilo muda com o personagem. A comparação entre Marth e Peach só é justa depois de umas 5 partidas com cada um.

## Desenvolver

`npm install` e `npm test`. Os testes baixam replays do repositório do slippi-js.

O leitor de replays é o [slippi-js](https://github.com/project-slippi/slippi-js) (LGPL-3.0), usado como dependência. Nenhum código do Training Mode ou do 20XX foi copiado para cá.
