from playwright.sync_api import sync_playwright
import re, os
from pathlib import Path
BASE_URL = os.environ.get("D3_TEST_URL", "http://127.0.0.1:4173/")
OUT = Path(os.environ.get("D3_TEST_OUTPUT", "test-results"))
OUT.mkdir(exist_ok=True)
def coord(page):
    return tuple(map(int,re.findall(r'\d+',page.locator('#coordinate').inner_text())))
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,headless=True)
    page=browser.new_page(viewport={'width':1366,'height':900},device_scale_factor=1)
    errors=[]
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.goto(BASE_URL,wait_until='networkidle')
    page.locator('#loading').wait_for(state='hidden',timeout=20000)
    page.locator('canvas').wait_for(state='visible')
    page.wait_for_timeout(300)
    page.locator('#nav-settings').click()
    page.get_by_text('Developer information',exact=True).click()
    page.locator('#debug-toggle').click()
    page.locator('#menu-close').click()
    before=coord(page)
    page.locator('#game').focus()
    page.keyboard.down('d');page.wait_for_timeout(550);page.keyboard.up('d')
    page.wait_for_timeout(200)
    after=coord(page)
    assert after[0]>before[0]+35,(before,after)
    assert abs(after[1]-before[1])<3,(before,after)
    b=page.locator('canvas').bounding_box()
    page.mouse.move(b['x']+b['width']/2,b['y']+b['height']*.2)
    page.wait_for_timeout(180)
    aim=page.locator('#facing').inner_text()
    assert aim!='0°',aim
    page.mouse.click(b['x']+b['width']*.65,b['y']+b['height']*.45)
    page.wait_for_timeout(130)
    assert page.locator('#input-status').inner_text()=='PRIMARY'
    page.mouse.click(b['x']+b['width']*.65,b['y']+b['height']*.45,button='right')
    page.wait_for_timeout(130)
    assert page.locator('#input-status').inner_text()=='SECONDARY'
    page.locator('#nav-settings').click()
    assert page.locator('#debug-toggle').get_attribute('aria-pressed')=='true'
    page.locator('#reset').click();page.wait_for_timeout(200)
    assert coord(page)==(700,460),coord(page)
    page.locator('#debug-toggle').click()
    page.locator('#menu-close').click()
    page.mouse.move(b['x']+b['width']*.6,b['y']+b['height']*.43)
    page.wait_for_timeout(150)
    page.screenshot(path=str(OUT/'desktop.png'))
    assert not errors,errors
    print(f'Desktop PASS: initial={before} moved={after} aim={aim}; primary/secondary/debug/reset verified')
    mobile=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
    mob_errors=[]
    mobile.on('pageerror',lambda e:mob_errors.append(str(e)))
    mobile.goto(BASE_URL,wait_until='networkidle')
    mobile.locator('#loading').wait_for(state='hidden',timeout=20000)
    bbox=mobile.locator('canvas').bounding_box()
    assert bbox['width']<=390
    assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth')
    mobile.touchscreen.tap(bbox['x']+bbox['width']*.73,bbox['y']+bbox['height']*.45)
    mobile.wait_for_timeout(800)
    aftertouch=coord(mobile)
    assert aftertouch[0]>710,aftertouch
    mobile.screenshot(path=str(OUT/'mobile.png'),full_page=True)
    assert not mob_errors,mob_errors
    print(f'Mobile PASS: width={bbox["width"]}, tap moved to={aftertouch}; no horizontal overflow')
    browser.close()
