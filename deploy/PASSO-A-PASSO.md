# Passo a passo — pôr o FretFlow num endereço fixo

Três caminhos. Escolhe **um** e faz só os passos desse.

- **Caminho A** — eu faço quase tudo: tu crias 2 contas e 3 chaves, eu trato do resto. (~15 min teus)
- **Caminho B** — uma só conta (Railway), uma chave, sem GitHub. (~10 min teus, mas é serviço pago)
- **Caminho C** — ficas no endereço temporário que já está a funcionar. (0 min, mas o endereço morre)

---

## Antes de mais: o que é impossível eu fazer

Criar contas na Neon, no Render, no GitHub ou na Railway **em teu nome**. Não é preguiça: essas contas
exigem confirmação de email, aceitação de termos de serviço e, muitas vezes, verificação de cartão. Só
o dono da conta pode fazer isso. Tudo o que vem **depois** de existir uma chave de acesso, eu faço
sozinho por API: criar a base de dados, criar o serviço, enviar o código, arrancar, testar, corrigir.

---

# Caminho A — Neon + Render (recomendado: tem plano gratuito)

## A1. Conta Neon (base de dados) — 4 minutos

1. Vai a **https://console.neon.tech/signup**
2. Regista-te com GitHub ou com email. Sem cartão.
3. Cria a chave de acesso:
   - Canto inferior esquerdo → **Account settings** → **API keys** → **Create new API key**
   - Nome: `fretflow-deploy` · Scope: **Full access**
   - Clica **Create** e **copia a chave** (começa por algo como `napi_...`). Só aparece uma vez.

## A2. Conta Render (servidor) — 4 minutos

1. Vai a **https://dashboard.render.com/register**
2. Regista-te (GitHub ou email). Não precisas de cartão enquanto ficares no plano gratuito.
3. Cria a chave de acesso:
   - Canto superior direito → ícone do perfil → **Account Settings** → menu **API Keys** →
     **Create API Key**
   - Nome: `fretflow-deploy` → **Create** → **copia a chave** (`rnd_...`)

## A3. GitHub (para o código viajar até ao Render) — 4 minutos

O Render precisa de buscar o código a um repositório.

1. Se não tens conta: **https://github.com/signup** (gratuita).
2. Cria a chave de acesso: **https://github.com/settings/tokens** →
   **Generate new token (classic)** → nota: `fretflow-deploy` → validade: 7 dias →
   marca a caixa **`repo`** → **Generate token** → copia (`ghp_...`).

## A4. Envia-me as três linhas

Responde nesta conversa **só com isto** (substituindo pelos teus valores):

```
NEON_API_KEY=napi_...
RENDER_API_KEY=rnd_...
GITHUB_TOKEN=ghp_...
GITHUB_USER=o-teu-utilizador-do-github
```

## A5. O que eu faço a seguir (sem tu fazeres nada)

1. Crio o repositório privado `fretflow` no teu GitHub e envio o código (110 ficheiros, sem lixo).
2. Crio o projeto PostgreSQL na Neon (região de Frankfurt, a mais próxima de Portugal).
3. Crio o serviço Docker no Render, ligado ao repositório, com a `DATABASE_URL` da Neon.
4. Espero pelo deploy e verifico `https://<nome>.onrender.com/api/health`.
5. Abro a página, confirmo que aparece «Criar a conta do proprietário».
6. Exporto os dados do endereço atual (se já tiveres lá algo) e importo no novo em modo «Juntar».
7. Digo-te o endereço final e o que revogar.

**No fim:** revoga as três chaves (Neon → API keys → revoke; Render → API keys → revoke;
GitHub → Tokens → Delete). A aplicação continua a funcionar — as chaves só serviam para montar isto.

---

# Caminho B — Railway (uma conta, sem GitHub, mas pago)

A Railway cobra a partir de ~5 USD/mês (tem crédito de teste). Em troca é o caminho com menos passos:
envio o código diretamente daqui, sem repositório.

1. Conta em **https://railway.com** (login com GitHub ou email).
2. **Account Settings → Tokens → Create Token** → copia.
3. Responde nesta conversa:

   ```
   RAILWAY_TOKEN=...
   ```

4. Eu faço: `railway init` → adiciono PostgreSQL → `railway up` → domínio público → testes → endereço.

Se preferires este caminho, diz e eu confirmo o custo atual antes de gastar nada.

---

# Caminho C — ficar no endereço temporário

Já está a funcionar: **https://thanksgiving-conferences-advertiser-calculations.trycloudflare.com**

- Bom para hoje: abre no telemóvel, tem HTTPS, funciona fora da preview.
- Mau a prazo: morre quando este ambiente parar e o nome muda se o túnel reiniciar.
- Serve para experimentar à vontade **antes** de decidir. Os dados migram-se depois com um backup JSON.

---

# Perguntas rápidas

**Preciso de cartão?** Na Neon e no Render, não (planos gratuitos). Na Railway, sim.
**Posso dar-te as chaves?** Podes; é o que permite eu fazer tudo. Ficam nesta conversa — revoga-as
no fim, como descrito em A5. Se preferires não as dar, segue o `deploy/DEPLOY.md` e faz tu os cliques.
**E se o deploy falhar?** Eu vejo o registo de construção, corrijo o `Dockerfile` e volto a tentar. Só
te aviso se precisar de algo que só o dono da conta pode fazer.
**Os meus dados ficam onde?** Na base PostgreSQL da Neon (Frankfurt, UE). Exportações JSON continuam a
ser a tua rede de segurança independente.
