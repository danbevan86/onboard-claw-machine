import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import {pool,previousPlay,drawOnce} from './storage.mjs';
import {normalizeEmail,hmac,safeHexEqual,signToken,decodeToken,validateProxy} from './logic.mjs';
import {upsertShopifyCustomer} from './shopify-customers.mjs';
import {readFile} from 'node:fs/promises';

const REQUIRED=['DATABASE_URL','SHOPIFY_SHOP','SHOPIFY_API_SECRET','SHOPIFY_CLIENT_ID','TOKEN_SECRET','HASH_SECRET','CAMPAIGN_START_UTC','CAMPAIGN_END_UTC'];
const missing=REQUIRED.filter(n=>!process.env[n] || /^(replace_|pk_REPLACE|re_REPLACE|REPLACE_ME|your-shop)/.test(process.env[n]));
if(missing.length)throw new Error(`Missing real environment values: ${missing.join(', ')}`);
const campaign=process.env.CAMPAIGN_ID||'black-friday-2026';
const start=Date.parse(process.env.CAMPAIGN_START_UTC),end=Date.parse(process.env.CAMPAIGN_END_UTC);
if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)throw new Error('Invalid campaign window');
const active=()=>Date.now()>=start&&Date.now()<end;
const secureHash=s=>hmac(process.env.HASH_SECRET,s);
const tokenSecret=process.env.TOKEN_SECRET;
const app=express();app.disable('x-powered-by');app.use(express.json({limit:'4kb'}));
app.get('/health',(_,res)=>res.json({ok:true}));
app.use('/proxy',async(req,res,next)=>{
  const qs=req.originalUrl.split('?')[1]||'';
  if(!validateProxy(qs,process.env.SHOPIFY_API_SECRET,process.env.SHOPIFY_SHOP))return res.status(401).json({error:'Invalid storefront request.'});
  res.set('Cache-Control','no-store');next();
});
const handler=fn=>(req,res)=>Promise.resolve(fn(req,res)).catch(err=>{
  console.error('[Onboard Claw]',err.message);
  if(!res.headersSent)res.status(err.status||500).json({error:err.publicMessage||'Something went wrong. Please try again.'});
});
const publicError=(message,status=400)=>Object.assign(new Error(message),{status,publicMessage:message});
function inWindow(){if(!active())throw publicError('The Black Friday game is not currently available.',403)}
async function challengeFromToken(token){
  const claims=decodeToken(token,tokenSecret);if(!claims)throw publicError('Your game session has expired. Please enter your email again.',401);
  const {rows}=await pool.query('SELECT * FROM challenges WHERE id=$1 AND email_hash=$2 AND (verified_at IS NOT NULL OR direct_entered_at IS NOT NULL)',[claims.challengeId,claims.emailHash]);
  const ch=rows[0];if(!ch)throw publicError('Your game session is invalid.',401);return ch;
}
app.get('/proxy/status',handler(async(req,res)=>{
  res.json({active:active(),campaign});
}));
// Direct email entry: save the customer in Shopify, then create the game session.
// Marketing consent is only written when the visitor explicitly ticks the checkbox.
app.post('/proxy/enter-direct',handler(async(req,res)=>{
  inWindow();
  const email=normalizeEmail(req.body?.email);
  const requestedConsent=req.body?.consent===true;
  const emailHash=secureHash('email:'+email);
  const prior = await previousPlay(campaign, emailHash);

  if (prior) {
    return res.json({ status: 'already_played' });
  }
  const ipHash=secureHash('ip:'+String(req.get('x-forwarded-for')||req.ip).split(',')[0].trim());
  const counts=await pool.query(`SELECT
    (SELECT count(*)::int FROM challenges WHERE email_hash=$1 AND created_at>now()-interval '1 hour') AS email_count,
    (SELECT count(*)::int FROM challenges WHERE ip_hash=$2 AND created_at>now()-interval '1 hour') AS ip_count`,[emailHash,ipHash]);
  if(counts.rows[0].email_count>=3 || counts.rows[0].ip_count>=15)throw publicError('Too many entries. Please try later.',429);

  // Shopify is the customer/email system of record. Existing marketing consent is
  // preserved when the visitor leaves the checkbox unticked.

  await upsertShopifyCustomer(email,requestedConsent);
  const id=crypto.randomUUID();
  await pool.query(`INSERT INTO challenges(id,email,email_hash,ip_hash,otp_hash,requested_consent,direct_entered_at,expires_at)
    VALUES($1,$2,$3,$4,'',$5,now(),now()+interval '20 minutes')`,[id,email,emailHash,ipHash,requestedConsent]);
  const token=signToken({challengeId:id,emailHash},tokenSecret);
  res.json({token,status:'ready'});
}));
app.post('/proxy/claim',handler(async(req,res)=>{
  inWindow();const ch=await challengeFromToken(req.body?.token);
  const prior=await previousPlay(campaign,ch.email_hash);
  if(prior)return res.json(ch.direct_entered_at?{alreadyPlayed:true}:{prize:prior,alreadyPlayed:true});
  const prize=await drawOnce(campaign,ch.email_hash);
  res.json({prize});
}));
const schema = await readFile(new URL('../schema.sql', import.meta.url), 'utf8');
await pool.query(schema);
console.log('Database schema initialised');

app.listen(Number(process.env.PORT||3000),()=>console.log('Onboard Claw backend listening',process.env.PORT||3000));
