import test from 'node:test';
import assert from 'node:assert/strict';
import { PartyBook, moveAuthoritative } from '../src/shared/multiplayer.ts';
import { createPlayer } from '../src/shared/simulation.ts';
const input={version:1,sequence:1,moveX:1,moveY:0,aimX:900,aimY:460,actions:0};
test('party capacity, invite ownership and expiration',()=>{
 const b=new PartyBook();
 b.invite('a','b',0,'party');assert.throws(()=>b.accept('c','party',1));
 b.accept('b','party',1);b.invite('b','c',1,'unused');b.accept('c','party',2);b.invite('c','d',2,'unused');b.accept('d','party',3);
 assert.throws(()=>b.invite('a','e',3,'unused'),/full/);
 b.leave('d');b.invite('a','e',10,'unused');assert.throws(()=>b.accept('e','party',130000),/expired/);
});
test('any member opens, readiness and late joining, only one private instance',()=>{
 const b=new PartyBook();b.invite('a','b',0,'party');b.accept('b','party',1);
 const online=new Set(['a','b']);b.open('b',online);const p=b.party('a');
 assert.deepEqual(p.ready,{a:'pending',b:'yes'});assert.deepEqual(b.finishReady(p,'rift:1'),[]);
 assert.throws(()=>b.open('a',online));b.respond('a',false);assert.deepEqual(b.finishReady(p,'rift:1'),['b']);
 assert.equal(b.canEnter('a'),'rift:1');assert.throws(()=>b.canEnter('stranger'));
 assert.throws(()=>b.open('a',online));assert.deepEqual(b.close('b',online),[]);assert.deepEqual(b.close('a',online),['a','b']);
 assert.throws(()=>b.canEnter('a'));
});
test('offline members do not block starting or closing and disconnect resolves readiness',()=>{
 const b=new PartyBook();b.invite('a','b',0,'p');b.accept('b','p',1);
 b.open('a',new Set(['a','b']));b.disconnect('b');assert.deepEqual(b.finishReady(b.party('a'),'rift:x'),['a']);
 assert.deepEqual(b.close('a',new Set(['a'])),['a','b']);
});
test('server movement bounded by elapsed server time',()=>{
 const p=createPlayer();assert.equal(moveAuthoritative(p,input,0).x,p.x);
 assert.ok(moveAuthoritative(p,input,100000).x-p.x<=37);
 const q=moveAuthoritative(p,input,100);assert.ok(Math.abs(q.x-p.x-24.5)<1e-6);
});
