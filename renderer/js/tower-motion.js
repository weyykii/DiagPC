(function(root) {
  const cases = [
    {name:'Spectre · Triple ventilation', style:'triple', width:4.85, shell:0x344663, led:0x59ecff},
    {name:'Glacier · Panoramique', style:'panorama', width:6.25, shell:0xd9e6f5, led:0x80faff},
    {name:'Noyer · Façade bois', style:'wood', width:4.95, shell:0x282e36, led:0xffbc71},
    {name:'Pulse · Double ventilation', style:'dual', width:4.55, shell:0x644eb0, led:0xe798ff},
    {name:'Atlas · Grande tour', style:'tall', width:5.15, shell:0x405572, led:0xff635a},
    {name:'Forge · Châssis ouvert', style:'open', width:5, shell:0x46516b, led:0xff994d},
    {name:'Polar · Compact', style:'compact', width:4.53, shell:0xe1eaff, led:0x5ca4ff},
    {name:'Vector · Façade en V', style:'vector', width:5.05, shell:0x262b3e, led:0x82ffba}
  ];

  function suggestedCase(system, gpu) {
    const id = [system.model,system.motherboard,gpu?.model].filter(Boolean).join(' ');
    if (/mini.itx|micro.atx|\b[ABHXZ]\d{3}[MI]\b|mini tower/i.test(id)) return 'compact';
    if (/full tower|e.atx|threadripper/i.test(id)) return 'tall';
    if (/panoram|o11|y60|y70/i.test(id)) return 'panorama';
    if (/open frame|core p[35]/i.test(id)) return 'open';
    if (/fractal.*north/i.test(id)) return 'wood';
    if (system.liquidCooling) return 'panorama';
    const options = ['triple','wood','dual','vector','tall','panorama'];
    let hash=0;
    for (const ch of id) hash = (Math.imul(31,hash)+ch.charCodeAt(0))>>>0;
    return options[hash % options.length];
  }

  // Exact critically damped spring. Retargeting preserves both position and
  // velocity, including when a pointer reverses direction during a transition.
  function spring(value) {
    let speed=0;
    return (target,seconds,rate=7) => {
      if (!Number.isFinite(seconds)) { speed=0; return value=target; }
      const delta=value-target, slope=speed+rate*delta;
      const decay=Math.exp(-rate*seconds);
      speed=(speed-rate*slope*seconds)*decay;
      value=target+(delta+slope*seconds)*decay;
      return value;
    };
  }
  const api={cases,suggestedCase,spring};
  if(typeof module!=='undefined') module.exports=api;
  else root.TowerMotion=api;
})(globalThis);
