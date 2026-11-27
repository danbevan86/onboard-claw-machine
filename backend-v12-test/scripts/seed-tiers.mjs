import 'dotenv/config';import pg from 'pg';import fs from 'node:fs/promises';
const tiers=JSON.parse(await fs.readFile(new URL('../config/prizes.json',import.meta.url),'utf8'));
const db=new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:false});
try{for(const t of tiers)await db.query(`INSERT INTO prize_tiers (campaign_id,id,label,percent,weight,max_wins) VALUES($1,$2,$3,$4,$5,$6)
ON CONFLICT(campaign_id,id) DO UPDATE SET label=EXCLUDED.label,percent=EXCLUDED.percent,weight=EXCLUDED.weight,max_wins=EXCLUDED.max_wins`,[process.env.CAMPAIGN_ID||'black-friday-2026',t.id,t.label,t.percent,t.weight,t.max_wins]);console.log('Prize tiers seeded.')}finally{await db.end()}
