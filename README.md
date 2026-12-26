# melee-analyst

A Super Smash Bros. Melee coach for Slippi. It follows your match while you play and, when it ends, shows a report: what to practice, what you did right, what explains the result on both sides and how you lost each stock. Over time, it shows your progress and which character fits your style.

It only reads the replays Slippi saves. It doesn't touch the game, and your data stays on your computer.

## Using it on Windows

1. Install [Node.js](https://nodejs.org) LTS (22 or newer).
2. Download this repository and open `Start coach.bat`.
3. On the page that opens, enter your Slippi code (`ABCD#123`).
4. Play. Keep the black window open; the report shows up by itself.

The replay folder comes from the Slippi Launcher settings. To use another one: `npm start -- --pasta "C:\path"`.

For a single replay: `npm run relatorio -- match.slp --codigo ABCD#123`.

Analyses are saved in `dados/partidas`, as `.md` and `.json`.

## Watch instead of reading

Each death and each piece of advice has a **Watch** button, which shows that part of the replay animated on the page, with slow motion and frame by frame. Characters appear as simple stick figures, with the position, timing and direction from the replay, and turn yellow while a move is active.

When the same move kills you more than once, the report groups those deaths, says what they have in common and plays the clips in a row. The **Progress** tab does the same with your latest matches.

**Open in the game** shows the same clip with Melee's graphics, in the Slippi Launcher's replay Dolphin. To see hitboxes there, turn on “Optional: Enable Develop Mode” in that Dolphin's Gecko Codes and use R + D-pad right.

There are two original themes, **Blade** (blue, opens with Marth) and **Petal** (pink, opens with Peach). The **Theme** button switches between them.

The **Progress** tab keeps every report forever, without video, and compares your old matches with the latest ones: which mistakes you fixed, which got better, which are still there and which are new. It starts at 10 matches with the same character.

**Matchups** gathers all your matches against each character. **Stages** says what to pick and ban in each Marth and Peach matchup, compares stage sizes and shows your results on each one. **Habits & drills** shows what you choose on techs, at the ledge and on getup, how often you got hit right after, how neutral starts, and which UnclePunch Training Mode event trains each mistake that repeats. What comes next is in the [ROADMAP](ROADMAP.md).

**Guide** has everything to read without leaving the app: Marth or Peach, the plan for the first four weeks, techniques, tips for all 52 matchups and the road to Master. The text is in `conhecimento/guia.json`.

**Moves** has the frame data of all 26 characters.

## Match video

When you open the coach on Windows, it opens its own OBS and records while it stays open: only the game window, with game sound and no microphone. Closing the coach stops the recording. The report cuts its clips from there. A match without a recording shows stick figures.

- `npm run obs` installs this copy of OBS in `obs/`. An OBS you already have, with your settings, is not changed.
- Recordings are in `dados/gravacoes` and take about 2 GB per hour. The coach deletes the ones older than 7 days and keeps the clips. Before deleting, it checks that every clip is saved and opens. It only deletes recordings it made itself.
- Clips are removed 30 days after the match, also from the files in OneDrive. From then on the report shows stick figures, made from the replay.
- Both limits can be changed in the **Live** tab, where you can also choose **Never**.
- If a clip starts too early or too late, use **Start 0.5 s earlier** or **later**. The adjustment applies to the whole match.
- To open without recording, use `npm start -- --sem-gravar`.

Under **Phone**, **Copy to my OneDrive** puts one file per match in the `Melee Coach` folder, with the replay and the clips. It starts turned off. The `Progress.coach` file gathers every report, without video, to see your progress on the phone. The full recording never leaves the computer.

## On the phone, without the computer

The page published at https://vinidegrandi.github.io/melee-analyst/ opens the files from the `Melee Coach` folder in OneDrive, with video, or `.slp` files on the phone itself, and makes the report, the clips and the progress there. The page sends nothing to the internet: replays, videos, reports and Slippi code stay on that device. The page only carries the app and a slippi-js test match, without names, as a sample.

GitHub Actions tests and publishes the page on every change (`.github/workflows/pagina.yml`). To build it here, use `npm run site`.

## On the phone, with the computer on

With the coach open on the computer, click **Phone**, then **Turn access on**, and point your phone camera at the QR code. Both need to be on the same Wi-Fi. If Windows asks, allow Node.js only on private networks.

The phone shows the live match, the reports, the clips and the frame data. Settings and opening clips in the game stay on the computer. Access starts turned off and requires the key in the QR code. The connection is not encrypted, so use it at home, not on public Wi-Fi. Turning it off and on again creates a new key.

## What the numbers mean

- **Opening**: each time someone lands a hit and starts a punish. **Neutral won** is the share of neutral exchanges you won.
- **Self-destruct**: you died without being in an opponent's combo.
- **Missed tech**: only counts when you were in the air for at least 15 frames.
- **Recovery**: only counts when you were knocked offstage.

## Limits

- Some of the thresholds that separate right from wrong (`src/advice.js`) follow the Marth and Peach numbers in [slippi-ranked-stats](https://github.com/Joey-Farah/slippi-ranked-stats). The rest, and the character profiles (`src/style.js`), are coaching judgment.
- The yellow color uses the whole active window. Multi-hit moves have gaps inside it that are not shown.
- It only analyzes 1v1 matches longer than 30 seconds. Matches against the CPU get a report, but don't count for progress or style.
- Stage tips (`conhecimento/fases.json`) say how reliable they are. Half of the matchups have low confidence, and there your own results matter more.
- Matchup tips (`conhecimento/matchups.json`) are general. Against less used characters, they are only a starting point.
- The coach doesn't measure DI, Smash DI or which part of the sword hit.
- Style changes with the character. The Marth and Peach comparison is only fair after about 5 matches with each.

## Developing

`npm install` and `npm test`. The tests download replays from the slippi-js repository.

What people see is in English. Code comments, field names and command options are in Portuguese.

The replay parser is [slippi-js](https://github.com/project-slippi/slippi-js) (LGPL-3.0), used as a dependency. Stage outlines are adapted from [Slippi Lab](https://github.com/frankborden/slippilab) (MIT). The heading font is Saira Condensed (OFL). No code from Training Mode or 20XX was copied here.
