"""Isolated UI verification using built assets and fixture socket messages (no live server or playtest)."""
import json, os, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
FIXTURE=subprocess.check_output(["node","--experimental-strip-types","--input-type=module","-e",'''
import { newInventory, addItem, equipItem, gearLoadout } from './src/shared/inventory.ts';
import { generateItem } from './src/shared/items.ts';
import { createPlayer } from './src/shared/simulation.ts';
import { DEFAULT_LOADOUT } from './src/shared/combat-data.ts';
import { newRiftBattle,addCombatant,combatView } from './src/shared/combat.ts';
const self={id:'fixture',name:'Fixture',color:'#63bda6'},inv=newInventory(self.id);
const staff=generateItem({subtype:'staff',id:'staff-test',seed:3,level:1,rarity:'common'});addItem(inv,staff);equipItem(inv,staff.id,'mainHand');inv.mode='equipment';
const loadout={...DEFAULT_LOADOUT,kit:'arcane'},p={...self,...createPlayer()},world={type:'world',self,room:'hub',players:[p],hub:[self],party:null,invites:[],loadout};
const rift={version:2,seed:42,environment:'crypt'},battle=newRiftBattle(rift),c=addCombatant(battle,self.id,gearLoadout(inv,'arcane'));c.hp=c.maxHp/2;c.resource=c.maxResource/4;
console.log(JSON.stringify({world,inventory:{type:'inventory',inventory:inv,offers:[]},battleWorld:{...world,room:'test',rift},combat:combatView(battle,'test',new Set([self.id]))}));
'''],cwd=ROOT,text=True)
fixture=json.loads(FIXTURE)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    for width,height in [(1366,900),(390,844)]:
        page=browser.new_page(viewport={"width":width,"height":height})
        errors=[]; sockets=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        def route(r):
            url=r.request.url.split("?",1)[0]
            path=url.split("http://localhost:4173",1)[-1].lstrip("/")
            if path=="api/feedback":r.fulfill(json={"ok":True,"id":"fixture-feedback"},status=201);return
            if path=="api/session":r.fulfill(json=fixture["world"]["self"]);return
            f=ROOT/"dist"/(path or "index.html")
            if f.is_file():r.fulfill(path=str(f))
            else:r.fulfill(status=404)
        def sock(ws):
            sockets.append(ws);ws.send(json.dumps(fixture["world"]));ws.send(json.dumps(fixture["inventory"]))
        page.route("http://localhost:4173/**",route)
        page.route_web_socket("ws://localhost:4173/api/socket",sock)
        page.goto("http://localhost:4173/")
        page.locator("#loading").wait_for(state="hidden",timeout=20000)
        page.wait_for_function("document.querySelector('#network-status').textContent==='Online'")
        page.wait_for_function("document.querySelector('#resource-label').textContent==='Mana'")
        def check_viewport(w,h):
            page.wait_for_function("""([w,h])=>{const c=document.querySelector('#game canvas');
                return c && c.width===w && c.height===h}""",arg=[w,h])
            for selector in ["#app","#game-frame","#game","#game canvas"]:
                rect=page.locator(selector).bounding_box()
                assert rect=={"x":0,"y":0,"width":w,"height":h},(selector,rect)
            assert page.locator("#game-frame #player-hud").is_visible()
        check_viewport(width,height)
        page.set_viewport_size({"width":width+80,"height":height-30})
        check_viewport(width+80,height-30)
        page.set_viewport_size({"width":width,"height":height})
        check_viewport(width,height)
        assert page.locator("#world-menu").is_hidden()
        assert page.locator("#pool-dock").is_visible()
        page.locator("#nav-inventory").click()
        page.locator(".gear-ghost").wait_for(state="visible")
        assert page.locator(".gear-ghost strong").inner_text()==page.locator(".gear-mainHand strong").inner_text()
        assert page.locator(".gear-ghost .gear-slot-icon").inner_text()==page.locator(".gear-mainHand .gear-slot-icon").inner_text()
        page.locator(".inventory-header button").click()
        page.locator("#nav-skills").click()
        page.locator(".class-dialog").wait_for(state="visible")
        assert page.locator(".class-node").count()==11
        assert "0 / 0" in page.locator(".class-points").inner_text()
        assert page.locator(".class-slots select").count()==4
        page.get_by_label("Subclass",exact=True).select_option("elemental")
        page.get_by_role("button",name="Lightning · 0").click()
        assert page.get_by_role("button",name="Lightning Bolt, active, rank 0 of 3").is_visible()
        page.locator(".class-header button").click()
        page.locator("#nav-party").click()
        assert page.locator("#party-panel").is_visible()
        assert page.get_by_role("button",name="Open solo rift").is_visible()
        page.locator("#menu-close").click()
        page.locator("#nav-settings").click()
        assert page.locator("#settings-extras").is_visible()
        page.locator("#feedback-panel summary").click()
        page.locator("#feedback-category").select_option("suggestion")
        page.locator("#feedback-comment").fill("Fixture feedback")
        page.locator("#feedback-submit").click()
        page.wait_for_function("document.querySelector('#feedback-status').dataset.success==='true'")
        assert page.locator("#feedback-comment").input_value()==""
        page.locator("#feedback-panel summary").click()
        assert page.get_by_text("Combat test kit (developer)").is_visible()
        page.locator("#menu-close").click()
        sockets[0].send(json.dumps(fixture["battleWorld"]));sockets[0].send(json.dumps(fixture["combat"]))
        page.wait_for_function("document.querySelector('#health-fill').style.height==='50%'")
        assert page.locator("#resource-fill").evaluate("(e)=>e.style.height")=="25%"
        assert page.locator("#combat-controls").is_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert not errors,errors
        if os.environ.get("D3_HUD_SCREENSHOT"):page.screenshot(path=f'/tmp/d3-hud-{width}.png')
        print(f"PASS {width}×{height}: viewport, icon menus, two-hand ghost, HUD pool values and responsive layout")
        page.close()
    browser.close()
