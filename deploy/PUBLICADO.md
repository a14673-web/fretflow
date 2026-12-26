# FretFlow — publicado

## Endereço definitivo

# https://fretflow-uzih.onrender.com

Abre em qualquer dispositivo, com HTTPS, sem depender da pré-visualização do Arena.

## O que foi montado

| Peça | Onde | Detalhe |
| --- | --- | --- |
| Aplicação | Render (Frankfurt, plano gratuito) | Serviço Docker `srv-dcnpqtvlk1mc73csnfog`, deploy `dep-dcnpqunlk1mc73csnhc0`, estado **live** |
| Base de dados | Neon (Londres `aws-eu-west-2`, PostgreSQL 18.7) | Projeto `FretFlow`, base `fretflow`, 20 tabelas, 181 acordes, RLS forçada em 18 tabelas |
| Código | GitHub | https://github.com/a14673-web/fretflow (público; o Render precisa de o clonar) |

## Verificações feitas no endereço de produção

Tudo verificado com pedidos reais a `https://fretflow-uzih.onrender.com`, não por suposição:

- `/` 200 · `/api/health` 200 (`PostgreSQL 18.7`) · `/api/auth/status` 200 · `/manifest.webmanifest` 200
  · `/sw.js` 200 · `/icons/icon-192.png` 200 · rota SPA `/chords/Am` 200
- Criação de conta → sessão com cookie **HttpOnly + Secure** (confirmado no cookie jar)
- Escrita com token CSRF → música criada e lida de volta com estado `learning`
- **Prova na base de dados**: `psql` direto à Neon devolveu
  `prod…@fretflow.local → Verificação de produção (learning)`
- Segurança: escrita **sem** CSRF → 403; pedido **sem** sessão → 401
- Navegador real (Chromium) na produção: login, 9 páginas com o título correcto,
  **0 erros de runtime e 0 de consola**; no telemóvel (390×844) a navegação inferior aparece
- Capturas: `tests/screens/producao-home.png`, `producao-acordes.png`, `producao-telemovel.png`
- Conta de teste **apagada** no fim: `users=0`, `needsSetup: true` → o cadastro está livre para ti

## O que fica por fazer (só tu)

1. Abre o endereço e cria a **conta do proprietário** (nome, email, palavra-passe com 10+ caracteres).
   Faz agora: enquanto não existir conta, quem abrir o endereço pode criá-la.
2. Instala no Android: Chrome → ⋮ → **Instalar aplicação**.
3. Exporta um backup JSON em **Definições → Cópias de segurança** depois de pores lá conteúdo.
4. **Revoga as três chaves** que partilhaste (ver abaixo).

## Revogar as chaves (importante)

As chaves serviram só para montar isto. Depois de revogadas, a aplicação continua a funcionar.

- **Neon**: console.neon.tech → Account settings → API keys → apagar `fretflow-deploy`
- **Render**: dashboard.render.com → Account Settings → API Keys → apagar
- **GitHub**: github.com/settings/tokens → apagar o token `fretflow-deploy`

Nota: a `DATABASE_URL` (com a palavra-passe da base) está guardada **só** nas variáveis de ambiente do
Render e não foi escrita em nenhum ficheiro do projeto nem no GitHub.

## Coisas que deves saber sobre este alojamento

- **Plano gratuito do Render hiberna** após ~15 minutos sem visitas. A primeira abertura a seguir pode
  demorar 30–50 segundos. Para uso diário sem esperas, muda para o plano *Starter* no painel do Render.
- **Plano gratuito da Neon** suspende a base quando não é usada; acorda sozinha no primeiro pedido.
- **Código público**: o repositório ficou público porque o Render só clona repositórios privados se
  ligares a tua conta GitHub ao Render. Não há segredos no código (palavras-passe e `DATABASE_URL` não
  estão lá). Se quiseres torná-lo privado: liga o GitHub ao Render (Dashboard → Account Settings →
  GitHub) e depois muda a visibilidade do repositório; o serviço continua a construir.
- **Atualizar a aplicação**: envia as alterações para o GitHub (branch `main`) e depois pede um deploy:
  painel do Render → serviço `fretflow` → **Manual Deploy → Deploy latest commit**. Verificado: um
  deploy manual levou ~50 s (build → update → live) sem perder dados. O envio automático para o
  GitHub **não** dispara deploy, porque o serviço usa um repositório público (sem ligação de conta
  GitHub ao Render); se ligares a tua conta GitHub em Dashboard → Account Settings → GitHub, passa a
  ser automático.
- **Endereço temporário anterior** (`*.trycloudflare.com`) ainda está a correr, mas aponta para a cópia
  do sandbox, não para a production. Usa o endereço do Render a partir de agora.
