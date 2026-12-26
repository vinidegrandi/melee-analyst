import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { coach } from "../src/advice.js";
import { analyzeReplay, emptyTotals, sumTotals } from "../src/analyze.js";
import { buildReport } from "../src/coach.js";
import { toMarkdown } from "../src/markdown.js";
import { buildClip } from "../src/clip/clip.js";
import { PlaybackDolphin } from "../src/clip/dolphin.js";
import { characterMoves, charactersWithMoves, moveCard } from "../src/moves.js";
import { localAddresses } from "../src/phone.js";
import { MIN_PROGRESS, progressOf } from "../src/progress.js";
import { confrontIndex, confrontReport } from "../src/confronts.js";
import { DRILL_TITLES, trainingPlan } from "../src/drills.js";
import { habitsOf } from "../src/habits.js";
import { readingGuide } from "../src/guide.js";
import { stageGuide, stageResults } from "../src/stages.js";
import { neutralOf } from "../src/neutral.js";
import { SlippiGame } from "@slippi/slippi-js/node";
import { deathPatterns } from "../src/deaths.js";
import { buildSite } from "../src/site/build.js";
import { Cleanup } from "../src/cleanup.js";
import { History } from "../src/history.js";
import { CloudCopy, HISTORY_FILE, packageName } from "../src/cloud.js";
import { unpack } from "../src/package.js";
import { Recorder } from "../src/recorder.js";
import { Recordings } from "../src/video.js";
import { execFileSync } from "node:child_process";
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

test("o trecho traz pose, posição e plataformas de cada quadro", { timeout: 60_000 }, async () => {
  const file = await peachLoss();
  const { minhasMortes, eu } = analyzeReplay(file, "AITC#138");
  const { de, ate } = minhasMortes[0].trecho;
  const clip = buildClip({ file, from: de, to: ate, me: eu.indice });
  assert.equal(clip.quadros.length, ate - de + 1);
  const drawn = clip.quadros.flatMap((q) => q.l);
  const poses = new Set(drawn.map((p) => p.pose));
  for (const pose of ["golpe", "atingido", "ar", "correndo"]) assert.ok(poses.has(pose), pose);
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
    { codigo: options.codigo, pastaReplays, porta: 0, pastaDados: path.join(base, "dados"), diasCortes: options.diasCortes },
    { persist: () => {}, addresses: () => ["127.0.0.1"], cloud: options.cloud },
  );
  try {
    await app.imported;
    await run(app, pastaReplays);
  } finally {
    await app.close();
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

test("o celular só entra com a chave, e só para ver", async () => {
  await withServer(async (app) => {
    const json = { "content-type": "application/json" };
    assert.deepEqual(await (await fetch(`${app.url}/celular`)).json(), { ligado: false });
    const info = await (await fetch(`${app.url}/celular`, { method: "POST", headers: json, body: '{"ligado":true}' })).json();
    assert.ok(info.qr.d.length > 100);
    const { origin } = new URL(info.links[0]);

    assert.equal((await fetch(origin)).status, 403);
    assert.equal((await fetch(`${origin}/?chave=errada`)).status, 403);
    const entry = await fetch(info.links[0], { redirect: "manual" });
    assert.equal(entry.status, 303);
    const cookie = entry.headers.get("set-cookie").split(";")[0];

    assert.equal((await fetch(origin, { headers: { cookie } })).status, 200);
    assert.equal((await fetch(`${origin}/golpes?personagem=Marth`, { headers: { cookie } })).status, 200);
    assert.equal((await fetch(`${origin}/celular`, { headers: { cookie } })).status, 404);
    for (const route of ["codigo", "abrir-no-jogo", "celular"]) {
      assert.equal((await fetch(`${origin}/${route}`, { method: "POST", headers: { ...json, cookie }, body: "{}" })).status, 403);
    }

    await fetch(`${app.url}/celular`, { method: "POST", headers: json, body: '{"ligado":false}' });
    await assert.rejects(fetch(origin, { headers: { cookie } }));
  }, { codigo: "AITC#138" });
});

test("prefere a placa de rede de verdade às virtuais", () => {
  const ip = (address, internal = false) => [{ family: "IPv4", address, internal }];
  assert.deepEqual(
    localAddresses({ "vEthernet (WSL)": ip("172.20.0.1"), "Loopback": ip("127.0.0.1", true), "Wi-Fi": ip("192.168.0.10") }),
    ["192.168.0.10", "172.20.0.1"],
  );
});

test("a página publicada não leva dados de jogadores", async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "site-"));
  await buildSite(out, await peachLoss());
  const files = fs.readdirSync(out).sort();
  assert.deepEqual(files, ["LICENSE-saira-condensed", "app.js", "exemplo.json", "fonte.woff2", "index.html"]);
  const example = fs.readFileSync(path.join(out, "exemplo.json"), "utf8");
  assert.doesNotMatch(example, /AITC|AMANDA|Mandy|desync|\w#\d/i);
  assert.ok(Object.keys(JSON.parse(example).clipes).length > 5);
});

test("junta as mortes pelo mesmo golpe, em uma partida e em várias", async () => {
  const game = { arquivo: "a.slp", ...analyzeReplay(await peachLoss(), "AITC#138") };
  const [bair, ...others] = deathPatterns([game]);
  assert.equal(others.length, 0, "golpe que matou uma vez não é padrão");
  assert.match(bair.titulo, /bair/);
  assert.deepEqual([bair.mortes, bair.total], [2, 4]);
  assert.deepEqual(bair.trechos.map((t) => t.legenda), ["1:12, 101%", "2:54, 135%"]);
  assert.ok(bair.emComum.every((fact) => !/todas/.test(fact)), "as duas saíram por lados diferentes");

  const other = { ...game, arquivo: "b.slp", oponente: { ...game.oponente, personagem: "Falco" } };
  const across = deathPatterns([game, other]);
  assert.deepEqual([across[0].mortes, across[0].partidas, across[0].oponentes], [4, 2, ["Fox", "Falco"]]);
  assert.deepEqual(new Set(across[0].trechos.map((t) => t.arquivo)), new Set(["a.slp", "b.slp"]));
  assert.equal(across[0].dica, undefined, "a dica de um confronto não vale para outro");
  assert.equal(across.length, 3, "agora down-b e usmash também se repetem");
});

const START = Date.parse("2024-03-22T05:41:46Z"); // início da partida de teste
const two = (n) => String(n).padStart(2, "0");
/** Gravação de mentira: começa 5 s antes da partida, preta, e fica branca no quadro pedido. */
function fakeRecording(recordings, whiteAt, seconds) {
  const begin = START - 5000;
  const d = new Date(begin);
  const name = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}.mkv`;
  const file = path.join(recordings.folder, name);
  const flip = 5 + (whiteAt + 123) / 60;
  execFileSync(recordings.ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "color=black:s=320x180:r=60", "-vf", `drawbox=c=white:t=fill:enable='gte(t,${flip - 0.001})'`,
    "-t", String(seconds), "-c:v", "libx264", "-preset", "ultrafast", "-g", "600", file]);
  fs.utimesSync(file, new Date(), new Date(begin + seconds * 1000));
}
/** Número do primeiro quadro claro do corte. */
function firstWhite(recordings, file) {
  const raw = execFileSync(recordings.ffmpeg, ["-v", "error", "-i", file, "-vf", "scale=1:1,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1e7 });
  return { white: raw.findIndex((v) => v > 128), total: raw.length };
}
const hasFfmpeg = Boolean(new Recordings({ dataFolder: fs.mkdtempSync(path.join(os.tmpdir(), "video-")) }).ffmpeg);

test("corta da gravação o mesmo momento do replay", { skip: !hasFfmpeg }, async () => {
  const recordings = new Recordings({ dataFolder: fs.mkdtempSync(path.join(os.tmpdir(), "video-")) });
  fakeRecording(recordings, 300, 20);
  const ask = (from, to) => recordings.cut({ arquivo: "a.slp", gameStart: START, from, to });
  const { white, total } = firstWhite(recordings, await ask(240, 419));
  assert.ok(Math.abs(white - 60) <= 2, `ficou claro no quadro ${white}`);
  assert.ok(Math.abs(total - 180) <= 2);

  recordings.adjust("a.slp", 0.5);
  assert.ok(Math.abs(firstWhite(recordings, await ask(240, 419)).white - 30) <= 2, "o ajuste adianta o corte");
  await assert.rejects(ask(900, 1200), /não tem gravação/);
  assert.equal(recordings.cutFile("../../config.json"), undefined);
});

test("mostra o vídeo da partida e copia para a nuvem só depois de ligar", { skip: !hasFfmpeg }, async () => {
  const cloud = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "onedrive-")), "Coach de Melee");
  await withServer(async (app, pastaReplays) => {
    const recordings = new Recordings({ dataFolder: path.join(pastaReplays, "..", "dados") });
    fakeRecording(recordings, 300, 190);
    const [game] = app.history.list();
    const { de, ate } = game.minhasMortes[0].trecho;
    const { url } = await (await fetch(`${app.url}/video?arquivo=Game_1.slp&de=${de}&ate=${ate}`)).json();
    const part = await fetch(app.url + url, { headers: { range: "bytes=4-7" } });
    assert.equal(part.status, 206);
    assert.equal(await part.text(), "ftyp");
    assert.equal(fs.existsSync(cloud), false);

    const post = (body) => fetch(`${app.url}/nuvem`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    await post({ ligado: true });
    await app.copies.working;
    assert.deepEqual(new Set(fs.readdirSync(cloud)), new Set([packageName(game), HISTORY_FILE]));
    const bytes = fs.readFileSync(path.join(cloud, packageName(game)));
    const packed = unpack(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    assert.equal(packed.codigo, "AITC#138");
    assert.equal(packed.replay.byteLength, fs.statSync(path.join(pastaReplays, "Game_1.slp")).size);
    assert.ok(packed.videos.some((v) => v.de === de && v.ate === ate));
    assert.throws(() => unpack(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - 9)), /incompleto/);
  }, { codigo: "AITC#138", cloud, diasCortes: 0, before: async (folder) => fs.copyFileSync(await peachLoss(), path.join(folder, "Game_1.slp")) });
});

test("sem o OBS do coach, avisa e segue sem gravar", async () => {
  const recorder = new Recorder({ videos: os.tmpdir(), obs: { exe: "/nao/existe", config: os.tmpdir(), args: [] } });
  await recorder.start();
  assert.deepEqual(recorder.state, { gravando: false, semObs: true });
  await recorder.stop();
});

test("só apaga gravação antiga do coach, com os cortes conferidos", { skip: !hasFfmpeg }, async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "limpeza-"));
  const replayPath = path.join(base, "Game_1.slp");
  fs.copyFileSync(await peachLoss(), replayPath);
  fs.utimesSync(replayPath, new Date(), new Date(START + 176_000));
  const recordings = new Recordings({ dataFolder: base });
  fakeRecording(recordings, 300, 190);
  const [name] = fs.readdirSync(recordings.folder);
  const file = path.join(recordings.folder, name);
  const mine = path.join(recordings.folder, "ferias.mkv");
  fs.writeFileSync(mine, "x");
  fs.utimesSync(mine, new Date(0), new Date(0));
  const history = new History(base);
  const replays = () => [{ file: replayPath, mtimeMs: fs.statSync(replayPath).mtimeMs }];
  let code = "AITC#138";
  let busy = false;
  const cleanup = new Cleanup({ recordings, history, listReplays: replays, getCode: () => code, isBusy: () => busy, days: 7, clipDays: 30 });
  const later = (days) => START + 190_000 + days * 86_400_000;
  const kept = async (why, now = later(8)) => {
    assert.deepEqual(await cleanup.run(now), [], why);
    assert.ok(fs.existsSync(file), why);
  };

  await kept("o coach não anotou esta gravação como dele");
  recordings.noteStart(START - 5000);
  await kept("a partida ainda não foi analisada");
  history.add(replayPath, code);
  await kept("ainda não fez 7 dias", later(6));
  code = undefined;
  await kept("sem código");
  code = "AITC#138";
  busy = true;
  await kept("partida em andamento");
  busy = false;
  cleanup.days = 0;
  await kept("prazo em nunca");
  cleanup.days = 7;
  const { ffmpeg } = recordings;
  recordings.ffmpeg = "/nao/existe";
  await kept("não conseguiu cortar");
  recordings.ffmpeg = ffmpeg;

  // Um corte estragado impede a limpeza e é refeito na seguinte.
  const { trecho } = history.list()[0].minhasMortes[0];
  const clip = { arquivo: "Game_1.slp", gameStart: START, from: trecho.de, to: trecho.ate };
  fs.writeFileSync(await recordings.cut(clip), "estragado");
  await kept("corte estragado");
  assert.deepEqual(await cleanup.run(later(8)), [name]);
  assert.deepEqual(fs.readdirSync(recordings.folder), ["ferias.mkv"], "o que não é do coach fica");
  await recordings.check(await recordings.cut(clip), trecho.ate - trecho.de + 1);

  // Os cortes saem depois, 30 dias após a partida. O relatório e o replay ficam.
  const other = path.join(recordings.cuts, "meu.mp4");
  fs.writeFileSync(other, "x");
  await cleanup.run(later(29));
  assert.ok(recordings.clips().length > 0);
  for (const { name: cut } of recordings.clips()) fs.utimesSync(path.join(recordings.cuts, cut), new Date(START), new Date(START));
  cleanup.clipDays = 0;
  await cleanup.run(later(400));
  assert.ok(recordings.clips().length > 0, "prazo em nunca");
  cleanup.clipDays = 30;
  await cleanup.run(later(31));
  assert.deepEqual(fs.readdirSync(recordings.cuts), ["meu.mp4"]);
  await assert.rejects(recordings.cut(clip), /não tem gravação/);
  assert.equal(new History(base).list().length, 1);
  assert.ok(fs.existsSync(replayPath));
});

test("na nuvem, tira os vídeos antigos e guarda todos os relatórios em um arquivo", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "nuvem-"));
  const file = await peachLoss();
  const game = { arquivo: "a.slp", ...analyzeReplay(file, "AITC#138") };
  const video = path.join(base, "corte.mp4");
  fs.writeFileSync(video, "vídeo");
  let old = false;
  const copy = new CloudCopy({
    folder: path.join(base, "nuvem"), dataFolder: base, recordings: { cut: async () => video }, listGames: () => [game],
    findReplay: () => file, getCode: () => "AITC#138", isBusy: () => false, isOld: () => old,
  });
  const read = (name) => {
    const bytes = fs.readFileSync(path.join(copy.folder, name));
    return unpack(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  };
  copy.enable([game]);
  await copy.working;
  assert.ok(read(packageName(game)).videos.length > 0);
  await copy.dropVideos([]);
  assert.ok(read(packageName(game)).videos.length > 0);
  await copy.dropVideos([game]);
  const dropped = read(packageName(game));
  assert.equal(dropped.videos.length, 0);
  assert.deepEqual(Buffer.from(dropped.replay), fs.readFileSync(file), "o replay fica igual");

  const history = read(HISTORY_FILE);
  assert.equal(history.tipo, "historico");
  assert.deepEqual(JSON.parse(zlib.gunzipSync(Buffer.from(history.replay))), JSON.parse(JSON.stringify([game])));
  old = true;
  copy.add(game);
  await copy.working;
  assert.equal(read(packageName(game)).videos.length, 0, "não volta a copiar vídeo antigo");
});

test("mostra quais erros sumiram, melhoraram, continuam ou apareceram", () => {
  const death = { golpe: "bair", percentual: 90, suicidio: false };
  const game = (i, { ok, deaths = 0, centro = 50, dodges = 0 }) => ({
    arquivo: `${i}.slp`, data: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), resultado: "derrota", eu: { personagem: "Marth" }, oponente: { personagem: "Fox" },
    minhasMortes: Array(deaths).fill(death), dele: emptyTotals(),
    meus: { ...emptyTotals(), partidas: 1, quadros: 7200, lcancelOk: ok, lcancelErro: 100 - ok, quadrosNoCentro: centro, quadrosComparados: 100, rolamentos: dodges },
  });
  const run = (before, now) => {
    const games = Array.from({ length: 20 }, (_, i) => game(i, i < 10 ? before : now));
    return Object.fromEntries(progressOf(games.toReversed(), "Marth").itens.map((i) => [i.titulo, i]));
  };
  const a = run({ ok: 40, deaths: 2, centro: 30 }, { ok: 90, deaths: 0, centro: 30, dodges: 30 });
  assert.equal(a["L-cancel"].status, "sumiu");
  assert.deepEqual([a["L-cancel"].antes, a["L-cancel"].agora], [0.4, 0.9]);
  assert.deepEqual(a["L-cancel"].linha, [true, true, false, false]);
  assert.equal(a["Morrer para aéreo para trás (bair)"].status, "sumiu");
  assert.equal(a["Posição no palco"].status, "continua");
  assert.equal(a["Rolamentos e esquivas demais"].status, "novo");
  assert.equal(run({ ok: 40 }, { ok: 60 })["L-cancel"].status, "melhorou");
  assert.equal(run({ ok: 60 }, { ok: 40 })["L-cancel"].status, "piorou");
  assert.equal(run({ ok: 74 }, { ok: 76 })["L-cancel"], undefined, "passar do limite por pouco não é correção");
  assert.equal(progressOf([game(0, { ok: 40 })], "Marth").faltam, MIN_PROGRESS - 1);
});

test("cada erro do coach tem um número para acompanhar", () => {
  const titles = [...fs.readFileSync(new URL("../src/advice.js", import.meta.url), "utf8").matchAll(/tipo: "erro"[^}]*?titulo: "([^"]+)"/g)].map((m) => m[1]);
  const progress = fs.readFileSync(new URL("../src/progress.js", import.meta.url), "utf8");
  assert.ok(titles.length > 15);
  for (const title of titles) assert.ok(progress.includes(`"${title}": {`), title);
});

test("análise antiga continua no histórico até ser refeita", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "historico-"));
  const file = await peachLoss();
  new History(base).add(file, "AITC#138");
  const [json] = fs.readdirSync(path.join(base, "partidas")).filter((f) => f.endsWith(".json"));
  const saved = path.join(base, "partidas", json);
  fs.writeFileSync(saved, JSON.stringify({ ...JSON.parse(fs.readFileSync(saved)), versao: 1 }));
  const history = new History(base);
  assert.equal(history.list().length, 1);
  assert.equal(history.has(file), false);
});

test("conta os techs como o slippi-js e só marca que apanhou em escolhas feitas", async () => {
  let seen = 0;
  for (const [name, code] of [["FodPlatforms.slp", "AITC#138"], ["FodPlatforms.slp", "AMANDA#0"], ["rollbackFrameTest.slp", "PHUN#947"]]) {
    const file = await replay(name);
    const { meus, eu, momentos } = analyzeReplay(file, code);
    const { groundTechCount: expected } = new SlippiGame(file).getStats().actionCounts.find((a) => a.playerIndex === eu.indice);
    assert.deepEqual([meus.techs["na direção do oponente"] ?? 0, meus.techs["para longe do oponente"] ?? 0, meus.techs["no lugar"] ?? 0], [expected.in, expected.away, expected.neutral], name);
    const pairs = [[{ ...meus.techs, "sem tech": meus.techPerdido }, meus.techsPego], [meus.beirada, meus.beiradaPego], [meus.levantar, meus.levantarPego]];
    for (const [made, hit] of pairs) for (const [option, n] of Object.entries(hit)) assert.ok(n <= made[option], `${name}: ${option}`);
    seen += [...momentos.techPego, ...momentos.beiradaPego, ...momentos.levantarPego].length;
  }
  assert.ok(seen > 0);
});

test("lê hábitos só com vezes suficientes e diz o que custa caro", () => {
  const game = (beirada, beiradaPego) => ({ arquivo: "a.slp", oponente: { personagem: "Fox" }, momentos: { beiradaPego: [{ de: 1, ate: 90 }] }, meus: { ...emptyTotals(), beirada, beiradaPego } });
  const ledge = (games) => habitsOf(games).grupos[1];
  assert.match(ledge([game({ rolamento: 3 }, {})]).leitura[0], /só 3 vezes/);
  const read = ledge([game({ rolamento: 7, subir: 3 }, { rolamento: 5 }), game({ rolamento: 3, subir: 3 }, { rolamento: 2 })]);
  assert.deepEqual([read.total, read.opcoes[0].vezes, read.opcoes[0].pego], [16, 10, 7]);
  assert.match(read.leitura.join(" "), /“rolamento” em 10 de 16.*7 de 10.*“subir” tem dado mais certo: apanhou em 0 de 6/);
  assert.equal(read.trechos.length, 2);
  const old = { ...emptyTotals(), beirada: { subir: 20 } };
  delete old.techsPego;
  assert.equal(habitsOf([{ meus: old }]).partidas, 0, "análise antiga não entra");
});

test("junta as partidas de cada confronto e diz quantas são", async () => {
  const game = { arquivo: "a.slp", ...analyzeReplay(await peachLoss(), "AITC#138") };
  const falco = { ...game, arquivo: "b.slp", resultado: "vitória", oponente: { ...game.oponente, personagem: "Falco" } };
  const all = [game, { ...game, arquivo: "c.slp" }, falco];
  assert.deepEqual(confrontIndex(all).map((c) => [c.oponente, c.partidas, c.vitorias]), [["Fox", 2, 0], ["Falco", 1, 1]]);
  const report = confrontReport(all, "Peach", "Fox");
  assert.deepEqual([report.partidas, report.mortes, report.kills, report.poucas], [2, 8, 6, true]);
  assert.ok(report.padroes.every((p) => p.oponentes.length === 1 && p.oponentes[0] === "Fox"));
  assert.ok(report.notas.seuLado.length > 0);
  assert.equal(confrontReport(all, "Peach", "Samus"), undefined);
});

test("o plano de treino usa os erros que se repetem, e o neutral compara com a mediana", async () => {
  const game = analyzeReplay(await peachLoss(), "AITC#138");
  assert.deepEqual(trainingPlan([game], "Peach"), [], "uma partida não é repetição");
  const bad = { ...game, meus: { ...emptyTotals(), partidas: 1, lcancelOk: 2, lcancelErro: 18 }, dele: emptyTotals() };
  const [first] = trainingPlan([bad, bad, game], "Marth");
  assert.deepEqual([first.titulo, first.vezes >= 2, first.partidas, first.evento], ["L-cancel", true, 3, "L-Cancel Training"]);
  const progress = fs.readFileSync(new URL("../src/progress.js", import.meta.url), "utf8");
  for (const title of DRILL_TITLES) assert.ok(progress.includes(`"${title}": {`), `treino de um erro que não existe: ${title}`);

  const neutral = neutralOf([game, game], "Peach");
  assert.equal(neutral.kills, 6);
  assert.equal(neutral.voce.aberturasPorKill, neutral.aberturas / neutral.kills);
  assert.equal(neutral.mediana.aberturasPorKill, 6.5);
  assert.equal(neutralOf([game], "Fox").mediana, undefined);
});

test("o guia de fases cobre todos os confrontos de Marth e Peach, sem se contradizer", () => {
  const guide = stageGuide();
  const ids = guide.fases.map((f) => f.id);
  assert.equal(ids.length, 6);
  const size = (key) => guide.fases.toSorted((a, b) => b[key] - a[key]).map((f) => f.id);
  assert.deepEqual([size("chao").at(-1), size("ateTopo")[0], size("ateLateral")[0]], [8, 28, 28], "Yoshi's é a menor e Dream Land tem os limites mais longe");
  assert.ok(guide.fases.every((f) => f.resumo));
  const everyone = charactersWithMoves();
  assert.deepEqual(Object.keys(guide.confrontos).sort(), ["Marth", "Peach"]);
  for (const [me, foes] of Object.entries(guide.confrontos)) {
    assert.deepEqual(Object.keys(foes).filter((f) => !everyone.includes(f)), [], "nome de personagem desconhecido");
    assert.deepEqual(everyone.filter((f) => !foes[f]), [], `falta confronto de ${me}`);
    for (const [foe, { escolher, banir, confianca }] of Object.entries(foes)) {
      const where = `${me} contra ${foe}`;
      assert.ok(["alta", "media", "baixa"].includes(confianca), where);
      for (const { fase, porque } of [...escolher, ...banir]) assert.ok(ids.includes(fase) && porque, where);
      assert.ok(!escolher.some((e) => banir.some((b) => b.fase === e.fase)), `${where}: a mesma fase para escolher e banir`);
    }
  }
  for (const c of Object.values(guide.personagens)) assert.ok([...c.melhores, ...c.piores].every((id) => ids.includes(id)) && c.porque);
});

test("soma os resultados por confronto e fase", async () => {
  const game = { arquivo: "a.slp", ...analyzeReplay(await peachLoss(), "AITC#138") };
  const [first, second, ...rest] = stageResults([game, { ...game, resultado: "vitória" }, { ...game, fase: "Battlefield" }, { ...game, fase: "Hyrule Temple" }]);
  assert.equal(rest.length, 0, "fase fora de torneio não entra");
  assert.deepEqual([first.fase, first.partidas, first.vitorias, first.mortes, first.kills], [2, 2, 1, 8, 6]);
  assert.deepEqual([second.fase, second.partidas], [31, 1]);
});

test("o guia dentro do app tem todas as partes e só links https", () => {
  const { secoes, confrontos } = readingGuide();
  assert.deepEqual(secoes.map((s) => s.id), ["comecar", "semanas", "videos", "golpes", "tecnicas", "marth", "peach", "confrontos", "master"]);
  const known = ["p", "nota", "h", "lista", "ordem", "tabela", "golpes", "semanas", "confrontos", "faixas"];
  for (const block of secoes.flatMap((s) => s.blocos)) {
    assert.ok(known.includes(Object.keys(block)[0]), JSON.stringify(block).slice(0, 80));
    for (const move of block.golpes ?? []) assert.ok(move.nome && move.link && move.uso, move.uso);
    if (block.tabela) assert.ok(block.tabela.linhas.every((r) => r.length === block.tabela.colunas.length));
  }
  const links = [...JSON.stringify(secoes).matchAll(/\]\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(links.length > 20 && links.every((u) => u.startsWith("https://")));
  for (const me of ["Marth", "Peach"]) assert.deepEqual(Object.keys(confrontos[me]).sort(), charactersWithMoves());
});
