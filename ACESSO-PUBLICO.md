# Acesso público ao FretFlow

> **Publicado em definitivo:** https://fretflow-uzih.onrender.com (Render + Neon).
> Ver `deploy/PUBLICADO.md`. O endereço abaixo é apenas o túnel temporário do sandbox.

## Endereço ativo agora

**https://thanksgiving-conferences-advertiser-calculations.trycloudflare.com**

Aberto através de um túnel Cloudflare (sem conta, modo «quick tunnel») que liga este servidor a um
endereço HTTPS público. Funciona no telemóvel, noutro computador, com dados móveis — já não depende
da pré-visualização do Arena.

Verificado em 2026-12-26 por este canal público:

- `GET /` → 200 (HTML da aplicação, `lang="pt-PT"`)
- `GET /api/health` → 200, PostgreSQL 19.0
- `GET /manifest.webmanifest` → 200 (instalável como PWA)
- Criação de conta, cookie de sessão, escrita com token CSRF → 200; escrita **sem** CSRF → 403
  (a conta de teste foi apagada a seguir; a base voltou a `users=0`, `needsSetup: true`)

### Limites honestos deste endereço

1. **Não é permanente.** O túnel só existe enquanto este processo (`cloudflared`) estiver a correr, e o
   processo só existe enquanto o sandbox do Arena estiver ativo. Se o sandbox parar, o endereço morre.
2. **O endereço muda** cada vez que o túnel é reiniciado (os nomes `*.trycloudflare.com` aleatórios não
   se repetem). Não o uses como se fosse um domínio fixo.
3. **Os dados vivem neste sandbox** (`.pgdata/`), não na Cloudflare. Reiniciar o servidor mantém os
   dados; apagar o sandbox apaga-os. Exporta backups JSON.
4. O túnel é um caminho de entrada, não um serviço de alojamento: sem SLA, sem domínio próprio.

### Reiniciar o túnel, se for preciso

```bash
/home/user/bin/cloudflared tunnel --url http://127.0.0.1:3000 --no-autoupdate
```

O novo endereço aparece no registo de arranque, na linha `Your quick Tunnel has been created`.

---

## Para um endereço permanente

Para abrir a aplicação todos os dias num URL estável, são precisas duas peças alojadas fora deste
sandbox. Nenhuma delas posso criar sem uma conta tua e a tua autorização.

| Peça | O que é | Opções realistas |
| --- | --- | --- |
| Base de dados | PostgreSQL gerido, com cópias automáticas | Neon, Supabase, Railway, Render, ou um VPS teu |
| Aplicação | O servidor Node deste projeto, com disco persistente | Render, Railway, Fly.io, Koyeb, ou um VPS teu |

O código já suporta as duas formas: basta definir `DATABASE_URL` (e `FF_PG_SSL=true` se o serviço
exigir SSL) e o servidor deixa de usar o PostgreSQL embutido. Passos, numa instalação permanente:

```bash
npm --prefix server install
npm --prefix client install
npm run build
DATABASE_URL=postgres://utilizador:palavra-passe@host/base npm start
```

As migrações correm sozinhas no primeiro arranque e não apagam dados. Depois disso, o URL é fixo,
o `https://` é do serviço de alojamento, e o backup JSON continua a ser a tua rede de segurança.

Autorizaste **Neon + Render**: os ficheiros de publicação já estão prontos neste workspace
(`Dockerfile`, `render.yaml`, `.env.example`) e o guia passo a passo está em `deploy/DEPLOY.md`.
Falta apenas o que exige conta tua: criar as contas e ligar a base de dados ao serviço.
