// The scan identifies parts, not exact case dimensions or socket positions.
(() => {
  let library, current, dispose;
  function loadThree() {
    if (!library) library = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '../node_modules/three/build/three.min.js';
      script.onload = () => resolve(window.THREE);
      script.onerror = reject;
      document.head.append(script);
    });
    return library;
  }

  window.renderTower = async (data, openModal) => {
    if (current === data) return;
    current = data;
    dispose?.();
    dispose = null;
    const host = document.querySelector('#tower');
    host.hidden = true;
    host.replaceChildren();
    if (data.system?.virtual === 'Oui' || window.MachineArt.machineKind(data) !== 'tower-gaming') return;
    try {
      const T = await loadThree();
      if (current !== data) return;
      host.hidden = false;
      dispose = mount(T, host, data, openModal);
    } catch (error) {
      console.warn('Vue 3D indisponible', error);
      host.hidden = true;
      host.replaceChildren();
    }
  };

  function mount(T, host, data, openModal) {
    const {system, cpu = {}, memory = {}, graphics = {}} = data;
    const gpus = graphics.gpus || [];
    const gpuIndex = gpus.findIndex(g => /RTX|GTX|Radeon RX|Arc [AB]\d/i.test(g.model));
    const gpu = gpus[gpuIndex];
    const compact = /mini.itx|micro.atx|\b[ABHXZ]\d{3}[MI]\b/i.test(system.motherboard);
    const slots = memory.slots || [];
    const parts = [
      { key:'system', name:'Carte mère', title:system.motherboard, rows:[
        ['Modèle du PC',system.model], ['Révision',system.motherboardVersion], ['Socket',cpu.socket]] },
      { key:'cpu', name:'CPU', title:cpu.brand, rows:[
        ['Cœurs / threads',cpu.cores], ['Fréquence',cpu.currentSpeed || cpu.baseSpeed],
        ['Charge',cpu.load], ['Température',cpu.temperature]] },
      { key:'memory', name:'RAM', title:[memory.total,slots[0]?.type].join(' '), rows:[
        ['Barrettes',slots.map(s=>s.size).join(' + ')], ['Débit',slots[0]?.clockSpeed], ['Utilisation',memory.usage]] }
    ];
    if (system.liquidCooling) parts[1].rows.push(['Watercooling USB', system.liquidCooling]);
    if (gpu) parts.push({ key:'gpu'+gpuIndex, name:'GPU', title:gpu.model, rows:[
      ['Mémoire vidéo',gpu.vram], ['Affichage',gpu.currentMode], ['Pilote',gpu.driverVersion], ['État',gpu.status]] });

    host.innerHTML = `
      <div class="tower-stage">
        <canvas aria-label="Tour 3D. Faites glisser pour pivoter ou utilisez les touches fléchées." tabindex="0"></canvas>
        <div class="tower-tools"><button aria-label="Zoom arrière">−</button><button aria-label="Zoom avant">+</button><button>Recentrer</button></div>
      </div>
      <div class="tower-panel">
        <label class="tower-model">Boîtier 3D <select aria-label="Boîtier 3D"></select></label>
        <small>RELEVÉS DU DIAGNOSTIC</small>
        <h3></h3><div class="tower-parts"></div><dl></dl>
        <button class="tower-more">Voir la fiche</button>
        <p>Survolez une pièce pour zoomer, cliquez pour la garder en vue. Faites glisser pour tourner.</p>
        <p>Modèle illustratif · Flux simulés</p>
        <label class="tower-motion"><input type="checkbox"> Animer le zoom</label>
      </div>`;
    const canvas = host.querySelector('canvas');
    const renderer = new T.WebGLRenderer({canvas, alpha:true, antialias:true});
    renderer.setPixelRatio(Math.min(1.6, devicePixelRatio));
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-4,4,3.55,-3.55,.1,80);
    const tower = new T.Group();
    scene.add(tower, new T.HemisphereLight(0xcceaff,0x5979bc,2.1));
    const light = new T.DirectionalLight(0xf1fbff,3);
    light.position.set(6,9,7);
    scene.add(light);
    const cube = new T.BoxGeometry();
    const materials = new Map();
    function mesh(parent, geometry, color, x,y,z, lit=false) {
      const id = color + ':' + lit;
      if (!materials.has(id)) materials.set(id,lit ? new T.MeshBasicMaterial({color}) :
        new T.MeshStandardMaterial({color, metalness:.39, roughness:.49}));
      const obj = new T.Mesh(geometry,materials.get(id));
      obj.position.set(x,y,z);
      parent.add(obj);
      return obj;
    }
    function box(parent,color,x,y,z,w,h,d,lit) {
      const obj = mesh(parent,cube,color,x,y,z,lit);
      obj.scale.set(w,h,d);
      return obj;
    }
    const black=0x0b1220, steel=0x344663, silver=0x91a9c5, cyan=0x59ecff, violet=0xa288ff;
    const rotors=[];
    const ring = new T.TorusGeometry(.89,.043,8,56);
    const hub = new T.CylinderGeometry(.24,.24,.14,24);
    function fan(parent,x,y,z,r,side=false, accent=cyan) {
      const frame = new T.Group();
      frame.position.set(x,y,z);
      frame.scale.setScalar(r);
      if (side) frame.rotation.y=Math.PI/2;
      parent.add(frame);
      box(frame,black,0,0,-.11,1.98,1.98,.2);
      mesh(frame,ring,accent,0,0,.09,true);
      mesh(frame,ring,violet,0,0,.1,true).scale.setScalar(.9);
      const rotor = new T.Group();
      frame.add(rotor);
      rotors.push(rotor);
      for(let i=0;i<9;i++){
        const a=i*Math.PI*2/9;
        const blade=box(rotor,steel,.49*Math.cos(a),.49*Math.sin(a),.04,.57,.21,.045);
        blade.rotation.set(.24,0,a+.35,'ZXY');
      }
      mesh(frame,hub,black,0,0,.13).rotation.x=Math.PI/2;
      mesh(frame,ring,accent,0,0,.22,true).scale.setScalar(.17);
    }

    // The chassis is interchangeable. It never changes the scanned components.
    const shell = new T.Group();
    tower.add(shell);
    const picker=host.querySelector('.tower-model select');
    const {cases,suggestedCase,spring}=window.TowerMotion;
    const auto=suggestedCase(system,gpu);
    for(const spec of cases){
      picker.add(new Option(spec.name+(spec.style===auto?' · Auto':''),spec.style));
    }
    picker.value=auto;
    const caseRotors=[];
    let fit=1;
    function buildCase() {
      const {style,width,shell:paint,led}=cases.find(item=>item.style===picker.value);
      shell.clear();
      caseRotors.length=0;
      const edge=width/2;
      const wide=style==='panorama', open=style==='open';
      const height=style==='tall'?3.16:style==='compact'?2.52:2.73;
      const depth=wide?1.52:style==='compact'?1.09:1.2;
      fit = style === 'tall' ? .88 : wide ? .94 : 1;
      function panel(...args){ return box(shell,...args); }
      function intake(x,y,z,r,side=true) {
        fan(shell,x,y,z,r,side,led);
        caseRotors.push(rotors.pop());
      }
      if(!open) panel(black,0,0,-1.08,width,height*2,.14);
      for(const sign of [-1,1]){
        panel(paint,0,sign*height,0,width,.16,2*depth);
        if(!open && !(wide && sign===1)){
          panel(black,sign*(edge-.08),0,0,.15,height*2,depth*2);
          panel(paint,sign*(edge-.08),0,depth,.15,height*2,.12);
        }
        panel(black,sign*(edge-.44),-height-.16,0,.48,.21,1.92);
      }
      for(let i=0;i<20;i++) panel(black,-1.5+i*.155,height+.085,0,.075,.025,1.65);
      const base=height-1.73;
      panel(style==='compact'?paint:black,0,-height+base/2,.07,width-.22,base,2.08);
      panel(led,0,-1.74,1.12,width-.37,.024,.016,true);
      for(let i=0;i<13;i++) panel(paint,.1+i*.11,-1.74-base/2,1.12,.048,.42,.03).rotation.z=-.32;
      intake(-1.6,1.86,-.58,.53,false);
      switch(style){
        case 'panorama':
          for(const y of [-.97,.45,1.87]) intake(2.32,y,-.68,.67,false);
          panel(led,edge,0,-1.04,.04,height*2,.055,true);
          panel(paint,edge-.025,0,depth,.055,height*2,.055);
          for(const y of [-height,height]) panel(led,edge+.01,y,0,.04,.045,2*depth,true);
          break;
        case 'wood':
          for(let i=0;i<13;i++) panel(i%2?0xa6663d:0xc38a52,edge+.08,0,-1.05+i*.175,.17,5.25,.105);
          panel(led,edge-.08,0,depth+.07,.04,5.17,.03,true);
          panel(0xc38a52,-1.48,-2.23,1.13,.53,.17,.03);
          break;
        case 'open':
          for(const s of [-1,1]){
            panel(paint,s*edge,0,-1,.18,5.6,.18);
            panel(paint,s*edge,0,1.02,.16,5.6,.16);
            panel(led,s*edge,0,1.11,.055,5.5,.04,true);
            for(const dir of [-1,1]) panel(paint,s*edge,dir*1.35,0,.17,3.38,.14).rotation.x=s*dir*.64;
            panel(paint,s*1.66,2.97,0,.22,.46,1.9);
            panel(black,s*1.66,3.18,0,.23,.13,2.22);
          }
          break;
        case 'vector':
          for(const s of [-1,1]){
            panel(paint,edge+.08,0,s*.61,.48,5.38,1.12).rotation.y=-s*.18;
            for(const y of [-1.25,1.29]) panel(led,edge+.45,y,s*.51,.04,2.59,.065,true).rotation.x=s*.37;
          }
          panel(led,edge-.08,0,depth+.07,.044,5.26,.04,true);
          break;
        case 'compact':
          intake(edge+.16,.55,0,.95);
          for(let i=0;i<10;i++) panel(paint,edge+.06,-.66-i*.175,0,.17,.075,2.05);
          panel(paint,edge+.06,2.03,0,.17,.81,2.1);
          panel(led,edge+.16,2.02,0,.03,.063,1.52,true);
          break;
        case 'tall':
          for(const y of [-2.26,-.75,.76,2.27]) intake(edge+.18,y,0,.72);
          for(const s of [-1,1]) panel(led,s*(edge-.08),0,depth+.08,.048,6.18,.03,true);
          for(let i=0;i<3;i++) panel(paint,-1.18,-2.13-i*.3,1.12,1.58,.2,.04);
          break;
        case 'dual':
          for(const y of [-1.12,1.12]) intake(edge+.19,y,0,1.05);
          for(const s of [-1,1]) panel(paint,edge+.12,s*2.52,0,.4,.32,2.36);
          break;
        default:
          for(const y of [-1.7,0,1.7]) intake(edge+.17,y,0,.81);
      }
    }
    buildCase();

    const targets=[];
    parts.forEach((part,i)=>{
      part.group=new T.Group();
      tower.add(part.group);
      const button=document.createElement('button');
      button.textContent=part.name;
      button.onclick=()=>select(i,true);
      host.querySelector('.tower-parts').append(button);
      part.button=button;
    });
    const [board,chip,ram,card]=parts.map(p=>p.group);
    const boardWidth=compact?3.43:4;
    box(board,0x192b40,-.13,.37,-.92,boardWidth,compact?3.69:4.03,.12);
    for(let i=0;i<18;i++){
      box(board,steel,-1.5+i*.16,.28,-.83,.026,2.48,.023);
      box(board,silver,-1.28+i*.115,2.14,-.77,.063,.1,.07);
    }
    for(let i=0;i<7;i++) box(board,steel,-1.32+i*.09,.86,-.64,.06,1.12,.32);
    for(let i=0;i<4;i++) box(board,black,-.31,-.23-i*.37,-.72,2.78,.11,.21);
    box(board,steel,1.13,-1.35,-.67,.88,.39,.2);
    for(let i=0;i<8;i++) box(board,silver,.83+i*.08,-1.35,-.56,.02,.28,.02);
    // Socket frame and brushed heat spreader
    for(const [size,z,color] of [[1.32,-.69,black],[1.15,-.54,silver],[1.05,-.42,0x0a7166],[.88,-.31,0xbad2e8]]){
      box(chip,color,-.28,1.11,z,size,size,.15);
    }
    for(let i=0;i<4;i++) box(chip,steel,-.28,1.04+i*.065,-.23,.4-i*.045,.026,.01);
    for(let i=0;i<Math.min(4,slots.length || 2);i++){
      const x=.66+i*.24;
      box(ram,black,x,1.13,-.41,.2,1.96,.97);
      box(ram,steel,x,1.13,.1,.16,1.84,.12);
      box(ram,i%2?cyan:violet,x,1.13,.18,.096,1.73,.05,true);
    }
    if(card){
      const length=compact?3.43:3.98;
      box(card,black,-.08,-.83,-.02,length,1.16,1.48);
      box(card,steel,-.08,-.83,.73,length,1.12,.13);
      box(card,violet,-.08,-.26,.78,length-.1,.042,.06,true);
      const count=compact?2:3;
      for(let i=0;i<count;i++) fan(card,-.08+(i-(count-1)/2)*1.24,-.84,.88,.5);
    }
    if (system.liquidCooling) {
      box(chip,black,-.28,1.11,-.08,.96,.96,.31);
      mesh(chip,ring,cyan,-.28,1.11,.1,true).scale.setScalar(.43);
      box(tower,black,0,2.47,.38,3.35,.27,1.18);
      for (const offset of [0,.16]) {
        const hose = new T.CatmullRomCurve3([
          new T.Vector3(-.72,1.12+offset,0), new T.Vector3(-1.32,1.22+offset,.64),
          new T.Vector3(-1.26,2.1,.62+offset), new T.Vector3(-.92+offset,2.4,.48)
        ]);
        mesh(tower,new T.TubeGeometry(hose,28,.067,10,false),steel,0,0,0);
      }
    }
    // Only the selectable components participate in picking.
    const ray=new T.Raycaster();
    for(const [index,part] of parts.entries()){
      part.group.traverse(obj=>{
        if(obj.isMesh){obj.userData.index=index; targets.push(obj);}
      });
    }
    const pulses=[];
    const bead=new T.SphereGeometry(.053,10,8);
    function trace(points,color) {
      const path=new T.CurvePath();
      for(let i=1;i<points.length;i++){
        path.add(new T.LineCurve3(new T.Vector3(...points[i-1]),new T.Vector3(...points[i])));
      }
      mesh(tower,new T.TubeGeometry(path,44,.012,5,false),color,0,0,0,true);
      pulses.push({path, dot:mesh(tower,bead,0xffffff,0,0,0,true)});
    }
    trace([[.3,1.11,-.26],[.46,1.11,-.26],[.46,1.67,.22],[.66,1.67,.22]],cyan);
    if(card) trace([[-.28,.53,-.34],[-.28,.18,-.34],[-.94,.18,-.34],[-.94,-.24,.72]],violet);

    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const motionControl=host.querySelector('.tower-motion input');
    motionControl.checked=!reduced.matches;
    motionControl.onchange=requestDraw;
    let selected=0, hover=-1, zoom=1, yaw=.51, pitch=.19, drag, frame, last=0;
    const lens=spring(fit), axes=[spring(0),spring(0),spring(0)];
    const angle=spring(yaw), elevation=spring(pitch);
    let turning=false;
    const focus=new T.Vector3();
    const center=new T.Vector3();
    const outline=new T.Box3Helper(new T.Box3(),cyan);
    outline.material.transparent=true;
    outline.material.opacity=0;
    tower.add(outline);
    parts.forEach(part=>{part.bounds=new T.Box3().setFromObject(part.group);});
    let hoverTimer, activePart = -1;
    function scheduleHover(hit) {
      if (hover===hit) return;
      hover=hit;
      clearTimeout(hoverTimer);
      // A gap or a motherboard behind the moving part must not cancel focus.
      if(hit<0 || hit===activePart) return;
      if(hit===0 && activePart>0) return;
      hoverTimer=setTimeout(()=>select(hit,false),125);
    }
    function restoreSelection(){
      clearTimeout(hoverTimer);
      hover=-1;
      hoverTimer=setTimeout(()=>select(selected,false),520);
    }
    host.onpointerleave=restoreSelection;
    host.onpointerenter=()=>clearTimeout(hoverTimer);
    function select(index,lock) {
      clearTimeout(hoverTimer);
      if(lock) selected=index;
      if(activePart===index) {requestDraw();return;}
      activePart=index;
      const part=parts[index];
      if(motionControl.checked) {
        for(const element of host.querySelectorAll('h3,dl')) {
          element.getAnimations().forEach(animation=>animation.cancel());
          element.animate([{opacity:.25,transform:'translateY(4px)'},{opacity:1,transform:'none'}],
            {duration:380,easing:'ease-out'});
        }
      }
      parts.forEach(p=>p.button.setAttribute('aria-pressed',String(p===part)));
      host.querySelector('h3').textContent=part.title?.trim() || 'Modèle inconnu';
      const dl=host.querySelector('dl');
      dl.replaceChildren();
      for(const [label,value] of part.rows){
        const row=document.createElement('div');
        const dt=document.createElement('dt'), dd=document.createElement('dd');
        dt.textContent=label;
        dd.textContent=value || 'Non relevé';
        row.append(dt,dd);
        dl.append(row);
      }
      host.querySelector('.tower-more').onclick=()=>openModal(part.key);
      if(index!==0){
        outline.material.opacity=0;
        outline.box.copy(part.bounds).expandByScalar(.04);
      }
      part.bounds.getCenter(center);
      center.multiplyScalar(index===0 ? 0 : .65);
      requestDraw();
    }
    function requestDraw() {
      if(!frame && visible) frame=requestAnimationFrame(draw);
    }
    let visible=false;
    function draw(time){
      frame=0;
      if(!visible || !canvas.clientWidth) return;
      // Limit background animation load while measuring a machine.
      if (!drag && !turning && !reduced.matches && time-last < 32) { requestDraw(); return; }
      const dt=Math.min(60,time-last);
      last=time;
      const motion=!reduced.matches;
      const seconds=motionControl.checked ? dt/1000 : Infinity;
      const focused=activePart>0;
      const rate=focused ? 6.8 : 5.2;
      const desired=zoom*(focused ? (parts[activePart].name==='GPU' ? 1.34 : 1.58) : fit);
      camera.zoom=lens(desired,seconds,rate);
      focus.set(axes[0](center.x,seconds,rate),axes[1](center.y,seconds,rate),axes[2](center.z,seconds,rate));
      const opacity=focused ? .94 : 0;
      outline.material.opacity+=(opacity-outline.material.opacity)*(1-Math.exp(-seconds*6));
      outline.visible=outline.material.opacity>.01;
      const y=angle(yaw,drag?Infinity:seconds,8), x=elevation(pitch,drag?Infinity:seconds,8);
      turning=Math.abs(y-yaw)+Math.abs(x-pitch)>.001;
      camera.position.set(Math.sin(y)*Math.cos(x),Math.sin(x),Math.cos(y)*Math.cos(x)).multiplyScalar(15).add(focus);
      camera.lookAt(focus);
      camera.updateProjectionMatrix();
      if(motion) {
        rotors.forEach(r=>r.rotation.z-=dt*.002);
        caseRotors.forEach(r=>r.rotation.z-=dt*.002);
      }
      pulses.forEach(({dot,path})=>{
        dot.visible=motion;
        if(motion) path.getPoint((time%1800)/1800,dot.position);
      });
      renderer.render(scene,camera);
      if(motion || (motionControl.checked && (turning || Math.abs(camera.zoom-desired)>.0001 ||
        focus.distanceTo(center)>.001 || Math.abs(outline.material.opacity-opacity)>.01))) requestDraw();
    }
    const resize=new ResizeObserver(()=>{
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w || !h) return;
      renderer.setSize(w,h,false);
      camera.right=Math.max(3.35,3.55*w/h);
      camera.left=-camera.right;
      camera.top=camera.right*h/w;
      camera.bottom=-camera.top;
      requestDraw();
    });
    const observer=new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      requestDraw();
    });
    resize.observe(canvas);
    observer.observe(canvas);
    function syncMotion(){motionControl.checked=!reduced.matches;requestDraw();}
    reduced.addEventListener('change',syncMotion);
    function pick(e) {
      const r=canvas.getBoundingClientRect();
      if (camera.position.z < 0) return -1;
      ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera);
      return ray.intersectObjects(targets,false)[0]?.object.userData.index ?? -1;
    }
    function rotate(dx,dy){
      yaw+=dx;
      pitch=T.MathUtils.clamp(pitch+dy,-.75,.75);
      requestDraw();
    }
    canvas.onpointerdown=e=>{
      clearTimeout(hoverTimer);
      drag={x:e.clientX,y:e.clientY,moved:false};
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove=e=>{
      if(drag){
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
        if(!drag.moved && Math.hypot(dx,dy)<4) return;
        rotate(-dx*.009,dy*.009);
        drag={x:e.clientX,y:e.clientY,moved:true};
      }else{
        scheduleHover(pick(e));
      }
    };
    canvas.onpointerup=e=>{
      if(drag && !drag.moved){
        const i=pick(e);
        if(i>=0) select(i,true);
      }
      drag=null;
    };
    canvas.onpointercancel=()=>{drag=null;};
    canvas.onpointerleave=()=>{clearTimeout(hoverTimer);hover=-1;};
    canvas.onkeydown=e=>{
      const dir={ArrowLeft:[.12,0],ArrowRight:[-.12,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]}[e.key];
      if(dir){e.preventDefault();rotate(...dir);}
    };
    const [minus,plus,reset]=host.querySelectorAll('.tower-tools button');
    minus.onclick=()=>{zoom=Math.max(.7,zoom-.2);requestDraw();};
    plus.onclick=()=>{zoom=Math.min(2,zoom+.2);requestDraw();};
    reset.onclick=()=>{
      zoom=1;
      yaw=.51+Math.round((yaw-.51)/(2*Math.PI))*2*Math.PI;
      pitch=.19;
      hover=-1;
      select(0,true);
    };
    picker.onchange=()=>{buildCase();reset.click();};
    select(0,true);
    return ()=>{
      visible=false;
      clearTimeout(hoverTimer);
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      reduced.removeEventListener('change',syncMotion);
      host.onpointerleave=host.onpointerenter=null;
      scene.traverse(obj=>{obj.geometry?.dispose();obj.material?.dispose();});
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }
})();
