import crypto from "node:crypto";
import http from "node:http";
import os from "node:os";
import qrcode from "qrcode-generator";

const VIRTUAL = /vethernet|virtual|vmware|wsl|hyper-v|docker|tailscale|zerotier|hamachi|radmin|vpn/i;
const COOKIE = "coach";

/** Endereços deste computador na rede de casa, com as placas virtuais no fim. */
export function localAddresses(interfaces = os.networkInterfaces()) {
  return Object.entries(interfaces)
    .flatMap(([name, list]) => (list ?? []).map((a) => ({ name, ...a })))
    .filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
    .sort((a, b) => VIRTUAL.test(a.name) - VIRTUAL.test(b.name))
    .map((a) => a.address);
}

function qrPath(text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let d = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return { tamanho: size, d };
}

const sameKey = (a, b) => {
  const [x, y] = [a, b].map((v) => crypto.createHash("sha256").update(String(v ?? "")).digest());
  return crypto.timingSafeEqual(x, y);
};

/**
 * Porta separada para o celular, desligada até a pessoa pedir. Só mostra: configurar e abrir o jogo
 * continuam exclusivos do computador. Quem não tem a chave do QR code não vê nada.
 */
export class PhoneAccess {
  constructor({ port, handle, addresses = localAddresses }) {
    Object.assign(this, { port, handle, addresses });
  }

  async start(key = crypto.randomBytes(16).toString("base64url")) {
    if (this.server) return;
    const server = http.createServer((req, res) => this.receive(req, res));
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.port, "0.0.0.0", resolve);
    });
    this.key = key;
    this.server = server;
  }

  stop() {
    this.server?.close();
    this.server?.closeAllConnections();
    this.server = undefined;
  }

  info() {
    if (!this.server) return { ligado: false };
    const { port } = this.server.address();
    const links = this.addresses().map((ip) => `http://${ip}:${port}/?chave=${this.key}`);
    return { ligado: true, links, qr: links[0] && qrPath(links[0]) };
  }

  receive(req, res) {
    const deny = (text) => {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end(text);
    };
    // Um nome de domínio apontado para cá por um site não passa; só o próprio endereço de rede.
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    if (!this.addresses().includes(host)) return deny("Address not allowed.");
    const url = new URL(req.url, "http://localhost");
    if (url.searchParams.has("chave")) {
      if (!sameKey(url.searchParams.get("chave"), this.key)) return deny("This link is no longer valid. Scan the QR code on the computer again.");
      res.writeHead(303, {
        location: "/",
        "set-cookie": `${COOKIE}=${this.key}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`,
        "referrer-policy": "no-referrer",
      });
      return res.end();
    }
    const cookie = (req.headers.cookie ?? "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (!sameKey(cookie, this.key)) return deny("Open the coach on the computer, press Phone and scan the QR code.");
    if (req.method !== "GET") return deny("On the phone you can look, but not change anything.");
    return this.handle(req, res, { phone: true });
  }
}
