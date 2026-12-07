#!/usr/bin/env node
/*
 * Gera um CSV com TODOS os membros de um grupo do WhatsApp.
 *
 *   npm install
 *   node listar-membros.js                 -> lista seus grupos
 *   node listar-membros.js "Família Silva" -> gera membros-Família Silva.csv
 *
 * Na primeira execução aparece um QR code: no celular, WhatsApp →
 * Aparelhos conectados → Conectar um aparelho. A sessão fica salva em
 * .wwebjs_auth/ (apague a pasta para desconectar).
 *
 * Só lê a lista de membros; não envia mensagens.
 */
const fs = require('fs');
const path = require('path');
const qrcode = require('qrcode-terminal');
const { Client, LocalAuth } = require('whatsapp-web.js');

const nomeGrupo = process.argv.slice(2).join(' ').trim();
const normalizar = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const csv = (t) => String(t || '').replace(/[;\r\n]+/g, ' ').trim();

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: path.join(__dirname, '.wwebjs_auth') }),
  puppeteer: { args: ['--no-sandbox'] },
});

client.on('qr', (qr) => {
  console.log('Escaneie no celular: WhatsApp → Aparelhos conectados → Conectar um aparelho\n');
  qrcode.generate(qr, { small: true });
});

client.on('ready', async () => {
  try {
    const grupos = (await client.getChats()).filter((c) => c.isGroup);
    if (!nomeGrupo) {
      console.log('Seus grupos:\n' + grupos.map((g) => `  - ${g.name} (${g.participants.length} membros)`).join('\n'));
      console.log('\nUse: node listar-membros.js "Nome do grupo"');
      return;
    }
    const alvo = normalizar(nomeGrupo);
    const achados = grupos.filter((g) => normalizar(g.name) === alvo);
    const grupo = achados[0] || grupos.find((g) => normalizar(g.name).includes(alvo));
    if (!grupo) throw new Error(`Grupo "${nomeGrupo}" não encontrado. Rode sem argumentos para ver a lista.`);
    if (achados.length > 1) console.warn(`Atenção: há ${achados.length} grupos com esse nome; usando o primeiro.`);

    const eu = client.info.wid._serialized;
    const linhas = ['nome;telefone'];
    let semTelefone = 0;
    for (const p of grupo.participants) {
      const contato = await client.getContactById(p.id._serialized);
      let telefone = p.id.server === 'c.us' ? p.id.user : (contato.number || '');
      if (!/^\d{8,15}$/.test(telefone)) telefone = '';
      if (!telefone) semTelefone++;
      const nome = p.id._serialized === eu
        ? (client.info.pushname || 'Eu')
        : (contato.name || contato.pushname || contato.verifiedName || '');
      linhas.push(`${csv(nome)};${telefone}`);
    }
    const arquivo = path.join(process.cwd(), `membros-${grupo.name.replace(/[\\/:*?"<>|]+/g, '-')}.csv`);
    fs.writeFileSync(arquivo, linhas.join('\n') + '\n', 'utf8');
    console.log(`✔ ${grupo.participants.length} membros de "${grupo.name}" salvos em:\n  ${arquivo}`);
    if (semTelefone) console.log(`  ${semTelefone} membro(s) sem telefone visível (privacidade do WhatsApp): complete no app.`);
  } catch (err) {
    console.error('Erro:', err.message);
    process.exitCode = 1;
  } finally {
    await client.destroy();
  }
});

client.on('auth_failure', (m) => { console.error('Falha na autenticação:', m); process.exit(1); });
client.initialize();
