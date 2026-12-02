from playwright.sync_api import sync_playwright
import json
URL = "http://127.0.0.1:52457/?token=mgGfMUHFhbALRdbR67BNKOGItvye5nOhs2nnvtlUFNU"
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errs = []
    page.on("console", lambda m: errs.append(f"{m.type}: {m.text}"))
    page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(4000)
    try: page.get_by_text("继续", exact=True).first.click(timeout=5000)
    except Exception as e: errs.append(f"continue: {e}")
    page.wait_for_timeout(1000)
    try: page.get_by_text("插件", exact=True).first.click(timeout=5000, force=True)
    except Exception as e: errs.append(f"plugins: {e}")
    page.wait_for_timeout(4000)
    tabs = page.evaluate("""() => Array.from(document.querySelectorAll('[role=tab], [role=tablist] *')).map(el => ({tag: el.tagName, role: el.getAttribute('role'), text: (el.textContent||'').trim().slice(0,40)}))""")
    print("TABS:", json.dumps(tabs[:20], ensure_ascii=False, indent=1))
    rea = page.evaluate("""() => Array.from(document.querySelectorAll('*')).filter(el => (el.textContent||'').trim() === 'REA 工作台').map(el => ({tag: el.tagName, cls: el.className, role: el.getAttribute('role')}))""")
    print("REA_NODES:", json.dumps(rea[:10], ensure_ascii=False, indent=1))
    print("ERRS:", json.dumps(errs[:20], ensure_ascii=False, indent=1))
    page.screenshot(path=r"D:\dsh\plugins\dsh-rea\.e2e\plugins-page.png", full_page=False)
    browser.close()
