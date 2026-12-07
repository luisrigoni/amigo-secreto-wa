# 🎁 Amigo Secreto do WhatsApp

Sorteio de amigo secreto com **todos os membros de um grupo do WhatsApp**. Cada participante recebe,
no privado, um link que revela só o amigo dele. Tudo roda no navegador: não há servidor nem banco de dados.

## Como funciona

1. **Dados da brincadeira** – nome do grupo, valor sugerido, data e observações.
2. **Participantes** – importe os membros do grupo (veja abaixo). Todos entram marcados; desmarque quem não participa e complete nomes/telefones que faltarem.
3. **Restrições** (opcional) – pares que não podem se tirar (ex.: casais), nos dois sentidos.
4. **Sortear** – opção de *roda única* (A→B→C→…→A) e de o organizador ver ou não o resultado (padrão: não vê).
5. **Enviar** – para cada pessoa, “Enviar no WhatsApp” abre `wa.me/<número>` com a mensagem pronta e o link secreto; “Copiar mensagem” serve para quem não tem número cadastrado.

O link secreto leva o resultado no fragmento da URL (`#r=…`), que o navegador não envia a servidor algum. O conteúdo é **ofuscado, não criptografado**: impede leitura de relance, mas quem abrir o link de outra pessoa vê o amigo dela. Por isso as mensagens vão no privado, não no grupo.

## Trazer todos os membros do grupo

O WhatsApp não oferece exportação oficial da lista de membros. Há três caminhos:

| Opção | Traz todos os membros? | Telefones |
|---|---|---|
| **A) Script `ferramentas/listar-membros.js`** (recomendado) | Sim | Sim, salvo quando a privacidade do WhatsApp oculta o número |
| **C) Colar a linha de membros do WhatsApp Web** (abaixo do nome do grupo) | Sim, se a lista não vier truncada | Só de quem não está salvo nos seus contatos |
| **B) Exportar conversa** (Mais → Exportar conversa → Sem mídia; aceita .zip ou .txt) | Não: só quem mandou mensagem, entrou ou foi adicionado no período | Só de quem não está salvo nos seus contatos |

### Script de membros (opção A)

Requer Node.js 18+ e Chrome/Chromium (o `whatsapp-web.js` instala um via Puppeteer).

```bash
cd ferramentas
npm install
node listar-membros.js                  # lista seus grupos
node listar-membros.js "Família Silva"  # gera membros-Família Silva.csv
```

Na primeira execução, escaneie o QR code no celular (**WhatsApp → Aparelhos conectados → Conectar um aparelho**). A sessão fica em `ferramentas/.wwebjs_auth/`; apague a pasta para desconectar. O script só lê a lista de membros, não envia mensagens.

> ⚠️ `whatsapp-web.js` é uma biblioteca **não oficial** que automatiza o WhatsApp Web. O uso é por sua conta e risco perante os termos do WhatsApp. Se preferir não usar, siga com as opções B ou C.

Depois, selecione o `.csv` no app (campo “Arquivo”). O formato é `nome;telefone`, um por linha.

## Publicar (necessário para os links abrirem no celular dos participantes)

O app é estático (`index.html`, `css/`, `js/`). Os links secretos apontam para o endereço onde a página foi aberta, então ela precisa estar publicada:

- **GitHub Pages**: Settings → Pages → Deploy from branch → `/ (root)`. Em repositório privado, exige plano pago do GitHub.
- Ou qualquer hospedagem estática (Netlify, Cloudflare Pages, Vercel).

Para testar localmente: `npm start` e abra `http://localhost:8000`.

## Garantias do sorteio

- Ninguém tira a si mesmo; todos dão e recebem exatamente um presente; restrições são respeitadas.
- Aleatoriedade via `crypto.getRandomValues`. O sorteio é **uniforme** entre todos os resultados válidos (amostragem por rejeição); com restrições muito apertadas, cai para uma busca com retrocesso que sempre encontra uma solução se ela existir.
- O estado fica no `localStorage` do navegador do organizador (inclusive o resultado). “Baixar backup” gera um CSV com os links, para reenviar a quem perder o seu.

## Testes

```bash
npm test
```
