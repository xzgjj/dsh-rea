from playwright.sync_api import sync_playwright
import json
URL = "http://127.0.0.1:52457/?token=mgGfMUHFhbALRdbR67BNKOGItvye5nOhs2nnvtlUFNU"
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(4000)
    entry = page.evaluate("""() => {
      const boot = window.__DSH_BOOT__ || {};
      const entries = boot.entries || [];
      const hit = entries.filter(e => JSON.stringify(e).includes('dsh-rea'));
      return JSON.stringify({ count: entries.length, hit }, null, 2);
    }""")
    print("ENTRY:", entry[:3000])
    resources = page.evaluate("() => performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('client') || n.includes('dsh-rea'))")
    print("RESOURCES:", json.dumps(resources, indent=1)[:2000])
    scripts = page.evaluate("() => Array.from(document.scripts).map(s => s.src).filter(Boolean)")
    print("SCRIPTS:", json.dumps(scripts, indent=1)[:2000])
    browser.close()
