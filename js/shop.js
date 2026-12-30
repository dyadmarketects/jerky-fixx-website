/* Jerky Fixx shared shop code: flavors, cart, forms, cookie consent and header bits.
   Loaded by every page (home, cart, interior pages, blog, legal). Paths are root-absolute so it works in any folder. */

/* ======== config ======== */
/* Paste the Google Apps Script web app URL here (see backend/SETUP.md). Until then forms fall back to an email draft. */
const FORM_ENDPOINT = "https://script.google.com/macros/s/AKfycbyfya-gCc0M-n0NS9uyxu2yrDhKvfiqastBYMOBVLC4QVR02kXjqnRKjsl-rr6PtdGD/exec";
const GA_ID = "G-YHW42JGBYS"; /* Google Analytics 4 (jerkyfixx.com web stream); only loads after cookie consent */
const RECIPIENTS = "jerkyfixx@gmail.com,dyadmarketects@gmail.com";

/* ======== refresh starts at the top ========
   Browsers put you back where you were when you reload. On a reload we jump to the top instead
   (the home page has its own version of this in index.html). Back and forward still restore your spot. */
(function(){
  if(location.pathname==="/"||location.pathname==="/index.html"||!("scrollRestoration" in history))return;
  let reload=false;
  try{const n=performance.getEntriesByType("navigation")[0];reload=n?n.type==="reload":performance.navigation.type===1;}catch(_){}
  if(!reload)return;
  history.scrollRestoration="manual";
  const top=()=>scrollTo(0,0);
  top();addEventListener("DOMContentLoaded",top);addEventListener("load",()=>{top();requestAnimationFrame(top);});
  addEventListener("pagehide",()=>{try{history.scrollRestoration="auto";}catch(_){}});
})();

/* ======== flavors ======== */
const slug=s=>s.toLowerCase().replace(/&/g,"and").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const FLAVORS=[
 ["X-Hot Green",5,"Our hottest green chile jerky. Green chile heat stacked on more green chile for the fiends who like it loud.",1],
 ["Green",3,"Classic New Mexico green chile carne seca. Earthy, bright and just the right burn."],
 ["Red",3,"Red chile beef jerky with deep, smoky New Mexico red chile flavor."],
 ["X-Mas",3,"Can't choose? Red and green chile together, Christmas style, the way New Mexico does it."],
 ["Lemon Pepper Green",3,"Zesty lemon pepper meets green chile heat. Bright, peppery and hard to put down."],
 ["Garlic Parm Green",3,"Savory garlic and parmesan with a green chile kick."],
 ["Green Chili Ranch",2,"Cool ranch seasoning with a mellow green chile warmth."],
 ["Honey Teriyaki Green",2,"Sweet honey teriyaki with a little green chile bite on the finish."],
 ["Mango Habanero",4,"Sweet mango up front, slow habanero burn on the way out.",1],
 ["Asian Zing",2,"Savory, tangy and a little sweet with an Asian inspired zing."],
 ["Takis",4,"Rolled chile lime crunch flavor on thin cut carne seca. Sour, spicy and gone way too fast.",1],
 ["Hot Cheetos",4,"Red hot cheeto dust packed into every strip. Your fingers will be red and you won't care.",1],
 ["Hot Mamma",4,"A hot one for the heat chasers. Bold red chile spice with a serious kick."],
 ["Hot Mamma Cheeto",5,"Hot Mamma heat plus hot cheeto dust. Double trouble for spice fiends."],
 ["Hot Cheeto Pickle",3,"Dill pickle tang meets hot cheeto heat. It sounds wild. It sells out anyway.",1],
 ["Salt",0,"Simple, beefy and clean. Just meat and salt for the purists."],
 ["Salt x Pepper",1,"The classic pair. Salt and cracked black pepper on thin cut beef."],
 ["X-Hot Green Chili Lime Salt",5,"X-Hot green chile with lime and a hit of salt. Tangy, salty, very hot."],
 ["Lemon Pepper",1,"Bright lemon and cracked black pepper. A classic that never gets old.",1],
 ["Garlic",0,"Garlic lovers only. Big savory garlic flavor with zero heat."],
 ["Garlic Parm",0,"Roasted garlic and nutty parmesan. Mellow on the heat, loud on the flavor.",1],
 ["Teriyaki",0,"Savory teriyaki glaze on tender, thin cut beef."],
 ["Honey Teriyaki",0,"Sweet, sticky and savory. The gateway flavor for the kids and the grandmas.",1],
 ["Pickle",1,"Tangy dill pickle jerky. Sour, salty and weirdly addictive."],
 ["Tajin Limon",2,"Chile lime Tajin style seasoning with a bright limon finish."]
].map(([n,h,d,top,ph],i)=>({n,h,d,top:!!top,i,s:slug(n),img:ph||"/img/flavors/"+slug(n)+".webp"}));
const BYSLUG=Object.fromEntries(FLAVORS.map(f=>[f.s,f]));
const PRICE={Small:7,Large:20};
const TOPN=["X-Hot Green","Hot Cheetos","Garlic Parm","Takis","Honey Teriyaki","Mango Habanero","Hot Cheeto Pickle","Lemon Pepper"];
const TOPM={"X-Hot Green":["chile","lime","chile","chile","lime","chile","lime","chile"],"Hot Cheetos":["cheeto","cheeto","cheeto","cheeto","cheeto","cheeto","cheeto","cheeto"],"Garlic Parm":["garlic","parmesan","garlic","parmesan","garlic","parmesan","garlic"],"Takis":["taki","taki","lime","taki","taki","taki","lime","taki"],"Honey Teriyaki":["teriyaki","teriyaki","teriyaki","teriyaki","teriyaki"],"Mango Habanero":["mango","chile","mango","chile","mango","chile","mango","chile"],"Hot Cheeto Pickle":["cheeto","pickles","cheeto","cheeto","pickles","cheeto","cheeto","pickles"],"Lemon Pepper":["lemonpepper","lemon","lemon","lemonpepper","lemon","lemon","lemonpepper"]};
const TOP=TOPN.map(n=>{const f=FLAVORS.find(x=>x.n===n);return {n,heat:f.h,d:f.d,s:f.s,img:f.img,m:TOPM[n]};});
const podHTML=h=>Array.from({length:5},(_,i)=>`<span class="pod${i<h?" on":""}"></span>`).join("");
const bucket=h=>h<=1?"mild":h<=3?"med":h===4?"hot":"xhot";
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};

/* ======== cart (one cart shared by the menu, the contact form and the cart page) ======== */
const Cart={items:store.get("jf_cart",[]).filter(x=>BYSLUG[x.s]&&PRICE[x.size]),subs:[],
  on(f){this.subs.push(f);},
  save(){store.set("jf_cart",this.items);this.subs.forEach(f=>f());},
  add(s,size,qty,quiet){qty=Math.max(1,qty|0);const it=this.items.find(x=>x.s===s&&x.size===size);if(it)it.qty=Math.min(99,it.qty+qty);else this.items.push({s,size,qty});this.save();
    const c=document.getElementById("cartCount");if(c){c.classList.remove("bump");void c.offsetWidth;c.classList.add("bump");}
    if(!quiet)toast(`${qty} × ${BYSLUG[s].n} (${size}) added`,true);},
  set(i,q){if(!this.items[i])return;if(q<=0)this.items.splice(i,1);else this.items[i].qty=Math.min(99,q);this.save();},
  setSize(i,size){const it=this.items[i];if(!it||it.size===size)return;const dup=this.items.findIndex((x,k)=>k!==i&&x.s===it.s&&x.size===size);if(dup>-1){this.items[dup].qty+=it.qty;this.items.splice(i,1);}else it.size=size;this.save();},
  clear(){this.items=[];this.save();},
  total(){return this.items.reduce((a,x)=>a+PRICE[x.size]*x.qty,0)},
  count(){return this.items.reduce((a,x)=>a+x.qty,0)},
  lines(){return this.items.map(x=>({name:BYSLUG[x.s].n,size:x.size,qty:x.qty,price:PRICE[x.size]*x.qty}))}};
function updateBadge(){const n=Cart.count();document.querySelectorAll("[data-cart-n]").forEach(e=>{e.hidden=!n;e.textContent=n;});const c=document.getElementById("cartCount");if(!c)return;c.hidden=!n;c.textContent=n;}
Cart.on(updateBadge);
addEventListener("storage",e=>{if(e.key==="jf_cart"){Cart.items=store.get("jf_cart",[]);Cart.subs.forEach(f=>f());}});
let toastT;
function toast(msg,link){let t=document.getElementById("toast");if(!t){t=document.createElement("div");t.id="toast";t.className="toast";t.setAttribute("role","status");document.body.appendChild(t);}
  t.innerHTML=esc(msg)+(link?' <a href="/cart.html">View cart</a>':"");t.classList.add("on");clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove("on"),link?3600:2400);}

/* ======== forms → Apps Script (emails both inboxes + Google Sheet) ======== */
const loadedAt=Date.now();
const addrOf=fd=>`${String(fd.street||"").trim()}${String(fd.apt||"").trim()?", "+String(fd.apt).trim():""}\n${String(fd.city||"").trim()}, ${String(fd.state||"NM").trim().toUpperCase()} ${String(fd.zip||"").trim()}`;
function itemsText(items){return items.map(x=>`${x.qty} × ${x.name} (${x.size}) $${x.price}`).join("\n");}
async function sendForm(data){
  data.page=location.href;data.t=String(Date.now()-loadedAt);
  if(!FORM_ENDPOINT){
    const subj={order:"New order",contact:"Question",vip:"VIP Club signup",events:"Event alerts signup"}[data.form]||"Website message";
    let body=`Name: ${data.name||""}\nEmail: ${data.email||""}\nPhone: ${data.phone||""}\n`;
    if(data.address)body+=`Deliver to:\n${data.address}\n`;
    if(data.items){body+=`\nItems:\n${itemsText(JSON.parse(data.items))}\nTotal: $${data.total}\n`;}
    if(data.message)body+=`\nMessage:\n${data.message}\n`;
    location.href=`mailto:${RECIPIENTS}?subject=${encodeURIComponent(subj+(data.name?": "+data.name:""))}&body=${encodeURIComponent(body)}`;
    return {ok:true,fallback:true};
  }
  const body=new URLSearchParams(data);
  try{const r=await fetch(FORM_ENDPOINT,{method:"POST",body});return await r.json().catch(()=>({ok:true}));}
  catch(e){try{await fetch(FORM_ENDPOINT,{method:"POST",mode:"no-cors",body});return {ok:true};}catch(_){return {ok:false};}}
}
/* build(fd) returns the payload, or {error:"..."} to show a message, or null to stop quietly */
function bindForm(id,build,done){
  const f=document.getElementById(id);if(!f)return;const msg=f.querySelector(".form-msg");
  if(!msg.id)msg.id=id+"Msg";
  const clearInvalid=()=>f.querySelectorAll('[aria-invalid="true"]').forEach(x=>{x.removeAttribute("aria-invalid");x.removeAttribute("aria-describedby");});
  f.addEventListener("input",e=>{if(e.target.getAttribute&&e.target.getAttribute("aria-invalid")==="true"){e.target.removeAttribute("aria-invalid");e.target.removeAttribute("aria-describedby");}});
  f.addEventListener("submit",async e=>{e.preventDefault();msg.classList.remove("err");clearInvalid();
    const fd=Object.fromEntries(new FormData(f).entries());
    /* show the message, flag the field it is about and move focus there so keyboard and screen reader users land on it */
    const FIELD={name:/your name/i,email:/valid email/i,phone:/phone number/i,street:/delivery address/i,zip:/ZIP/,consent:/robot/i,message:/question/i};
    const fail=t=>{msg.classList.add("err");msg.textContent=t;let k=Object.keys(FIELD).find(k=>FIELD[k].test(t));
      if(k==="street"&&String(fd.street||"").trim()&&!String(fd.city||"").trim())k="city";
      const el=k&&f.querySelector('[name="'+k+'"]');
      if(el){el.setAttribute("aria-invalid","true");el.setAttribute("aria-describedby",msg.id);try{el.focus({preventScroll:false});}catch(_){}}
      else{const c=f.querySelector("#c-flavor,#ca-flavor");if(c&&/flavor/i.test(t))c.focus();}};
    if(fd.hp)return;
    if(f.querySelector('[name="name"][required]')&&!String(fd.name||"").trim())return fail("Add your name so we know who to holler at.");
    if(!/^\S+@\S+\.\S+$/.test(fd.email||""))return fail("Add a valid email so we can get back to you.");
    if(f.querySelector('[name="phone"][required]')&&String(fd.phone||"").replace(/\D/g,"").length<7)return fail("Add a phone number so we can text you to confirm.");
    const needAddr=f.querySelector('[name="street"]')&&!(f.dataset.kind==="question");
    if(needAddr){if(!String(fd.street||"").trim()||!String(fd.city||"").trim())return fail("Add your delivery address so the dealer knows where to drop your fixx.");if(!/^\d{5}(-\d{4})?$/.test(String(fd.zip||"").trim()))return fail("Add a 5 digit ZIP code for delivery.");}
    const data=build(fd);if(!data)return;if(data.error)return fail(data.error);
    if(fd.consent!=="yes")return fail("Tick “I'm not a robot” first.");
    const btn=f.querySelector('[type="submit"]');btn.disabled=true;msg.textContent="Sending…";
    const r=await sendForm(data);btn.disabled=false;
    if(r.ok){clearInvalid();msg.textContent=r.fallback?"Your email app opened with everything filled in. Hit send and you're set.":(data.form==="order"?`Order ${data.id} is in. Your order details are in your email.`:"Got it! Check your email, the dealer will reach out soon.");f.reset();
      if(data.form==="order"&&!r.fallback){if(r.id===data.id)PayFlow.start(data);else msg.textContent=`Order sent! Watch your email for your order details. Nothing in a few minutes? Text 505-922-5683 before you pay.`;}
      done&&done(r);payLabel(f);}
    else fail("That didn't go through. Text 505-922-5683 or email jerkyfixx@gmail.com and we'll sort it out.");
  });
}
function orderPayload(fd){
  if(!Cart.items.length)return {error:"Add at least one flavor to your order first."};
  if(String(fd.phone||"").replace(/\D/g,"").length<7)return {error:"Add a phone number so the dealer can text you to confirm."};
  return {form:"order",id:newOrderId(),pay:"",local:isLocalZip(fd.zip)?"yes":"no",name:fd.name,email:fd.email,phone:fd.phone||"",address:addrOf(fd),message:fd.message||"",items:JSON.stringify(Cart.lines()),total:String(Cart.total()),consent:fd.consent,hp:""};
}

/* ======== pay online: Venmo, Cash App and Apple Pay (Apple Cash) with no processor and no fees ========
   After "Place order" the pay sheet lets the customer pick and switch freely; nothing goes to the owners until they
   tap "I sent it" (or choose drop off). Then the backend sends the ONE owner alert with the method they really used
   (or, if they never say, an alert after 10 minutes). The owners tap "Mark paid" and the customer gets a receipt.
   Venmo fills in the amount and note, Cash App fills in the amount, Apple Cash opens Messages to the shop's iPhone. */
const PAY={venmo:"Anthony-Garduno-7",venmoName:"Joseph Garduno",cashtag:"garden777420",applePhone:"5053640678",
  methods:{venmo:"Venmo",cashapp:"Cash App",applepay:"Apple Pay (Apple Cash)",dropoff:"Cash or Apple Pay at drop off"}};
/* door drop off area: Albuquerque and Rio Rancho ZIPs all start with 871 (Rio Rancho is 87124, 87144, 87174) */
const isLocalZip=z=>/^871\d\d/.test(String(z||"").trim());
const money=n=>{n=Math.round((+n||0)*100)/100;return n%1?n.toFixed(2):String(n);};
const payNote=id=>"Jerky Fixx order "+id;
const venmoURL=(amt,id)=>`https://venmo.com/${PAY.venmo}?txn=pay&amount=${money(amt)}&note=${encodeURIComponent(payNote(id))}`;
const cashURL=amt=>`https://cash.app/$${PAY.cashtag}/${money(amt)}`;
const applePhoneTxt=()=>PAY.applePhone.replace(/(\d{3})(\d{3})(\d{4})/,"$1-$2-$3");
const appleMsg=(amt,id)=>`${payNote(id)}, sending $${money(amt)} by Apple Cash`;
const appleURL=(amt,id)=>`sms:+1${PAY.applePhone}&body=${encodeURIComponent(appleMsg(amt,id))}`;
const appleQR=(amt,id)=>`SMSTO:+1${PAY.applePhone}:${appleMsg(amt,id)}`;
const isIOS=/iPhone|iPad|iPod/.test(navigator.userAgent||"")||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
function newOrderId(){const A="ACDEFGHJKMNPQRTUVWXY34679",r=new Uint8Array(5);
  try{crypto.getRandomValues(r);}catch(_){for(let i=0;i<5;i++)r[i]=Math.random()*256;}
  return "JF-"+Array.from(r,b=>A[b%A.length]).join("");}
const SHIP_DEFAULT="The Fixx Family hand delivers in Albuquerque and Rio Rancho. Shipping is available everywhere else, but additional fees may apply.";
const SHIP_OUT="That ZIP is outside our Albuquerque and Rio Rancho drop off area, so shipping costs may apply. We'll email your shipping cost and final total with pay buttons before you pay.";
/* Instagram / Facebook in-app browsers don't always hand links off to the Venmo or Cash App app */
const inApp=/Instagram|FBAN|FBAV|FB_IAB|Threads/i.test(navigator.userAgent||"");
/* keep the submit button and the shipping note in step with the ZIP and cart total */
function payLabel(f){if(!f||!f.querySelector("[data-ship-note]"))return;
  const btn=f.querySelector('[type="submit"]');
  const zip=String((f.querySelector('[name="zip"]')||{}).value||"").trim(),out=/^\d{5}/.test(zip)&&!isLocalZip(zip);
  const note=f.querySelector("[data-ship-note]"),nt=out?SHIP_OUT:SHIP_DEFAULT;if(note&&note.textContent!==nt){note.textContent=nt;note.classList.toggle("warn",out);}
  if(f.dataset.kind==="question")return;
  const n=Cart.total(),now=!out&&n>0;
  if(btn&&btn.firstChild&&btn.firstChild.nodeType===3)btn.firstChild.textContent=now?`Place order & pay $${money(n)} `:(f.id==="contactForm"?"Send order ":"Place order ");}
function bindPayPick(){document.querySelectorAll("form [data-ship-note]").forEach(p=>{const f=p.closest("form");
  ["change","input"].forEach(ev=>f.addEventListener(ev,e=>{if(e.target.name==="zip"||e.target.name==="kind")payLabel(f);}));
  Cart.on(()=>payLabel(f));payLabel(f);});}

const PayFlow={key:"jf_order",el:null,last:null,
  get(){const o=store.get(this.key,null);return o&&o.id&&Date.now()-o.ts<3*864e5?o:null;},
  put(o){store.set(this.key,o);this.chip();},
  start(d){let items=[];try{items=JSON.parse(d.items);}catch(_){}
    const o={id:d.id,total:+d.total,pay:"venmo",local:d.local==="yes",email:d.email,name:d.name,items,ts:Date.now(),status:"new"};
    this.put(o);this.open();},
  /* tell the backend what happened (sent the money / chose drop off). This is what triggers the owners' alert. */
  async report(o,status,payer){const r=await sendForm({form:"payment",id:o.id,email:o.email,name:o.name,pay:o.pay,status,payer:payer||"",total:String(o.total),consent:"yes",hp:""});return r&&r.ok;},
  html(o){const amt="$"+money(o.total),id=esc(o.id);
    const head=`<p class="ps-kick"><span class="ps-tick" aria-hidden="true"></span>Order <b>${id}</b> is in</p>`;
    if(!o.local)return head+`<h2 id="psT">Shipping costs may apply</h2><p>You're outside our Albuquerque and Rio Rancho drop off area. We'll email your shipping cost and final total with one tap pay buttons. Nothing to pay yet.</p><p class="ps-fine">Your order details are in your email (${esc(o.email)}).</p><button class="pill pill-lime wide" type="button" data-ps="close">Sounds good</button>`;
    if(o.status==="sent")return head+`<h2 id="psT">Thanks, we'll take it from here</h2><p>We let the Fixx Family know you sent ${amt} by ${esc(PAY.methods[o.pay]||"")}. We'll email you a receipt as soon as it lands, then your dealer texts you to set up drop off and sends a photo once it's delivered.</p>${o.err?`<p class="ps-fine">Our note didn't go through, but no worries. Text ${id} to <a href="sms:+15059225683">505-922-5683</a> so we know it's coming.</p>`:""}<button class="pill pill-lime wide" type="button" data-ps="close">Done</button><button class="ps-link" type="button" data-ps="redo">Paid a different way? Fix it</button>`;
    if(o.pay==="dropoff")return head+`<h2 id="psT">Pay ${amt} at drop off</h2><p>Got it. Have cash or Apple Pay ready when your dealer drops off your order. They'll text you first to set up a time.</p>${o.err?`<p class="ps-fine">Our note didn't go through. Text ${id} to <a href="sms:+15059225683">505-922-5683</a> so we know you're paying at drop off.</p>`:""}<p class="ps-or">Rather pay now?</p><div class="ps-alt ps-alt3"><button class="pill pill-light" type="button" data-ps="pay" data-m="venmo">Venmo</button><button class="pill pill-light" type="button" data-ps="pay" data-m="cashapp">Cash App</button><button class="pill pill-light" type="button" data-ps="pay" data-m="applepay">Apple Pay</button></div><button class="pill pill-lime wide" type="button" data-ps="close">Done</button>`;
    const m=o.pay,desk=matchMedia("(hover:hover) and (pointer:fine)").matches&&innerWidth>820;
    const seg=`<div class="ps-seg ps-seg3" role="group" aria-label="Pay with">${["venmo","cashapp","applepay"].map(k=>`<button type="button" data-ps="pay" data-m="${k}" aria-pressed="${m===k}">${k==="applepay"?"Apple Pay":PAY.methods[k]}</button>`).join("")}</div>`;
    const qr=(data,label,note)=>`<div class="ps-qr"><div class="ps-qr-img" data-qr="${esc(data)}" role="img" aria-label="${esc(label)}"></div><p class="ps-fine">${note}</p></div>`;
    const warn=app=>inApp?`<p class="ps-fine ps-warn">In Instagram or Facebook? If ${app} doesn't open, tap ⋯ and choose Open in browser, or use the pay info in your order email.</p>`:"";
    let step1="",who="";
    if(m==="venmo"){const url=venmoURL(o.total,o.id);who="Venmo";
      step1=`<a class="ps-go venmo" href="${url}" target="_blank" rel="noopener" data-ps="go">Pay ${amt} on Venmo <span aria-hidden="true">↗</span></a>
<p class="ps-fine">Opens Venmo with ${amt} and your order number already filled in. It shows <b>${esc(PAY.venmoName)}</b> (@${esc(PAY.venmo)}), that's us.</p>${warn("Venmo")}${desk?qr(url,"QR code for the Venmo payment","Rather use your phone? Scan this with your phone's camera."):""}`;}
    else if(m==="cashapp"){const url=cashURL(o.total);who="Cash App";
      step1=desk?`<p class="ps-fine">Cash App payments go through on your phone, not your computer. Scan this with your phone's camera and Cash App opens with <b>${amt}</b> to <b>$${esc(PAY.cashtag)}</b> (${esc(PAY.venmoName)}) filled in.</p>
<div class="ps-qr ps-qr-big"><div class="ps-qr-img" data-qr="${esc(url)}" role="img" aria-label="QR code that opens Cash App to pay ${esc(PAY.cashtag)}"></div><div class="ps-qr-note"><span>Cash App asks for a note. Type</span><b class="ps-code">${id}</b><span>No worries if you skip it, just tell us your Cash App name below.</span></div></div>
<p class="ps-fine">Want to pay right here on your computer? <button type="button" class="ps-inline" data-ps="pay" data-m="venmo">Use Venmo instead</button></p>`
:`<a class="ps-go cash" href="${url}" target="_blank" rel="noopener" data-ps="go">Pay ${amt} on Cash App <span aria-hidden="true">↗</span></a>
<p class="ps-fine">Opens Cash App with ${amt} to <b>$${esc(PAY.cashtag)}</b> (${esc(PAY.venmoName)}) filled in. Cash App asks for a note: we copy your order number when you tap, so just paste it there.</p><p class="ps-copy"><b>${id}</b><button type="button" class="pill pill-light" data-ps="copy">Copy</button></p><p class="sr-only" aria-live="polite" data-ps-live></p>${warn("Cash App")}`;}
    else{who="Apple Cash";const num=applePhoneTxt();
      const how=`<ol class="ps-how"><li>Messages opens to <b>${num}</b> (the Fixx Family) with your order number typed in.</li><li>Tap <b>+</b> next to the message box, then <b>Apple Cash</b>.</li><li>Type <b>${amt}</b> and tap Send.</li></ol>`;
      step1=isIOS?`<a class="ps-go apple" href="${appleURL(o.total,o.id)}" data-ps="go"><span aria-hidden="true"></span> Pay ${amt} with Apple Cash</a>${how}${warn("Messages")}`
        :desk?`<p class="ps-fine">Apple Pay to a person goes through Apple Cash in Messages on your iPhone. Scan this with your iPhone camera to open Messages with your order number typed in.</p>${qr(appleQR(o.total,o.id),"QR code that opens Messages to "+num,"Then tap <b>+</b>, choose <b>Apple Cash</b>, type <b>"+amt+"</b> and send.")}`
        :`<p class="ps-fine">Apple Pay to a person works through Apple Cash on an iPhone. On an iPhone, text <b>${num}</b>, tap <b>+</b>, choose <b>Apple Cash</b> and send <b>${amt}</b> with <b>${id}</b> in the message. Not on an iPhone? <button type="button" class="ps-inline" data-ps="pay" data-m="venmo">Use Venmo</button> or <button type="button" class="ps-inline" data-ps="pay" data-m="cashapp">Cash App</button>.</p>`;}
    return head+`<h2 id="psT">Almost done! Pay <span>${amt}</span></h2>${seg}
<p class="ps-fine ps-switch">Pick any way you like and switch anytime. We only tell the Fixx Family how you paid once you tap "I sent it".</p>
<ol class="ps-steps"><li>${step1}</li>
<li><form class="ps-sent" data-ps="sentform"><label for="psPayer">Sent it? Tell us the name on your ${who} so we can match it fast <small>(${m==="venmo"?"optional":"helps a lot"})</small></label><input id="psPayer" name="payer" autocomplete="name" maxlength="80" placeholder="Name on your ${who}"><button class="pill pill-lime wide" type="submit">I sent ${amt}</button></form></li></ol>
<button class="ps-link" type="button" data-ps="dropoff">I'd rather pay cash or Apple Pay at drop off</button>
<p class="ps-fine">Your order details are in your email (${esc(o.email)}). Questions? Text <a href="sms:+15059225683">505-922-5683</a>.</p>`;},
  open(){const o=this.get();if(!o)return;this.last=document.activeElement;
    if(!this.el){const d=document.createElement("div");d.className="paysheet";d.setAttribute("role","dialog");d.setAttribute("aria-modal","true");d.setAttribute("aria-labelledby","psT");
      d.innerHTML='<div class="ps-card"><button class="ps-x" type="button" data-ps="close" aria-label="Close">×</button><div class="ps-body"></div></div>';document.body.appendChild(d);this.el=d;
      d.addEventListener("click",e=>this.click(e));d.addEventListener("submit",e=>this.sent(e));
      document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!d.hidden){e.preventDefault();this.close();}});
      d.addEventListener("keydown",e=>{
        if(e.key!=="Tab")return;const f=[...d.querySelectorAll("a[href],button,input")].filter(x=>x.offsetParent!==null);if(!f.length)return;
        const a=f[0],z=f[f.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}});}
    this.draw(o);this.el.hidden=false;document.documentElement.classList.add("ps-open");
    const c=document.querySelector(".ps-chip");if(c)c.hidden=true;
    requestAnimationFrame(()=>{this.el.classList.add("on");const t=this.el.querySelector(".ps-go,.ps-body .pill-lime");(t||this.el.querySelector(".ps-x")).focus({preventScroll:true});});},
  draw(o){const b=this.el.querySelector(".ps-body");b.innerHTML=this.html(o);
    const q=b.querySelector("[data-qr]");if(q)loadQR().then(()=>{try{const g=qrcode(0,"M");g.addData(q.dataset.qr);g.make();q.innerHTML=g.createSvgTag({cellSize:4,margin:2,scalable:true});}catch(_){q.closest(".ps-qr").remove();}}).catch(()=>q.closest(".ps-qr").remove());},
  close(){if(!this.el||this.el.hidden)return;this.el.classList.remove("on");this.el.hidden=true;document.documentElement.classList.remove("ps-open");this.chip();
    try{(this.last&&this.last.isConnected?this.last:document.body).focus({preventScroll:true});}catch(_){}},
  copy(o,btn){const done=()=>{const l=this.el&&this.el.querySelector("[data-ps-live]");if(l)l.textContent=`Copied ${o.id}`;if(btn){btn.textContent="Copied";setTimeout(()=>{if(btn.isConnected)btn.textContent="Copy";},1600);}};
    const old=()=>{try{const t=document.createElement("textarea");t.value=o.id;t.setAttribute("readonly","");t.style.cssText="position:fixed;opacity:0;top:0";this.el.appendChild(t);t.select();t.setSelectionRange(0,99);if(document.execCommand("copy"))done();t.remove();}catch(_){}};
    try{if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(o.id).then(done,old);else old();}catch(_){old();}},
  click(e){const t=e.target.closest("[data-ps]");if(!t)return;const o=this.get();if(!o)return this.close();const a=t.dataset.ps;
    if(a==="close")return this.close();
    if(a==="copy")return this.copy(o,t);
    if(a==="go"){if(o.pay==="cashapp")this.copy(o,this.el.querySelector('[data-ps="copy"]'));this.el.classList.add("went");return;}
    if(a==="redo"){o.status="new";o.err=false;this.put(o);this.draw(o);const g=this.el.querySelector(".ps-seg button");if(g)g.focus();return;}
    if(a==="pay"){o.pay=t.dataset.m;if(o.status==="dropoff"){o.status="new";o.err=false;}this.put(o);this.draw(o);const g=this.el.querySelector(".ps-go")||this.el.querySelector(`[data-m="${o.pay}"]`);if(g)g.focus();return;}
    if(a==="dropoff"){o.pay="dropoff";o.status="dropoff";this.put(o);this.draw(o);this.report(o,"dropoff").then(ok=>{if(!ok){o.err=true;this.put(o);this.draw(o);}});const d=this.el.querySelector(".ps-body .pill-lime");if(d)d.focus();}},
  async sent(e){e.preventDefault();const o=this.get();if(!o)return;const f=e.target,btn=f.querySelector("button");btn.disabled=true;btn.textContent="Sending…";
    const payer=String(f.payer.value||"").trim().slice(0,80);const ok=await this.report(o,"sent",payer);
    o.status="sent";o.err=!ok;this.put(o);this.draw(o);const d=this.el.querySelector(".ps-body .pill-lime");if(d)d.focus();},
  /* small "finish paying" button for anyone who closed the sheet before paying */
  chip(){let c=document.querySelector(".ps-chip");const o=this.get();
    const show=o&&o.local&&o.status==="new"&&o.pay!=="dropoff"&&!o.chipOff&&!(this.el&&!this.el.hidden);
    if(!show){if(c)c.hidden=true;return;}
    if(!c){c=document.createElement("div");c.className="ps-chip";c.innerHTML='<button type="button" class="ps-chip-go"></button><button type="button" class="ps-chip-x" aria-label="Hide this reminder">×</button>';document.body.appendChild(c);
      c.querySelector(".ps-chip-go").addEventListener("click",()=>this.open());
      c.querySelector(".ps-chip-x").addEventListener("click",()=>{const o=this.get();if(o){o.chipOff=true;store.set(this.key,o);}c.hidden=true;});}
    c.querySelector(".ps-chip-go").textContent=`Finish paying · ${o.id} · $${money(o.total)}`;c.hidden=false;},
  init(){const o=this.get();if(!o)return;
    /* back from the payment app and the page reloaded: reopen the sheet on the order pages, otherwise show the reminder */
    const orderPage=document.body.classList.contains("cart-page")||/^\/contact\/?$/.test(location.pathname);
    if(orderPage&&o.local&&o.status==="new"&&o.pay!=="dropoff"&&Date.now()-o.ts<2*36e5)this.open();else this.chip();}};
let qrP;function loadQR(){return qrP||(qrP=new Promise((ok,no)=>{if(window.qrcode)return ok();const s=document.createElement("script");s.src="/js/vendor/qrcode.min.js";s.onload=ok;s.onerror=no;document.head.appendChild(s);}));}
window.PayFlow=PayFlow;
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&PayFlow.el&&!PayFlow.el.hidden&&PayFlow.el.classList.contains("went")){const p=PayFlow.el.querySelector("#psPayer");if(p)p.closest("li").classList.add("now");}});

/* ======== cookie consent (essential always on; analytics opt-in) ======== */
(function(){window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("consent","default",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",wait_for_update:500});})();
const JFConsent={el:document.getElementById("consent"),
  get(){return store.get("jf_consent",null)},
  save(analytics){store.set("jf_consent",{v:1,necessary:true,analytics:!!analytics,ts:new Date().toISOString()});if(this.el)this.el.hidden=true;this.apply();},
  open(){if(!this.el)return;this.el.hidden=false;document.getElementById("ccPrefs").hidden=false;const c=this.get();document.getElementById("ccAnalytics").checked=!!(c&&c.analytics);document.getElementById("ccAccept").focus();},
  apply(){const c=this.get();window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("consent","update",{analytics_storage:c&&c.analytics?"granted":"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
    if(GA_ID&&c&&c.analytics&&!window.__ga){window.__ga=1;const s=document.createElement("script");s.async=true;s.src="https://www.googletagmanager.com/gtag/js?id="+GA_ID;document.head.appendChild(s);gtag("js",new Date());gtag("config",GA_ID,{allow_google_signals:false,allow_ad_personalization_signals:false});}
    if(!(c&&c.analytics)){const h=location.hostname.replace(/^www\./,"");document.cookie.split(";").map(x=>x.trim().split("=")[0]).filter(n=>/^_ga/.test(n)).forEach(n=>["",location.hostname,"."+h].forEach(d=>{document.cookie=n+"=; Max-Age=0; path=/"+(d?"; domain="+d:"")}));}}};
window.JFConsent=JFConsent;
if(JFConsent.el){
  document.getElementById("ccAccept").addEventListener("click",()=>JFConsent.save(document.getElementById("ccPrefs").hidden?true:document.getElementById("ccAnalytics").checked));
  document.getElementById("ccReject").addEventListener("click",()=>JFConsent.save(false));
  document.getElementById("ccCustom").addEventListener("click",()=>{document.getElementById("ccPrefs").hidden=false;document.getElementById("ccAccept").textContent="Save choices";});
  const cp=document.getElementById("cookiePrefs");if(cp)cp.addEventListener("click",()=>JFConsent.open());
  if(JFConsent.get())JFConsent.apply();else{/* home page: wait until the loader is gone and the hero entrance has played, then show the cookie card */
    const show=()=>{JFConsent.el.hidden=false;};
    if(document.getElementById("boot")){const w=setInterval(()=>{if(!document.getElementById("boot")){clearInterval(w);setTimeout(show,6000);}},250);}
    else setTimeout(show,2600);}
}

/* ======== header bits: mobile nav, copy buttons, order now ======== */
(function(){
  const mnav=document.getElementById("mnav"),burger=document.getElementById("burger");
  if(mnav&&burger){const mclose=document.getElementById("mclose");
    const close=back=>{if(mnav.hidden)return;mnav.hidden=true;burger.setAttribute("aria-expanded","false");if(back)burger.focus();};
    burger.setAttribute("aria-controls","mnav");
    burger.addEventListener("click",()=>{mnav.hidden=false;burger.setAttribute("aria-expanded","true");mclose.focus();});
    mclose.addEventListener("click",()=>close(true));
    mnav.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>close(false)));
    /* keep Tab inside the open menu, Escape closes it */
    mnav.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();close(true);return;}
      if(e.key!=="Tab")return;const f=[...mnav.querySelectorAll("a[href],button")].filter(x=>x.offsetParent!==null);if(!f.length)return;
      const a=f[0],z=f[f.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}});
    addEventListener("resize",()=>{if(innerWidth>1180)close(false);});}
  document.querySelectorAll("button.copy").forEach(b=>b.addEventListener("click",()=>{const v=b.dataset.copy;try{navigator.clipboard.writeText(v).then(()=>{b.textContent="Copied";setTimeout(()=>b.textContent="Copy",1500)})}catch(_){}}));
  /* Order now always opens the jerky menu (the cart icon is right next to it) */
  updateBadge();bindPayPick();PayFlow.init();
})();

/* ======== mobile pass: bottom tab bar highlight + bottom sheet dismiss ======== */
(function(){
  const bar=document.getElementById("tabbar");
  if(bar&&!document.body.classList.contains("cart-page")&&!bar.querySelector('a[href^="#"]')){
    /* interior pages: highlight the tab whose page you are on */
    const here=location.pathname.replace(/index\.html$/,"");
    bar.querySelectorAll("a").forEach(a=>{const p=new URL(a.href,location.href).pathname;if(p!=="/"&&here.startsWith(p))a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});
  }
  else if(bar&&!document.body.classList.contains("cart-page")){
    const pairs=[[null,"home"],["menu","flavors"],["dealer","dealer"],["contact","order"]].map(([id,t])=>[id&&document.getElementById(id),bar.querySelector('[data-tab="'+t+'"]')]).filter(p=>p[1]);
    let raf=0,cur=null;
    const upd=()=>{raf=0;let act=pairs[0][1];const line=innerHeight*.5;for(const [el,a] of pairs){if(el&&el.getBoundingClientRect().top<=line)act=a;}
      if(act===cur)return;cur=act;bar.querySelectorAll("a").forEach(a=>{if(a===act)a.setAttribute("aria-current","true");else a.removeAttribute("aria-current");});};
    addEventListener("scroll",()=>{if(!raf)raf=requestAnimationFrame(upd);},{passive:true});addEventListener("resize",upd);upd();
  }
  const fd=document.getElementById("flavDetail");
  /* taps on size and qty re-render the sheet, so a tapped button can already be detached here: only close for taps that land outside it */
  if(fd){document.addEventListener("click",e=>{if(!e.target.isConnected)return;if(innerWidth<=820&&fd.classList.contains("open")&&!fd.contains(e.target)&&!e.target.closest(".ficon"))fd.classList.remove("open");});
    addEventListener("keydown",e=>{if(e.key==="Escape")fd.classList.remove("open");});}
})();
/* Jerky dropdown: tap/keyboard toggle (hover already opens it on desktop) */
(function(){document.querySelectorAll(".nav-dd").forEach(function(dd){var b=dd.querySelector(".dd-tg");if(!b)return;
 b.addEventListener("click",function(e){e.stopPropagation();var o=dd.classList.toggle("open");b.setAttribute("aria-expanded",o?"true":"false");});
 document.addEventListener("click",function(e){if(!dd.contains(e.target)){dd.classList.remove("open");b.setAttribute("aria-expanded","false");}});
 dd.addEventListener("keydown",function(e){if(e.key==="Escape"){dd.classList.remove("open");b.setAttribute("aria-expanded","false");b.focus();}});});})();
