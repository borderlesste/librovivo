"""
Recorrido de aceptación en navegador (móvil 390x844) sobre la app en marcha.
Requisitos: web y trabajador ejecutándose (pnpm start / pnpm worker), con AI_TEXT_PROVIDER=mock y ADS_MODE=mock.
  pip install playwright && python -m playwright install chromium
  python tests/e2e/recorrido.py
Variables: LV_BASE_URL (por defecto http://localhost:3000), LV_SHOTS (carpeta de capturas), LV_CHROME (ruta a Chrome opcional).
"""
import os, re, sys, time, uuid
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("LV_BASE_URL", "http://localhost:3000")
SHOTS = os.environ.get("LV_SHOTS", os.path.join(os.path.dirname(__file__), "capturas"))
os.makedirs(SHOTS, exist_ok=True)
email = f"demo-{uuid.uuid4().hex[:8]}@prueba.test"

def shot(page, name):
    page.screenshot(path=f"{SHOTS}/{name}.png", full_page=False)

with sync_playwright() as p:
    chrome = os.environ.get("LV_CHROME")
    browser = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="es-ES")
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(BASE)
    page.wait_for_url("**/acceso")
    page.get_by_label("Correo electrónico").fill(email)
    page.get_by_label("Contraseña").fill("contraseña-segura")
    page.get_by_label("18 años o más").check()
    shot(page, "00-acceso")
    page.get_by_role("button", name="Crear cuenta gratis").click()
    page.wait_for_url("**/biblioteca")
    expect(page.get_by_text("Tu biblioteca está vacía")).to_be_visible()
    shot(page, "01-biblioteca-vacia")

    page.get_by_role("button", name=re.compile("La isla de los faros")).click()
    expect(page.get_by_role("link", name=re.compile("La isla de los faros"))).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Tu primer huerto").click()
    expect(page.get_by_role("link", name=re.compile("Tu primer huerto"))).to_be_visible(timeout=15000)
    shot(page, "02-biblioteca")

    # Ficha
    page.get_by_role("link", name=re.compile("La isla de los faros")).click()
    expect(page.get_by_role("heading", name="La isla de los faros")).to_be_visible()
    shot(page, "03-ficha")
    page.get_by_role("link", name="Empezar a leer").click()
    expect(page.locator("h1", has_text="The Keeper's Daughter")).to_be_visible()
    time.sleep(0.8)
    shot(page, "04-lector-p1")
    # Avanza en flujo normal hasta el final del capítulo 1 y continúa al 2
    for _ in range(10):
        if page.get_by_role("heading", name="Fin del capítulo").count():
            break
        page.get_by_role("button", name="Siguiente").click()
        time.sleep(0.5)
    shot(page, "05-fin-capitulo")
    page.get_by_role("button", name="Continuar al siguiente capítulo").click()
    expect(page.locator("h1", has_text="The Dark Lighthouse")).to_be_visible()
    for _ in range(10):
        if page.get_by_role("heading", name="Fin del capítulo").count():
            break
        page.get_by_role("button", name="Siguiente").click()
        time.sleep(0.5)
    # Vuelve atrás a la página del capítulo 2 y traduce
    page.get_by_role("button", name=re.compile("Anterior")).click()
    time.sleep(0.5)
    page.get_by_role("button", name=re.compile("Tamaño de letra")).click()
    expect(page.get_by_text(re.compile(r"Usará unas|^Unas \d+ palabras"))).to_be_visible(timeout=10000)
    shot(page, "06-idioma")
    page.get_by_role("button", name="Traducir este capítulo").click()
    expect(page.get_by_role("button", name="Ver traducción")).to_be_visible(timeout=20000)
    page.get_by_role("button", name="Ver traducción").click()
    expect(page.get_by_text("Traducción por IA").first).to_be_visible(timeout=10000)
    time.sleep(0.8)
    shot(page, "07-traducido")

    # Selección para «Explicar pasaje»
    page.evaluate("""() => { const pages = document.querySelectorAll("main .reader-page"); const el = pages[pages.length - 1].querySelector("p[data-pid]"); const r = document.createRange(); r.selectNodeContents(el.firstChild); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }""")
    time.sleep(0.3)

    # Explicar pasaje con la selección
    page.get_by_role("button", name="Explicar pasaje").click()
    expect(page.get_by_text(re.compile("Este pasaje cuenta que")).first).to_be_visible(timeout=15000)
    shot(page, "08b-explicar")
    bid0 = re.search(r"/libro/([0-9a-f-]{36})", page.url).group(1)
    page.goto(f"{BASE}/libro/{bid0}/leer")
    expect(page.get_by_text(re.compile(r"Página \d+ de \d+"))).to_be_in_viewport()
    shot(page, "04b-lector-barra")
    # Conversación
    page.get_by_role("link", name="Hablar con el libro").click()
    expect(page.get_by_role("heading", name="Conversación")).to_be_visible()
    page.get_by_label("Escribe tu pregunta…").fill("¿Por qué subió Mara al faro?")
    page.get_by_role("button", name="Enviar").click()
    expect(page.locator(".bubble.assistant", has_text="Mara subió al faro para encenderlo y guiar al barco de vuelta al puerto.").last).to_be_visible(timeout=15000)
    page.get_by_label("Escribe tu pregunta…").fill("¿Quién construyó el segundo faro?")
    page.get_by_role("button", name="Enviar").click()
    expect(page.get_by_text("No encuentro respaldo en lo que llevas leído.")).to_be_visible(timeout=15000)
    time.sleep(0.5)
    shot(page, "08-conversacion")
    # Cita → lector resaltado → volver
    page.get_by_role("link", name=re.compile("Ver pasaje original")).first.click()
    expect(page.get_by_text("Pasaje citado")).to_be_visible(timeout=10000)
    time.sleep(0.6)
    shot(page, "09-cita")
    page.get_by_role("link", name="Volver a la conversación").click()
    expect(page.get_by_role("heading", name="Conversación")).to_be_visible()

    # Actividad del capítulo 2
    bid = re.search(r"/libro/([0-9a-f-]{36})", page.url).group(1)
    page.goto(f"{BASE}/libro/{bid}/actividad/1")
    expect(page.get_by_role("heading", name="¿Por qué encendió Mara el faro?")).to_be_visible(timeout=10000)
    page.get_by_role("button", name="Para guiar al barco al puerto").click()
    expect(page.get_by_text("Correcto.")).to_be_visible()
    shot(page, "10-actividad")

    # Ficha: estados del índice
    page.goto(f"{BASE}/libro/{bid}")
    expect(page.get_by_text("Leído").first).to_be_visible()
    shot(page, "11-ficha-progreso")

    # Ajustes: el anuncio no se puede desactivar ni hay forma de «desconfirmar» la edad
    page.goto(f"{BASE}/ajustes")
    expect(page.get_by_text("Edad indicada: 18 años o más.")).to_be_visible()
    assert page.get_by_text("No mostrar anuncios").count() == 0
    assert page.locator("#anuncios input").count() == 0
    shot(page, "12-ajustes")
    page.goto(f"{BASE}/biblioteca")
    expect(page.get_by_text("Anuncio de prueba", exact=True)).to_be_visible(timeout=10000)
    shot(page, "13-biblioteca-banner")
    page.goto(f"{BASE}/biblioteca?anuncio=sin-inventario")
    time.sleep(1.5)
    assert page.get_by_text("Anuncio de prueba", exact=True).count() == 0, "el banner no debe aparecer sin inventario"
    # El lector no muestra anuncios
    page.goto(f"{BASE}/libro/{bid}/leer")
    time.sleep(1.5)
    assert page.get_by_text("Publicidad", exact=True).count() == 0

    # Un menor no ve anuncios (normas para menores) y no puede pasar a «sin edad»
    page.context.clear_cookies()
    page.goto(BASE); page.wait_for_url("**/acceso")
    page.get_by_label("Correo electrónico").fill(f"menor-{uuid.uuid4().hex[:8]}@prueba.test")
    page.get_by_label("Contraseña").fill("contraseña-segura")
    page.get_by_role("button", name="Crear cuenta gratis").click()
    assert page.url.endswith("/acceso"), "sin indicar la edad no se crea la cuenta"
    page.get_by_label("Menos de 18 años").check()
    page.get_by_role("button", name="Crear cuenta gratis").click()
    page.wait_for_url("**/biblioteca")
    time.sleep(1.5)
    assert page.get_by_text("Anuncio de prueba", exact=True).count() == 0, "un menor no debe ver anuncios"

    print("OK", email)
    assert not errors, f"errores de consola: {errors[:5]}"
    print("Sin errores de consola")
    browser.close()
