from playwright.sync_api import sync_playwright
import json
URL = "http://127.0.0.1:52457/?token=mgGfMUHFhbALRdbR67BNKOGItvye5nOhs2nnvtlUFNU"
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("console", lambda m: errors.append(f"{m.type}: {m.text}"))
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(5000)
    print("STYLE:", page.evaluate("() => !!document.querySelector('style[data-dsh-rea]')"))
    print("RES:", json.dumps(page.evaluate("() => performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('dsh-rea'))"), indent=1))
    mod = page.evaluate("""async () => {
      const e = (window.__DSH_BOOT__.entries || []).find(x => x.id === 'dsh-rea');
      if (!e) return 'no entry';
      const r = await fetch('/plugins/??dsh-rea/client.js&rev=' + e.rev, { cache: 'no-store' });
      const text = await r.text();
      return JSON.stringify({ status: r.status, len: text.length, head: text.slice(0, 200) });
    }""")
    print("MODULE_FETCH:", mod[:600])
    print("ERRORS:", json.dumps(errors[:20], indent=1))
    browser.close()
