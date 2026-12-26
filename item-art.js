/* Presentation only. Read the original PNGs without changing their files or the card boxes. */
(() => {
  'use strict';
  const itemPath = /(?:^|\/)assets\/pixels\/(stone|rune|dew|seed|wrap|cloak|compass|medal|chest)\.png$/;
  function mount(doc) {
    if (!doc || !doc.body || doc.getElementById('df-pixel-edge')) return;
    // Use continuous alpha coverage. Faint matte pixels fade out; the illustrated
    // outline retains partial coverage. Full colours and the palette are untouched.
    const defs=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    defs.setAttribute('aria-hidden','true');
    defs.style.cssText='position:absolute;left:0;top:0;width:0;height:0;pointer-events:none';
    defs.innerHTML='<defs><filter id="df-pixel-edge" color-interpolation-filters="sRGB">'+
      '<feComponentTransfer><feFuncA type="table" tableValues="0 0.004 0.018 0.05 0.1 0.174 0.27 0.39 0.5 0.61 0.73 0.826 0.9 0.95 0.982 0.996 1"/></feComponentTransfer>'+
      '</filter></defs>';
    doc.body.append(defs);
    const win=doc.defaultView;
    const items=new Set();
    const attach=img=>{
      if (!(img instanceof win.HTMLImageElement)) return;
      if(!itemPath.test(img.getAttribute('src')||'')){
        if(items.delete(img)){
          observer?.unobserve(img);img.removeAttribute('data-item-sprite');
          img.style.removeProperty('filter');img.style.removeProperty('padding');
        }
        return;
      }
      img.dataset.itemSprite=img.getAttribute('src').match(itemPath)[1];
      img.style.filter='url("#df-pixel-edge")';
      items.add(img);
      observer?.observe(img,{box:'border-box'});
      fit(img);
    };
    function fit(img) {
      if(!img.isConnected){items.delete(img);observer?.unobserve(img);return}
      if(!img.matches('.stock-art img,#draw-art,#order-art,.supply-promo img,#forge-art.equipment'))return;
      const r=img.getBoundingClientRect(),d=win.devicePixelRatio||1;
      if(r.width<1||r.height<1||!img.naturalWidth)return;
      const shelf=!!img.closest('.stock-art'),n=img.naturalWidth;
      const slot=Math.min(r.width,r.height);
      // Allow the existing 4px hover lift. Source icons have a clear outer margin.
      const safe=Math.floor((slot-(shelf?5:0))*d);
      const integral=Math.floor(safe/n)*n;
      // Prefer native device-pixel multiples. Avoid reducing a 70px phone image to 46px.
      const target=integral>=safe*.755?integral:Math.max(1,safe-(shelf?Math.ceil(3*d):0));
      const inset=(pos,length)=>{
        // Snap whole-CSS-pixel footprints to the CSS grid as well. Chromium can
        // independently round opposite edges when a 2x image starts at x.5.
        const grid=Number.isInteger(d)&&target%d===0?1:d;
        const start=Math.round((pos+(length-target/d)/2)*grid)/grid-pos;
        return Math.max(0,Math.min(length-target/d,start));
      };
      const top=inset(r.y+win.scrollY,r.height),left=inset(r.x+win.scrollX,r.width);
      const value=[top,r.width-left-target/d,r.height-top-target/d,left]
        .map(n=>Math.max(0,n).toFixed(4)+'px').join(' ');
      img.style.padding=value;
    }
    const observer=win.ResizeObserver&&new win.ResizeObserver(entries=>entries.forEach(e=>fit(e.target)));
    doc.addEventListener('load',e=>attach(e.target),true);
    for(const i of doc.images)if(i.complete)attach(i);
    const refit=()=>items.forEach(fit);
    win.addEventListener('resize',refit,{passive:true});
  }
  mount(document);
  const frame=document.getElementById('notebook');
  frame?.addEventListener('load',e=>mount(e.target.contentDocument));
  if(frame?.contentDocument?.body)mount(frame.contentDocument);
})();
