# melee-analyst

Coach de Super Smash Bros. Melee para o Slippi. Ele acompanha a partida enquanto você joga e, quando ela acaba, mostra um relatório em português: o que treinar, o que você fez certo, o que explica o resultado dos dois lados e como você perdeu cada vida. Com o tempo, mostra sua evolução e qual personagem combina com o seu estilo.

Ele só lê os replays que o Slippi grava. Não mexe no jogo, e seus dados ficam no seu computador.

## Usar no Windows

1. Instale o [Node.js](https://nodejs.org) LTS (22 ou mais novo).
2. Baixe este repositório e abra `Iniciar coach.bat`.
3. Na página que abrir, informe seu código do Slippi (`ABCD#123`).
4. Jogue. Deixe a janela preta aberta; o relatório aparece sozinho.

A pasta de replays vem das configurações do Slippi Launcher. Para usar outra: `npm start -- --pasta "C:\caminho"`.

Para um replay só: `npm run relatorio -- partida.slp --codigo ABCD#123`.

As análises ficam em `dados/partidas`, em `.md` e em `.json`.

## Ver em vez de ler

Cada morte e cada conselho tem um botão **Ver**, que mostra o trecho do replay animado na página, com velocidade lenta e quadro a quadro. Os personagens aparecem como bonecos simples, com a posição, o tempo e a direção do replay, e ficam amarelos quando o golpe está na parte que acerta.

Quando o mesmo golpe te mata mais de uma vez, o relatório junta essas mortes, diz o que elas têm em comum e toca os trechos em sequência. A aba **Evolução** faz o mesmo com as suas últimas partidas.

**Abrir no jogo** mostra o mesmo trecho com os gráficos do Melee, no Dolphin de replays do Slippi Launcher. Para ver as hitboxes ali, ligue “Optional: Enable Develop Mode” nos Gecko Codes desse Dolphin e use R + direcional digital para a direita.

O visual tem dois temas originais, **Lâmina** (azul, abre com Marth) e **Pétala** (rosa, abre com Peach). O botão **Visual** troca de um para o outro.

A aba **Evolução** abre com a sua **progressão**. O coach guarda todos os relatórios para sempre, sem vídeo, e compara as partidas antigas com as últimas: quais erros você corrigiu, quais melhoraram, quais continuam e quais apareceram agora. Ela começa com 10 partidas de um mesmo personagem.

A aba **Confrontos** junta todas as suas partidas contra cada personagem. A aba **Fases** diz quais escolher e quais banir em cada confronto de Marth e Peach, compara o tamanho delas e mostra os seus resultados em cada uma. A aba **Hábitos e treino** mostra o que você escolhe no tech, na beirada e ao levantar, quantas vezes apanhou logo depois, como começam as trocas e qual evento do Training Mode do UnclePunch treina cada erro que se repete. O que vem depois está no [ROADMAP](ROADMAP.md).

A aba **Guia** traz tudo para ler sem sair do app: Marth ou Peach, o plano das primeiras quatro semanas, técnicas, dicas dos 52 confrontos e o caminho até o Master. O texto fica em `conhecimento/guia.json`.

A aba **Golpes** tem o frame data dos 26 personagens.

## Vídeo das partidas

Quando você abre o coach no Windows, ele abre um OBS só dele e grava enquanto fica aberto: só a janela do jogo, com o som do jogo e sem microfone. Ao fechar o coach, a gravação para. O relatório corta dali os momentos que mostra. Uma partida sem gravação aparece com bonecos simples.

- `npm run obs` instala essa cópia do OBS em `obs/`. Um OBS que você já tenha, com as suas configurações, não é alterado.
- As gravações ficam em `dados/gravacoes` e ocupam cerca de 2 GB por hora. O coach apaga as que têm mais de 7 dias e guarda os cortes. Antes de apagar, ele confere se cada corte está salvo e abre. Só apaga gravações que ele mesmo fez.
- Os cortes saem 30 dias depois da partida, também dos arquivos no OneDrive. Daí em diante o relatório mostra os bonecos, feitos a partir do replay.
- Os dois prazos mudam na aba **Ao vivo**, onde também dá para escolher **Nunca**.
- Se um corte começar cedo ou tarde demais, use **Começar 0,5 s antes** ou **depois**. O ajuste vale para a partida toda.
- Para abrir sem gravar, use `npm start -- --sem-gravar`.

Em **Celular**, a opção **Copiar para o meu OneDrive** põe um arquivo por partida na pasta `Coach de Melee`, com o replay e os cortes. Ela começa desligada. O arquivo `Progresso.coach` junta todos os relatórios, sem vídeo, para ver a progressão no celular. A gravação inteira não sai do computador.

## No celular, sem o computador

A página publicada em https://vinidegrandi.github.io/melee-analyst/ abre os arquivos da pasta `Coach de Melee` do OneDrive, com vídeo, ou arquivos `.slp` no próprio celular e faz ali o relatório, os trechos e a evolução. A página não envia nada para a internet: replays, vídeos, relatórios e código do Slippi ficam só naquele aparelho. A página traz só o app e uma partida de teste do slippi-js, sem nomes, como exemplo.

O GitHub Actions testa e publica a página a cada mudança (`.github/workflows/pagina.yml`). Para montar aqui, use `npm run site`.

## No celular, com o computador ligado

Com o coach aberto no computador, clique em **Celular**, depois em **Ligar**, e aponte a câmera do celular para o QR code. Os dois precisam estar no mesmo Wi-Fi. Se o Windows perguntar, permita o Node.js só em redes privadas.

O celular mostra a partida ao vivo, os relatórios, os trechos e o frame data. Configurar e abrir trechos no jogo continua só no computador. O acesso começa desligado e exige a chave que está no QR code. A conexão não é criptografada, então use em casa, não em Wi-Fi público. Desligar e ligar de novo cria outra chave.

## O que os números significam

- **Abertura**: cada vez que alguém acerta e começa uma sequência. **Acertou primeiro** é a parte das trocas neutras que você ganhou.
- **Vida perdida sozinho**: você morreu sem estar em uma sequência do oponente.
- **Tech perdido**: só conta quando você ficou pelo menos 15 quadros no ar.
- **Volta ao palco**: só conta quando você foi jogado para fora.

## Limites

- Parte dos limites que separam certo de errado (`src/advice.js`) segue os números de Marth e Peach do [slippi-ranked-stats](https://github.com/Joey-Farah/slippi-ranked-stats). O resto, e os perfis de personagem (`src/style.js`), são critérios de coach.
- A cor amarela usa a janela do golpe inteiro. Em golpes de vários acertos, há pausas dentro dela que não aparecem.
- Só analisa partidas 1 contra 1 com mais de 30 segundos. Partidas contra a CPU ganham relatório, mas não entram na evolução nem no estilo.
- As dicas de fase (`conhecimento/fases.json`) dizem o quanto são confiáveis. Metade dos confrontos tem confiança baixa, e aí os seus resultados valem mais.
- As dicas de confronto (`conhecimento/matchups.json`) são gerais. Contra personagens menos usados, são só um ponto de partida.
- O coach não mede DI, Smash DI nem a parte da espada que acertou.
- O estilo muda com o personagem. A comparação entre Marth e Peach só é justa depois de umas 5 partidas com cada um.

## Desenvolver

`npm install` e `npm test`. Os testes baixam replays do repositório do slippi-js.

O leitor de replays é o [slippi-js](https://github.com/project-slippi/slippi-js) (LGPL-3.0), usado como dependência. Os contornos das fases são adaptados do [Slippi Lab](https://github.com/frankborden/slippilab) (MIT). A letra dos títulos é a Saira Condensed (OFL). Nenhum código do Training Mode ou do 20XX foi copiado para cá.
