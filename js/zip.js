/* Leitor mínimo de .zip (a exportação do WhatsApp no iPhone vem zipada).
   Usa DecompressionStream('deflate-raw'), disponível nos navegadores atuais. */
(function (root) {
  'use strict';
  async function extrairTextoDoZip(buffer) {
    const dv = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    // Localiza o "End of central directory".
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Arquivo .zip inválido.');
    const total = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const entradas = [];
    for (let k = 0; k < total; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const metodo = dv.getUint16(p + 10, true);
      const tamComp = dv.getUint32(p + 20, true);
      const lenNome = dv.getUint16(p + 28, true);
      const lenExtra = dv.getUint16(p + 30, true);
      const lenCom = dv.getUint16(p + 32, true);
      const offLocal = dv.getUint32(p + 42, true);
      const nome = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + lenNome));
      entradas.push({ nome, metodo, tamComp, offLocal });
      p += 46 + lenNome + lenExtra + lenCom;
    }
    const txt = entradas.find((e) => /\.txt$/i.test(e.nome) && !e.nome.startsWith('__MACOSX'));
    if (!txt) throw new Error('Não encontrei o arquivo .txt da conversa dentro do .zip.');
    const ini = txt.offLocal + 30 + dv.getUint16(txt.offLocal + 26, true) + dv.getUint16(txt.offLocal + 28, true);
    const dados = bytes.subarray(ini, ini + txt.tamComp);
    if (txt.metodo === 0) return new TextDecoder().decode(dados);
    if (txt.metodo !== 8) throw new Error('Compressão do .zip não suportada.');
    if (typeof DecompressionStream === 'undefined') throw new Error('Navegador sem suporte a .zip: extraia o .txt e selecione-o.');
    const stream = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).text();
  }
  root.extrairTextoDoZip = extrairTextoDoZip;
})(typeof self !== 'undefined' ? self : this);
