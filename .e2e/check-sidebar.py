from playwright.sync_api import sync_playwright
import json
URL = "http://127.0.0.1:59583/?token=6t5S-_DQWkrj3qt5MbCo8dh2s7ngYepMepbnpR3UoTM"
errs = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    page.on("console", lambda m: errs.append(f"{m.type}: {m.text}"))
    page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(4500)
    body = page.inner_text("body")
    print("HAS_SIDEBAR_ENTRY:", "REA 工作台" in body)
    try:
        page.get_by_text("REA 工作台", exact=True).first.click(timeout=5000)
    except Exception as e:
        errs.append(f"click: {e}")
    page.wait_for_timeout(3500)
    body2 = page.inner_text("body")
    for key in ["状态", "引擎与运行时", "分析目标", "工具目录", "提示词启动器"]:
        print(f"PAGE_HAS[{key}]:", key in body2)
    page.screenshot(path=r"D:\dsh\plugins\dsh-rea\.e2e\sidebar-workbench.png", full_page=False)
    print("ERRS:", json.dumps(errs[:8], ensure_ascii=False))
    browser.close()
