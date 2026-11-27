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
    introMobile: scriptConfig?.dataset.introMobile || '',
    introStillMobile: scriptConfig?.dataset.introStillMobile || '',
    buttonPlateMobile: scriptConfig?.dataset.buttonPlateMobile || '',
    buttonFaceMobile: scriptConfig?.dataset.buttonFaceMobile || '',
    drawMobile: scriptConfig?.dataset.drawMobile || '',
    drawStillMobile: scriptConfig?.dataset.drawStillMobile || '',
    prizeLeadDesktop: Number(scriptConfig?.dataset.prizeLeadDesktop || 4),
    prizeLeadMobile: Number(scriptConfig?.dataset.prizeLeadMobile || 4),
    introStill: scriptConfig?.dataset.introStill || '',
    buttonPlate: scriptConfig?.dataset.buttonPlate || '',
    buttonFace: scriptConfig?.dataset.buttonFace || '',
    draw: scriptConfig?.dataset.draw || '',
    drawStill: scriptConfig?.dataset.drawStill || '',
    invite: scriptConfig?.dataset.invite || '',
    teaser: scriptConfig?.dataset.teaser || '',
    clawHero: scriptConfig?.dataset.clawHero || '',
    breakLogo: scriptConfig?.dataset.breakLogo || '',
    inviteKicker: scriptConfig?.dataset.inviteKicker || 'BLACK FRIDAY GAME',
    inviteHeading: scriptConfig?.dataset.inviteHeading || 'THE CLAW IS BACK!',
    inviteBody: scriptConfig?.dataset.inviteBody || 'Bigger and better, the claw is back for Black Friday 2026! with upto 50% o and loads of other prizes! Subscribe to our newsletter to get your play token!',
    inviteCta: scriptConfig?.dataset.inviteCta || 'PLAY NOW',
    inviteMicro: scriptConfig?.dataset.inviteMicro || 'One play per email address. Prizes subject to terms and availability.',
    headingFont: scriptConfig?.dataset.headingFont || '',
    bodyFont: scriptConfig?.dataset.bodyFont || '',
    campaign: scriptConfig?.dataset.campaign || 'black-friday-2026',
    startAt: scriptConfig?.dataset.startAt || '',
    preview: new URLSearchParams(location.search).has('claw_preview')
  };
  // Font files are hosted by the merchant; no font data is distributed in this patch.
  for (const [name,source] of [['OC Suprapower',config.headingFont],['OC Overused',config.bodyFont]]) {
    if (!source || typeof FontFace === 'undefined') continue;
    try {
      const u = new URL(source,location.href);
      if (!['http:','https:','file:'].includes(u.protocol)) continue;
      const face = new FontFace(name,`url("${u.href.replace(/["\\]/g,'')}")`,{display:'swap'});
      face.load().then(loaded=>document.fonts.add(loaded)).catch(()=>console.warn('[Onboard Claw] Font URL unavailable:',name));
    }catch{console.warn('[Onboard Claw] Font URL invalid:',name)}
  }
  const portraitMedia = () => matchMedia('(max-width: 760px)').matches;
  const mediaAsset = key => portraitMedia() ? (config[key+'Mobile'] || config[key] || '') : (config[key] || config[key+'Mobile'] || '');
  const prizeLead = () => Math.max(0,Math.min(15,portraitMedia() ? config.prizeLeadMobile : config.prizeLeadDesktop));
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
  let stage = 'invite'; let email = ''; let sessionToken = ''; let prize = null;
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
  function top(){return `<div class="oc-top"><div class="oc-tag"><i class="oc-dot"></i> BLACK FRIDAY EVENT <span>•</span> 2026</div><button class="oc-close" type="button" aria-label="Close game" data-action="close">×</button></div>`}
  function foot(){return `<div class="oc-footer"><span>ONE PLAY PER EMAIL ADDRESS</span><span>PRIZES SUBJECT TO TERMS & AVAILABILITY</span></div>`}
  function error(){return state.error?`<div class="oc-error" role="alert">${esc(state.error)}</div>`:''}
  function prizeFloatMarkup(){
    return `<div class="oc-prize-float" aria-live="polite"><div class="oc-prize-float-eyebrow">YOU'VE WON</div><div class="oc-prize-float-value">${esc(prize?.label||'15% OFF')}</div><div class="oc-prize-float-footer">Site Wide</div></div>`;
  }
  function render(){
    clearMedia();
    const ambience='<div class="oc-grid"></div>';
    const imageStyle=inviteImage?`style="background:linear-gradient(110deg,#0a0b0ccd,#0a0b0c44),url('${esc(inviteImage)}') center/cover"`:'';
    let content='';
    if(stage==='invite'){
      const teaser=(config.clawHero && config.breakLogo) ? `<div class="oc-break-graphic"><img class="oc-perfect-break-logo" src="${esc(config.breakLogo)}" alt=""><div class="oc-claw-assembly"><img class="oc-golden-claw" src="${esc(config.clawHero)}" alt=""></div></div>` : (config.teaser ? `<img class="oc-teaser-image" src="${esc(config.teaser)}" alt="Onboard arcade claw machine artwork">` : machine);
      content=`<div class="oc-main oc-invite" ${imageStyle}><div class="oc-copy">
      <div class="oc-kicker">${esc(config.inviteKicker)}</div>
      <h1 class="oc-headline">${esc(config.inviteHeading)}</h1>
      <p class="oc-lead">${esc(config.inviteBody)}</p>
      <form class="oc-form" id="oc-entry-form">
        <label class="oc-email-label" for="oc-entry-email">ENTER YOUR EMAIL TO PLAY</label>
        <input id="oc-entry-email" name="email" type="email" autocomplete="email" placeholder="Your email address" value="${esc(email)}" maxlength="254" aria-label="Email address" required>
        <label class="oc-checkline"><input type="checkbox" name="consent"><span>Subscribe to our newsletter - you can unsubscribe at any time.</span></label>
        ${error()}<button class="oc-submit" type="submit" ${state.busy?'disabled':''}>${state.busy?'CHECKING YOUR ENTRY…':esc(config.inviteCta)+' →'}</button>
      </form>
      <p class="oc-micro">${esc(config.inviteMicro)} ${''}</p>
      </div><div class="oc-teaser" aria-hidden="true"><div class="oc-teaser-halo"></div>${teaser}</div></div>`;
    } else if(stage==='played'){
      content=`<div class="oc-centered"><div class="oc-kicker">THE CLAW MACHINE</div><h1 class="oc-headline" style="color:white;">YOU'VE <span>ALREADY PLAYED.</span></h1><p class="oc-pending-copy">This email has already used its one play for the Black Friday event.</p><button class="oc-submit" type="button" data-action="close">RETURN TO THE SHOP →</button></div>`;
    } else if(stage==='pending'){
      content=`<div class="oc-centered"><div class="oc-kicker">ONE LAST STEP</div><h1 class="oc-headline">CONFIRM <span>YOUR SUBSCRIPTION.</span></h1><p class="oc-pending-copy">If Klaviyo requires confirmation, please confirm the subscription email sent to <strong>${esc(email)}</strong>. Once confirmed, return here and continue.</p>
      ${error()}<button class="oc-submit" type="button" data-action="check" ${state.busy?'disabled':''}>${state.busy?'Checking…':"I'VE CONFIRMED — CHECK AGAIN"}</button></div>`;
    } else if(stage==='intro' || stage==='draw'){
      content=`<div class="oc-centered"><div class="oc-kicker">${stage==='intro'?'THE REVEAL':'THE CLAW IS MOVING'}</div><div class="oc-center-machine">${machine}</div><p class="oc-lead">${stage==='intro'?'WELCOME TO THE ONBOARD ARCADE':'LET’S SEE WHAT YOU GRAB…'}</p></div>`;
    } else if(stage==='ready'){
      // The source frame is 1920x1080; the face patch is 312x288 with bounds
      // x=1193..1505, y=418..706. All positioning is normalised to that frame.
      const still=mediaAsset('buttonPlate') || mediaAsset('introStill');
      const face=mediaAsset('buttonFace') ? `<img class="oc-button-face" src="${esc(mediaAsset('buttonFace'))}" alt="" draggable="false">` : `<span class="oc-fallback-label">LAUNCH</span>`;
      content=`<div class="oc-cinema oc-cinema-ready"><div class="oc-cinema-frame">
        ${still?`<img class="oc-cinema-image" src="${esc(still)}" alt="Close-up of the claw machine's launch controls">`:`<div class="oc-cinema-fallback">${machine}</div>`}
        ${still?`<button type="button" class="oc-film-hotspot" data-action="launch" aria-label="Press the machine's launch button">${face}<svg class="oc-v5-blue-rim" viewBox="0 0 312 288" preserveAspectRatio="none" aria-hidden="true" focusable="false">
   <path class="oc-v5-rim-aura" d="M 141.0 8.0 C 132.3 8.8 123.0 10.0 113.0 13.0 C 103.0 16.0 90.0 21.3 81.0 26.0 C 72.0 30.7 65.5 35.7 59.0 41.0 C 52.5 46.3 46.8 52.3 42.0 58.0 C 37.2 63.7 34.0 67.7 30.0 75.0 C 26.0 82.3 20.8 93.3 18.0 102.0 C 15.2 110.7 13.8 119.2 13.0 127.0 C 12.2 134.8 12.2 141.2 13.0 149.0 C 13.8 156.8 15.2 165.3 18.0 174.0 C 20.8 182.7 26.0 193.7 30.0 201.0 C 34.0 208.3 36.3 211.7 42.0 218.0 C 47.7 224.3 55.5 232.7 64.0 239.0 C 72.5 245.3 84.8 252.0 93.0 256.0 C 101.2 260.0 105.0 261.0 113.0 263.0 C 121.0 265.0 132.3 267.2 141.0 268.0 C 149.7 268.8 156.3 268.8 165.0 268.0 C 173.7 267.2 183.0 266.0 193.0 263.0 C 203.0 260.0 216.0 254.7 225.0 250.0 C 234.0 245.3 240.5 240.3 247.0 235.0 C 253.5 229.7 259.2 223.7 264.0 218.0 C 268.8 212.3 272.0 208.3 276.0 201.0 C 280.0 193.7 285.2 182.7 288.0 174.0 C 290.8 165.3 292.2 156.8 293.0 149.0 C 293.8 141.2 293.8 134.8 293.0 127.0 C 292.2 119.2 290.8 110.7 288.0 102.0 C 285.2 93.3 280.0 82.3 276.0 75.0 C 272.0 67.7 269.7 64.3 264.0 58.0 C 258.3 51.7 250.5 43.3 242.0 37.0 C 233.5 30.7 221.2 24.0 213.0 20.0 C 204.8 16.0 201.0 15.0 193.0 13.0 C 185.0 11.0 173.7 8.8 165.0 8.0 C 156.3 7.2 149.7 7.2 141.0 8.0 Z"/>
   <path class="oc-v5-rim-soft" d="M 141.0 8.0 C 132.3 8.8 123.0 10.0 113.0 13.0 C 103.0 16.0 90.0 21.3 81.0 26.0 C 72.0 30.7 65.5 35.7 59.0 41.0 C 52.5 46.3 46.8 52.3 42.0 58.0 C 37.2 63.7 34.0 67.7 30.0 75.0 C 26.0 82.3 20.8 93.3 18.0 102.0 C 15.2 110.7 13.8 119.2 13.0 127.0 C 12.2 134.8 12.2 141.2 13.0 149.0 C 13.8 156.8 15.2 165.3 18.0 174.0 C 20.8 182.7 26.0 193.7 30.0 201.0 C 34.0 208.3 36.3 211.7 42.0 218.0 C 47.7 224.3 55.5 232.7 64.0 239.0 C 72.5 245.3 84.8 252.0 93.0 256.0 C 101.2 260.0 105.0 261.0 113.0 263.0 C 121.0 265.0 132.3 267.2 141.0 268.0 C 149.7 268.8 156.3 268.8 165.0 268.0 C 173.7 267.2 183.0 266.0 193.0 263.0 C 203.0 260.0 216.0 254.7 225.0 250.0 C 234.0 245.3 240.5 240.3 247.0 235.0 C 253.5 229.7 259.2 223.7 264.0 218.0 C 268.8 212.3 272.0 208.3 276.0 201.0 C 280.0 193.7 285.2 182.7 288.0 174.0 C 290.8 165.3 292.2 156.8 293.0 149.0 C 293.8 141.2 293.8 134.8 293.0 127.0 C 292.2 119.2 290.8 110.7 288.0 102.0 C 285.2 93.3 280.0 82.3 276.0 75.0 C 272.0 67.7 269.7 64.3 264.0 58.0 C 258.3 51.7 250.5 43.3 242.0 37.0 C 233.5 30.7 221.2 24.0 213.0 20.0 C 204.8 16.0 201.0 15.0 193.0 13.0 C 185.0 11.0 173.7 8.8 165.0 8.0 C 156.3 7.2 149.7 7.2 141.0 8.0 Z"/>
   <path class="oc-v5-rim-core" d="M 141.0 8.0 C 132.3 8.8 123.0 10.0 113.0 13.0 C 103.0 16.0 90.0 21.3 81.0 26.0 C 72.0 30.7 65.5 35.7 59.0 41.0 C 52.5 46.3 46.8 52.3 42.0 58.0 C 37.2 63.7 34.0 67.7 30.0 75.0 C 26.0 82.3 20.8 93.3 18.0 102.0 C 15.2 110.7 13.8 119.2 13.0 127.0 C 12.2 134.8 12.2 141.2 13.0 149.0 C 13.8 156.8 15.2 165.3 18.0 174.0 C 20.8 182.7 26.0 193.7 30.0 201.0 C 34.0 208.3 36.3 211.7 42.0 218.0 C 47.7 224.3 55.5 232.7 64.0 239.0 C 72.5 245.3 84.8 252.0 93.0 256.0 C 101.2 260.0 105.0 261.0 113.0 263.0 C 121.0 265.0 132.3 267.2 141.0 268.0 C 149.7 268.8 156.3 268.8 165.0 268.0 C 173.7 267.2 183.0 266.0 193.0 263.0 C 203.0 260.0 216.0 254.7 225.0 250.0 C 234.0 245.3 240.5 240.3 247.0 235.0 C 253.5 229.7 259.2 223.7 264.0 218.0 C 268.8 212.3 272.0 208.3 276.0 201.0 C 280.0 193.7 285.2 182.7 288.0 174.0 C 290.8 165.3 292.2 156.8 293.0 149.0 C 293.8 141.2 293.8 134.8 293.0 127.0 C 292.2 119.2 290.8 110.7 288.0 102.0 C 285.2 93.3 280.0 82.3 276.0 75.0 C 272.0 67.7 269.7 64.3 264.0 58.0 C 258.3 51.7 250.5 43.3 242.0 37.0 C 233.5 30.7 221.2 24.0 213.0 20.0 C 204.8 16.0 201.0 15.0 193.0 13.0 C 185.0 11.0 173.7 8.8 165.0 8.0 C 156.3 7.2 149.7 7.2 141.0 8.0 Z"/>
</svg><span class="oc-v5-arrow" aria-hidden="true"><span class="oc-v5-arrow-label">PRESS HERE</span><svg width="38" height="44" viewBox="0 0 38 44" xmlns="http://www.w3.org/2000/svg"><path d="M19 3 V31 M7 21 L19 34 L31 21" fill="none" stroke="#7ceaff" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/></svg></span><span class="oc-launch-ripple" aria-hidden="true"></span></button>`:''}
      </div><div class="oc-cinema-brand">ONBOARD / CLAW MACHINE</div><button class="oc-cinema-close" type="button" data-action="close" aria-label="Close game">×</button>
      ${!still?'<div class="oc-cinema-bottom oc-ready-bottom"><button type="button" class="oc-cinema-cta" data-action="launch">LAUNCH CLAW →</button></div>':''}${error()}</div>`;
    } else if(stage==='reveal'){
      const code=prize?.code||'DEMO-NOT-VALID';
      content=`<div class="oc-cinema oc-cinema-prize"><div class="oc-cinema-frame">
        ${mediaAsset('drawStill')?`<img class="oc-cinema-image" src="${esc(mediaAsset('drawStill'))}" alt="Golden prize capsule opening in front of the Onboard machine">`:`<div class="oc-cinema-fallback">${machine}</div>`}
        ${prizeFloatMarkup()}
        </div><div class="oc-cinema-brand">ONBOARD / YOUR PRIZE</div><button class="oc-cinema-close" type="button" data-action="close" aria-label="Close game">×</button>
        <section class="oc-prize-dock" aria-label="Your Black Friday discount"><div class="oc-prize-dock-title">YOUR BLACK FRIDAY REWARD</div><div class="oc-prize-dock-amount">${esc(prize?.label||'15% OFF')}</div><div class="oc-prize-dock-label">YOUR DISCOUNT CODE</div><div class="oc-prize-dock-code" aria-label="Discount code">${esc(code)}</div>
        ${error()}<div class="oc-rowbuttons"><button type="button" class="oc-outlined" data-action="copy">COPY CODE</button><button type="button" class="oc-submit" data-action="shop">SHOP NOW →</button></div><p class="oc-reveal-note">${config.demo?'DEMO ONLY · This example discount cannot be used at checkout.':'Code redemption subject to terms and expiry. Codes cannot be used in conjunction with any other o er. Excludes Partner Store Products and Mosconi Cup Merch.'}</p></section></div>`;

    }
    root.innerHTML=`<div class="oc-shell">${ambience}${top()}${content}${foot()}</div>`;
    if(stage==='intro')playVideo(mediaAsset('intro'),'ready',3033);
    if(stage==='draw'){
      const glass=$('.oc-glass',root);glass?.classList.add('oc-playing');
      playVideo(mediaAsset('draw'),'reveal',23733);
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
    layer.innerHTML=`<div class="oc-cinema-frame"><video class="oc-cinema-image oc-cinema-motion" playsinline preload="auto"></video>${next==='reveal'?prizeFloatMarkup():''}</div>
      <div class="oc-cinema-brand">ONBOARD / CLAW MACHINE</div><button class="oc-cinema-close" type="button" data-action="close" aria-label="Close game">×</button>
      <div class="oc-cinema-bottom"><span>${next==='ready'?'WELCOME TO THE ARCADE':'YOUR PRIZE IS ON ITS WAY'}</span></div>`;
    $('.oc-shell',root)?.append(layer);
    const video=$('video',layer); currentVideo=video; video.autoplay = true;video.muted = false;video.defaultMuted = false;video.playsInline = true;video.volume = 1;
    video.src=url; video.dataset.next=next;
    video.setAttribute('aria-label',next==='ready'?'Machine reveal animation':'Claw collecting a prize animation');
    // The updated CLAW film opens the capsule in its final ~1.55 seconds.
    // Read the media duration so the cue also works with replacement edits.
    const cuePrize=()=>{
      if(next!=='reveal'||stage!=='draw'||layer.classList.contains('oc-prize-appearing'))return;
      const duration=video.duration;
      if(Number.isFinite(duration)&&duration>0 && video.currentTime>=Math.max(0,duration-prizeLead())){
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
    video.play().catch(()=>{const bar=$('.oc-cinema-bottom',layer);if(bar)bar.innerHTML='<button type="button" class="oc-cinema-cta" data-action="resume">PLAY ANIMATION ▶</button>'});
  }
  // V9: no six-digit verification code. Email alone does not prove ownership.
  async function entry(form){
    const data=new FormData(form);email=String(data.get('email')||'').trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){state.error='Please enter a valid email address.';render();return}
    const consent=data.get('consent')==='on';
    if(config.demo){
      const prior=localWinners()[email];
      if(prior)stageTo('played');else stageTo('intro');
      return;
    }
    try {
      state.busy=true;state.error='';render();
      const result=await api('enter-direct',{email,consent});
      state.busy=false;sessionToken=result.token||'';
      if(result.status==='already_played'){stageTo('played');}
      else if(result.status==='pending_optin'){stageTo('pending');}
      else if(result.status==='not_subscribed'){
        stageTo('invite');state.error='This email is not subscribed. Tick the sign-up box to join and play.';render();
      }
      else if(result.status==='ready')stageTo('intro');
      else throw new Error('Unable to check eligibility. Please try again.');
    } catch(err){fail(err)}
  }
  async function check(){try{state.busy=true;render();const result=await api('eligibility',{token:sessionToken});state.busy=false;
    if(result.status==='ready')stageTo('intro');else if(result.status==='already_played')stageTo('played')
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
  async function launch(){if(config.demo){const tiers=[['10% OFF',6000],['15% OFF',2500],['20% OFF',1200],['30% OFF',290],['75% OFF',10]];let r=Math.floor(Math.random()*10000);let label=tiers[0][0];for(const [tier,w] of tiers){if(r<w){label=tier;break}r-=w}prize={label,code:'DEMO-'+Math.random().toString(36).slice(2,10).toUpperCase()};saveDemo(email,prize);stageTo('draw');return}
    try{state.busy=true;const result=await api('claim',{token:sessionToken});state.busy=false;if(result.alreadyPlayed&&!result.prize){stageTo('played');return;}prize=result.prize;stageTo('draw')}
    catch(err){fail(err)}}
  function copy(){if(!prize)return;const text=prize.code;navigator.clipboard?.writeText(text).then(()=>{const btn=$('[data-action="copy"]',root);if(btn)btn.textContent='COPIED ✓'}).catch(()=>{state.error='Copy was blocked. Select the code above to copy it manually.';render()})}
  function shop(){if(config.demo){state.error='This is only a preview: no live discount has been created.';render();return}if(prize?.code)location.href=`/discount/${encodeURIComponent(prize.code)}?redirect=%2Fcollections%2Fall`}
  root.addEventListener('submit',event=>{event.preventDefault();if(event.target.id==='oc-entry-form')entry(event.target)});
  root.addEventListener('click',event=>{
    const node=event.target.closest('[data-action]');if(!node)return;
    const action=node.dataset.action;
    if(action==='close')close();
    if(action==='back')stageTo('invite');if(action==='check')check();if(action==='launch'&&!state.busy)pressLaunch();
    if(action==='copy')copy();if(action==='shop')shop();if(action==='skip')stageTo(stage==='intro'?'ready':'reveal');
    if(action==='resume')currentVideo?.play().catch(()=>stageTo(stage==='intro'?'ready':'reveal'));
  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!root.hidden)close()});
  async function init(){
    if(config.demo){if(config.startAt==='button'){email='button-preview@onboard.test';stage='ready';}show();return}
    if(window.Shopify?.designMode&&!config.preview)return;
    if(hasDismissed()&&!config.preview)return;
    try{const result=await api('status');if(result.active||config.preview)show()}catch(err){console.warn('[Onboard Claw] status failed',err)}
  }
  if(config.demo){window.OnboardClawPreview={setCopy(updates){for(const k of ['inviteKicker','inviteHeading','inviteBody','inviteCta','inviteMicro'])if(typeof updates[k]==='string')config[k]=updates[k];if(stage==='invite')render();},showInvite(){stageTo('invite');}};}
  init();
})();
