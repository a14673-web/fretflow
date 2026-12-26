import os
import time
from playwright.sync_api import sync_playwright

BASE = os.environ.get('FF_BASE', 'http://127.0.0.1:3000')
def _fallback_email():
    try:
        with open('/tmp/ff_api_email.txt') as fh:
            return fh.read().strip()
    except OSError:
        return f'ui+{int(time.time())}@fretflow.local'

EMAIL = os.environ.get('FF_EMAIL') or _fallback_email()
PASSWORD = os.environ.get('FF_PASSWORD', 'FretFlow2026teste')
PAGES = ['/', '/music', '/chords', '/chords/Am', '/progress', '/learn', '/improvise', '/tools', '/explore', '/settings']

errors = []
console_errors = []

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1360, 'height': 900}, locale='pt-PT')
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(f'{page.url} :: {e}'))
        page.on('console', lambda m: console_errors.append(f'{m.type}: {m.text}') if m.type == 'error' else None)

        page.goto(BASE, wait_until='networkidle')
        print('URL inicial:', page.url)
        print('Título:', page.title())

        # primeiro arranque: criar a conta do proprietário; caso contrário, entrar
        if page.locator('text=Criar a conta do proprietário').count():
            page.fill('#name', 'Guitarrista')
            page.fill('input[type=email]', EMAIL)
            page.fill('#pw', PASSWORD)
            page.fill('#pw2', PASSWORD)
            page.click('button[type=submit]')
            page.wait_for_selector('nav', timeout=20000)
            print('Conta criada pelo formulário de configuração inicial:', EMAIL)
            with open('/tmp/ff_ui_email.txt', 'w') as fh:
                fh.write(EMAIL)
        elif page.locator('input[type=password]').count():
            page.fill('input[type=email]', EMAIL)
            page.fill('input[type=password]', PASSWORD)
            page.click('button[type=submit]')
            page.wait_for_selector('nav', timeout=15000)
            print('Login pelo formulário: OK')

        for path in PAGES:
            page.goto(BASE + path, wait_until='networkidle')
            page.wait_for_timeout(700)
            heading = page.locator('h1').first.inner_text() if page.locator('h1').count() else '(sem h1)'
            print(f'{path:12s} → h1="{heading}"')
            name = path.strip('/').replace('/', '_') or 'home'
            page.screenshot(path=f'/home/user/fretflow/tests/screens/{name}.png', full_page=(path == '/'))

        # fluxo real: adicionar música pela interface
        page.goto(BASE + '/music', wait_until='networkidle')
        page.click('text=Nova música')
        page.wait_for_selector('[data-song-form]')
        title = f'Música UI {int(__import__("time").time())}'
        page.fill('input[placeholder="Nome da música"]', title)
        page.fill('input[placeholder="Intérprete ou compositor"]', 'Teste UI')
        page.fill('input[placeholder="Am, C, D, F"]', 'Am, C, G')
        page.click('button:has-text("Guardar na base de dados")')
        page.wait_for_timeout(1200)
        page.screenshot(path='/home/user/fretflow/tests/screens/apos-adicionar.png')
        found = page.locator(f'text={title}').count()
        print('Música visível na lista após guardar:', bool(found))

        # recarregar a página (equivalente a fechar/reabrir) e confirmar persistência
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(800)
        print('Música persistida após recarregar:', page.locator(f'text={title}').count() > 0)

        # alterar estado através do select
        row = page.locator('.list-item', has_text=title).first
        row.locator('select').select_option('learning')
        page.wait_for_timeout(900)
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        row2 = page.locator('.list-item', has_text=title).first
        print('Estado guardado após recarregar:', row2.locator('select').input_value())

        # abrir a página da música e navegar nos separadores
        page.locator(f'text={title}').first.click()
        page.wait_for_timeout(1200)
        print('Página da música:', page.url)
        for tab in ['Secções', 'Partitura & tablatura', 'Prática', 'Histórico']:
            try:
                page.click(f'button:has-text("{tab}")')
                page.wait_for_timeout(600)
            except Exception as e:
                print('  falha no separador', tab, str(e)[:80])
        page.screenshot(path='/home/user/fretflow/tests/screens/song-tabs.png', full_page=True)

        # mobile
        mob = ctx.new_page()
        mob.set_viewport_size({'width': 390, 'height': 844})
        mob.on('pageerror', lambda e: errors.append(f'mobile :: {e}'))
        for path in ['/', '/music', '/chords', '/tools']:
            mob.goto(BASE + path, wait_until='networkidle')
            mob.wait_for_timeout(600)
            name = 'mobile' + (path.strip('/').replace('/', '_') or 'home')
            mob.screenshot(path=f'/home/user/fretflow/tests/screens/{name}.png')
            has_nav = mob.locator('.mobile-nav').is_visible()
            print(f'móvel {path:10s} nav inferior visível: {has_nav}')

        browser.close()

run()
print('\nErros de runtime:', len(errors))
for e in errors[:10]:
    print(' -', e)
print('Erros de consola:', len(console_errors))
for e in console_errors[:10]:
    print(' -', e)
