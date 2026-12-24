import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { coach } from "../src/advice.js";
import { analyzeReplay, emptyTotals, sumTotals } from "../src/analyze.js";
import { buildReport } from "../src/coach.js";
import { toMarkdown } from "../src/markdown.js";
import { Animations } from "../src/clip/animations.js";
import { buildClip } from "../src/clip/clip.js";
import { PlaybackDolphin } from "../src/clip/dolphin.js";
import { characterMoves, charactersWithMoves, moveCard } from "../src/moves.js";
import { startServer } from "../src/server.js";
import { MIN_GAMES, styleReport } from "../src/style.js";
import { replay } from "./fixtures.js";

const peachLoss = () => replay("FodPlatforms.slp");

test("lê uma derrota de Peach contra Fox", async () => {
  const game = analyzeReplay(await peachLoss(), "aitc#138");
  assert.equal(game.eu.personagem, "Peach");
  assert.equal(game.oponente.personagem, "Fox");
  assert.equal(game.resultado, "derrota");
  assert.equal(game.minhasMortes.length, 4);
  assert.equal(game.minhasKills.length, 3);
  assert.equal(game.meus.nabos, 6);
  assert.ok(game.meus.quadrosFlutuando > 300);
});

test("a mesma partida vista do outro lado se inverte", async () => {
  const file = await peachLoss();
  const peach = analyzeReplay(file, "AITC#138");
  const fox = analyzeReplay(file, "AMANDA#0");
  assert.equal(fox.resultado, "vitória");
  assert.deepEqual(fox.meus, peach.dele);
  assert.deepEqual(fox.dele, peach.meus);
});

test("descobre o vencedor em replays sem colocação final", async () => {
  assert.equal(analyzeReplay(await replay("rollbackFrameTest.slp"), "PHUN#947").resultado, "derrota");
  assert.equal(analyzeReplay(await replay("placementsTest/same-frame-death.slp"), "LSUK#209").resultado, "empate");
});

test("separa queda sozinho de morte em combo", async () => {
  const { minhasMortes } = analyzeReplay(await replay("rollbackFrameTest.slp"), "PHUN#947");
  assert.deepEqual(minhasMortes.map((d) => d.suicidio), [false, true, false, false]);
});

test("não cobra tech em queda imediata", async () => {
  // O slippi-js conta 5 techs perdidos para a Peach aqui; em 4 ela ficou menos de 10 quadros no ar.
  assert.equal(analyzeReplay(await peachLoss(), "AITC#138").meus.techPerdido, 1);
});

test("ignora duplas, partidas curtas e código desconhecido", async () => {
  assert.match(analyzeReplay(await replay("doubles.slp"), "A#1").ignorada, /1 contra 1/);
  assert.match(analyzeReplay(await replay("wavedash-1.slp"), "LITE#195").ignorada, /curta/);
  assert.equal(analyzeReplay(await peachLoss(), "OUTRO#1").semCodigo, true);
});

test("não dá conselho sem situações suficientes", () => {
  const { erros, acertos } = coach({ meus: { ...emptyTotals(), lcancelErro: 3 }, dele: emptyTotals(), personagem: "Marth" });
  assert.deepEqual([...erros, ...acertos], []);
});

test("cobra L-cancel ruim e elogia L-cancel bom", () => {
  const run = (ok, erro) => coach({ meus: { ...emptyTotals(), lcancelOk: ok, lcancelErro: erro }, dele: emptyTotals(), personagem: "Marth" });
  assert.equal(run(2, 18).prioridades[0].titulo, "L-cancel");
  assert.equal(run(19, 1).acertos[0].titulo, "L-cancel");
});

test("soma partidas sem alterar as originais", () => {
  const one = { ...emptyTotals(), dano: 10, ataques: { nair: 2 } };
  const sum = sumTotals([one, one]);
  assert.equal(sum.dano, 20);
  assert.equal(sum.ataques.nair, 4);
  assert.equal(one.ataques.nair, 2);
});

test("só fala de estilo depois do mínimo de partidas", async () => {
  const game = analyzeReplay(await replay("rollbackFrameTest.slp"), "PHUN#947");
  assert.equal(styleReport(Array(MIN_GAMES - 1).fill(game)).faltam, 1);
  const ready = styleReport(Array(MIN_GAMES).fill(game));
  assert.equal(ready.pronto, true);
  assert.equal(ready.marthOuPeach.comparacaoJusta, false);
});

test("o relatório mostra os dois lados e neutraliza o nome do oponente", async () => {
  const game = analyzeReplay(await peachLoss(), "AITC#138");
  game.oponente.nome = "[x](http://mau)";
  const text = toMarkdown(buildReport(game));
  assert.match(text, /Do seu lado/);
  assert.match(text, /Do lado do oponente/);
  assert.ok(!text.includes("[x](http"));
  assert.match(text, /## Dicas para Peach contra Fox/);
});

test("cada morte e cada conselho apontam para um trecho do replay", async () => {
  const report = buildReport(analyzeReplay(await peachLoss(), "AITC#138"));
  assert.equal(report.mortes.length, 4);
  for (const { trecho } of report.mortes) assert.ok(trecho.ate > trecho.de);
  assert.ok(report.conselhos.acertos[0].trechos.length > 0);
  assert.equal(report.conselhos.prioridades[0].trechos.length, 2, "uma derrota sempre tem algo para estudar");
  assert.ok(report.golpes.length > 0 && report.golpes.every((m) => m.personagem === "Fox"));
});

test("o trecho traz desenho, posição e plataformas de cada quadro", { timeout: 60_000 }, async () => {
  const file = await peachLoss();
  const { minhasMortes, eu } = analyzeReplay(file, "AITC#138");
  const { de, ate } = minhasMortes[0].trecho;
  const animations = new Animations(path.join(import.meta.dirname, "replays"));
  const clip = await buildClip({ file, from: de, to: ate, me: eu.indice, animations });
  assert.equal(clip.quadros.length, ate - de + 1);
  const drawn = clip.quadros.flatMap((q) => q.l);
  assert.ok(drawn.filter((p) => p.d >= 0).length / drawn.length > 0.9);
  assert.ok(clip.desenhos.every((d) => /^m/i.test(d)));
  assert.equal(clip.quadros[0].p.length, 2);
  const active = drawn.filter((p) => p.golpe?.ativo);
  assert.ok(active.length > 0);
  assert.ok(active.every(({ golpe: g }) => g.quadro >= g.inicio && g.quadro <= g.fim));
});

test("abre o trecho no Dolphin de replays e reaproveita a janela", { skip: process.platform !== "linux" }, async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "dolphin-"));
  fs.mkdirSync(path.join(base, "playback"));
  const log = path.join(base, "args.txt");
  const fake = path.join(base, "playback", "dolphin-emu");
  fs.writeFileSync(fake, `#!/bin/sh\necho "$@" >> "${log}"\nexec sleep 20\n`, { mode: 0o755 });
  const dolphin = new PlaybackDolphin({ folder: base, settings: { isoPath: "/jogo.iso" }, dataFolder: base });
  try {
    await dolphin.play({ file: "/a.slp", from: 10, to: 90 });
    await dolphin.play({ file: "/b.slp", from: 20, to: 80 });
    await sleep(300);
    assert.deepEqual(fs.readFileSync(log, "utf8").trim().split("\n"), [`-b -e /jogo.iso -i ${path.join(base, "dolphin.json")}`]);
    const comm = JSON.parse(fs.readFileSync(path.join(base, "dolphin.json"), "utf8"));
    assert.deepEqual([comm.replay, comm.startFrame, comm.endFrame], ["/b.slp", 20, 80]);
  } finally {
    dolphin.process?.kill();
    fs.rmSync(base, { recursive: true, force: true });
  }
  await assert.rejects(new PlaybackDolphin({ folder: "/nao/existe", settings: {}, dataFolder: base }).play({}), /Não achei o Dolphin/);
});

test("tem frame data dos 26 personagens, só com links https", () => {
  assert.equal(charactersWithMoves().length, 26);
  const fsmash = characterMoves("Marth").find((m) => m.chave === "fsmash");
  assert.deepEqual([fsmash.inicio, fsmash.fim], [10, 13]);
  assert.ok(charactersWithMoves().flatMap(characterMoves).every((m) => !m.link || m.link.startsWith("https://")));
  assert.equal(moveCard("Marth", "inexistente"), undefined);
});

async function withServer(run, options = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "coach-"));
  const pastaReplays = path.join(base, "Slippi");
  fs.mkdirSync(pastaReplays);
  await options.before?.(pastaReplays);
  const app = await startServer(
    { codigo: options.codigo, pastaReplays, porta: 0, pastaDados: path.join(base, "dados") },
    { persist: () => {} },
  );
  try {
    await app.imported;
    await run(app, pastaReplays);
  } finally {
    app.close();
    fs.rmSync(base, { recursive: true, force: true });
  }
}

async function readEvents(app, onEvent) {
  const res = await fetch(`${app.url}/eventos`);
  let buffer = "";
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const [event, data] = buffer.slice(0, end).split("\n");
      buffer = buffer.slice(end + 2);
      if (onEvent(event.slice(7), JSON.parse(data.slice(6)))) return;
    }
  }
}

test("acompanha um replay sendo gravado e gera o relatório no fim", { timeout: 60_000 }, async () => {
  const source = fs.readFileSync(await peachLoss());
  await withServer(async (app, folder) => {
    const month = path.join(folder, "2026-12");
    fs.mkdirSync(month);
    const target = path.join(month, "Game_ao_vivo.slp");
    const lives = [];
    const done = readEvents(app, (type, data) => {
      if (type === "vivo" && data) lives.push(data);
      return type === "estado" && data.ultima?.arquivo === "Game_ao_vivo.slp" ? (lives.report = data.ultima) : false;
    });
    // Durante a gravação o Slippi deixa zerado o tamanho no cabeçalho, e só o preenche no fim.
    const size = Buffer.from(source.subarray(11, 15));
    source.fill(0, 11, 15);
    const step = Math.ceil(source.length / 6) + 7; // corta no meio dos eventos de propósito
    for (let i = 0; i < source.length; i += step) {
      fs.appendFileSync(target, source.subarray(i, i + step));
      await sleep(1100);
    }
    const fd = fs.openSync(target, "r+");
    fs.writeSync(fd, size, 0, 4, 11);
    fs.closeSync(fd);
    await done;
    assert.ok(lives.length >= 3, `atualizações ao vivo: ${lives.length}`);
    assert.ok(lives[0].segundo < lives.at(-1).segundo);
    assert.equal(lives[0].jogadores.find((p) => p.voce).personagem, "Peach");
    assert.equal(lives.report.resultado, "derrota");
  }, { codigo: "AITC#138" });
});

test("sugere códigos, aceita a escolha e importa o histórico", async () => {
  await withServer(async (app) => {
    assert.equal(app.history.list().length, 0);
    const post = (body, type = "application/json") =>
      fetch(`${app.url}/codigo`, { method: "POST", headers: { "content-type": type }, body });
    assert.equal((await post('{"codigo":"AITC#138"}', "text/plain")).status, 415);
    assert.equal((await post('{"codigo":"sem formato"}')).status, 400);
    assert.equal((await post('{"codigo":"aitc#138"}')).status, 200);
    await readEvents(app, (type, data) => type === "estado" && data.partidas.length === 1);
    assert.equal(app.history.list()[0].eu.codigo, "AITC#138");
    assert.equal((await fetch(`${app.url}/clipe?arquivo=..%2Foutro.slp&de=0&ate=9`)).status, 404);
    assert.equal((await fetch(`${app.url}/clipe?arquivo=Game_1.slp&de=9&ate=1`)).status, 400);
  }, { before: async (folder) => fs.copyFileSync(await peachLoss(), path.join(folder, "Game_1.slp")) });
});
