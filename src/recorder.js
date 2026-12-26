import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./config.js";

const NAME = "Coach";
const SCENE = "Jogo";
const PORT = 4466;
const sha = (text) => crypto.createHash("sha256").update(text).digest("base64");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Conversa com o OBS pelo obs-websocket 5. */
class ObsClient extends EventEmitter {
  static connect(port, password) {
    const client = new ObsClient();
    client.waiting = new Map();
    client.socket = new WebSocket(`ws://127.0.0.1:${port}`, "obswebsocket.json");
    return new Promise((resolve, reject) => {
      client.socket.onerror = () => reject(new Error("OBS did not respond"));
      client.socket.onclose = () => {
        reject(new Error("OBS refused the connection"));
        for (const { fail } of client.waiting.values()) fail(new Error("OBS closed"));
        client.emit("fechou");
      };
      client.socket.onmessage = ({ data }) => {
        const { op, d } = JSON.parse(data);
        if (op === 0) {
          const authentication = d.authentication && sha(sha(password + d.authentication.salt) + d.authentication.challenge);
          client.socket.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: 0, authentication } }));
        } else if (op === 2) resolve(client);
        else if (op === 7) {
          const { done, fail } = client.waiting.get(d.requestId) ?? {};
          client.waiting.delete(d.requestId);
          if (d.requestStatus.result) done?.(d.responseData ?? {});
          else fail?.(new Error(`${d.requestType}: ${d.requestStatus.comment ?? d.requestStatus.code}`));
        }
      };
    });
  }

  ask(requestType, requestData = {}) {
    const requestId = crypto.randomUUID();
    return new Promise((done, fail) => {
      this.waiting.set(requestId, { done, fail });
      this.socket.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }
}

const WINDOWS_OBS = {
  exe: path.join(ROOT, "obs", "bin", "64bit", "obs64.exe"),
  config: path.join(ROOT, "obs", "config", "obs-studio"),
  args: ["--portable"],
};
// Só a janela do Dolphin do Slippi, com o som dela. Nada mais da tela entra na gravação.
const GAME = {
  inputKind: "game_capture",
  inputSettings: { capture_mode: "window", window: "Slippi Dolphin::Slippi Dolphin.exe", priority: 2, capture_audio: true, capture_cursor: false },
};

/** Abre uma cópia do OBS só do coach, grava enquanto o coach está aberto e para quando ele fecha. */
export class Recorder extends EventEmitter {
  constructor({ videos, onStart, obs = WINDOWS_OBS, source = GAME, port = PORT }) {
    super();
    Object.assign(this, { videos, onStart, obs, source, port, state: { gravando: false } });
  }

  installed = () => fs.existsSync(this.obs.exe);

  setState(state) {
    this.state = state;
    this.emit("estado", state);
  }

  /** Configuração própria. Um OBS que a pessoa já tenha não é tocado. */
  writeSettings() {
    const write = (file, text) => {
      fs.mkdirSync(path.dirname(path.join(this.obs.config, file)), { recursive: true });
      fs.writeFileSync(path.join(this.obs.config, file), text);
    };
    const missing = (file) => !fs.existsSync(path.join(this.obs.config, file));
    const saved = path.join(this.obs.config, "plugin_config", "obs-websocket", "config.json");
    try {
      this.password = JSON.parse(fs.readFileSync(saved, "utf8")).server_password;
    } catch { /* primeira vez */ }
    this.password ||= crypto.randomBytes(16).toString("hex");
    // Versões antigas do OBS guardam tudo isto no global.ini.
    if (missing("global.ini")) {
      write("global.ini", ["[General]", "FirstRun=true", "EnableAutoUpdates=false", "[OBSWebSocket]", "FirstLoad=false", "ServerEnabled=true",
        `ServerPort=${this.port}`, "AlertsEnabled=false", "AuthRequired=true", `ServerPassword=${this.password}`, ""].join("\n"));
    }
    if (missing("user.ini")) write("user.ini", "[General]\nFirstRun=true\nEnableAutoUpdates=false\n");
    write(`basic/profiles/${NAME}/basic.ini`, [
      "[General]", `Name=${NAME}`,
      "[Output]", "Mode=Simple", "FilenameFormatting=%CCYY-%MM-%DD %hh-%mm-%ss",
      "[SimpleOutput]", `FilePath=${this.videos.replaceAll("\\", "/")}`, "RecFormat2=mkv", "RecQuality=Stream", "VBitrate=5000",
      "[Video]", "BaseCX=1280", "BaseCY=720", "OutputCX=1280", "OutputCY=720", "FPSType=0", "FPSCommon=60", "",
    ].join("\n"));
    // Sem nenhum dispositivo de áudio: nem microfone, nem o som do resto do computador.
    if (missing(`basic/scenes/${NAME}.json`)) {
      write(`basic/scenes/${NAME}.json`, JSON.stringify({
        name: NAME, current_scene: SCENE, current_program_scene: SCENE, scene_order: [{ name: SCENE }],
        sources: [{ id: "scene", name: SCENE, settings: {} }],
      }));
    }
    write("plugin_config/obs-websocket/config.json", JSON.stringify({
      first_load: false, server_enabled: true, server_port: this.port, alerts_enabled: false, auth_required: true, server_password: this.password,
    }));
  }

  launch() {
    // O coach encerra o OBS dele direto, depois de fechar o vídeo; sem isto ele perguntaria sobre uma falha.
    fs.rmSync(path.join(this.obs.config, ".sentinel"), { recursive: true, force: true });
    const args = [...this.obs.args, "--multi", "--profile", NAME, "--collection", NAME, "--minimize-to-tray", "--disable-missing-files-check"];
    this.child = spawn(this.obs.exe, args, { cwd: path.dirname(this.obs.exe), stdio: "ignore", env: { ...process.env, ...this.obs.env } });
    this.child.on("error", () => {});
    this.child.once("exit", () => (this.child = undefined));
  }

  async start() {
    if (!this.installed()) return this.setState({ gravando: false, semObs: true });
    try {
      this.writeSettings();
      // Se o coach fechou de repente antes, o OBS dele pode ainda estar aberto.
      this.client = await ObsClient.connect(this.port, this.password).catch(() => undefined);
      if (!this.client) this.launch();
      for (let i = 0; !this.client && i < 60 && this.child; i++) {
        await wait(500);
        this.client = await ObsClient.connect(this.port, this.password).catch(() => undefined);
      }
      if (this.stopped) return await this.stop();
      if (!this.client) throw new Error("OBS did not open");
      this.client.once("fechou", () => !this.stopped && this.setState({ gravando: false, erro: "OBS closed and stopped recording." }));
      await this.prepare();
      await this.record();
      this.setState({ gravando: true });
    } catch (error) {
      this.setState({ gravando: false, erro: `Not recording: ${error.message}.` });
    }
  }

  async retry(action) {
    // Logo depois de abrir, o OBS responde que ainda não está pronto.
    for (let i = 0; ; i++) {
      try {
        return await action();
      } catch (error) {
        if (i === 20 || this.stopped) throw error;
        await wait(500);
      }
    }
  }

  async prepare() {
    const special = await this.retry(() => this.client.ask("GetSpecialInputs"));
    for (const inputName of Object.values(special).filter(Boolean)) await this.client.ask("RemoveInput", { inputName });
    const { inputs } = await this.client.ask("GetInputList");
    if (inputs.some((i) => i.inputName === SCENE + " (janela)")) return;
    const { sceneItemId } = await this.client.ask("CreateInput", { sceneName: SCENE, inputName: SCENE + " (janela)", ...this.source });
    await this.client.ask("SetSceneItemTransform", {
      sceneName: SCENE, sceneItemId,
      sceneItemTransform: { boundsType: "OBS_BOUNDS_SCALE_INNER", boundsWidth: 1280, boundsHeight: 720, boundsAlignment: 0 },
    });
  }

  async record() {
    let status = await this.client.ask("GetRecordStatus");
    if (!status.outputActive) await this.client.ask("StartRecord");
    for (let i = 0; !(status.outputActive && status.outputDuration > 0); i++) {
      if (i === 40) throw new Error("the recording did not start");
      await wait(250);
      status = await this.client.ask("GetRecordStatus");
    }
    this.onStart?.(Math.round(Date.now() - status.outputDuration));
  }

  async stop() {
    this.stopped = true;
    try {
      if ((await this.client?.ask("GetRecordStatus"))?.outputActive) await this.client.ask("StopRecord");
      for (let i = 0; i < 12 && (await this.client?.ask("GetRecordStatus"))?.outputActive; i++) await wait(250);
    } catch { /* o OBS já fechou */ }
    this.client?.socket.close();
    this.child?.kill();
  }
}
