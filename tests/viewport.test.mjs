import test from 'node:test';
import assert from 'node:assert/strict';
import { coverZoom } from '../src/client/viewport.ts';
import { ARENA } from '../src/shared/arena.ts';
import { riftGeometry } from '../src/shared/rift.ts';

test('gameplay terrain covers the entire viewport across aspect ratios', () => {
  for (const terrain of [ARENA, riftGeometry({version:2,seed:42,environment:'crypt'})]) {
    for (const [w,h] of [[1366,900],[1920,1080],[3440,1440],[3840,2160],[390,844],[844,390],[768,1024]]) {
      const zoom = coverZoom(w,h,terrain);
      assert.ok(terrain.width * zoom >= w, 'horizontal coverage');
      assert.ok(terrain.height * zoom >= h, 'vertical coverage');
    }
  }
});

test('normal zoom stays unchanged unless additional terrain coverage is needed', () => {
  assert.equal(coverZoom(1000,720,ARENA),1);
  assert.equal(coverZoom(640,480,ARENA),0.64);
  assert.ok(coverZoom(1920,1080,ARENA)>1.22);
  assert.ok(coverZoom(390,844,ARENA)>0.63);
});
