"""Teste de interface da v2 (descoberta musical). Requer servidor em :3000."""
import os, time, json
from playwright.sync_api import sync_playwright

BASE = os.environ.get('FF_BASE', 'http://127.0.0.1:3000')
EMAIL = os.environ.get('FF_EMAIL') or open('/tmp/dev_email.txt').read().strip()
PASSWORD = os.environ.get('FF_PASSWORD', 'DevTeste2026x')
shots = '/home/user/fretflow/tests/screens'

def run():
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1360, 'height': 950}, locale='pt-PT')
        pg = ctx.new_page()
        errs, cons = [], []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: cons.append(m.text) if m.type == 'error' else None)

        pg.goto(BASE, wait_until='networkidle')
        if pg.locator('input[type=password]').count():
            pg.fill('input[type=email]', EMAIL); pg.fill('input[type=password]', PASSWORD)
            pg.click('button[type=submit]')
        pg.wait_for_selector('.nav-item', timeout=30000)
        print('login OK')

        # 1. Início: linhas de descoberta
        pg.wait_for_selector('.media-section', timeout=20000)
        secs = pg.locator('.media-section-title').all_inner_texts()
        print('secções no início:', secs[:8])
        pg.screenshot(path=f'{shots}/v2-inicio.png', full_page=False)

        # 2. Página de artista
        pg.goto(f'{BASE}/artists/pink-floyd', wait_until='networkidle')
        print('artista h1:', pg.locator('h1').first.inner_text())
        print('obras listadas:', pg.locator('.media-card').count())
        pg.screenshot(path=f'{shots}/v2-artista.png', full_page=True)

        # 3. Obra + diagramas de acordes (House of the Rising Sun tem acordes verificados)
        pg.goto(f'{BASE}/works/traditional-house-rising-sun', wait_until='networkidle')
        pg.wait_for_timeout(1200)
        print('obra h1:', pg.locator('h1').first.inner_text())
        print('diagramas de acordes:', pg.locator('.chord-inline').count())
        pg.screenshot(path=f'{shots}/v2-obra.png', full_page=True)

        # 4. Pesquisa global
        pg.goto(f'{BASE}/search?q=nirvana', wait_until='networkidle')
        pg.wait_for_timeout(1200)
        groups = pg.locator('.card').count()
        print('pesquisa: grupos visíveis:', groups)
        pg.screenshot(path=f'{shots}/v2-pesquisa.png', full_page=True)

        # 5. Ritmos: reprodução e animação
        pg.goto(f'{BASE}/rhythms', wait_until='networkidle')
        pg.wait_for_timeout(800)
        steps = pg.locator('.rhythm-step').count()
        pg.click('text=Ouvir padrão')
        pg.wait_for_timeout(1400)
        active = pg.locator('.rhythm-step.active').count()
        print(f'ritmos: {steps} setas, {active} ativa durante a reprodução')
        pg.screenshot(path=f'{shots}/v2-ritmos.png', full_page=True)
        pg.click('text=Parar')

        # 6. Adicionar música pelo catálogo
        pg.goto(f'{BASE}/music', wait_until='networkidle')
        pg.click('text=Adicionar música')
        pg.wait_for_timeout(400)
        pg.fill('input[placeholder*="Wish You Were Here"]', 'Smoke on the Water')
        pg.wait_for_timeout(1200)
        results = pg.locator('.autocomplete-item').count()
        print('resultados de pesquisa no picker:', results)
        if results:
            pg.locator('.autocomplete-item').first.click()
            pg.wait_for_timeout(1500)
        print('url após seleção:', pg.url)
        pg.screenshot(path=f'{shots}/v2-biblioteca.png', full_page=True)

        # 7. Página da música com diagramas inline
        if '/songs/' in pg.url:
            pg.wait_for_timeout(800)
            print('música h1:', pg.locator('h1').first.inner_text())
            chips = pg.locator('.chord-inline').count()
            print('diagramas na página da música:', chips)
            pg.screenshot(path=f'{shots}/v2-musica.png', full_page=True)

        # 8. Definições: artistas seguidos
        pg.goto(f'{BASE}/settings', wait_until='networkidle')
        pg.wait_for_timeout(1000)
        body = pg.locator('body').inner_text()
        print('definições mostra secção de artistas:', 'Artistas que segues' in body)
        print('reconhecido visível:', '●' in body)
        pg.screenshot(path=f'{shots}/v2-definicoes-artistas.png', full_page=False)

        # 9. Temporizador sem meta obrigatória
        pg.goto(f'{BASE}/tools?tab=timer', wait_until='networkidle')
        pg.wait_for_timeout(700)
        pg.screenshot(path=f'{shots}/v2-temporizador.png', full_page=True)

        # 10. Improvisação
        pg.goto(f'{BASE}/improvisate' if False else f'{BASE}/improvise', wait_until='networkidle')
        pg.wait_for_timeout(800)
        pg.screenshot(path=f'{shots}/v2-improvisar.png', full_page=True)

        # 11. Móvel
        m = b.new_context(viewport={'width': 390, 'height': 844}, locale='pt-PT', is_mobile=True, has_touch=True)
        mp = m.new_page()
        mp.goto(BASE, wait_until='networkidle')
        if mp.locator('input[type=password]').count():
            mp.fill('input[type=email]', EMAIL); mp.fill('input[type=password]', PASSWORD)
            mp.click('button[type=submit]')
        mp.wait_for_selector('.mobile-nav', timeout=30000)
        mp.wait_for_timeout(1200)
        mp.screenshot(path=f'{shots}/v2-movel.png', full_page=False)
        print('móvel: nav inferior visível:', mp.locator('.mobile-nav').is_visible())

        print('erros runtime:', len(errs), '| erros consola:', len(cons))
        for e in (errs + cons)[:6]:
            print('  ·', e[:160])
        b.close()

run()
