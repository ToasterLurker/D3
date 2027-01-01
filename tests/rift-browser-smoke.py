"""Phase 3 UI smoke against local worker (not a subjective gameplay balance test)."""
import os, re
from playwright.sync_api import sync_playwright
url=os.environ.get("D3_TEST_URL","http://127.0.0.1:8788/")
def coord(page):
    return tuple(map(int,re.findall(r'\d+',page.locator('#coordinate').inner_text())))
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox'])
    for width,height,mobile in [(1366,900,False),(390,844,True)]:
        page=browser.new_page(viewport={'width':width,'height':height},is_mobile=mobile,has_touch=mobile)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(url,wait_until='domcontentloaded')
        page.locator('#network-status.online').wait_for(timeout=20000)
        page.locator('#nav-party').click()
        page.get_by_label('Rift type').select_option('challenge')
        assert page.get_by_label('Rift tier').locator('option').count()==1
        page.get_by_role('button',name='Open solo rift').click()
        page.locator('#combat-hud').wait_for(state='visible',timeout=10000)
        assert 'Rift' in page.locator('#world-title').inner_text()
        assert 'Challenge T1' in page.locator('#rift-objective').inner_text()
        assert page.locator('#rift-progress').is_visible()
        assert not page.locator('#rift-portal').is_visible()
        before=coord(page)
        page.locator('#game').focus()
        if mobile:
            box=page.locator('#game canvas').bounding_box()
            page.touchscreen.tap(box['x']+box['width']*.72,box['y']+box['height']*.45)
            page.wait_for_timeout(700)
        else:
            page.keyboard.down('d');page.wait_for_timeout(450);page.keyboard.up('d')
            page.wait_for_timeout(120)
        after=coord(page)
        assert after!=before,(before,after)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),width
        assert not errors,errors
        page.locator('#nav-party').click()
        page.get_by_role('button',name='Return to hub').click()
        page.locator('#combat-hud').wait_for(state='hidden')
        assert page.locator('#world-title').inner_text()=='Shared hub'
        page.wait_for_timeout(180)
        page.locator('#nav-party').click()
        page.get_by_role('button',name='Close instance').click()
        page.get_by_role('button',name='Open rift').wait_for()
        print(f'PASS: {"mobile" if mobile else "desktop"} live local browser, challenge selection, rift rendering, movement, timer/progress, hub return; {before} -> {after}')
        page.close()
    browser.close()
