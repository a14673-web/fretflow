# Fase 4 — pesquisa universal, identificação e descoberta

Data: 2026-12-26 · Deploy: ver `git log` e o registo de deploy no fim do documento.

Este documento responde a três perguntas, sem adornos: **o que está integrado**,
**o que foi testado**, e **o que não está feito**.

---

## 1. Fontes realmente integradas

| Fonte | Estado | O que é usado | Licença / condições |
| --- | --- | --- | --- |
| **MusicBrainz** | **integrada e em uso** | artistas, grupos de edições (álbuns), gravações, ISRC, duração, ano, variantes, identificação da obra | CC0; 1 pedido/s por IP, `User-Agent` identificado |
| **Cover Art Archive** | **integrada (só o endereço)** | URL da capa por grupo de edições (`front-250`) | imagens da comunidade; **a imagem não é copiada** para o servidor |
| Spotify Web API | **adaptador escrito, desligado por omissão** | nada é usado hoje | `SPOTIFY_CLIENT_ID`/`SECRET` ausentes; **nenhuma linha em `sources`**; nada no produto depende dele |
| Chordonomicon | **não integrada** | — | dataset CC BY-NC 4.0 ainda não importado (Etapa 2) |
| OpenScore Lieder | **não integrada** | — | importação de MusicXML ainda não feita (Etapa 3) |
| Análise de áudio do utilizador | **não integrada** | — | motor de análise ainda não implementado (Etapa 4) |
| YouTube | **não integrado** | — | só com o leitor oficial incorporado; adiado |

Regra aplicada: **cada resultado diz de onde veio**. Quando uma fonte não está
integrada, a ficha da música diz «não integrada» e o motivo — nunca finge que o
dado não existe nem inventa um substituto.

O adaptador de Spotify continua no repositório, inerte e desligado, à espera de
uma decisão explícita. **Não foi configurado, não foi testado e não é
necessário** — se não for aprovado, pode ser removido sem tocar em mais nada.

---

## 2. Como a identificação funciona

- Cada gravação tem **um identificador interno** (UUID local) e guarda o **MBID**
  da fonte em `external_ids`, para não confundir entidades.
- Chave de deduplicação: `título base | artista | variante | duração (2 s)`.
  - `remaster`, edições «deluxe», mono/stereo, anos de remasterização → **não**
    criam variante (colapsam no original);
  - `ao vivo`, `acústica`, `instrumental`, `demo`, `remix`, `cover` → **criam
    sempre** registo próprio;
  - artistas diferentes **nunca** partilham chave, mesmo com o mesmo título.
- Se a base de dados recusar um duplicado (`23505`), o MBID novo é guardado como
  **alias** da gravação existente — não nasce uma linha repetida.
- As edições equivalentes não desaparecem: a pesquisa mostra
  «também: … (2011 Remaster)» na mesma linha.

---

## 3. Descoberta automática (ao abrir uma música)

`GET /api/discovery/recordings/:mbid` devolve a ficha com o último estado
conhecido (sem tocar em fontes externas). `POST` força a procura.

Ordem real: dados guardados → resultados de procuras anteriores (cache de 30
dias por consulta, coerência de 6 h por gravação) → fontes → lista do que falta →
encaminhamento por fornecedor de conteúdo → gravação com proveniência.

Estados: `identified`, `searching`, `available`, `partial`, `unavailable`, `error`.
Cada peça guardada tem `evidence` (fonte). Cada peça em falta diz quem a pode
fornecer, ou «sem fonte integrada» com o motivo.

---

## 4. Resultados dos testes (execução desta fase)

| Suíte | Resultado |
| --- | --- |
| `tests/run-universal-tests.sh` (nova) | **50/50** |
| `tests/run-music-engine-tests.sh` | **43/43** |
| `tests/run-api-tests.sh` | **38/38** |
| `tests/run-discovery-tests.sh` | **26/26** |
| `tests/ui_music_engine_test.py` (reescrito) | **26/26** |

O que fica provado, em concreto:

- **Deduplicação**: remasterização colapsa no original; ao vivo, acústica,
  instrumental, demo e cover ficam separados; homónimo de outro artista nunca é
  fundido; `0` chaves duplicadas na base de dados a seguir a uma pesquisa.
- **Metadados**: álbum, ano, duração, ISRC e capa vêm da fonte e são mostrados.
- **Persistência**: gravações, álbuns e artistas ficam guardados; a música entra
  na biblioteca com `music_recording_mbid` (ligação à gravação identificada).
- **Cache**: a segunda pesquisa é servida por cache do servidor (106 ms → 35 ms
  no ambiente de teste) e a segunda descoberta não repete os pedidos.
- **Fonte em falha**: com a MusicBrainz inacessível, a pesquisa responde `200`
  com resultados vazios, `partial: true`, aviso e o erro da fonte — **não inventa
  nada** e não bloqueia a interface.
- **Interface**: os campos de texto livre para artista/álbum desapareceram da
  criação e da edição; a biblioteca deixou de oferecer «registo manual»; as
  músicas entram por escolha em resultados reais.

Cenários usados (todos com a MusicBrainz falsa `tests/fake-musicbrainz.mjs`,
para não gastar quota nem depender da rede): original + ao vivo + remaster do
mesmo tema, homónimo de outro artista, álbum com capa, artista com géneros e
país, pesquisa vazia, MBID inválido, fonte em baixo.

---

## 5. Limitações assumidas

- **O catálogo de conteúdo musical ainda está vazio**: a pesquisa identifica
  músicas, mas acordes/tablaturas/partituras não existem para a maioria delas. O
  estado honesto é «conteúdo indisponível» ou «parcialmente disponível».
- **A MusicBrainz limita a 1 pedido/s**: a pesquisa faz três pedidos (gravação,
  artista, álbum) na primeira vez. Em produção, com o IP do Render, já se
  observaram respostas `503` — a app responde com parciais e pede para tentar
  mais tarde; a cache reduz a repetição.
- **Capas**: só o endereço da imagem é guardado. Se o Cover Art Archive não
  responder, aparecem as iniciais geradas localmente.
- **Não há catálogo «completo»**: nenhuma afirmação deste documento diz que todas
  as músicas existentes estão cobertas. O que existe é uma pesquisa real sobre
  uma fonte real.
- **Spotify**: ver a nota da secção 1. Continua por decidir.

---

## 6. Observação em produção (2026-12-26 16:08 UTC)

- Deploy do commit `9754f56` → **live**; bundle servido `assets/index-0a4MuFeI.js`.
- `/api/health` ok (PostgreSQL 18.7, 1 utilizador, 0 músicas na biblioteca).
- Base de dados de produção: migração `005_universal_catalog.sql` aplicada, 8
  fontes, tabelas `music_albums` e `discovery_runs` criadas, RLS **forçada** em
  `discovery_runs`. Cópia de segurança prévia em `backups/data-20261226-1606/`.
- `/api/search` e `/api/discovery/recordings/:mbid` respondem `401` sem sessão —
  as rotas estão montadas e protegidas.
- **Não foi possível confirmar resultados reais da MusicBrainz a partir deste
  ambiente**: tanto em produção como localmente a partir daqui, a MusicBrainz
  devolve `503` (limite por IP). A app respondeu como devia — `200`,
  `partial: true`, aviso «A MusicBrainz está a limitar pedidos» e zero resultados
  inventados. A confirmação com dados reais exige abrir a pesquisa em produção
  com a sessão do proprietário.

## 7. Como repetir

```bash
bash tests/run-universal-tests.sh        # pesquisa universal + descoberta (fonte falsa)
bash tests/run-music-engine-tests.sh     # catálogo e motor musical
bash tests/run-api-tests.sh              # API, autenticação, cópias de segurança
bash tests/run-discovery-tests.sh        # descoberta e recomendações
# interface (precisa de servidor em :3200 com FF_MB_BASE a apontar para o fake)
FF_BASE=http://127.0.0.1:3200 python3 tests/ui_music_engine_test.py
```
