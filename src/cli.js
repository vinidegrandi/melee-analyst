import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { analyzeReplay } from "./analyze.js";
import { buildReport } from "./coach.js";
import { loadConfig } from "./config.js";
import { toMarkdown } from "./markdown.js";
import { startServer } from "./server.js";

const HELP = `Usage:
  npm start -- [options]                    opens the coach in the browser and follows your matches
  npm run relatorio -- match.slp [options]  writes the report for one replay

Options:
  --codigo ABCD#123   your Slippi code
  --pasta PATH        replay folder, if it is not the Slippi Launcher one
  --porta 4455        page port
  --abrir             opens the browser by itself
  --sem-gravar        does not open OBS`;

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
    console.error(`No report: ${result.ignorada}.${result.semCodigo ? " Use --codigo ABCD#123." : ""}`);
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
    console.log(`Coach open at ${url}\nReading replays from ${config.pastaReplays}\nKeep this window open while you play.`);
    if (values.abrir) openBrowser(url);
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    console.error(`Port ${config.porta} is already in use. The coach may already be open; if not, use --porta 4456.`);
    process.exit(1);
  }
}
