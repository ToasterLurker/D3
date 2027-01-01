import test from 'node:test';
import assert from 'node:assert/strict';
import { inventoryShortcut } from '../src/shared/inventory-shortcuts.ts';
import { newInventory,addItem,newGem,moveItem,sell } from '../src/shared/inventory.ts';
test('shift-click uses the open inventory context and selected stash tab',()=>{
 assert.deepEqual(inventoryShortcut('stash','bag','gem',2,true,true),{action:'move',id:'gem',zone:'stash',tab:2});
 assert.deepEqual(inventoryShortcut('stash','stash','gem',2,true,true),{action:'move',id:'gem',zone:'bag'});
 assert.deepEqual(inventoryShortcut('shop','bag','gem',0,true,false),{action:'sell',id:'gem'});
 for(const [pane,zone,hub,near] of [['equipment','bag',true,true],['shop','stash',true,true],['shop','bag',false,false],['stash','bag',true,false],['stash','bag',false,true]])assert.equal(inventoryShortcut(pane,zone,'gem',0,hub,near),null);
});
test('shortcut actions use existing first-fit inventory and sale operations',()=>{
 const inv=newInventory('quick');inv.tabs=2;addItem(inv,newGem('gem','ruby',1));
 let cmd=inventoryShortcut('stash','bag','gem',1,true,true);moveItem(inv,cmd.id,cmd.zone,undefined,undefined,cmd.tab);
 assert.equal(inv.items.gem.location.zone,'stash');assert.equal(inv.items.gem.location.tab,1);
 cmd=inventoryShortcut('stash','stash','gem',1,true,true);moveItem(inv,cmd.id,cmd.zone);
 assert.equal(inv.items.gem.location.zone,'bag');
 const gold=inv.gold;cmd=inventoryShortcut('shop','bag','gem',0,true,true);sell(inv,cmd.id);
 assert.equal(inv.items.gem,undefined);assert.ok(inv.gold>gold);
});
