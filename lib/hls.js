/**
 * lib/hls.js
 * Baixa um vídeo HLS (.m3u8) do Mercado Livre e junta os pedaços em um único arquivo.
 *
 * O vídeo do anúncio ("clip"/"short") vem como playlist HLS:
 *   master .m3u8 -> várias qualidades (720x1280, 480x854, 360x640)
 *   variante .m3u8 -> segmentos MPEG-TS (seg-000.ts, seg-001.ts, ...) sem criptografia
 *
 * Os segmentos MPEG-TS são convertidos para MP4 (H.264 + AAC, sem recodificar) com a
 * biblioteca mux.js (lib/vendor/mux-mp4.min.js, Apache-2.0), que expõe o global `muxjs`.
 * Sem a mux.js, cai no fallback: segmentos concatenados em um único .ts.
 */

/**
 * Converte (remux) uma lista de segmentos MPEG-TS em um único MP4.
 * Não recodifica: só troca o "contêiner", então é rápido e sem perda de qualidade.
 *
 * @param {ArrayBuffer[]} tsParts
 * @returns {Uint8Array}
 */
function transmuxTsToMp4(tsParts) {
  const transmuxer = new muxjs.Transmuxer();
  let initSegment = null;
  const chunks = [];

  transmuxer.on('data', (segment) => {
    if (!initSegment) initSegment = segment.initSegment;
    chunks.push(segment.data);
  });

  tsParts.forEach((part) => transmuxer.push(new Uint8Array(part)));
  transmuxer.flush();

  if (!initSegment || chunks.length === 0) {
    throw new Error('Falha ao converter o vídeo para MP4.');
  }

  const total = initSegment.byteLength + chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new Uint8Array(total);
  out.set(initSegment, 0);
  let offset = initSegment.byteLength;
  chunks.forEach((c) => {
    out.set(c, offset);
    offset += c.byteLength;
  });
  fixMp4Durations(out);
  return out;
}

/**
 * A mux.js grava a duração como 0xFFFFFFFF ("desconhecida", pensando em transmissão ao vivo)
 * em mvhd/tkhd/mdhd. Players como o do Windows leem esse campo e mostram ~13 horas.
 * Esta função soma as durações reais das amostras (trun) de cada faixa e corrige
 * esses campos no próprio buffer.
 *
 * @param {Uint8Array} bytes - MP4 fragmentado completo (init + moof/mdat).
 */
function fixMp4Durations(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'moof', 'traf', 'mvex']);
  const type = (o) => String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);

  const boxes = []; // { type, offset, parentTrackIndex }
  function walk(start, end, path) {
    let o = start;
    while (o + 8 <= end) {
      let size = view.getUint32(o);
      if (size === 0) size = end - o;
      if (size < 8) break; // tamanho inválido (inclui caixas de 64 bits, que a mux.js não gera)
      const t = type(o);
      boxes.push({ type: t, offset: o, path });
      if (CONTAINERS.has(t)) walk(o + 8, o + size, path.concat({ type: t, offset: o }));
      o += size;
    }
  }
  walk(0, bytes.length, []);

  const parentOf = (box, parentType) => {
    for (let i = box.path.length - 1; i >= 0; i--) {
      if (box.path[i].type === parentType) return box.path[i].offset;
    }
    return -1;
  };

  // 1. Mapeia cada trak -> track_ID, timescale e posições dos campos de duração.
  const tracks = new Map(); // trakOffset -> info
  const byId = new Map(); // track_ID -> info
  let mvhd = null;

  boxes.forEach((box) => {
    const o = box.offset;
    const version = bytes[o + 8];
    if (box.type === 'mvhd') {
      mvhd = { o, version, timescale: view.getUint32(o + (version ? 28 : 20)) };
    } else if (box.type === 'tkhd' || box.type === 'mdhd') {
      const trak = parentOf(box, 'trak');
      if (!tracks.has(trak)) tracks.set(trak, { durationSum: 0, defaultDuration: 0 });
      const info = tracks.get(trak);
      if (box.type === 'tkhd') {
        info.tkhd = { o, version };
        info.id = view.getUint32(o + (version ? 28 : 20));
        byId.set(info.id, info);
      } else {
        info.mdhd = { o, version };
        info.timescale = view.getUint32(o + (version ? 28 : 20));
      }
    }
  });

  // 2. Duração padrão por faixa (trex) e soma das durações das amostras (tfhd + trun).
  boxes.forEach((box) => {
    if (box.type !== 'trex') return;
    const info = byId.get(view.getUint32(box.offset + 12));
    if (info) info.defaultDuration = view.getUint32(box.offset + 20);
  });

  let currentTrack = null;
  let currentDefault = 0;
  boxes.forEach((box) => {
    const o = box.offset;
    const flags = view.getUint32(o + 8) & 0xffffff;
    if (box.type === 'tfhd') {
      currentTrack = byId.get(view.getUint32(o + 12)) || null;
      currentDefault = currentTrack ? currentTrack.defaultDuration : 0;
      let p = o + 16;
      if (flags & 0x01) p += 8; // base_data_offset
      if (flags & 0x02) p += 4; // sample_description_index
      if (flags & 0x08) currentDefault = view.getUint32(p); // default_sample_duration
    } else if (box.type === 'trun' && currentTrack) {
      const count = view.getUint32(o + 12);
      let p = o + 16;
      if (flags & 0x01) p += 4; // data_offset
      if (flags & 0x04) p += 4; // first_sample_flags
      const stride = [0x100, 0x200, 0x400, 0x800].filter((f) => flags & f).length * 4;
      for (let i = 0; i < count; i++) {
        currentTrack.durationSum += flags & 0x100 ? view.getUint32(p + i * stride) : currentDefault;
      }
    }
  });

  if (!mvhd) return;

  // 3. Grava as durações reais.
  const write = (pos, version, value) => {
    if (version) view.setBigUint64(pos, BigInt(value));
    else view.setUint32(pos, Math.min(value, 0xfffffffe));
  };

  let movieDuration = 0;
  tracks.forEach((info) => {
    if (!info.timescale || !info.durationSum) return;
    const seconds = info.durationSum / info.timescale;
    const inMovieScale = Math.round(seconds * mvhd.timescale);
    movieDuration = Math.max(movieDuration, inMovieScale);
    if (info.mdhd) write(info.mdhd.o + (info.mdhd.version ? 32 : 24), info.mdhd.version, info.durationSum);
    if (info.tkhd) write(info.tkhd.o + (info.tkhd.version ? 36 : 28), info.tkhd.version, inMovieScale);
  });

  if (movieDuration) {
    write(mvhd.o + (mvhd.version ? 32 : 24), mvhd.version, movieDuration);
  }
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Falha ao baixar playlist do vídeo (HTTP ${response.status}).`);
  }
  return await response.text();
}

/**
 * Lê uma playlist master e retorna a URL da variante de maior resolução/bitrate.
 * Se a playlist já for de mídia (sem #EXT-X-STREAM-INF), retorna null.
 */
function pickBestVariant(masterText, masterUrl) {
  const lines = masterText.split(/\r?\n/).map((l) => l.trim());
  let best = null;

  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('#EXT-X-STREAM-INF')) continue;

    const bwMatch = lines[i].match(/BANDWIDTH=(\d+)/);
    const resMatch = lines[i].match(/RESOLUTION=(\d+)x(\d+)/);
    const bandwidth = bwMatch ? Number(bwMatch[1]) : 0;
    const pixels = resMatch ? Number(resMatch[1]) * Number(resMatch[2]) : 0;

    // A URL é a próxima linha que não for comentário
    let j = i + 1;
    while (j < lines.length && (!lines[j] || lines[j].startsWith('#'))) j++;
    if (j >= lines.length) continue;

    const candidate = {
      url: new URL(lines[j], masterUrl).href,
      bandwidth,
      pixels,
      resolution: resMatch ? `${resMatch[1]}x${resMatch[2]}` : ''
    };

    if (
      !best ||
      candidate.pixels > best.pixels ||
      (candidate.pixels === best.pixels && candidate.bandwidth > best.bandwidth)
    ) {
      best = candidate;
    }
  }

  return best;
}

/**
 * Extrai as URLs dos segmentos de uma playlist de mídia.
 */
function parseSegmentUrls(mediaText, mediaUrl) {
  if (/#EXT-X-KEY:(?!.*METHOD=NONE)/.test(mediaText)) {
    throw new Error('Este vídeo é criptografado e não pode ser baixado.');
  }
  if (/#EXT-X-MAP/.test(mediaText)) {
    throw new Error('Formato de vídeo (fMP4) ainda não suportado.');
  }

  return mediaText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => new URL(l, mediaUrl).href);
}

/**
 * Baixa o vídeo HLS completo e retorna um Blob MP4 (ou .ts, se a mux.js não estiver carregada).
 *
 * @param {string} playlistUrl - URL da playlist master (ou de mídia).
 * @param {(done:number,total:number)=>void} [onProgress] - Callback de progresso por segmento.
 * @returns {Promise<{blob: Blob, resolution: string, extension: 'mp4'|'ts'}>}
 */
async function downloadHlsVideo(playlistUrl, onProgress) {
  const masterText = await fetchText(playlistUrl);
  if (!masterText.startsWith('#EXTM3U')) {
    throw new Error('A URL do vídeo não é uma playlist HLS válida.');
  }

  const variant = pickBestVariant(masterText, playlistUrl);
  const mediaUrl = variant ? variant.url : playlistUrl;
  const mediaText = variant ? await fetchText(mediaUrl) : masterText;
  const segmentUrls = parseSegmentUrls(mediaText, mediaUrl);

  if (segmentUrls.length === 0) {
    throw new Error('Nenhum segmento de vídeo encontrado na playlist.');
  }

  const parts = new Array(segmentUrls.length);
  let done = 0;
  let cursor = 0;
  if (onProgress) onProgress(0, segmentUrls.length);

  async function worker() {
    while (cursor < segmentUrls.length) {
      const idx = cursor++;
      const response = await fetch(segmentUrls[idx]);
      if (!response.ok) {
        throw new Error(`Falha ao baixar trecho ${idx + 1} do vídeo (HTTP ${response.status}).`);
      }
      parts[idx] = await response.arrayBuffer();
      done++;
      if (onProgress) onProgress(done, segmentUrls.length);
    }
  }

  const CONCURRENCY = 4;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, segmentUrls.length) }, () => worker())
  );

  const resolution = variant ? variant.resolution : '';

  if (typeof muxjs !== 'undefined' && muxjs.Transmuxer) {
    return {
      blob: new Blob([transmuxTsToMp4(parts)], { type: 'video/mp4' }),
      resolution,
      extension: 'mp4'
    };
  }

  return {
    blob: new Blob(parts, { type: 'video/mp2t' }),
    resolution,
    extension: 'ts'
  };
}
