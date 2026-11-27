/* Onboard Claw Machine — storefront widget. No secrets or prize selection in browser. */
(() => {
  'use strict';
  if (window.__onboardClawLoaded) return;
  window.__onboardClawLoaded = true;
  const scriptConfig = document.querySelector('[data-onboard-claw-config]');
  const config = {
    demo: scriptConfig?.dataset.demo === 'true' || location.protocol === 'file:',
    proxy: scriptConfig?.dataset.proxy || '/apps/onboard-claw',
    intro: scriptConfig?.dataset.intro || '',
    introStill: scriptConfig?.dataset.introStill || '',
    buttonPlate: scriptConfig?.dataset.buttonPlate || '',
    buttonFace: scriptConfig?.dataset.buttonFace || '',
    draw: scriptConfig?.dataset.draw || '',
    drawStill: scriptConfig?.dataset.drawStill || '',
    invite: scriptConfig?.dataset.invite || '',
    campaign: scriptConfig?.dataset.campaign || 'black-friday-2026',
    startAt: scriptConfig?.dataset.startAt || '',
    preview: new URLSearchParams(location.search).has('claw_preview')
  };
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const machine = `<div class="oc-machine" aria-label="Illustrated arcade claw machine" role="img">
    <div class="oc-marquee"><div><small>ONBOARD ARCADE</small>CLAW MACHINE</div></div>
    <div class="oc-glass"><div class="oc-rail"></div><div class="oc-toys"></div><div class="oc-capsule"></div>
    <div class="oc-claw"><div class="oc-cable"></div><div class="oc-clawhead"></div></div></div>
    <div class="oc-control"><div class="oc-joystick"></div><div class="oc-button"></div></div>
    <div class="oc-chute"></div><div class="oc-machine-id">NO. 001 / BF26</div></div>`;
  const root = document.createElement('div');
  root.id = 'oc-game'; root.hidden = true; root.classList.toggle('oc-demo',config.demo); root.classList.add('oc-v5-mode-glow');
  root.setAttribute('role','dialog'); root.setAttribute('aria-modal','true');root.setAttribute('aria-label','Onboard Black Friday claw machine');
  document.body.append(root);
  let stage = 'invite'; let mode = 'new'; let email = ''; let challengeId = ''; let sessionToken = ''; let prize = null;
  let currentVideo = null; let currentTimer = null; let priorScroll = ''; let inviteImage = config.invite;
  const demoKey = `onboard-claw-demo-${config.campaign}`;
  const seenKey = `onboard-claw-dismissed-${config.campaign}`;
  const state = { busy:false, error:'' };
  let inMemoryWins = {};
  function localWinners(){try{return JSON.parse(localStorage.getItem(demoKey)||'{}')}catch{return inMemoryWins}}
  function saveDemo(email,result){const d=localWinners();d[email]=result;inMemoryWins=d;try{localStorage.setItem(demoKey,JSON.stringify(d))}catch{}}
  function rememberDismiss(){try{sessionStorage.setItem(seenKey,'1')}catch{}}
  function hasDismissed(){try{return sessionStorage.getItem(seenKey)==='1'}catch{return false}}
  function show(){priorScroll=document.body.style.overflow;document.body.style.overflow='hidden';root.hidden=false;render();}
  function close(){rememberDismiss();root.hidden=true;document.body.style.overflow=priorScroll;clearMedia();}
  function clearMedia(){if(currentTimer)clearTimeout(currentTimer); currentTimer=null;if(currentVideo){currentVideo.onended=null;currentVideo.onerror=null;currentVideo.pause();currentVideo=null}}
  function top(){return `<div class="oc-top"><div class="oc-brand">ONBOARD <em>SPORTSWEAR / ARCADE</em></div><div class="oc-tag"><i class="oc-dot"></i> BLACK FRIDAY EVENT <span>•</span> 2026</div><button class="oc-close" type="button" aria-label="Close game" data-action="close">×</button></div>`}
  function foot(){return `<div class="oc-footer"><span>ONE PLAY PER VERIFIED EMAIL</span><span>PRIZES SUBJECT TO TERMS & AVAILABILITY</span></div>`}
  function error(){return state.error?`<div class="oc-error" role="alert">${esc(state.error)}</div>`:''}
  function prizeFloatMarkup(){
    return `<div class="oc-prize-float" aria-live="polite"><div class="oc-prize-float-eyebrow">YOU'VE WON</div><div class="oc-prize-float-value">${esc(prize?.label||'15% OFF')}</div><div class="oc-prize-float-footer">THE CLAW DELIVERED</div></div>`;
  }
  function render(){
    clearMedia();
    const ambience='<div class="oc-grid"></div>';
    const imageStyle=inviteImage?`style="background:linear-gradient(110deg,#0a0b0ccd,#0a0b0c44),url('${esc(inviteImage)}') center/cover"`:'';
    let content='';
    if(stage==='invite'){
      content=`<div class="oc-main" ${imageStyle}><div class="oc-copy"><div class="oc-kicker">YOUR SHOT AT SOMETHING BIG</div><h1 class="oc-headline">GRAB <span>YOUR</span> PRIZE.</h1><p class="oc-lead">One claw. One chance. A mystery Black Friday discount waiting to be won.</p>
      <div class="oc-switch" role="group" aria-label="Subscription status"><button type="button" data-action="mode-new" aria-pressed="${mode==='new'}">I'm new here</button><button type="button" data-action="mode-existing" aria-pressed="${mode==='existing'}">Already subscribed</button></div>
      <form class="oc-form" id="oc-entry-form"><input name="email" type="email" autocomplete="email" placeholder="Your email address" value="${esc(email)}" maxlength="254" aria-label="Email address" required>
      ${mode==='new'?`<label class="oc-checkline"><input type="checkbox" name="consent" required><span>I agree to receive email marketing from Onboard Sportswear. I can unsubscribe at any time.</span></label>`:''}
      ${error()}<button class="oc-submit" type="submit" ${state.busy?'disabled':''}>${state.busy?'Sending verification…':'VERIFY EMAIL & PLAY →'}</button></form>
      <p class="oc-micro">No purchase necessary. One play per verified email for the promotion. Discounts subject to their terms. ${config.demo?'<strong>Preview mode — not connected to Klaviyo or Shopify.</strong>':''}</p></div>
      <div class="oc-machine-wrap">${machine}</div></div>`;
    } else if(stage==='otp'){
      content=`<div class="oc-centered"><div class="oc-kicker">STEP 01 / VERIFY</div><h1 class="oc-headline">CHECK <span>YOUR INBOX.</span></h1><p class="oc-pending-copy">We sent a six-digit verification code to <strong>${esc(email)}</strong>. Enter it to unlock your chance.</p>
      <form class="oc-form" id="oc-verify-form"><input name="otp" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="6-digit verification code" aria-label="Verification code" required>
      ${config.demo?'<p class="oc-micro">For this preview, your code is <strong>123456</strong>.</p>':''}${error()}
      <button class="oc-submit" type="submit" ${state.busy?'disabled':''}>${state.busy?'Checking…':'UNLOCK MY GAME →'}</button></form>
      <p class="oc-micro">Check junk/spam if you don't see the email. <button type="button" class="oc-outlined" data-action="back" style="min-height:0;padding:5px 12px;margin-left:8px">Change email</button></p></div>`;
    } else if(stage==='pending'){
      content=`<div class="oc-centered"><div class="oc-kicker">ONE LAST STEP</div><h1 class="oc-headline">CONFIRM <span>YOUR SUBSCRIPTION.</span></h1><p class="oc-pending-copy">Please confirm the Klaviyo subscription email sent to <strong>${esc(email)}</strong>. Once confirmed, return here and continue.</p>
      ${error()}<button class="oc-submit" type="button" data-action="check" ${state.busy?'disabled':''}>${state.busy?'Checking…':"I'VE CONFIRMED — CHECK AGAIN"}</button></div>`;
    } else if(stage==='intro' || stage==='draw'){
      content=`<div class="oc-centered"><div class="oc-kicker">${stage==='intro'?'THE REVEAL':'THE CLAW IS MOVING'}</div><div class="oc-center-machine">${machine}</div><p class="oc-lead">${stage==='intro'?'WELCOME TO THE ONBOARD ARCADE':'LET’S SEE WHAT YOU GRAB…'}</p></div>`;
    } else if(stage==='ready'){
      // The source frame is 1920x1080; the face patch is 312x288 with bounds
      // x=1193..1505, y=418..706. All positioning is normalised to that frame.
      const still=config.buttonPlate || config.introStill;
      const face=config.buttonFace ? `<img class="oc-button-face" src="${esc(config.buttonFace)}" alt="" draggable="false">` : `<span class="oc-fallback-label">LAUNCH</span>`;
      content=`<div class="oc-cinema oc-cinema-ready"><div class="oc-cinema-frame">
        ${still?`<img class="oc-cinema-image" src="${esc(still)}" alt="Close-up of the claw machine's launch controls">`:`<div class="oc-cinema-fallback">${machine}</div>`}
        ${still?`<button type="button" class="oc-film-hotspot" data-action="launch" aria-label="Press the machine's launch button">${face}<svg class="oc-v5-blue-rim" viewBox="0 0 312 288" preserveAspectRatio="none" aria-hidden="true" focusable="false">
   <path class="oc-v5-rim-aura" d="M 141.0 8.0 C 132.3 8.8 123.0 10.0 113.0 13.0 C 103.0 16.0 90.0 21.3 81.0 26.0 C 72.0 30.7 65.5 35.7 59.0 41.0 C 52.5 46.3 46.8 52.3 42.0 58.0 C 37.2 63.7 34.0 67.7 30.0 75.0 C 26.0 82.3 20.8 93.3 18.0 102.0 C 15.2 110.7 13.8 119.2 13.0 127.0 C 12.2 134.8 12.2 141.2 13.0 149.0 C 13.8 156.8 15.2 165.3 18.0 174.0 C 20.8 182.7 26.0 193.7 30.0 201.0 C 34.0 208.3 36.3 211.7 42.0 218.0 C 47.7 224.3 55.5 232.7 64.0 239.0 C 72.5 245.3 84.8 252.0 93.0 256.0 C 101.2 260.0 105.0 261.0 113.0 263.0 C 121.0 265.0 132.3 267.2 141.0 268.0 C 149.7 268.8 156.3 268.8 165.0 268.0 C 173.7 267.2 183.0 266.0 193.0 263.0 C 203.0 260.0 216.0 254.7 225.0 250.0 C 234.0 245.3 240.5 240.3 247.0 235.0 C 253.5 229.7 259.2 223.7 264.0 218.0 C 268.8 212.3 272.0 208.3 276.0 201.0 C 280.0 193.7 285.2 182.7 288.0 174.0 C 290.8 165.3 292.2 156.8 293.0 149.0 C 293.8 141.2 293.8 134.8 293.0 127.0 C 292.2 119.2 290.8 110.7 288.0 102.0 C 285.2 93.3 280.0 82.3 276.0 75.0 C 272.0 67.7 269.7 64.3 264.0 58.0 C 258.3 51.7 250.5 43.3 242.0 37.0 C 233.5 30.7 221.2 24.0 213.0 20.0 C 204.8 16.0 201.0 15.0 193.0 13.0 C 185.0 11.0 173.7 8.8 165.0 8.0 C 156.3 7.2 149.7 7.2 141.0 8.0 Z"/>
   <path class="oc-v5-rim-soft" d="M 141.0 8.0 C 132.3 8.8 123.0 10.0 113.0 13.0 C 103.0 16.0 90.0 21.3 81.0 26.0 C 72.0 30.7 65.5 35.7 59.0 41.0 C 52.5 46.3 46.8 52.3 42.0 58.0 C 37.2 63.7 34.0 67.7 30.0 75.0 C 26.0 82.3 20.8 93.3 18.0 102.0 C 15.2 110.7 13.8 119.2 13.0 127.0 C 12.2 134.8 12.2 141.2 13.0 149.0 C 13.8 156.8 15.2 165.3 18.0 174.0 C 20.8 182.7 26.0 193.7 30.0 201.0 C 34.0 208.3 36.3 211.7 42.0 218.0 C 47.7 224.3 55.5 232.7 64.0 239.0 C 72.5 245.3 84.8 252.0 93.0 256.0 C 101.2 260.0 105.0 261.0 113.0 263.0 C 121.0 265.0 132.3 267.2 141.0 268.0 C 149.7 268.8 156.3 268.8 165.0 268.0 C 173.7 267.2 183.0 266.0 193.0 263.0 C 203.0 260.0 216.0 254.7 225.0 250.0 C 234.0 245.3 240.5 240.3 247.0 235.0 C 253.5 229.7 259.2 223.7 264.0 218.0 C 268.8 212.3 272.0 208.3 276.0 201.0 C 280.0 193.7 285.2 182.7 288.0 174.0 C 290.8 165.3 292.2 156.8 293.0 149.0 C 293.8 141.2 293.8 134.8 293.0 127.0 C 292.2 119.2 290.8 110.7 288.0 102.0 C 285.2 93.3 280.0 82.3 276.0 75.0 C 272.0 67.7 269.7 64.3 264.0 58.0 C 258.3 51.7 250.5 43.3 242.0 37.0 C 233.5 30.7 221.2 24.0 213.0 20.0 C 204.8 16.0 201.0 15.0 193.0 13.0 C 185.0 11.0 173.7 8.8 165.0 8.0 C 156.3 7.2 149.7 7.2 141.0 8.0 Z"/>
   <path class="oc-v5-rim-core" d="M 141.0 8.0 C 132.3 8.8 123.0 10.0 113.0 13.0 C 103.0 16.0 90.0 21.3 81.0 26.0 C 72.0 30.7 65.5 35.7 59.0 41.0 C 52.5 46.3 46.8 52.3 42.0 58.0 C 37.2 63.7 34.0 67.7 30.0 75.0 C 26.0 82.3 20.8 93.3 18.0 102.0 C 15.2 110.7 13.8 119.2 13.0 127.0 C 12.2 134.8 12.2 141.2 13.0 149.0 C 13.8 156.8 15.2 165.3 18.0 174.0 C 20.8 182.7 26.0 193.7 30.0 201.0 C 34.0 208.3 36.3 211.7 42.0 218.0 C 47.7 224.3 55.5 232.7 64.0 239.0 C 72.5 245.3 84.8 252.0 93.0 256.0 C 101.2 260.0 105.0 261.0 113.0 263.0 C 121.0 265.0 132.3 267.2 141.0 268.0 C 149.7 268.8 156.3 268.8 165.0 268.0 C 173.7 267.2 183.0 266.0 193.0 263.0 C 203.0 260.0 216.0 254.7 225.0 250.0 C 234.0 245.3 240.5 240.3 247.0 235.0 C 253.5 229.7 259.2 223.7 264.0 218.0 C 268.8 212.3 272.0 208.3 276.0 201.0 C 280.0 193.7 285.2 182.7 288.0 174.0 C 290.8 165.3 292.2 156.8 293.0 149.0 C 293.8 141.2 293.8 134.8 293.0 127.0 C 292.2 119.2 290.8 110.7 288.0 102.0 C 285.2 93.3 280.0 82.3 276.0 75.0 C 272.0 67.7 269.7 64.3 264.0 58.0 C 258.3 51.7 250.5 43.3 242.0 37.0 C 233.5 30.7 221.2 24.0 213.0 20.0 C 204.8 16.0 201.0 15.0 193.0 13.0 C 185.0 11.0 173.7 8.8 165.0 8.0 C 156.3 7.2 149.7 7.2 141.0 8.0 Z"/>
</svg><span class="oc-v5-arrow" aria-hidden="true"><span class="oc-v5-arrow-label">PRESS HERE</span><svg width="38" height="44" viewBox="0 0 38 44" xmlns="http://www.w3.org/2000/svg"><path d="M19 3 V31 M7 21 L19 34 L31 21" fill="none" stroke="#7ceaff" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/></svg></span><span class="oc-launch-ripple" aria-hidden="true"></span></button>`:''}
      </div><div class="oc-cinema-brand">ONBOARD / CLAW MACHINE</div><button class="oc-cinema-close" type="button" data-action="close" aria-label="Close game">×</button>
      <div class="oc-cinema-bottom oc-ready-bottom"><span>ONE SHOT. TAP THE MACHINE BUTTON.</span><button type="button" class="oc-cinema-cta" data-action="launch" ${state.busy?'disabled':''}>LAUNCH CLAW →</button></div>${error()}</div>`;
    } else if(stage==='reveal'){
      const code=prize?.code||'DEMO-NOT-VALID';
      content=`<div class="oc-cinema oc-cinema-prize"><div class="oc-cinema-frame">
        ${config.drawStill?`<img class="oc-cinema-image" src="${esc(config.drawStill)}" alt="Golden prize capsule opening in front of the Onboard machine">`:`<div class="oc-cinema-fallback">${machine}</div>`}
        ${prizeFloatMarkup()}
        </div><div class="oc-cinema-brand">ONBOARD / YOUR PRIZE</div><button class="oc-cinema-close" type="button" data-action="close" aria-label="Close game">×</button>
        <section class="oc-prize-dock" aria-label="Your Black Friday discount"><div class="oc-prize-dock-title">YOUR BLACK FRIDAY REWARD</div><div class="oc-prize-dock-amount">${esc(prize?.label||'15% OFF')}</div><div class="oc-prize-dock-label">YOUR DISCOUNT CODE</div><div class="oc-prize-dock-code" aria-label="Discount code">${esc(code)}</div>
        ${error()}<div class="oc-rowbuttons"><button type="button" class="oc-outlined" data-action="copy">COPY CODE</button><button type="button" class="oc-submit" data-action="shop">SHOP NOW →</button></div><p class="oc-reveal-note">${config.demo?'DEMO ONLY · This example discount cannot be used at checkout.':'Code redemption is subject to the Shopify discount terms and expiry.'}</p></section></div>`;

    }
    root.innerHTML=`<div class="oc-shell">${ambience}${top()}${content}${foot()}</div>`;
    if(config.demo)root.insertAdjacentHTML('beforeend',`<div class="oc-demo-bar"><strong style="color:#dfff34">PREVIEW</strong><label>Invite artwork<input id="oc-upload-invite" type="file" accept="image/*"></label><label>Reveal MP4<input id="oc-upload-intro" type="file" accept="video/mp4,video/webm,video/*"></label><label>Claw MP4<input id="oc-upload-draw" type="file" accept="video/mp4,video/webm,video/*"></label><button type="button" data-action="reset">Reset demo</button></div>`);
    if(stage==='intro')playVideo(config.intro,'ready',3000);
    if(stage==='draw'){
      const glass=$('.oc-glass',root);glass?.classList.add('oc-playing');
      playVideo(config.draw,'reveal',23733);
    }
  }
  function stageTo(next){if(next!=='reveal')root.classList.remove('oc-v6-prize-carryover');state.error='';stage=next;render()}
  async function api(path,body){
    const res=await fetch(`${config.proxy.replace(/\/$/,'')}/${path}`,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'same-origin'});
    let data;try{data=await res.json()}catch{throw new Error('Connection issue. Please retry.')}
    if(!res.ok)throw new Error(data.error||'Unable to continue. Please try again.');return data;
  }
  function fail(err){state.error=err?.message||'Something went wrong. Please try again.';state.busy=false;render()}
  function playVideo(url,next,fallbackMs){
    if(!url){currentTimer=setTimeout(()=>stageTo(next),fallbackMs);return;}
    const layer=document.createElement('div'); layer.className='oc-cinema oc-cinema-video';
    layer.innerHTML=`<div class="oc-cinema-frame"><video class="oc-cinema-image oc-cinema-motion" playsinline muted preload="auto"></video>${next==='reveal'?prizeFloatMarkup():''}</div>
      <div class="oc-cinema-brand">ONBOARD / CLAW MACHINE</div><button class="oc-cinema-close" type="button" data-action="close" aria-label="Close game">×</button>
      <div class="oc-cinema-bottom"><span>${next==='ready'?'WELCOME TO THE ARCADE':'YOUR PRIZE IS ON ITS WAY'}</span><button class="oc-skip" type="button" data-action="skip">SKIP ANIMATION →</button></div>`;
    $('.oc-shell',root)?.append(layer);
    const video=$('video',layer); currentVideo=video; video.autoplay=true;video.muted=true;video.playsInline=true;
    video.src=url; video.dataset.next=next;
    video.setAttribute('aria-label',next==='ready'?'Machine reveal animation':'Claw collecting a prize animation');
    // The updated CLAW film opens the capsule in its final ~1.55 seconds.
    // Read the media duration so the cue also works with replacement edits.
    const cuePrize=()=>{
      if(next!=='reveal'||stage!=='draw'||layer.classList.contains('oc-prize-appearing'))return;
      const duration=video.duration;
      if(Number.isFinite(duration)&&duration>0 && video.currentTime>=Math.max(0,duration-1.55)){
        layer.classList.add('oc-prize-appearing');
        root.classList.add('oc-v6-prize-carryover');
      }
    };
    if(next==='reveal'){
      video.addEventListener('timeupdate',cuePrize);
      // frame-accurate cue where supported; timeupdate is the fallback.
      if(typeof video.requestVideoFrameCallback==='function'){
        const onFrame=()=>{
          if(currentVideo!==video||stage!=='draw')return;
          cuePrize();
          if(!layer.classList.contains('oc-prize-appearing'))video.requestVideoFrameCallback(onFrame);
        };
        video.requestVideoFrameCallback(onFrame);
      }
    }

    // Capture the last frame when a rough video is uploaded in preview mode.
    // Production can use the supplied exact final-frame JPEG/WebP URLs.
    video.onended=()=>{
      const key=next==='ready'?'introStill':'drawStill';
      if(config.demo && url.startsWith('blob:')){
        try{const c=document.createElement('canvas');c.width=video.videoWidth;c.height=video.videoHeight;c.getContext('2d').drawImage(video,0,0);config[key]=c.toDataURL('image/jpeg',0.9)}catch(e){console.warn('[Onboard Claw] Could not capture final frame',e)}
      }
      if(next==='reveal')cuePrize();
      stageTo(next);
    };
    video.onerror=()=>{console.warn('[Onboard Claw] Video failed to load',url);stageTo(next)};
    video.play().catch(()=>{const bar=$('.oc-cinema-bottom',layer);if(bar)bar.innerHTML='<button type="button" class="oc-cinema-cta" data-action="resume">PLAY ANIMATION ▶</button><button class="oc-skip" type="button" data-action="skip">SKIP →</button>'});
  }
  async function entry(form){
    const data=new FormData(form);email=String(data.get('email')||'').trim().toLowerCase(); if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){state.error='Please enter a valid email address.';render();return}
    const consent=mode==='new' && data.get('consent')==='on';
    if(mode==='new'&&!consent){state.error='Please tick the consent box to subscribe.';render();return}
    if(config.demo){stageTo('otp');return}
    try{state.busy=true;state.error='';render(); const result=await api('enter',{email,consent}); challengeId=result.challengeId;state.busy=false;stageTo('otp')}
    catch(err){fail(err)}
  }
  async function verify(form){
    const otp=String(new FormData(form).get('otp')||'').trim();
    if(config.demo){if(otp!=='123456'){state.error='For the preview, use code 123456.';render();return}const prior=localWinners()[email];if(prior){prize=prior;stageTo('reveal')}else{stageTo('intro')}return}
    try{state.busy=true;render();const result=await api('verify',{challengeId,otp});sessionToken=result.token;state.busy=false;
      if(result.status==='already_played'){prize=result.prize;stageTo('reveal')}
      else if(result.status==='pending_optin')stageTo('pending');
      else if(result.status==='not_subscribed'){stageTo('invite');state.error='This address is not currently subscribed. Select “I’m new here” and opt in to participate.';render()}
      else stageTo('intro')}
    catch(err){fail(err)}
  }
  async function check(){try{state.busy=true;render();const result=await api('eligibility',{token:sessionToken});state.busy=false;
    if(result.status==='ready')stageTo('intro');else if(result.status==='already_played'){prize=result.prize;stageTo('reveal')}
    else {state.error='Still waiting for subscription confirmation. Please check the email from Onboard Sportswear.';render()}}
    catch(err){fail(err)}}
  let pressInProgress=false;
  async function pressLaunch(){
    if(pressInProgress || state.busy || stage!=='ready')return;
    pressInProgress=true;
    const hotspot=$('.oc-film-hotspot',root);
    hotspot?.classList.add('is-pressed');
    $('.oc-cinema-ready',root)?.classList.add('is-launching');
    const cta=$('.oc-cinema-cta',root);if(cta)cta.textContent='LAUNCHING…';
    root.querySelectorAll('[data-action="launch"]').forEach(button=>button.disabled=true);
    await new Promise(resolve=>setTimeout(resolve,560));
    pressInProgress=false;
    if(stage!=='ready' || root.hidden)return;
    await launch();
  }
  async function launch() {
  if (config.demo) {
    try {
      state.busy = true;

      const result = await api('prizes');

      const tiers = result.prizes.filter((tier) =>
        Number.isSafeInteger(tier.weight) &&
        tier.weight > 0 &&
        (
          tier.max_wins === null ||
          tier.win_count < tier.max_wins
        )
      );

      if (!tiers.length) {
        throw new Error('No prizes are currently available.');
      }

      const totalWeight = tiers.reduce(
        (sum, tier) => sum + tier.weight,
        0
      );

      const random = new Uint32Array(1);
      const range = 0x100000000;
      const limit = Math.floor(range / totalWeight) * totalWeight;

      let value;
      do {
        crypto.getRandomValues(random);
        value = random[0];
      } while (value >= limit);

      let position = value % totalWeight;
      let selected = tiers[tiers.length - 1];

      for (const tier of tiers) {
        if (position < tier.weight) {
          selected = tier;
          break;
        }

        position -= tier.weight;
      }

      prize = {
        label: selected.label,
        code: 'DEMO-' + Math.random()
          .toString(36)
          .slice(2, 10)
          .toUpperCase()
      };

      saveDemo(email, prize);

      state.busy = false;
      stageTo('draw');
      return;

    } catch (err) {
      fail(err);
      return;
    }
  }

  try {
    state.busy = true;

    const result = await api('claim', {
      token: sessionToken
    });

    state.busy = false;
    prize = result.prize;
    stageTo('draw');

  } catch (err) {
    fail(err);
  }
}
  function copy(){if(!prize)return;const text=prize.code;navigator.clipboard?.writeText(text).then(()=>{const btn=$('[data-action="copy"]',root);if(btn)btn.textContent='COPIED ✓'}).catch(()=>{state.error='Copy was blocked. Select the code above to copy it manually.';render()})}
  function shop(){if(config.demo){state.error='This is only a preview: no live discount has been created.';render();return}if(prize?.code)location.href=`/discount/${encodeURIComponent(prize.code)}?redirect=%2Fcollections%2Fall`}
  root.addEventListener('submit',event=>{event.preventDefault();if(event.target.id==='oc-entry-form')entry(event.target);if(event.target.id==='oc-verify-form')verify(event.target)});
  root.addEventListener('click',event=>{
    const node=event.target.closest('[data-action]');if(!node)return;
    const action=node.dataset.action;
    if(action==='close')close();if(action==='mode-new'){mode='new';stageTo('invite')};if(action==='mode-existing'){mode='existing';stageTo('invite')};
    if(action==='back')stageTo('invite');if(action==='check')check();if(action==='launch'&&!state.busy)pressLaunch();
    if(action==='copy')copy();if(action==='shop')shop();if(action==='skip')stageTo(stage==='intro'?'ready':'reveal');
    if(action==='resume')currentVideo?.play().catch(()=>stageTo(stage==='intro'?'ready':'reveal'));
    if(action==='reset'&&config.demo){inMemoryWins={};try{localStorage.removeItem(demoKey)}catch{}config.intro=scriptConfig?.dataset.intro||'';config.draw=scriptConfig?.dataset.draw||'';config.introStill=scriptConfig?.dataset.introStill||'';config.buttonPlate=scriptConfig?.dataset.buttonPlate||'';config.buttonFace=scriptConfig?.dataset.buttonFace||'';config.drawStill=scriptConfig?.dataset.drawStill||'';email='';mode='new';if(config.startAt==='button'){email='button-preview@onboard.test';}stageTo(config.startAt==='button'?'ready':'invite')}
  });
  root.addEventListener('change',event=>{
    const input=event.target;if(!config.demo||!input.files?.[0])return;const uri=URL.createObjectURL(input.files[0]);
    if(input.id==='oc-upload-intro'){config.intro=uri;config.introStill='';config.buttonPlate='';config.buttonFace='';}
    if(input.id==='oc-upload-draw'){config.draw=uri;config.drawStill='';}
    if(input.id==='oc-upload-invite'){inviteImage=uri;stageTo('invite')}
    const label=input.closest('label');if(label)label.firstChild.textContent='✓ '+input.files[0].name.slice(0,12);
  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!root.hidden)close()});
  async function init(){
    if(config.demo){if(config.startAt==='button'){email='button-preview@onboard.test';stage='ready';}show();return}
    if(window.Shopify?.designMode&&!config.preview)return;
    if(hasDismissed()&&!config.preview)return;
    try{const result=await api('status');if(result.active||config.preview)show()}catch(err){console.warn('[Onboard Claw] status failed',err)}
  }
  init();
})();
