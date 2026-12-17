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
        <small>TOUR 3D  /  RELEVÉS DU DIAGNOSTIC</small>
        <h3></h3><div class="tower-parts"></div><dl></dl>
        <button class="tower-more">Voir la fiche</button>
        <p>Survolez une pièce ou sélectionnez-la. Faites glisser la tour pour la tourner.</p>
        <p>Disposition indicative · Flux lumineux simulés</p>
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
    function fan(parent,x,y,z,r,side=false) {
      const frame = new T.Group();
      frame.position.set(x,y,z);
      frame.scale.setScalar(r);
      if (side) frame.rotation.y=Math.PI/2;
      parent.add(frame);
      box(frame,black,0,0,-.11,1.98,1.98,.2);
      mesh(frame,ring,cyan,0,0,.09,true);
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
      mesh(frame,ring,cyan,0,0,.22,true).scale.setScalar(.17);
    }

    // Open side facing +Z, front intake facing +X.
    const width=compact ? 4.25 : 4.75, edge=width/2;
    box(tower,black,0,0,-1.08,width,5.48,.14);
    for(const sign of [-1,1]){
      box(tower,steel,0,sign*2.7,0,width,.15,2.3);
      box(tower,black,sign*(edge-.08),0,0,.15,5.4,2.28);
      box(tower,steel,sign*(edge-.08),0,1.14,.15,5.38,.1);
      box(tower,black,sign*(edge-.46),-2.85,0,.48,.21,1.92);
    }
    for(let i=0;i<22;i++) box(tower,black,-1.7+i*.15,2.785,0,.077,.025,1.65);
    for(const y of [-1.7,0,1.7]) fan(tower,edge+.17,y,0,.81,true);
    box(tower,black,0,-2.16,.07,width-.22,.9,2.08);
    box(tower,cyan,0,-1.74,1.12,width-.37,.024,.016,true);
    for(let i=0;i<14;i++) box(tower,steel,.1+i*.11,-2.16,1.12,.048,.42,.03).rotation.z=-.32;
    fan(tower,-edge+.77,1.87,-.58,.55);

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
    let selected=0, hover=-1, zoom=1, yaw=.51, pitch=.19, drag, frame, last=0;
    const focus=new T.Vector3();
    const center=new T.Vector3();
    const outline=new T.Box3Helper(new T.Box3(),cyan);
    tower.add(outline);
    parts.forEach(part=>{part.bounds=new T.Box3().setFromObject(part.group);});
    let hoverTimer, activePart = -1;
    function scheduleHover(hit) {
      if (hover === hit) return;
      hover = hit;
      clearTimeout(hoverTimer);
      const next = hit < 0 ? selected : hit;
      if (next === activePart) return;
      const delay = next === selected || next === 0 ? 290 : 115;
      hoverTimer = setTimeout(() => select(next, false), reduced.matches ? 0 : delay);
    }
    function select(index,lock) {
      clearTimeout(hoverTimer);
      activePart = index;
      if(lock) selected=index;
      const part=parts[index];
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
      outline.visible=index!==0;
      outline.box.copy(part.bounds).expandByScalar(.04);
      part.bounds.getCenter(center);
      center.multiplyScalar(index===0 ? 0 : .38);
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
      if (!drag && !reduced.matches && time-last < 32) { requestDraw(); return; }
      const dt=Math.min(60,time-last);
      last=time;
      const motion=!reduced.matches;
      const ease=motion?1-Math.exp(-dt/(outline.visible ? 195 : 270)):1;
      const desired=zoom*(outline.visible?1.17:1);
      camera.zoom+=(desired-camera.zoom)*ease;
      focus.lerp(center,ease);
      camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(15).add(focus);
      camera.lookAt(focus);
      camera.updateProjectionMatrix();
      if(motion) rotors.forEach(r=>r.rotation.z-=dt*.002);
      pulses.forEach(({dot,path})=>{
        dot.visible=motion;
        if(motion) path.getPoint((time%1800)/1800,dot.position);
      });
      renderer.render(scene,camera);
      if(motion) requestDraw();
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
    reduced.addEventListener('change',requestDraw);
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
    canvas.onpointerleave=()=>scheduleHover(-1);
    canvas.onkeydown=e=>{
      const dir={ArrowLeft:[.12,0],ArrowRight:[-.12,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]}[e.key];
      if(dir){e.preventDefault();rotate(...dir);}
    };
    const [minus,plus,reset]=host.querySelectorAll('.tower-tools button');
    minus.onclick=()=>{zoom=Math.max(.7,zoom-.2);requestDraw();};
    plus.onclick=()=>{zoom=Math.min(2,zoom+.2);requestDraw();};
    reset.onclick=()=>{zoom=1;yaw=.51;pitch=.19;select(0,true);};
    select(0,true);
    return ()=>{
      visible=false;
      clearTimeout(hoverTimer);
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      reduced.removeEventListener('change',requestDraw);
      scene.traverse(obj=>{obj.geometry?.dispose();obj.material?.dispose();});
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }
})();
