/** Provision percentage-off one-use codes in Shopify and load verified codes into PostgreSQL.
 * DRY RUN unless explicitly invoked with --execute.
 * Example: CODE_COUNTS=p10:1000,p15:500,p20:250,p30:20,p75:1 npm run codes:provision -- --execute
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import pg from 'pg';
const campaign=process.env.CAMPAIGN_ID||'black-friday-2026';
const tiers=JSON.parse(await fs.readFile(new URL('../config/prizes.json',import.meta.url),'utf8'));
const counts=Object.fromEntries((process.env.CODE_COUNTS||'p10:100,p15:50,p20:30,p30:20,p75:1').split(',').map(x=>x.split(':').map(v=>v.trim())));
const execute=process.argv.includes('--execute');
const queryUrl=`https://${process.env.SHOPIFY_SHOP}/admin/api/${process.env.SHOPIFY_API_VERSION||'2026-10'}/graphql.json`;
async function gql(query,variables){
  const res=await fetch(queryUrl,{method:'POST',headers:{'X-Shopify-Access-Token':process.env.SHOPIFY_ADMIN_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query,variables})});
  const json=await res.json();if(!res.ok||json.errors)throw new Error('Shopify GraphQL error: '+JSON.stringify(json.errors||json).slice(0,1200));return json.data;
}
const createMutation=`mutation($input:DiscountCodeBasicInput!){discountCodeBasicCreate(basicCodeDiscount:$input){codeDiscountNode{id}userErrors{message field}}}`;
const bulkMutation=`mutation($id:ID!,$codes:[DiscountRedeemCodeInput!]!){discountRedeemCodeBulkAdd(discountId:$id,codes:$codes){bulkCreation{id}userErrors{message field}}}`;
const getJob=`query($id:ID!){discountRedeemCodeBulkCreation(id:$id){done importedCount failedCount codesCount}}`;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const db=execute?new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:false}):null;
try{
for(const tier of tiers){
  const count=Number(counts[tier.id]||0);
  if(!Number.isInteger(count)||count<0)throw Error(`Invalid count for ${tier.id}`);
  if(count===0)continue;
  if(tier.max_wins!==null && count<tier.max_wins)throw Error(`${tier.id}: need at least ${tier.max_wins} codes to cover prize cap`);
  console.log(`${execute?'CREATE':'PLAN'}: ${tier.label}: ${count} Shopify-validated one-time codes`);
  if(!execute)continue;
  if(!process.env.SHOPIFY_ADMIN_ACCESS_TOKEN)throw Error('SHOPIFY_ADMIN_ACCESS_TOKEN missing');
  const {rows}=await db.query('SELECT count(*)::int AS n FROM prize_codes WHERE campaign_id=$1 AND tier_id=$2',[campaign,tier.id]);
  if(rows[0].n){console.log(`SKIP ${tier.id}: existing codes in DB. Don't provision twice.`);continue;}
  const prefix=`ONB26-${tier.id.toUpperCase()}`;
  const codes=Array.from({length:count},()=>`${prefix}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`);
  const created=await gql(createMutation,{input:{title:`Onboard Claw ${tier.label} ${campaign}`,code:codes[0],startsAt:process.env.CAMPAIGN_START_UTC,endsAt:process.env.CAMPAIGN_END_UTC,usageLimit:1,appliesOncePerCustomer:true,context:{all:"ALL"},customerGets:{value:{percentage:tier.percent/100},items:{all:true}}}});
  if(created.discountCodeBasicCreate.userErrors.length)throw Error(JSON.stringify(created.discountCodeBasicCreate.userErrors));
  const discountId=created.discountCodeBasicCreate.codeDiscountNode?.id;if(!discountId)throw Error('Missing discount node ID');
  // Persist first valid code and its underlying Shopify discount ID before subsequent async imports.
  // For big batches, check the Shopify admin after each batch and use a retry-safe provisioning job in production.
  const ready=[codes[0]];
  for(let i=1;i<codes.length;i+=250){
    const batch=codes.slice(i,i+250);
    const bulk=await gql(bulkMutation,{id:discountId,codes:batch.map(code=>({code}))});
    if(bulk.discountRedeemCodeBulkAdd.userErrors.length)throw Error(JSON.stringify(bulk.discountRedeemCodeBulkAdd.userErrors));
    const jobId=bulk.discountRedeemCodeBulkAdd.bulkCreation?.id;if(!jobId)throw Error('No bulk job ID returned');
    let complete=false;
    for(let check=0;check<60;check++){
      await delay(2000);
      const status=(await gql(getJob,{id:jobId})).discountRedeemCodeBulkCreation;
      if(status.done){
        if(status.failedCount!==0||status.importedCount!==batch.length)throw Error(`Bulk import partial failure for ${jobId}: inspect Shopify before retrying`);
        complete=true;break;
      }
    }
    if(!complete)throw Error(`Timed out waiting for ${jobId}. Check Shopify job before retrying.`);
    ready.push(...batch);console.log(`  verified ${ready.length}/${count}`);
  }
  const client=await db.connect();try{await client.query('BEGIN');
    await client.query(`INSERT INTO prize_tiers(campaign_id,id,label,percent,weight,max_wins,shopify_discount_node_id) VALUES($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT(campaign_id,id) DO UPDATE SET label=excluded.label,percent=excluded.percent,weight=excluded.weight,max_wins=excluded.max_wins,shopify_discount_node_id=excluded.shopify_discount_node_id`,[campaign,tier.id,tier.label,tier.percent,tier.weight,tier.max_wins,discountId]);
    for(const code of ready)await client.query('INSERT INTO prize_codes(code,campaign_id,tier_id) VALUES($1,$2,$3)',[code,campaign,tier.id]);
    await client.query('COMMIT');console.log(`  saved ${ready.length} redeemable codes in DB`);
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}
}
}finally{if(db)await db.end()}
