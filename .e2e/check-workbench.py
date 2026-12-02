from playwright.sync_api import sync_playwright
import json
URL = "http://127.0.0.1:61243/?token=zwDBs5XbWrb3atSBcQviS-cilu3abs_y3Ll4iHdhHnE"
errs = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    page.on("console", lambda m: errs.append(f"{m.type}: {m.text}"))
    page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(4000)
    try: page.get_by_text("继续", exact=True).first.click(timeout=5000)
    except Exception as e: errs.append(f"continue: {e}")
    page.wait_for_timeout(1000)
    try: page.get_by_text("插件", exact=True).first.click(timeout=5000, force=True)
    except Exception as e: errs.append(f"plugins: {e}")
    page.wait_for_timeout(3000)
    tabs = page.evaluate("() => Array.from(document.querySelectorAll('[role=tab]')).map(el => (el.textContent||'').trim())")
    print("TABS:", json.dumps(tabs, ensure_ascii=False))
    if "REA 工作台" in tabs:
        page.get_by_role("tab", name="REA 工作台").click(timeout=5000)
        page.wait_for_timeout(4000)
        body = page.inner_text("body")
        for key in ["REA 工作台", "状态", "引擎与运行时", "分析目标", "工具目录", "提示词启动器", "MCP 已连接", "运行"]:
            print(f"HAS[{key}]:", key in body)
        page.screenshot(path=r"D:\dsh\plugins\dsh-rea\.e2e\workbench.png", full_page=False)
        print("URL_AFTER:", page.url)
    else:
        print("TAB_NOT_FOUND")
    print("ERRS:", json.dumps(errs[:20], ensure_ascii=False, indent=1))
    browser.close()
