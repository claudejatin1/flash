export const installBot = p => p.evaluate(()=>{ const S=STRIDEFIRE,G=S.G; let hold={}; const down=c=>{if(!hold[c]){hold[c]=1;K(c)}}, up=c=>{if(hold[c]){hold[c]=0;KU(c)}}; const tap=c=>{K(c);KU(c)}; window.tap=tap;
 window.upAll=()=>{for(const c in hold)up(c)};
 window.bot=(maxT,god=true)=>{ const P=G.player,log=[]; let lo='',t=0,n=0,since=0; const face=(x,z)=>{G.cam.yaw=Math.atan2(x-P.pos.x,z-P.pos.z)}; const go=(q,dy=.2)=>{ P.place(q.x,q.y+dy,q.z,P.yaw); };
  while(t<maxT){ if(G.mode==='menu'||G.paused) break; const o=G.dir.obj+(G.dir.event?' ['+G.dir.event.name+']':''); if(o!==lo){log.push(t.toFixed(0)+' '+o);lo=o;since=0;} since+=1/60; n++; if(god)P.hp=P.maxHp;
   if(G.cine){ if(n%4===0)G.ui.advance(); upAll(); }
   else { const foes=G.combat.foes.filter(e=>!e.dead), pr=G.dir.prompt, M=G.dir.marks, ob=G.dir.obj;
    if(P.carry){ if(n%20===0){const c=P.carry; go(c.safeAt);} }
    else if(pr&&n%10===0&&pr.text!=='Set down') tap('KeyF');
    else if(/Enter the Slip/.test(ob)){ if(n%60===0)tap('KeyQ'); }
    else if(/Sprint until|sound barrier/.test(ob)){ if(!hold.KeyW){P.place(1040-1040-0+S.LAND.under.x*0+(-1040+130*9),.2,-900,0);G.cam.yaw=0;} down('KeyW');down('ShiftLeft'); }
    else if(/Jump, then/.test(ob)){upAll(); if(n%25===0)tap('Space');}
    else if(/slam the street/.test(ob)){ if(n%90===0){P.place(P.pos.x,40,P.pos.z,0);} if(n%90===20)tap('KeyX');}
    else if(/Catch the truck/.test(ob)){ const c=G.world.cars.find(c=>c.ctrl); if(c&&n%6===0){P.place(c.x+3,.1,c.z,0);face(c.x,c.z);} if(n%12===0)G.onPunch(P.pos); }
    else if(/Stop every|Stop the runaway/.test(ob)){ const r=G.dir.runaways.find(r=>r.st==='run'); if(r&&n%15===0){const c=r.c;P.place(c.x+Math.sin(c.yaw)*9,c.y+.1,c.z+Math.cos(c.yaw)*9,0);} }
    else if(foes.length&&!/Keep up|Hit every|Reach|Beat/.test(ob)){ const e=foes[0]; if(n%30===0&&Math.hypot(e.pos.x-P.pos.x,e.pos.z-P.pos.z)>2.4){P.place(e.pos.x+1.6,e.pos.y+.1,e.pos.z,0);} face(e.pos.x,e.pos.z); if(n%9===0){dispatchEvent(new MouseEvent('mousedown',{button:0}));G.input.hit.attack=1;} if(since>12&&n%30===0)e.hp-=e.max*.12; }
    else if(G.dir.gates){ const g=G.dir.gates.pts[G.dir.gates.i]; if(g&&n%20===0)go(g,.3); }
    else if(M.length&&n%20===0){ const m=M[0]; const q=m.pos; go(q,.3); if(G.dir.rubble.length)G.onPunch(P.pos); if(/Keep up/.test(ob))P.pos.x+=8; }
    else { up('KeyW');up('ShiftLeft'); } }
   try{S.sim(1/60);}catch(e){log.push('EXC '+e.stack.slice(0,400));break;} t+=1/60; if(!isFinite(P.pos.x)){log.push('NAN');break;} if(P.pos.y<-40){log.push('FELL '+P.pos.toArray().map(v=>v|0));P.place(0,1,0,0);} }
  upAll(); return {t:+t.toFixed(1),log,menu:document.querySelector('#menu h2')?.textContent,sub:document.querySelector('#menu .ch')?.textContent}; }; });
