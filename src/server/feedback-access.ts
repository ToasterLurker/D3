// Only a SHA-256 verifier is committed. The random review credential stays private.
const REVIEW_KEY_HASH = '2e092b81483631e72cbe12a9514353ec90d62cb1881b3e45afc248076d23462e';
export async function canReviewFeedback(header: string | null): Promise<boolean> {
  const key=header?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!key)return false;
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)));
  const expected=Uint8Array.from(REVIEW_KEY_HASH.match(/../g)!,v=>parseInt(v,16));
  let difference=0;
  for(let i=0;i<expected.length;i++)difference|=digest[i]^expected[i];
  return difference===0;
}
