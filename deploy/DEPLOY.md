# Publicar o FretFlow num endereço permanente (Neon + Render)

Objectivo: um URL fixo, `https://fretflow-xxxx.onrender.com`, que abre em qualquer dispositivo sem
depender do Arena, com os dados numa base PostgreSQL gerida e com cópias automáticas.

Tempo estimado: 25–35 minutos. Custo: ambos os serviços têm plano gratuito; para uso diário contínuo,
o plano pago mais baixo do Render (~7 USD/mês) evita o hibernar do plano gratuito.

---

## O que só tu podes fazer (precisas de conta)

Eu não posso criar contas em teu nome nem aceitar termos em teu nome. São 2 contas, ambas com login
por GitHub ou email:

1. **neon.com** — base de dados PostgreSQL (tem plano gratuito).
2. **render.com** — alojamento do servidor (tem plano gratuito com hibernação).

Quando as tiveres, **não coles as palavras-passe aqui no chat**. Em vez disso:

- Na Neon, copia a *connection string* e cola-a diretamente no painel do Render (passo 6).
- Se preferires que eu faça o deploy por ti, cria um **API key do Render** (Account Settings → API Keys)
  e envia-o; nesse caso o Render fica com acesso total à tua conta — decide com essa informação à frente.

---

## Passo 1 — Base de dados na Neon

1. Em neon.com: **New Project**.
2. Nome: `fretflow`. Região: a mais próxima de ti (Europa: `eu-central-1` / Frankfurt).
3. Versão do PostgreSQL: a que vier por omissão (16 ou superior) — o schema é compatível.
4. No painel do projeto, em **Connection string**, escolhe o formato **Node.js / psql** e copia algo como:

   ```
   postgresql://neondb_owner:XXXXXXXX@ep-cool-name-123456.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```

5. Recomendação: cria uma base dedicada (`CREATE DATABASE fretflow;`) e usa-a no fim da string em vez
   de `neondb`. Não é obrigatório — o FretFlow cria o seu próprio schema no *schema* `public`.

> As migrações e o catálogo de 181 acordes são criados automaticamente no primeiro arranque do
> servidor. Não precisas de correr SQL nenhum à mão.

## Passo 2 — Pôr o código no GitHub

O Render constrói a partir de um repositório. Neste workspace o projeto está em `/home/user/fretflow`.

1. Cria um repositório **privado** em github.com (ex.: `fretflow`).
2. Envia o conteúdo da pasta `fretflow/` — sem `node_modules`, sem `.pgdata`, sem `client/dist`
   (o `.gitignore` já os exclui).

Se preferires, posso eu preparar o repositório git localmente (commit inicial pronto a enviar); só
preciso que me digas para avançar e que cries o repositório vazio no GitHub.

## Passo 3 — Serviço no Render

1. render.com → **New → Web Service** → liga o repositório `fretflow`.
2. O Render deteta o `Dockerfile` na raiz. Confirma:
   - **Runtime**: Docker
   - **Health check path**: `/api/health`
   - **Region**: a mesma da Neon
3. Alternativa: **New → Blueprint** e apontar para o `render.yaml` incluído no projeto — ele já traz
   estas opções preenchidas.

## Passo 4 — Variáveis de ambiente no Render

Em **Environment** do serviço:

| Nome | Valor |
| --- | --- |
| `DATABASE_URL` | a connection string da Neon (com `?sslmode=require`) |
| `FF_PG_SSL` | `true` |
| `NODE_ENV` | `production` |

`PORT` é definido pelo Render automaticamente — o servidor já respeita essa variável.

## Passo 5 — Primeiro arranque

1. Deploy → espera pelo estado **Live** (2–4 minutos na primeira vez).
2. Abre `https://<o-teu-servico>.onrender.com/api/health`. Deves ver:

   ```json
   {"status":"ok","ok":true,"database":"fretflow","version":"PostgreSQL 1x.x", ...}
   ```

3. Abre a raiz e cria a **conta do proprietário** imediatamente. Depois disso, `/api/auth/setup`
   devolve 409 e ninguém mais pode criar conta.

## Passo 6 — Levar os dados que já tenhas

Se já usaste o FretFlow no endereço temporário:

1. No endereço antigo: **Definições → Cópias de segurança → Exportar JSON completo**.
2. No endereço novo (depois de criares a conta): **Importar / restaurar → Juntar (sem duplicar)**.

O modo «Juntar» não duplica músicas e não apaga nada.

## Passo 7 — Instalar no telemóvel

Chrome no Android → abre o URL do Render → menu ⋮ → **Instalar aplicação**. Fica com ícone, ecrã
inteiro e atalhos. O conteúdo abre offline; os dados exigem ligação (vivem na Neon).

---

## Depois de publicado: rotina segura

- **Cópias automáticas**: a Neon faz *point-in-time restore* (histórico) nos planos pagos; no gratuito
  guarda um histórico mais curto. Além disso, exporta o JSON semanalmente — é o teu seguro independente.
- **Atualizar a aplicação**: envia as alterações para o GitHub → o Render reconstrói. As migrações
  correm no arranque e não apagam dados (ficam registadas em `schema_migrations`).
- **Nunca** corras duas instâncias do FretFlow contra a mesma base ao mesmo tempo a fazer imports
  grandes; o modo «Substituir» apaga dados.
- **Segredos**: `DATABASE_URL` fica só nas variáveis do Render e no teu gestor de palavras-passe.
  Este projeto não tem chaves de terceiros (não há IA externa ligada).

---

## Verificações que já fiz neste workspace

- Caminho de base de dados externa testado de ponta a ponta: com `DATABASE_URL` definida, o servidor
  ignorou o PostgreSQL embutido, aplicou a migração `001_init.sql`, criou 20 tabelas e semeou
  181 acordes / 323 posições. `/api/health` respondeu com a base externa e `needsSetup: true`.
- Registo de SSL automático a partir da connection string (`sslmode=require`), com `FF_PG_SSL` e
  `FF_PG_VERIFY` como override.
- `app.set('trust proxy', 1)` já ativo → o cookie de sessão sai com `Secure` quando servido por HTTPS
  atrás de um proxy, como no Render.
- Os 38 testes de API e o teste de navegador passam na configuração embutida; o `Dockerfile` reproduz
  exatamente essa mesma estrutura de pastas (`shared/`, `server/`, `client/dist/`).

Não consigo testar o `docker build` aqui (não há Docker neste sandbox) — a primeira construção será no
Render. Se falhar, o registo de construção mostra a linha exata; envias-me e eu corrijo.
