"""Teste de interface do motor musical (Etapa 1): identificação no catálogo.

Corre contra um servidor local ligado a uma MusicBrainz falsa (tests/fake-musicbrainz.mjs),
por isso não gasta quota real nem depende da rede.
"""

import json
import os
import re
import sys

from playwright.sync_api import sync_playwright, expect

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

    # ---------------------------------------------------------------- pesquisa
    page.goto(f"{BASE}/search", wait_until="networkidle", timeout=60000)
    page.fill(".search-input-wrap input", "wish you were here")
    page.wait_for_selector("text=Catálogo musical", timeout=20000)
    check("Bloco 'Catálogo musical' aparece na pesquisa", True)

    rows = page.locator(".card:has-text('Catálogo musical') .row")
    page.wait_for_selector("text=identificada", timeout=20000)
    check("Resultado marcado como identificado", 1 <= page.locator("text=identificada").count() <= 2)

    card_text = page.locator(".card:has-text('Catálogo musical')").inner_text()
    check("Mostra artista e ano vindos da fonte", "Pink Floyd" in card_text and "1975" in card_text,
          card_text.splitlines()[1] if len(card_text.splitlines()) > 1 else "")
    check("Mostra versões da mesma obra", "versão" in card_text.lower(), "")
    check("Atribuição da fonte presente", "MusicBrainz" in card_text and "CC0" in card_text)

    page.screenshot(path=f"{OUT}/motor-pesquisa.png", full_page=True)

    # ---------------------------------------------------------------- adicionar
    page.locator(".card:has-text('Catálogo musical') button:has-text('Adicionar')").first.click()
    page.wait_for_selector("text=na biblioteca", timeout=20000)
    check("Botão muda para 'na biblioteca' após adicionar", True)
    page.screenshot(path=f"{OUT}/motor-pesquisa-adicionada.png", full_page=True)

    # ---------------------------------------------------------------- biblioteca
    page.goto(f"{BASE}/music", wait_until="networkidle", timeout=60000)
    body = page.locator("body").inner_text()
    check("Música identificada aparece na biblioteca", "Wish You Were Here" in body)

    # confirmar no servidor que a ligação à obra ficou guardada
    api = ctx.request.get(f"{BASE}/api/songs?search=Wish%20You%20Were%20Here")
    songs = api.json().get("songs", [])
    linked = [s for s in songs if s.get("music_work_id")]
    check("Música guardada com ligação à obra do catálogo", len(linked) >= 1,
          f"{len(linked)} de {len(songs)} com music_work_id")

    # ---------------------------------------------------------------- estado das fontes
    page.goto(f"{BASE}/search?q=wish%20you%20were%20here", wait_until="networkidle", timeout=60000)
    page.wait_for_selector("text=Catálogo musical", timeout=20000)
    check("Resultados em cache na segunda visita", "em cache" in page.locator("body").inner_text())

    browser.close()

keywords = ("Failed to fetch", "Uncaught", "is not a function", "Cannot read")
runtime = [e for e in errors if any(k in e for k in keywords)]
check("Sem erros de runtime", not runtime, "; ".join(runtime[:2]))
check("Sem erros de consola", not console_errors, "; ".join(console_errors[:2]))

failed = [c for c in checks if not c[1]]
print(f"\n{len(checks) - len(failed)}/{len(checks)} verificações passaram.")
if failed:
    sys.exit(1)
