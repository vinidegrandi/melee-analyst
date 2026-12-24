import fs from "node:fs";
import path from "node:path";
import { strFromU8, unzipSync } from "fflate";

// Silhuetas do Slippi Lab, baixadas uma vez para este computador em vez de copiadas para o repositório.
const SOURCE = "https://raw.githubusercontent.com/frankborden/slippilab/ba4e09172344d1e7957de2d8a6eebab31632d92f/public/zips";

export class Animations {
  constructor(folder) {
    this.folder = path.join(folder, "animacoes");
    this.archives = new Map();
    this.frames = new Map();
  }

  async archive(zip) {
    if (!this.archives.has(zip)) {
      const loading = this.load(zip);
      this.archives.set(zip, loading);
      loading.catch(() => this.archives.delete(zip));
    }
    return this.archives.get(zip);
  }

  async load(zip) {
    const file = path.join(this.folder, `${zip}.zip`);
    if (!fs.existsSync(file)) {
      const res = await fetch(`${SOURCE}/${zip}.zip`);
      if (!res.ok) throw new Error(`não consegui baixar a animação (${res.status})`);
      fs.mkdirSync(this.folder, { recursive: true });
      // Grava à parte e renomeia, para um download interrompido não virar cache.
      fs.writeFileSync(`${file}.parcial`, Buffer.from(await res.arrayBuffer()));
      fs.renameSync(`${file}.parcial`, file);
    }
    return new Uint8Array(fs.readFileSync(file));
  }

  /** Um desenho SVG por quadro, ou undefined se o personagem não tem essa animação. */
  async get(zip, name) {
    const key = `${zip}/${name}`;
    if (!this.frames.has(key)) {
      const files = unzipSync(await this.archive(zip), { filter: (f) => f.name === `${name}.json` });
      const raw = files[`${name}.json`] && JSON.parse(strFromU8(files[`${name}.json`]));
      // Quadros repetidos vêm como "frame20", apontando para outro.
      this.frames.set(key, raw?.map((d) => (d.startsWith("frame") ? raw[Number(d.slice(5))] : d)));
    }
    return this.frames.get(key);
  }
}
