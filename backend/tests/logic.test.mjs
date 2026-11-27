import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeEmail,hmac,validateProxy,signToken,decodeToken,chooseWeighted} from '../src/logic.mjs';
test('normalize email',()=>{assert.equal(normalizeEmail('  MY@EXAMPLE.COM '),'my@example.com');assert.throws(()=>normalizeEmail('not-email'))});
test('weight draw boundaries',()=>{const ts=[{id:'a',weight:60,remaining:1},{id:'b',weight:40,remaining:1}];assert.equal(chooseWeighted(ts,()=>0).id,'a');assert.equal(chooseWeighted(ts,()=>59).id,'a');assert.equal(chooseWeighted(ts,()=>60).id,'b');assert.equal(chooseWeighted([{...ts[0],remaining:0},ts[1]],()=>0).id,'b')});
test('tokens reject tamper',()=>{const key='unit-testing-token-secret';const token=signToken({challengeId:'1',emailHash:'hash'},key);assert.equal(decodeToken(token,key).challengeId,'1');assert.equal(decodeToken(token+'junk',key),null)});
test('Shopify proxy signature',()=>{
  const secret='example-secret';const ts=Math.floor(Date.now()/1000);const values=`path_prefix=/apps/onboard-clawshop=shop.myshopify.comtimestamp=${ts}`;const sig=hmac(secret,values);
  const qs=`timestamp=${ts}&shop=shop.myshopify.com&path_prefix=%2Fapps%2Fonboard-claw&signature=${sig}`;
  assert.equal(validateProxy(qs,secret,'shop.myshopify.com'),true);
  assert.equal(validateProxy(qs.replace('timestamp=','timestamp=1'),secret,'shop.myshopify.com'),false);
});
