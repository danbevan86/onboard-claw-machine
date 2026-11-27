const base='https://a.klaviyo.com/api';
function headers(){return { 'Authorization':`Klaviyo-API-Key ${process.env.KLAVIYO_PRIVATE_API_KEY}`,'revision':process.env.KLAVIYO_REVISION||'2026-10-15','accept':'application/json','content-type':'application/json' }}
async function respond(res){if(!res.ok){const err=(await res.text()).slice(0,200);console.error('Klaviyo request failed',res.status,err);throw new Error('Email subscription service temporarily unavailable.')}return res.status===204?{}:res.json()}
export async function isSubscribed(email){
  const filter=`equals(email,"${email.replace(/["\\]/g,'')}")`;
  const url=new URL(`${base}/profiles/`);url.searchParams.set('filter',filter);url.searchParams.set('additional-fields[profile]','subscriptions');
  const body=await respond(await fetch(url,{headers:headers()}));
  const record=(body.data||[]).find(item=>item.attributes?.email?.toLowerCase()===email);
  const marketing=record?.attributes?.subscriptions?.email?.marketing;
  return marketing?.consent==='SUBSCRIBED' && marketing?.can_receive_email_marketing===true;
}
export async function subscribe(email){
  const body={data:{type:'profile-subscription-bulk-create-job',attributes:{profiles:{data:[{type:'profile',attributes:{email,subscriptions:{email:{marketing:{consent:'SUBSCRIBED'}}}}}]}},relationships:{list:{data:{type:'list',id:process.env.KLAVIYO_LIST_ID}}}}};
  await respond(await fetch(`${base}/profile-subscription-bulk-create-jobs/`,{method:'POST',headers:headers(),body:JSON.stringify(body)}));
  // Bulk subscription is asynchronous; double-opt-in lists remain pending until confirmed.
}
