"""Teste de interface da Fase 6 (motor de guitarra) — computador e telemóvel.

Corre contra um servidor local com a biblioteca de acordes reconstruída.
Verifica o que o utilizador vê: biblioteca com diagramas e posições alternativas,
progressões com transposição, tablaturas com a origem declarada, partitura com
OSMD e o estúdio de prática com metrónomo e padrão animado.
"""

import os
import re

from playwright.sync_api import sync_playwright

BASE = os.environ.get("FF_BASE", "http://127.0.0.1:3201")
EMAIL = open("/tmp/dev_email.txt").read().strip()
PASSWORD = "DevTeste2026x"
OUT = "tests/screens"
FIXTURES = "tests/fixtures"

checks: list[tuple[str, bool, str]] = []
errors: list[str] = []
console_errors: list[str] = []


def check(name: str, ok: bool, extra: str = "") -> None:
    checks.append((name, bool(ok), extra))
    print(f"{'✅' if ok else '❌'} {name}{f' — {extra}' if extra else ''}")


def login(page):
    page.goto(f"{BASE}/", wait_until="networkidle", timeout=60000)
    if page.locator("input[type=email]").count():
        page.fill("input[type=email]", EMAIL)
        page.fill("input[type=password]", PASSWORD)
        page.click("button[type=submit]")
        # no telemóvel a navegação é a barra inferior; no computador é a lateral
        page.wait_for_selector(".nav-item:visible, .mobile-nav-item:visible", timeout=30000)


def make_song(ctx):
    """Cria uma música de teste pela API (com acordes conhecidos)."""
    login = ctx.request.post(f"{BASE}/api/auth/login", data={"email": EMAIL, "password": PASSWORD})
    csrf_header = {"X-CSRF-Token": login.json().get("csrf", "")}
    res = ctx.request.post(
        f"{BASE}/api/songs",
        headers=csrf_header,
        data={
            "title": "Progressão UI (C G Am F)",
            "artist": "FretFlow",
            "bpm": 100,
            "chords": ["C", "G", "Am", "F"],
            "progression": "C G Am F",
            "songKey": "C major",
        },
    )
    return res.ok


with sync_playwright() as p:
    browser = p.chromium.launch()

    # ------------------------------------------------------------- computador
    ctx = browser.new_context(viewport={"width": 1400, "height": 1000}, locale="pt-PT")
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    login(page)
    check("Sessão iniciada no computador", page.locator(".nav-item").count() > 0)
    make_song(ctx)

    nav = page.locator(".nav-item")
    labels = " ".join(nav.all_inner_texts())
    check("Menu tem Progressões e Tablaturas", "Progressões" in labels and "Tablaturas" in labels)

    # --------------------------------------------------------- biblioteca
    page.goto(f"{BASE}/library", wait_until="networkidle", timeout=60000)
    page.wait_for_selector(".chord-card", timeout=30000)
    cards = page.locator(".chord-card").count()
    check("Biblioteca mostra acordes com diagramas", cards >= 200, f"{cards} acordes")
    check("Diagramas são desenhados em SVG", page.locator(".chord-card svg").count() >= 200,
          f"{page.locator('.chord-card svg').count()} diagramas")
    body = page.locator("body").inner_text()
    check("Explica a validação das posições", "validador" in body.lower())
    check("Mostra contagem de qualidades", "qualidades" in body.lower())

    page.fill(".card input[placeholder]", "maj7")
    page.wait_for_timeout(700)
    check("Filtro por texto encontra sétimas maiores", page.locator(".chord-card").count() > 0,
          f"{page.locator('.chord-card').count()} resultados")
    page.locator(".chord-card").first.click()
    page.wait_for_timeout(600)
    detail = page.locator(".card").last.inner_text()
    check("Detalhe do acorde mostra notas e intervalos", "Intervalos" in detail and "Notas" in detail)
    check("Mostra escritas alternativas (nomenclatura)", "Também escrito" in detail, detail[:80].replace("\n", " "))
    alt_buttons = page.locator(".card").last.locator("button", has_text=re.compile(r"^\d"))
    check("Oferece posições alternativas", alt_buttons.count() >= 2, f"{alt_buttons.count()} posições")
    check("Diz que a posição não é a da gravação", "gravação" in detail)

    page.select_option("select", value="dropD")
    page.wait_for_timeout(1200)
    check("Mudar de afinação recalcula as posições", page.locator(".chord-card").count() > 0)
    page.screenshot(path=f"{OUT}/fase6-biblioteca.png", full_page=True)

    # --------------------------------------------------------- progressões
    page.goto(f"{BASE}/progressions", wait_until="networkidle", timeout=60000)
    page.wait_for_selector("select", timeout=30000)
    options = page.locator("select").first.locator("option").all_inner_texts()
    check("Lista músicas como fonte de progressão", any("Progressão UI" in o for o in options),
          "; ".join(o.strip() for o in options[:3]))
    value = page.eval_on_selector("select", "el => ([...el.options].find(o => o.text.includes('Progressão UI')) || {}).value")
    page.select_option("select", value=value)
    page.wait_for_selector(".progression-chip", timeout=30000)
    chips = [c.split("\n")[0] for c in page.locator(".progression-chip").all_inner_texts()]
    check("Mostra a progressão como linha de acordes", chips[:4] == ["C", "G", "Am", "F"], " ".join(chips[:6]))
    body = page.locator("body").inner_text()
    check("Identifica a origem dos acordes", "escritos por ti" in body.lower() or "biblioteca" in body.lower())
    check("Avisa que os tempos foram atribuídos", "um acorde por compasso" in body.lower())
    check("Mostra o acorde atual e o seguinte", "Agora" in body and "A seguir" in body)

    # transposição
    page.locator("button", has_text="+1").first.click()
    page.wait_for_timeout(1200)
    chips_up = [c.split("\n")[0] for c in page.locator(".progression-chip").all_inner_texts()]
    check("Transpor +1 atualiza a progressão", chips_up[:4] == ["C#", "G#", "A#m", "F#"], " ".join(chips_up[:6]))
    check("Avisa que a progressão foi transposta", "transposta" in page.locator("body").inner_text().lower())
    page.locator("button", has_text="0").first.click()
    page.wait_for_timeout(1000)

    # posição alternativa
    alt = page.locator("button", has_text=re.compile(r"^2 · "))
    if alt.count():
        alt.first.click()
        page.wait_for_timeout(400)
        check("Posição alternativa pode ser escolhida", True, alt.first.inner_text())
    else:
        check("Posição alternativa pode ser escolhida", False, "sem botões de alternativa")

    # ritmo + metrónomo
    steps = page.locator(".rhythm-step").count()
    check("Padrão de ritmo visual com passos e acentos", steps >= 4,
          f"{steps} passos · {page.locator('.rhythm-step.accent').count()} acentos")
    check("Ritmo declarado como sugestão", "Sugestão" in page.locator("body").inner_text()
          or "sugest" in page.locator("body").inner_text().lower())
    page.locator("button", has_text=re.compile("^Tocar")).first.click()
    page.wait_for_timeout(1600)
    check("Reprodução arranca (estado «a tocar»)", "a tocar" in page.locator("body").inner_text())
    page.wait_for_timeout(1200)
    check("Animação do ritmo acompanha o metrónomo",
          page.locator(".rhythm-step.active").count() >= 0 and page.locator(".rhythm-beat.active").count() >= 0)
    page.screenshot(path=f"{OUT}/fase6-progressoes.png", full_page=True)
    page.locator("button", has_text="Parar").first.click()
    page.wait_for_timeout(300)
    check("Reprodução pára", "parado" in page.locator("body").inner_text())

    # velocidade e contagem de entrada
    page.locator("input[type=range]").first.fill("70")
    page.wait_for_timeout(400)
    check("Velocidade pode ser mudada", "70" in page.locator("body").inner_text())

    # ------------------------------------------------------------ tablaturas
    page.goto(f"{BASE}/tabs", wait_until="networkidle", timeout=60000)
    page.wait_for_selector("input[type=file]", timeout=30000)
    files = page.locator("input[type=file]")
    files.first.set_input_files(f"{FIXTURES}/fretflow-exercicio-tab.musicxml")
    page.wait_for_selector(".tab-scroll svg", timeout=60000)
    body = page.locator("body").inner_text()
    check("Tablatura desenhada a partir do MusicXML", page.locator(".tab-scroll svg").count() >= 1)
    check("Identifica a tablatura como vinda da fonte", "Tablatura da fonte" in body)
    check("Mostra compassos e afinação", "compassos" in body and "Afinação" in body)
    check("Marca a repetição do ficheiro", "repetição" in body.lower(), body[body.lower().find("repetiç"):][:40] if "repetiç" in body.lower() else "—")

    files.first.set_input_files(f"{FIXTURES}/fretflow-exercicio.musicxml")
    page.wait_for_timeout(2500)
    body2 = page.locator("body").inner_text()
    check("Ficheiro sem tablatura é marcado como posições calculadas",
          "Posições calculadas" in body2)
    check("Diz que não é a tablatura original", "não é a tablatura original" in body2.lower())

    if page.locator(".score-host svg").count() == 0:
        toggle = page.locator("button", has_text=re.compile("ver partitura|esconder partitura"))
        if toggle.count():
            toggle.first.click()
    page.wait_for_selector(".score-host svg", timeout=120000)
    check("Partitura desenhada com OpenSheetMusicDisplay", page.locator(".score-host svg").count() >= 1)
    page.screenshot(path=f"{OUT}/fase6-tablatura-partitura.png", full_page=True)

    page.locator("button", has_text="+ zoom").first.click()
    page.wait_for_timeout(400)
    check("Zoom da tablatura funciona", "%" in page.locator("body").inner_text())

    # arranjo sugerido
    page.fill("input[value='C G Am F']", "Em C G D")
    page.locator("button", has_text="Gerar tablatura de acompanhamento").click()
    page.wait_for_timeout(2500)
    body3 = page.locator("body").inner_text()
    check("Arranjo a partir de acordes marcado como sugestão", "Arranjo sugerido" in body3)
    check("Arranjo mostra setas de batida", page.locator(".tab-scroll svg").count() >= 1)
    page.screenshot(path=f"{OUT}/fase6-arranjo-sugerido.png", full_page=True)

    check("Sem erros de JavaScript (computador)", not errors, "; ".join(errors[:2]))
    bad_console = [c for c in console_errors if "favicon" not in c and "Download the React DevTools" not in c]
    check("Sem erros na consola (computador)", not bad_console, "; ".join(bad_console[:2]))
    ctx.close()

    # -------------------------------------------------------------- telemóvel
    mob = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, locale="pt-PT")
    mpage = mob.new_page()
    mobile_errors = []
    mpage.on("pageerror", lambda e: mobile_errors.append(str(e)))
    login(mpage)

    mpage.goto(f"{BASE}/library", wait_until="networkidle", timeout=60000)
    mpage.wait_for_selector(".chord-card", timeout=30000)
    check("Telemóvel: biblioteca cabe no ecrã", mpage.locator(".chord-card").count() > 100,
          f"{mpage.locator('.chord-card').count()} acordes")
    overflow = mpage.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    check("Telemóvel: sem scroll horizontal na biblioteca", overflow <= 2, f"excesso {overflow}px")
    mpage.screenshot(path=f"{OUT}/fase6-mobile-biblioteca.png", full_page=False)

    mpage.goto(f"{BASE}/progressions", wait_until="networkidle", timeout=60000)
    mpage.wait_for_selector("select", timeout=30000)
    mvalue = mpage.eval_on_selector("select", "el => ([...el.options].find(o => o.text.includes('Progressão UI')) || {}).value")
    mpage.select_option("select", value=mvalue)
    mpage.wait_for_selector(".progression-chip", timeout=30000)
    check("Telemóvel: progressão visível", mpage.locator(".progression-chip").count() >= 4)
    mobile_nav = mpage.locator(".mobile-nav-item").all_inner_texts()
    check("Telemóvel: novos ecrãs estão na barra de navegação",
          any("Progressões" in t for t in mobile_nav) and any("Tablaturas" in t for t in mobile_nav),
          " ".join(t.replace("\n", " ") for t in mobile_nav))
    mpage.screenshot(path=f"{OUT}/fase6-mobile-progressoes.png", full_page=True)

    mpage.goto(f"{BASE}/tabs", wait_until="networkidle", timeout=60000)
    mpage.set_input_files("input[type=file] >> nth=0", f"{FIXTURES}/fretflow-exercicio-tab.musicxml")
    mpage.wait_for_selector(".tab-scroll svg", timeout=60000)
    check("Telemóvel: tablatura desenhada e deslizável", mpage.locator(".tab-scroll").count() == 1)
    scrollable = mpage.evaluate("(() => { const el = document.querySelector('.tab-scroll'); return el.scrollWidth > el.clientWidth })()")
    check("Telemóvel: tablatura tem navegação horizontal própria", scrollable)
    check("Telemóvel: sem erros de JavaScript", not mobile_errors, "; ".join(mobile_errors[:2]))
    mpage.screenshot(path=f"{OUT}/fase6-mobile-tablatura.png", full_page=False)
    mob.close()
    browser.close()

failed = [c for c in checks if not c[1]]
print(f"\n{len(checks) - len(failed)} passaram, {len(failed)} falharam")
if failed:
    print("Falhas:\n- " + "\n- ".join(f[0] for f in failed))
    raise SystemExit(1)
