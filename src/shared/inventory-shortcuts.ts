export type InventoryPane='equipment'|'stash'|'shop';
export type InventoryShortcut={action:'move';id:string;zone:'bag'|'stash';tab?:number}|{action:'sell';id:string};
/** Only loose items in the open context can be quick-transferred or sold. */
export function inventoryShortcut(pane:InventoryPane,zone:'bag'|'stash',id:string,tab:number,hub:boolean,stashNearby:boolean):InventoryShortcut|null{
 if(!hub)return null;
 if(pane==='stash'&&stashNearby)return zone==='bag'?{action:'move',id,zone:'stash',tab}:{action:'move',id,zone:'bag'};
 if(pane==='shop'&&zone==='bag')return {action:'sell',id};
 return null;
}
