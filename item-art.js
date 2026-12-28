/* Presentation only. Read the original PNGs without changing their files or the card boxes. */
(() => {
  'use strict';
  const itemPath = /(?:^|\/)assets\/pixels\/(stone|rune|dew|seed|wrap|cloak|compass|medal|chest)\.png$/;
  const portraitPath=/(?:^|\/)assets\/pixels\/(?:(?:sun|ridge)-(?:base|wrap|cloak|both)\.png|wardrobe\/[0-9]{5}\.webp)$/;
  function mount(doc) {
    if (!doc || !doc.body || doc.getElementById('df-pixel-edge')) return;
    // Use continuous alpha coverage. Faint matte pixels fade out; the illustrated
    // outline retains partial coverage. Full colours and the palette are untouched.
    const defs=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    defs.setAttribute('aria-hidden','true');
    defs.style.cssText='position:absolute;left:0;top:0;width:0;height:0;pointer-events:none';
    defs.innerHTML='<defs><filter id="df-pixel-edge" color-interpolation-filters="sRGB">'+
      '<feComponentTransfer><feFuncA type="table" tableValues="0 0.004 0.018 0.05 0.1 0.174 0.27 0.39 0.5 0.61 0.73 0.826 0.9 0.95 0.982 0.996 1"/></feComponentTransfer>'+
      '</filter>'+
      // Alpha only. Large 46px gear uses a tighter curve, portraits retain finer hair edges.
      '<filter id="df-gear-edge" color-interpolation-filters="sRGB">'+
      '<feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0 0 0 0 0 0.00003 0.00015 0.0008 0.00379 0.01668 0.06712 0.2276 0.54134 0.82383 0.94879 0.9867 0.99672 0.99922 0.99983 0.99996 0.99999 1 1 1 1 1 1 1 1 1"/></feComponentTransfer></filter>'+
      '<filter id="df-hero-edge" color-interpolation-filters="sRGB">'+
      '<feComponentTransfer><feFuncA type="table" tableValues="0 0.00003 0.0003 0.00111 0.00291 0.00631 0.01214 0.02148 0.03571 0.05653 0.08585 0.12566 0.17763 0.2426 0.31996 0.40722 0.5 0.59278 0.68004 0.7574 0.82237 0.87434 0.91415 0.94347 0.96429 0.97852 0.98786 0.99369 0.99709 0.99889 0.9997 0.99997 1"/></feComponentTransfer></filter>'+
      '</defs>';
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
        if(img.matches('#forge-art,#traveler-art')){
          if(portraitPath.test(img.getAttribute('src')||''))img.style.filter='url("#df-hero-edge")';
          else if(img.style.filter.includes('df-hero-edge'))img.style.removeProperty('filter');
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
      const gear=img.dataset.itemSprite==='wrap'||img.dataset.itemSprite==='cloak';
      if(gear)img.style.filter=target/d>=n*1.5?'url("#df-gear-edge")':'url("#df-pixel-edge")';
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
