"""Bake directional distant poses from the same GLBs used for nearby walkers.

Run with serve.py on port 8001 and Playwright Chrome installed.
Each cell is 80 x 112 px with transparent margins for texture filtering.
"""
import base64
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',args=['--ignore-gpu-blocklist','--enable-webgl'])
    page=browser.new_page()
    page.route('**/atlas-bake.html',lambda r:r.fulfill(content_type='text/html',body='''
    <script type="importmap">{"imports":{"three":"./vendor/three/three.module.js",
    "three/addons/":"./vendor/addons/"}}</script>'''))
    page.goto('http://127.0.0.1:8001/atlas-bake.html')
    atlas=page.evaluate("""async()=>{
      const T=await import('three'),{loadGuestRig}=await import('./crowd.js?v=68');
      const {populationCast}=await import('./megapolisCast.js');
      const atlas=document.createElement('canvas');atlas.width=1920;atlas.height=2016;
      const ctx=atlas.getContext('2d'),scene=new T.Scene();
      const r=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});r.setSize(80,112);r.setClearColor(0,0);
      scene.add(new T.HemisphereLight(0xffffff,0xb3a29c,2.2));
      const key=new T.DirectionalLight(0xffffff,1.25);key.position.set(1,3,3);scene.add(key);
      const cam=new T.OrthographicCamera(-.75,.75,1.05,-1.05,.1,12);
      const clips='./glb/visitors/ballroom/mixamo-clips.glb';
      for(const [i,[file,height]] of populationCast.entries()){
        const rig=await loadGuestRig({model:'./glb/visitors/'+file+'.glb',walk:clips,idle:clips,walkClipName:'walk',
          idleClipName:'idle',height,retarget:true,recolor:'keep',lit:true,renderer:r});
        const o=rig.scene;o.scale.setScalar(height/rig.measured);scene.add(o);
        const mixer=new T.AnimationMixer(o),walk=mixer.clipAction(rig.walkClip),idle=mixer.clipAction(rig.idleClip);
        for(let frame=0;frame<9;frame++){
          const action=frame===8?idle:walk;
          mixer.stopAllAction();action.reset().play();mixer.setTime(frame===8?.3:frame*rig.walkClip.duration/8);
          for(let j=0;j<8;j++){
            const angle=j*Math.PI/4;cam.position.set(5*Math.sin(angle),1.00,5*Math.cos(angle));cam.lookAt(0,1,0);
            r.render(scene,cam);
            ctx.drawImage(r.domElement,((i%3)*8+j)*80,(Math.floor(i/3)*9+frame)*112);
          }
        }
        scene.remove(o);
      }
      return atlas.toDataURL('image/webp',.92).split(',')[1];
    }""")
    (root/'textures/megapolis-pedestrians.webp').write_bytes(base64.b64decode(atlas))
    browser.close()
