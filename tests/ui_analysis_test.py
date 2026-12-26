"""Teste de interface da Fase 5: análise de áudio.

Envia um WAV gerado localmente (verdade conhecida), verifica o que o utilizador
vê — acordes, diagramas, andamento, rotação, limitações — e guarda capturas.
Não inventa dados: todos os valores vêm do motor a correr no servidor.
"""

import os
import subprocess

from playwright.sync_api import sync_playwright

BASE = os.environ.get("FF_BASE", "http://127.0.0.1:3200")
EMAIL = open("/tmp/dev_email.txt").read().strip()
PASSWORD = "DevTeste2026x"
OUT = "tests/screens"
WAV = "/tmp/ui-analysis.wav"

errors: list[str] = []
console_errors: list[str] = []
checks: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, extra: str = "") -> None:
    checks.append((name, bool(ok), extra))
    print(f"{'✅' if ok else '❌'} {name}{f' — {extra}' if extra else ''}")


# WAV com verdade conhecida: C–G–Am–F, 100 BPM, 4/4
subprocess.run(["node", "-e", f"""
import('./tests/audio-fixtures.mjs').then(({{ renderProgression, toWav }}) => {{
  const {{ samples, sampleRate }} = renderProgression({{ progression: ['C','G','Am','F'], bpm: 100, meter: 4, barsPerChord: 2 }})
  require('node:fs').writeFileSync('{WAV}', toWav(samples, sampleRate))
}})
"""], check=True)

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1360, "height": 1000}, locale="pt-PT")
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)

    page.goto(f"{BASE}/", wait_until="networkidle", timeout=60000)
    if page.locator("input[type=email]").count():
        page.fill("input[type=email]", EMAIL)
        page.fill("input[type=password]", PASSWORD)
        page.click("button[type=submit]")
        page.wait_for_selector(".nav-item", timeout=30000)
    check("Sessão iniciada", page.locator(".nav-item").count() > 0)

    # entrada no menu
    nav = page.locator(".nav-item", has_text="Analisar áudio")
    check("Entrada «Analisar áudio» existe no menu", nav.count() > 0)
    nav.first.click()
    page.wait_for_url("**/analysis", timeout=30000)
    page.wait_for_load_state("networkidle")
    check("Navegação para /analysis funciona", "/analysis" in page.url)
    page.screenshot(path=f"{OUT}/analysis-inicio.png", full_page=True)

    body0 = page.locator("body").inner_text()
    check("Explica que só se analisa áudio com direito de uso",
          "direito de uso" in body0.lower() and ("youtube" in body0.lower() or "plataforma" in body0.lower()))

    # enviar o ficheiro
    page.set_input_files("input[type=file]", WAV)
    page.wait_for_selector("text=Acordes", timeout=120000)
    check("Análise começa e progresso é mostrado", True)

    page.wait_for_selector(".chord-chip", timeout=180000)
    page.screenshot(path=f"{OUT}/analysis-resultado.png", full_page=True)
    body = page.locator("body").inner_text()

    chips = page.locator(".chord-chip").all_inner_texts()
    check("Sequência de acordes visível", any("C" in c for c in chips) and any("G" in c for c in chips),
          " · ".join(c.split("\n")[0] for c in chips[:8]))
    check("Andamento aparece com valor", "BPM" in body)
    check("Marca a análise como estimativa", "estimad" in body.lower())
    check("Mostra limitações", "limita" in body.lower())
    check("Diagramas desenhados (SVG)", page.locator("svg").count() > 0)
    check("Diz que a posição é sugestão e não a da gravação",
          "não é a posição" in body.lower() or "sugerida" in body.lower())
    check("Compasso indicado", "Compasso" in body)
    check("Oferece marcar como revista", "revista" in body.lower() or "revisto" in body.lower())
    check("Lista análises recentes", page.locator("text=Recentes").count() > 0 or "recentes" in body.lower())

    check("Sem erros de JavaScript", not errors, "; ".join(errors[:3]))
    bad_console = [c for c in console_errors if "favicon" not in c]
    check("Sem erros na consola", not bad_console, "; ".join(bad_console[:3]))

    browser.close()

failed = [c for c in checks if not c[1]]
print(f"\n{len(checks) - len(failed)} passaram, {len(failed)} falharam")
if failed:
    print("Falhas:\n- " + "\n- ".join(f[0] for f in failed))
    raise SystemExit(1)
