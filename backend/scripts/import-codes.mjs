/** Safely load EXISTING, confirmed, Shopify-created codes from CSV into PostgreSQL.
 * CSV columns: tier_id,code. Only import codes that truly exist and are one-use in Shopify.
 * Usage: node scripts/import-codes.mjs ./shopify-verified-codes.csv
 */
import 'dotenv/config';import fs from 'node:fs/promises';import pg from 'pg';
const file=process.argv[2];if(!file)throw Error('Provide a CSV path with columns tier_id,code');
const lines=(await fs.readFile(file,'utf8')).trim().split(/\r?\n/);
if(lines.shift()?.trim()!=='tier_id,code')throw Error('CSV header must be tier_id,code');
const rows=lines.map(s=>s.split(',').map(x=>x.trim()));
if(rows.some(r=>r.length!==2||!/^[A-Z0-9-]{6,60}$/i.test(r[1])||!/^p\d+$/.test(r[0])))throw Error('Invalid CSV row(s)');
const campaign=process.env.CAMPAIGN_ID||'black-friday-2026';
const db=new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:false});
const client=await db.connect();try{await client.query('BEGIN');for(const [tier,code] of rows){
  await client.query('INSERT INTO prize_codes(code,campaign_id,tier_id) VALUES($1,$2,$3) ON CONFLICT (code) DO NOTHING',[code,campaign,tier]);
}await client.query('COMMIT');console.log(`Imported ${rows.length} submitted codes (duplicates ignored).`);
}catch(e){await client.query('ROLLBACK');throw e}finally{client.release();await db.end()}
