import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { analyzeReplay } from "./analyze.js";
import { buildReport } from "./coach.js";
import { loadConfig } from "./config.js";
import { toMarkdown } from "./markdown.js";
import { startServer } from "./server.js";

const HELP = `Uso:
  npm start -- [opções]                     abre o coach no navegador e acompanha as partidas
  npm run relatorio -- partida.slp [opções] escreve o relatório de um replay

Opções:
  --codigo ABCD#123   seu código do Slippi
  --pasta CAMINHO     pasta de replays, se não for a do Slippi Launcher
  --porta 4455        porta da página
  --abrir             abre o navegador sozinho
  --sem-gravar        não abre o OBS`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    codigo: { type: "string" }, pasta: { type: "string" }, porta: { type: "string" },
    abrir: { type: "boolean" }, "sem-gravar": { type: "boolean" }, ajuda: { type: "boolean" },
  },
});
const config = loadConfig({ codigo: values.codigo, pastaReplays: values.pasta, porta: values.porta, gravar: values["sem-gravar"] ? false : undefined });

function openBrowser(url) {
  const [cmd, args] =
    process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

if (values.ajuda) {
  console.log(HELP);
} else if (positionals[0] === "relatorio") {
  if (!positionals[1]) {
    console.error(HELP);
    process.exit(1);
  }
  const result = analyzeReplay(positionals[1], config.codigo);
  if (result.ignorada) {
    console.error(`Sem relatório: ${result.ignorada}.${result.semCodigo ? " Use --codigo ABCD#123." : ""}`);
    process.exit(1);
  }
  console.log(toMarkdown(buildReport(result)));
} else {
  try {
    const app = await startServer(config);
    const { url } = app;
    // No Windows, fechar a janela preta chega aqui como SIGHUP, com alguns segundos para parar a gravação.
    let closing = false;
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
      process.on(signal, async () => {
        if (closing) return;
        closing = true;
        await app.close();
        process.exit(0);
      });
    }
    console.log(`Coach aberto em ${url}\nLendo replays de ${config.pastaReplays}\nDeixe esta janela aberta enquanto joga.`);
    if (values.abrir) openBrowser(url);
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    console.error(`A porta ${config.porta} já está em uso. O coach talvez já esteja aberto; se não, use --porta 4456.`);
    process.exit(1);
  }
}
