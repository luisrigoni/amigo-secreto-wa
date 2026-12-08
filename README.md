# 🎁 Amigo Secreto

Amigo secreto por **link de convite**: o organizador manda o convite no grupo do WhatsApp, cada adulto se inscreve
e pode incluir os **menores sob sua responsabilidade**. O sorteio roda no servidor e **ninguém, nem o organizador,
vê quem tirou quem**: cada adulto vê o próprio resultado e o dos seus menores no seu link pessoal.

Hospedagem: **Vercel** (páginas e função `/api/acao`) + **Supabase** (banco Postgres).

## Fluxo

1. **Organizador** cria o amigo secreto em `/` (nome, valor, data, observações) e cai no painel `/admin#<token>`.
2. **Convite**: “Enviar convite no WhatsApp” abre o WhatsApp com a mensagem e o link `/c/<código>`; escolha o grupo.
3. **Inscrição**: cada adulto informa nome e WhatsApp e adiciona menores (opcional). Recebe o link pessoal `/p#<token>`
   e pode mandá-lo para o próprio WhatsApp para não perder. Até o sorteio, pode incluir/remover menores, corrigir dados ou sair.
4. **Regras** (painel): pares que não podem se tirar; “responsável e seus menores não se tiram”; roda única.
5. **Sortear** fecha as inscrições. “Avisar no WhatsApp” manda ao grupo o aviso de que o sorteio saiu.
6. Cada adulto abre o seu link e revela o seu amigo e o de cada menor. Quem tirou um menor vê de quem ele é dependente.

Quem perdeu o link: no painel, “Reenviar link” gera um novo (o anterior deixa de funcionar) e abre o WhatsApp da pessoa.
“Desfazer sorteio” apaga o resultado e reabre as inscrições.

## Segurança

- O navegador nunca acessa o banco: só a função da Vercel, com a chave secreta do Supabase. As tabelas têm RLS ligado e
  nenhuma política, então a chave pública não lê nada.
- Os links de organizador e de participante são tokens aleatórios de 192 bits que vão no fragmento (`#`) da URL, que não
  é enviado em requisições nem em `Referer`. O banco guarda só o SHA-256 deles.
- O painel do organizador não recebe resultados do sorteio.
- O sorteio usa `crypto` (CSPRNG), é uniforme entre todos os resultados válidos e é gravado de forma atômica (`aplicar_sorteio`).
- Um WhatsApp só pode se inscrever uma vez por amigo secreto.

## Implantação

### Caminho curto: integração Supabase na Vercel
1. Importe este repositório em <https://vercel.com/new> (Framework Preset: **Other**) e faça o deploy.
2. No projeto da Vercel, aba **Storage → Create Database → Supabase**, e conecte ao projeto. A integração cria as
   variáveis `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (a API também aceita `NEXT_PUBLIC_SUPABASE_URL` e `SUPABASE_SECRET_KEY`).
3. Abra o Supabase pela integração e, no **SQL Editor**, rode `supabase/schema.sql`.
4. Na Vercel, **Deployments → ⋯ → Redeploy**, para a função passar a ler as variáveis.

### Caminho manual
#### 1. Supabase
1. Crie um projeto em <https://supabase.com>.
2. No **SQL Editor**, rode `supabase/schema.sql`.
3. Em **Project Settings → API**, copie a **Project URL** e a chave **service_role** (ou uma *secret key*).

#### 2. Vercel
1. Importe este repositório em <https://vercel.com/new> (Framework Preset: **Other**; o `vercel.json` já define tudo).
2. Em **Settings → Environment Variables**, crie:
   - `SUPABASE_URL` = Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = chave service_role/secret
3. Faça o deploy. A cada push no branch de produção, a Vercel publica de novo.

## Desenvolvimento

```bash
npm install
npm run dev     # http://localhost:3000 — banco em memória (ou Supabase, se as variáveis estiverem definidas)
npm test
```

Estrutura: `public/` (páginas), `api/acao.js` (função serverless), `lib/servico.js` (regras), `lib/sorteio.js` (sorteio),
`lib/repo-supabase.js` / `lib/repo-memoria.js` (dados), `supabase/schema.sql` (banco).
