import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFeedback,nextFeedbackRate,FEEDBACK_LIMIT } from '../src/shared/feedback.ts';
test('feedback accepts valid categories and trims comments without trusting supplied metadata',()=>{
 assert.deepEqual(normalizeFeedback({category:'bug',comment:'  Attack missed.  ',player:'fake'}),{category:'bug',comment:'Attack missed.'});
 for(const data of [null,{}, {category:'unknown',comment:'test'},{category:'other',comment:'  '},{category:'bug',comment:3},{category:'bug',comment:'x'.repeat(FEEDBACK_LIMIT+1)}])assert.equal(normalizeFeedback(data),null);
 assert.equal(normalizeFeedback({category:'other',comment:'x'.repeat(FEEDBACK_LIMIT)}).comment.length,FEEDBACK_LIMIT);
});
test('feedback cooldown and daily cap are independent',()=>{
 const start=Date.UTC(2026,11,31,18);let rate=nextFeedbackRate(undefined,start);
 assert.equal(nextFeedbackRate(rate,start+29999),null);
 for(let i=1;i<10;i++)rate=nextFeedbackRate(rate,start+i*30000);
 assert.equal(rate.count,10);
 assert.equal(nextFeedbackRate(rate,start+300000),null);
 assert.equal(nextFeedbackRate(rate,start+86400000).count,1);
});
