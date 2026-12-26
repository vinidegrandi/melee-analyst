// Um arquivo por partida, com o replay e os cortes de vídeo, que a página do celular sabe abrir.
// O arquivo do histórico usa o mesmo formato, com as análises comprimidas no lugar do replay.
const MAGIC = "COACHMEL";

export function pack({ replay, videos, ...info }) {
  const header = new TextEncoder().encode(JSON.stringify({
    ...info, versao: 1, replay: replay.byteLength, videos: videos.map(({ de, ate, bytes }) => ({ de, ate, tamanho: bytes.byteLength })),
  }));
  const parts = [new TextEncoder().encode(MAGIC), new Uint8Array(new Uint32Array([header.length]).buffer), header, replay, ...videos.map((v) => v.bytes)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    out.set(new Uint8Array(part.buffer ?? part, part.byteOffset ?? 0, part.byteLength), at);
    at += part.byteLength;
  }
  return out;
}

/** Devolve undefined se não for um arquivo do coach. */
export function unpack(buffer) {
  const text = (from, to) => new TextDecoder().decode(new Uint8Array(buffer, from, to - from));
  if (buffer.byteLength < 12 || text(0, 8) !== MAGIC) return undefined;
  const size = new DataView(buffer).getUint32(8, true);
  const { replay, videos, ...info } = JSON.parse(text(12, 12 + size));
  let at = 12 + size;
  const take = (length) => {
    if (at + length > buffer.byteLength) throw new Error("the file is incomplete; wait for the cloud to finish uploading");
    return buffer.slice(at, (at += length));
  };
  return { ...info, replay: take(replay), videos: videos.map(({ de, ate, tamanho }) => ({ de, ate, bytes: take(tamanho) })) };
}
