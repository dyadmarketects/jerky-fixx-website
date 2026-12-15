/* Jerky Fixx interior 3D hero (used on /jerky/). The same look as the home hero (jerky rises with a 360 twist, the
   ingredients erupt and hover) without the home page's loading screen, scroll pinning or lime takeover.
   Light on purpose: 6 models, renders only while the hero is on screen, compiles shaders before the intro starts,
   and drops resolution on slow devices. Phones on Save Data or a slow connection get the still photo instead. */
import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";

const host=document.getElementById("jhero"),canvas=document.getElementById("jstage");
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
const conn=navigator.connection||{};
const slow=conn.saveData||/(^|-)2g|3g/.test(conn.effectiveType||"");
const head=document.querySelector(".site-head");
const setHead=()=>document.documentElement.style.setProperty("--headH",(head?head.offsetHeight:80)+"px");
setHead();addEventListener("resize",setHead);

function fallback(){document.documentElement.classList.add("no-webgl");if(canvas)canvas.remove();}

let renderer=null;
if(!host||!canvas||slow)fallback();
else{try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:"high-performance"});}catch(e){fallback();}}

if(renderer){
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(35,1,.1,100);camera.position.set(0,0,10);
  let VW=1,VH=1,mobile=false,dprScale=1,W=1,H=1;
  function resize(){
    W=host.clientWidth;H=host.clientHeight;mobile=innerWidth<820;
    renderer.setPixelRatio(Math.max(Math.min(1,devicePixelRatio),Math.min(devicePixelRatio,(mobile?1.5:1.6)*dprScale)));
    renderer.setSize(W,H,false);camera.aspect=W/H;camera.updateProjectionMatrix();
    VH=2*10*Math.tan(THREE.MathUtils.degToRad(17.5));VW=VH*camera.aspect;
  }
  resize();addEventListener("resize",resize);
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NeutralToneMapping;
  const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.75;
  scene.add(new THREE.HemisphereLight(0xffffff,0x5a1060,.9));
  const key=new THREE.DirectionalLight(0xffffff,2.2);key.position.set(3,4,6);scene.add(key);
  const r1=new THREE.PointLight(0xff66c4,40,30);r1.position.set(-5,2,2);scene.add(r1);
  const r2=new THREE.PointLight(0xF088F2,26,30);r2.position.set(5,-2,3);scene.add(r2);

  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  function norm(g){const o=g.scene,box=new THREE.Box3().setFromObject(o),s=box.getSize(new THREE.Vector3()),c=box.getCenter(new THREE.Vector3());
    o.position.sub(c);const k=1/Math.max(s.x,s.y,s.z);
    o.traverse(m=>{if(m.isMesh){const mt=m.material;if(mt.normalMap)mt.normalMapType=THREE.ObjectSpaceNormalMap;mt.envMapIntensity=1;}});
    const out=new THREE.Group(),inner=new THREE.Group();inner.add(o);inner.scale.setScalar(k);out.add(inner);return out;}
  const NAMES=["jerky","chile","garlic","lime","cheeto","taki"],BASE={};
  /* same resting spots as the home hero, using only these models */
  const SPOTS=[["chile",-.40,.17,.5,.36],["garlic",-.53,.05,.8,.17],["lime",-.29,-.2,1.3,.42],["cheeto",.29,.03,.8,.34],["taki",-.56,-.21,.7,.17],
    ["garlic",.15,-.43,1.1,.26],["cheeto",-.13,.41,-.9,.24],["taki",.21,.31,-1.0,.22],["cheeto",.46,-.37,-.4,.22],["taki",-.23,-.46,-.3,.2],["cheeto",-.34,.43,-.6,.2],["taki",.05,.48,-1.1,.18]];
  let jerky=null;const items=[];
  const clamp01=x=>Math.min(1,Math.max(0,x)),lerp=THREE.MathUtils.lerp;
  const easeOutBack=x=>{const c1=1.5,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2);};
  const out3=x=>1-Math.pow(1-x,3),out2=x=>1-Math.pow(1-x,2);
  function place(o,x,y,z,s){o.position.set(x,y,z);o.scale.setScalar(Math.max(s,1e-4));o.visible=s>.002;}
  /* keep the floating pieces from overlapping each other or the jerky slab */
  function resolve(L,box){for(let k=0;k<4;k++){for(let i=0;i<L.length;i++){const a=L[i];if(a.r<=0)continue;
    for(let j=i+1;j<L.length;j++){const b=L[j];if(b.r<=0)continue;let dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=Math.hypot(dx,dy,dz);const m=a.r+b.r;
      if(d<m){if(d<1e-4){dx=1;dy=0;dz=0;d=1;}const q=(m-d)/2/d;a.x-=dx*q;a.y-=dy*q;a.z-=dz*q;b.x+=dx*q;b.y+=dy*q;b.z+=dz*q;}}
    const cx=Math.min(box.x+box.hx,Math.max(box.x-box.hx,a.x)),cy=Math.min(box.y+box.hy,Math.max(box.y-box.hy,a.y)),cz=Math.min(box.z+box.hz,Math.max(box.z-box.hz,a.z));
    let dx=a.x-cx,dy=a.y-cy,dz=a.z-cz,d=Math.hypot(dx,dy,dz);
    if(d<1e-4){a.z=box.z+(a.z>=box.z?1:-1)*(box.hz+a.r);}else if(d<a.r){const q=(a.r-d)/d;a.x+=dx*q;a.y+=dy*q;a.z+=dz*q;}}}}

  Promise.all(NAMES.map(n=>loader.loadAsync("/models/"+n+".glb").then(g=>{BASE[n]=norm(g);}).catch(e=>console.warn("model",n,e)))).then(async()=>{
    if(!BASE.jerky)return fallback();
    jerky=BASE.jerky;scene.add(jerky);
    SPOTS.forEach(([n,dx,dy,dz,sz],i)=>{if(!BASE[n])return;const o=BASE[n].clone(true);scene.add(o);
      items.push({o,i,dx,dy,dz,sz,delay:.08+((i*.37)%1)*.5,spin:new THREE.Vector3(.15+Math.random()*.25,.25+Math.random()*.35,.08+Math.random()*.15).multiplyScalar(Math.random()<.5?-1:1)});});
    /* compile shaders and upload textures before anything moves, so the intro never stalls */
    try{if(renderer.compileAsync)await renderer.compileAsync(scene,camera);else renderer.compile(scene,camera);}catch(_){}
    const seen=new Set();scene.traverse(o=>{if(!o.material)return;(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{for(const k in m){const v=m[k];if(v&&v.isTexture&&!seen.has(v)){seen.add(v);try{renderer.initTexture(v);}catch(_){}}}});});
    start=performance.now();host.classList.add("j3d-on");
    if(onScreen)requestAnimationFrame(frame);
  });

  let start=0,onScreen=true,running=false,last=0;
  /* adaptive quality: drop the canvas shadow first, then render fewer pixels if frames run slow */
  let fAcc=0,fN=0,fHold=0;
  function adapt(now,d){if(d>0&&d<250){fAcc+=d;fN++;}if(fN<45||now<fHold)return;const avg=fAcc/fN;fAcc=fN=0;if(avg<=22)return;fHold=now+1500;
    if(!host.classList.contains("lowfx")){host.classList.add("lowfx");return;}if(renderer.getPixelRatio()>1.01){dprScale=Math.max(.5,dprScale*.8);resize();}}
  function frame(now){
    running=false;if(!onScreen||document.hidden||!jerky)return;
    const d=last?now-last:16;last=now;adapt(now,d);
    const el=(now-start)/1000,t=now/1000;
    const I=reduce?1:out3(clamp01(el/2.4)),E=reduce?1:out2(clamp01((el-.9)/2.8));
    if(E>=1&&!host.classList.contains("intro-done"))host.classList.add("intro-done");
    /* gentle drift as the hero scrolls away */
    const r=host.getBoundingClientRect(),P=clamp01(-r.top/Math.max(1,r.height));
    const js=mobile?VH*.66:VH*1.2,jx=mobile?0:VW*.23,jy=mobile?-VH*.18:(VH*.5-VH*.02)-js*.5,bob=Math.sin(t*1.1)*VH*.01;
    place(jerky,jx,lerp(-VH*1.1,jy,I)+bob+P*VH*.25,0,js*lerp(.35,1,I));
    jerky.rotation.set(0,Math.sin(t*.5)*.12,(1-I)*-Math.PI*2-.04);
    const xK=mobile?VW*.46/.56:VH,yK=mobile?VH*.6:VH,sK=mobile?.62:1,th=P*Math.PI*.5,L=[];
    for(const it of items){
      const e=reduce?1:easeOutBack(clamp01((E*1.5-it.delay)/.6));
      const rx=it.dx*xK,ry=it.dy*yK+Math.sin(t*1.2+it.i*1.7)*VH*.01,rz=it.dz;
      let x=jx+rx*Math.cos(th)+rz*Math.sin(th)*.6,y=jy+ry+P*VH*.15,z=-rx/VH*2.2*Math.sin(th)+rz*Math.cos(th);
      x=lerp(jx+rx*.4,x,e);y=lerp(-VH*.78,y,e);z=lerp(0,z,e);
      const sc=it.sz*sK*VH*clamp01(e*1.15);L.push({it,x,y,z,sc,r:sc*.47});}
    resolve(L,{x:jx,y:jerky.position.y,z:0,hx:jerky.scale.x*.27,hy:jerky.scale.x*.49,hz:jerky.scale.x*.07});
    const dt=Math.min(.05,d/1000);
    for(const q of L){place(q.it.o,q.x,q.y,q.z,q.sc);const o=q.it.o,s=q.it.spin;o.rotation.x+=s.x*dt;o.rotation.y+=s.y*dt;o.rotation.z+=s.z*dt;}
    renderer.render(scene,camera);
    if(!running){running=true;requestAnimationFrame(frame);}
  }
  /* only render while the hero is on screen */
  new IntersectionObserver(es=>{onScreen=es[0].isIntersecting;if(onScreen&&jerky&&!running){running=true;last=0;requestAnimationFrame(frame);}},{rootMargin:"80px"}).observe(host);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&onScreen&&jerky&&!running){running=true;last=0;requestAnimationFrame(frame);}});
}
