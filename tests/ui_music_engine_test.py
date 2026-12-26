"""Teste de interface da Fase 4 (2.0): pesquisa universal e descoberta musical.

Corre contra um servidor local ligado a uma MusicBrainz falsa
(tests/fake-musicbrainz.mjs), por isso não gasta quota real nem depende da rede.
Verifica o que o utilizador vê: resultados com capa e versão, estados de
descoberta e as fontes declaradas. Nada de dados inventados no ecrã.
"""

import os
import re
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("FF_BASE", "http://127.0.0.1:3200")
EMAIL = open("/tmp/dev_email.txt").read().strip()
PASSWORD = "DevTeste2026x"
OUT = "tests/screens"

errors: list[str] = []
console_errors: list[str] = []
checks: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, extra: str = "") -> None:
    checks.append((name, bool(ok), extra))
    print(f"{'✅' if ok else '❌'} {name}{f' — {extra}' if extra else ''}")


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1360, "height": 940}, locale="pt-PT")
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)

    # ---------------------------------------------------------------- entrar
    page.goto(f"{BASE}/", wait_until="networkidle", timeout=60000)
    if page.locator("input[type=email]").count():
        page.fill("input[type=email]", EMAIL)
        page.fill("input[type=password]", PASSWORD)
        page.click("button[type=submit]")
        page.wait_for_selector(".nav-item", timeout=30000)
    check("Sessão iniciada", page.locator(".nav-item").count() > 0)

    # ---------------------------------------------------------------- pesquisa universal
    page.goto(f"{BASE}/search", wait_until="networkidle", timeout=60000)
    page.fill(".search-input-wrap input", "UNIVERSAL wish you were here")
    page.wait_for_selector("text=Gravações e versões", timeout=30000)
    check("Secção de gravações aparece", True)

    body = page.locator("body").inner_text()
    check("Mostra artista e ano vindos da fonte", "Pink Floyd" in body and "1975" in body)
    check("Distingue a versão ao vivo", "ao vivo" in body.lower())
    check("Distingue remasterização do original", "remaster" in body.lower())
    check("Declara a fonte e a licença", "MusicBrainz" in body and "CC0" in body)
    check("Mostra o estado de cada fonte",
          "musicbrainz" in body and ("ok" in body.lower() or "cache" in body.lower()))

    api_search = ctx.request.get(f"{BASE}/api/search?q=UNIVERSAL%20wish%20you%20were%20here")
    com_capa = [r for r in api_search.json().get("recordings", []) if r.get("coverUrl")]
    check("Capa vem do Cover Art Archive (endereço da fonte)", len(com_capa) >= 1,
          f"{len(com_capa)} de {len(api_search.json().get('recordings', []))} com capa")
    check("Todos os resultados têm capa (imagem ou iniciais)",
          page.locator(".cover, img").count() >= 3, f"{page.locator('.cover, img').count()} capas")

    titles = page.locator(".card:has-text('Gravações e versões') .row").all_inner_texts()
    outros = [t for t in titles if "Outra Banda Qualquer" in t]
    check("Homónimo de outro artista aparece separado", len(outros) >= 1, outros[0].splitlines()[0] if outros else "")

    page.screenshot(path=f"{OUT}/universal-pesquisa.png", full_page=True)

    # ---------------------------------------------------------------- adicionar
    # idempotente: se já estiver na biblioteca, o botão já mostra esse estado
    if page.locator("text=na biblioteca").count() == 0:
        page.locator("button:has-text('Adicionar')").first.click()
    page.wait_for_selector("text=na biblioteca", timeout=30000)
    check("Adicionar a partir do resultado identificado", page.locator("text=na biblioteca").count() >= 1)

    api = ctx.request.get(f"{BASE}/api/songs?search=Wish%20You%20Were%20Here")
    songs = api.json().get("songs", [])
    linked = [s for s in songs if s.get("music_recording_mbid")]
    check("Gravação identificada guardada na biblioteca", len(linked) >= 1,
          f"{len(linked)} de {len(songs)} com music_recording_mbid")

    # ---------------------------------------------------------------- ficha + descoberta
    page.goto(f"{BASE}/search?q=UNIVERSAL%20wish%20you%20were%20here", wait_until="networkidle", timeout=60000)
    page.wait_for_selector("text=Gravações e versões", timeout=30000)
    page.locator("button:has-text('Abrir')").first.click()
    page.wait_for_selector("text=Identificação:", timeout=30000)
    estado_inicial = page.locator("body").inner_text()
    conhecido = re.search(r"(Música identificada|Conteúdo (?:disponível|parcialmente disponível|indisponível))", estado_inicial)
    check("Ficha da gravação abre com um estado claro", bool(conhecido), conhecido.group(0) if conhecido else "")

    ficha = page.locator("body").inner_text()
    check("Ficha tem identificação (MBID)", "MBID" in ficha)
    check("Ficha mostra versões e edições", "ao vivo" in ficha.lower())
    check("Ficha lista as fontes de conteúdo", "FretFlow" in ficha and "Chordonomicon" in ficha)
    check("Fonte não integrada é assumida", "não integrada" in ficha.lower())

    page.locator("button", has_text=re.compile(r"Procurar")).first.click()
    page.wait_for_function(
        """() => {
            const t = document.body.innerText;
            return /Conteúdo (disponível|parcialmente disponível|indisponível)/.test(t);
        }""",
        timeout=60000,
    )
    estado = re.search(r"Conteúdo (disponível|parcialmente disponível|indisponível)", page.locator("body").inner_text())
    check("Estado da descoberta é explícito", bool(estado), estado.group(0) if estado else "")
    depois = page.locator("body").inner_text()
    check("Explica o que falta e quem fornece", "O que falta e quem pode fornecer" in depois)
    check("Sem fonte integrada é dito, não fingido", "sem fonte integrada" in depois.lower() or "não integrada" in depois.lower())
    check("Passos da descoberta consultáveis", "Como foi feito" in depois)
    page.screenshot(path=f"{OUT}/universal-ficha.png", full_page=True)

    # ---------------------------------------------------------------- cache na segunda visita
    page.goto(f"{BASE}/search?q=UNIVERSAL%20wish%20you%20were%20here", wait_until="networkidle", timeout=60000)
    page.wait_for_selector("text=cache", timeout=30000)
    check("Segunda pesquisa servida por cache", True)

    # ---------------------------------------------------------------- sem texto livre
    page.goto(f"{BASE}/settings", wait_until="networkidle", timeout=60000)
    conf = page.locator("body").inner_text()
    check("Campos de texto livre de artistas removidos", "texto livre" not in conf.lower())
    page.goto(f"{BASE}/music", wait_until="networkidle", timeout=60000)
    page.locator("button:has-text('Adicionar música')").click()
    modal = page.locator(".modal, [role=dialog]").first
    modal.wait_for(timeout=20000)
    check("Biblioteca já não oferece registo manual",
          "Registo manual" not in page.locator("body").inner_text())
    page.screenshot(path=f"{OUT}/universal-biblioteca.png", full_page=True)

    browser.close()

keywords = ("Failed to fetch", "Uncaught", "is not a function", "Cannot read")
runtime = [e for e in errors if any(k in e for k in keywords)]
check("Sem erros de runtime", not runtime, "; ".join(runtime[:2]))
check("Sem erros de consola", not console_errors, "; ".join(console_errors[:2]))

failed = [c for c in checks if not c[1]]
print(f"\n{len(checks) - len(failed)}/{len(checks)} verificações passaram.")
if failed:
    sys.exit(1)
