from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:52457/?token=mgGfMUHFhbALRdbR67BNKOGItvye5nOhs2nnvtlUFNU"
logs = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
    page.on("pageerror", lambda e: logs.append(f"pageerror: {e}"))
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(4000)
    try:
        page.get_by_text("继续", exact=True).first.click(timeout=5000)
    except Exception as exc:
        logs.append(f"continue click failed: {exc}")
    page.wait_for_timeout(1500)
    try:
        page.get_by_text("插件", exact=True).first.click(timeout=5000, force=True)
    except Exception as exc:
        logs.append(f"plugins click failed: {exc}")
    page.wait_for_timeout(4000)
    body = page.inner_text("body")
    print("HAS_INSTALLED:", "已安装" in body)
    print("HAS_REA_TAB:", body.count("REA 工作台"))
    i = body.find("REA 工作台")
    print("TAB_CONTEXT:", body[max(0,i-80): i+120].replace("\n", " | ") if i>=0 else "none")
    page.screenshot(path=r"D:\dsh\plugins\dsh-rea\.e2e\plugins-page.png", full_page=False)
    print("CONSOLE_COUNT:", len(logs))
    for line in logs[:60]:
        print(line)
    browser.close()
