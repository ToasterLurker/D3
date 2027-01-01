// Isolated worker API test; never submit test reports to production.
import assert from 'node:assert/strict';
import { Miniflare,convertV4MiniflareOptions } from 'miniflare';
const base='http://127.0.0.1:8787',scriptPath=process.env.D3_BUNDLE,key=process.env.D3_FEEDBACK_REVIEW_KEY;
if(!scriptPath||!key)throw Error('Provide the isolated worker bundle and private review key.');
const emulator=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath,compatibilityDate:'2026-12-31',durableObjects:{WORLD:{className:'GameWorld',useSQLite:true}},durableObjectsPersist:false}));
await emulator.ready;
try{
 const get=(path,init)=>emulator.dispatchFetch(base+path,init);
 const review=(authorization)=>get('/api/feedback/review',{headers:authorization?{Authorization:'Bearer '+authorization}:{}});
 assert.equal((await review()).status,401);
 assert.equal((await review('a'.repeat(64))).status,401);
 const session=await get('/api/session',{method:'POST',headers:{Origin:base}});
 assert.equal(session.status,200);
 const {name}=await session.json(),cookie=session.headers.get('set-cookie').split(';')[0];
 const send=(body,headers={})=>get('/api/feedback',{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 const data={category:'bug',comment:'  Isolated test comment.  ',player:'forged',version:'fake'};
 assert.equal((await send(data)).status,401);
 assert.equal((await send(data,{Cookie:cookie,Origin:'https://other.example'})).status,403);
 assert.equal((await send({category:'bug',comment:' '},{Cookie:cookie})).status,400);
 assert.equal((await send({category:'bug',comment:'x'.repeat(17000)},{Cookie:cookie})).status,400);
 const sent=await send(data,{Cookie:cookie});assert.equal(sent.status,201);const {id}=await sent.json();
 assert.equal((await send(data,{Cookie:cookie})).status,429);
 const res=await review(key);assert.equal(res.status,200);
 const {comments,nextCursor}=await res.json();assert.equal(nextCursor,null);assert.equal(comments.length,1);
 assert.deepEqual({...comments[0],submittedAt:'time'},{id,submittedAt:'time',player:name,version:'0.5.4',location:'offline',category:'bug',comment:'Isolated test comment.'});
 console.log('PASS feedback: authenticated submission, origin check, validation, size limit, cooldown, private review and server metadata');
}finally{await emulator.dispose();}
