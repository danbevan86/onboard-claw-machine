import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import {pool,previousPlay,drawOnce} from './storage.mjs';
import {normalizeEmail,hmac,safeHexEqual,signToken,decodeToken,validateProxy} from './logic.mjs';
import {isSubscribed,subscribe} from './klaviyo.mjs';
import {sendVerification} from './mail.mjs'; // legacy OTP route remains compatible during rollout

const REQUIRED=['DATABASE_URL','SHOPIFY_SHOP','SHOPIFY_API_SECRET','TOKEN_SECRET','HASH_SECRET','KLAVIYO_PRIVATE_API_KEY','KLAVIYO_LIST_ID','CAMPAIGN_START_UTC','CAMPAIGN_END_UTC'];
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
async function eligibility(ch){
  const prior=await previousPlay(campaign,ch.email_hash);
  if(prior)return ch.direct_entered_at?{status:'already_played'}:{status:'already_played',prize:prior};
  const subscribed=await isSubscribed(ch.email);
  if(subscribed)return{status:'ready'};
  if(!ch.requested_consent)return{status:'not_subscribed'};
  if(!ch.subscription_requested){
    // Request at most once; a failed request is allowed to retry.
    const {rowCount}=await pool.query('UPDATE challenges SET subscription_requested=TRUE WHERE id=$1 AND subscription_requested=FALSE',[ch.id]);
    if(rowCount){try{await subscribe(ch.email)}catch(err){await pool.query('UPDATE challenges SET subscription_requested=FALSE WHERE id=$1',[ch.id]);throw err}}
  }
  // Klaviyo async+double-opt-in: do not award until subscription actually shows as confirmed.
  return{status:'pending_optin'};
}
app.get('/proxy/status',handler(async(req,res)=>{
  res.json({active:active(),campaign});
}));
// V9: frictionless email entry. This does not authenticate ownership of the submitted email.
// Never send previously awarded codes to a direct-entry session: that would reveal another customer's prize.
app.post('/proxy/enter-direct',handler(async(req,res)=>{
  inWindow();
  const email=normalizeEmail(req.body?.email);
  const requestedConsent=req.body?.consent===true;
  const emailHash=secureHash('email:'+email);
  const prior=await previousPlay(campaign,emailHash);
  if(prior)return res.json({status:'already_played'});
  const ipHash=secureHash('ip:'+String(req.get('x-forwarded-for')||req.ip).split(',')[0].trim());
  const counts=await pool.query(`SELECT
    (SELECT count(*)::int FROM challenges WHERE email_hash=$1 AND created_at>now()-interval '1 hour') AS email_count,
    (SELECT count(*)::int FROM challenges WHERE ip_hash=$2 AND created_at>now()-interval '1 hour') AS ip_count`,[emailHash,ipHash]);
  if(counts.rows[0].email_count>=3 || counts.rows[0].ip_count>=15)throw publicError('Too many entries. Please try later.',429);
  const subscribed=await isSubscribed(email);
  if(!subscribed&&!requestedConsent)return res.json({status:'not_subscribed'});
  const id=crypto.randomUUID();
  await pool.query(`INSERT INTO challenges(id,email,email_hash,ip_hash,otp_hash,requested_consent,direct_entered_at,expires_at)
    VALUES($1,$2,$3,$4,'',$5,now(),now()+interval '20 minutes')`,[id,email,emailHash,ipHash,requestedConsent]);
  const ch={id,email,email_hash:emailHash,requested_consent:requestedConsent,subscription_requested:false,direct_entered_at:new Date()};
  const status=await eligibility(ch);
  const token=signToken({challengeId:id,emailHash},tokenSecret);
  // No OTP is sent. Klaviyo double opt-in can still require an email subscription confirmation.
  res.json({token,...status});
}));
app.post('/proxy/enter',handler(async(req,res)=>{
  inWindow();const email=normalizeEmail(req.body?.email);
  const requestedConsent=req.body?.consent===true;
  const emailHash=secureHash('email:'+email);
  // We rate limit by address and source to reduce OTP abuse. Production needs WAF rate limits too.
  const ipHash=secureHash('ip:'+String(req.get('x-forwarded-for')||req.ip).split(',')[0].trim());
  const counts=await pool.query(`SELECT
    (SELECT count(*)::int FROM challenges WHERE email_hash=$1 AND created_at>now()-interval '1 hour') AS email_count,
    (SELECT count(*)::int FROM challenges WHERE ip_hash=$2 AND created_at>now()-interval '1 hour') AS ip_count`,[emailHash,ipHash]);
  if(counts.rows[0].email_count>=3 || counts.rows[0].ip_count>=15)throw publicError('Too many verification requests. Please try later.',429);
  const id=crypto.randomUUID();const otp=String(crypto.randomInt(0,1000000)).padStart(6,'0');
  const otpHash=secureHash('otp:'+id+':'+otp);
  await pool.query(`INSERT INTO challenges(id,email,email_hash,ip_hash,otp_hash,requested_consent,expires_at)
    VALUES($1,$2,$3,$4,$5,$6,now()+interval '10 minutes')`,[id,email,emailHash,ipHash,otpHash,requestedConsent]);
  await sendVerification(email,otp);
  res.json({challengeId:id,message:'Check your inbox for a six-digit verification code.'});
}));
app.post('/proxy/verify',handler(async(req,res)=>{
  inWindow();const id=req.body?.challengeId;const otp=String(req.body?.otp||'');
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id)||!/^[0-9]{6}$/.test(otp))throw publicError('Enter the six-digit code we emailed you.');
  const c=await pool.connect();let ch;
  try{await c.query('BEGIN');const result=await c.query('SELECT * FROM challenges WHERE id=$1 FOR UPDATE',[id]);ch=result.rows[0];
    if(!ch||Date.parse(ch.expires_at)<Date.now()||ch.attempts>=6)throw publicError('This code has expired. Please request a new one.',401);
    if(!safeHexEqual(secureHash('otp:'+id+':'+otp),ch.otp_hash)){
      await c.query('UPDATE challenges SET attempts=attempts+1 WHERE id=$1',[id]);await c.query('COMMIT');
      throw publicError('That code is not correct. Please try again.',401);
    }
    await c.query('UPDATE challenges SET verified_at=COALESCE(verified_at,now()) WHERE id=$1',[id]);await c.query('COMMIT');
  }catch(err){await c.query('ROLLBACK').catch(()=>{});throw err}finally{c.release()}
  const token=signToken({challengeId:id,emailHash:ch.email_hash},tokenSecret);
  const status=await eligibility({...ch,verified_at:new Date()});res.json({token,...status});
}));
app.post('/proxy/eligibility',handler(async(req,res)=>{
  inWindow();const ch=await challengeFromToken(req.body?.token);
  res.json(await eligibility(ch));
}));
app.post('/proxy/claim',handler(async(req,res)=>{
  inWindow();const ch=await challengeFromToken(req.body?.token);
  const prior=await previousPlay(campaign,ch.email_hash);
  if(prior)return res.json(ch.direct_entered_at?{alreadyPlayed:true}:{prize:prior,alreadyPlayed:true});
  if(!(await isSubscribed(ch.email)))throw publicError('Please confirm your mailing-list subscription before playing.',409);
  const prize=await drawOnce(campaign,ch.email_hash);
  res.json({prize});
}));
app.listen(Number(process.env.PORT||3000),()=>console.log('Onboard Claw backend listening',process.env.PORT||3000));
