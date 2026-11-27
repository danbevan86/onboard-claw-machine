import pg from 'pg';
import crypto from 'node:crypto';
import {chooseWeighted} from './logic.mjs';
export const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:false,max:10});

export async function previousPlay(campaign, emailHash, client = pool) {
  const { rows } = await client.query(
    `SELECT p.code, t.label
     FROM plays p
     LEFT JOIN prize_tiers t
       ON t.campaign_id = p.campaign_id
       AND t.id = p.tier_id
     WHERE p.campaign_id = $1
       AND p.email_hash = $2
     LIMIT 1`,
    [campaign, emailHash]
  );

  if (!rows.length) return null;

  return {
    label: rows[0].label || 'Prize already claimed',
    code: rows[0].code
  };
}

export async function drawOnce(campaign,emailHash){
 const client=await pool.connect();
 try{
   await client.query('BEGIN');
   // Campaign-level transaction lock serializes draws and protects tier caps.
   await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[campaign]);
   const previous=await previousPlay(campaign,emailHash,client);
   if(previous){await client.query('COMMIT');return previous}
   const {rows}=await client.query(`SELECT t.id,t.label,t.weight,t.max_wins,t.win_count,
     (SELECT count(*)::int FROM prize_codes c WHERE c.campaign_id=t.campaign_id AND c.tier_id=t.id AND c.assigned_email_hash IS NULL) AS available_codes
     FROM prize_tiers t WHERE t.campaign_id=$1`,[campaign]);
   const eligible=rows.map(t=>({...t,remaining:Math.min(Number(t.available_codes),t.max_wins===null?Infinity:Math.max(0,t.max_wins-t.win_count))}));
   const selected=chooseWeighted(eligible);
   if(!selected){await client.query('ROLLBACK');throw new Error('The available prize pool is exhausted. Please contact us.')}
   const codeResult=await client.query(`SELECT code FROM prize_codes WHERE campaign_id=$1 AND tier_id=$2 AND assigned_email_hash IS NULL ORDER BY code LIMIT 1 FOR UPDATE SKIP LOCKED`,[campaign,selected.id]);
   if(!codeResult.rows.length){await client.query('ROLLBACK');throw new Error('Prize allocation is temporarily unavailable.')}
   const code=codeResult.rows[0].code;
   await client.query('UPDATE prize_codes SET assigned_email_hash=$1,assigned_at=now() WHERE code=$2',[emailHash,code]);
   await client.query('UPDATE prize_tiers SET win_count=win_count+1 WHERE campaign_id=$1 AND id=$2',[campaign,selected.id]);
   await client.query('INSERT INTO plays (campaign_id,email_hash,tier_id,code) VALUES ($1,$2,$3,$4)',[campaign,emailHash,selected.id,code]);
   await client.query('COMMIT');return{label:selected.label,code};
 }catch(err){await client.query('ROLLBACK').catch(()=>{});throw err}finally{client.release()}
}
