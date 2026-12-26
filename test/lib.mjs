// manual-clock helpers: no draw loop, only the frames asked for are rendered
export const boot = async (open, preset='medium', o={}, save={}) => { const p = await open('test/blank.html', o); await p.addInitScript(([preset,save])=>{window.__manual=true; try{ localStorage.setItem('stridefire.save',JSON.stringify({...save,set:{preset,adapt:false,sens:1,invert:false,music:.5,sfx:.8,shake:1,follow:true,over:{}}})); }catch{} window.__preset=preset; window.__save=save;},[preset,save]);
 const url=p.url().replace('test/blank.html','index.html'); await p.goto(url); await p.waitForFunction('window.STRIDEFIRE&&STRIDEFIRE.SAVE',null,{timeout:60000}); await p.waitForFunction('window.__ready',null,{timeout:200000});
 await p.evaluate(()=>{const S=STRIDEFIRE; Object.assign(S.SAVE,window.__save); if(S.SAVE.set.preset!==window.__preset){S.SAVE.set.preset=window.__preset; S.api.quality();} S.SAVE.set.adapt=false;
  window.K=c=>dispatchEvent(new KeyboardEvent('keydown',{code:c,key:c,bubbles:true})); window.KU=c=>dispatchEvent(new KeyboardEvent('keyup',{code:c,key:c,bubbles:true}));
  window.tap=c=>{K(c);KU(c)}; window.run=(s,f)=>{const n=Math.round(s*60); for(let i=0;i<n;i++){ if(f&&f(i/60)) return i/60; S.sim(1/60);} return s;}; });
 return p; };
export const snap = async (p, shot, n) => { await p.evaluate('STRIDEFIRE.draw()'); await shot(p, n); };
