import crypto from 'node:crypto';
export const NORMAL_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (email.length > 254 || !NORMAL_EMAIL.test(email)) throw new Error('Please use a valid email address.');
  return email;
}
export function hmac(secret, text) { return crypto.createHmac('sha256',secret).update(text).digest('hex'); }
export function safeHexEqual(left,right) {
  if(!/^[0-9a-f]{64}$/i.test(String(left)) || !/^[0-9a-f]{64}$/i.test(String(right))) return false;
  return crypto.timingSafeEqual(Buffer.from(left,'hex'),Buffer.from(right,'hex'));
}
/** Reconstructs Shopify's app-proxy query signature; duplicate keys become comma-joined values. */
export function validateProxy(queryString, secret, expectedShop) {
  const params=new URLSearchParams(queryString.startsWith('?')?queryString.slice(1):queryString);
  const given=params.get('signature');if(!given||params.getAll('signature').length!==1)return false;
  const grouped=new Map();
  for (const [k,v] of params) {if(k==='signature')continue;const arr=grouped.get(k)||[];arr.push(v);grouped.set(k,arr)}
  const plain=[...grouped.entries()].map(([k,vals])=>`${k}=${vals.join(',')}`).sort().join('');
  if(!safeHexEqual(hmac(secret,plain),given))return false;
  const shop=params.get('shop');const timestamp=Number(params.get('timestamp'));
  if(shop!==expectedShop || !Number.isFinite(timestamp) || Math.abs(Date.now()/1000-timestamp)>300)return false;
  return true;
}
export function signToken({challengeId,emailHash}, secret) {
  const exp=Math.floor(Date.now()/1000)+20*60;
  const payload=Buffer.from(JSON.stringify({challengeId,emailHash,exp})).toString('base64url');
  return `${payload}.${hmac(secret,payload)}`;
}
export function decodeToken(token, secret) {
  if(typeof token!=='string'||token.length>1500)return null;
  const [payload,signature,...extra]=token.split('.');
  if(!payload||!signature||extra.length||!safeHexEqual(hmac(secret,payload),signature))return null;
  try {const claims=JSON.parse(Buffer.from(payload,'base64url').toString());
    if(typeof claims.challengeId!=='string'||typeof claims.emailHash!=='string'||claims.exp<Math.floor(Date.now()/1000))return null;
    return claims;
  }catch{return null}
}
/** Random weighted draw among remaining tiers; depleted tiers must be removed first. */
export function chooseWeighted(tiers, randomInt=crypto.randomInt) {
  const available=tiers.filter(t=>t.remaining>0 && t.weight>0);
  const total=available.reduce((n,t)=>n+t.weight,0);
  if(!Number.isSafeInteger(total)||total<=0) return null;
  let r=randomInt(total);
  for(const tier of available){if(r<tier.weight)return tier;r-=tier.weight;}
  return null;
}
