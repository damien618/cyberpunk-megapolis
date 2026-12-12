import * as THREE from 'three';
import { scheduleShadows } from './ShadowScheduler.js';
import { renderQuality } from './Quality.js';

export function initWorldQuality(renderer) {
  const quality = renderQuality(new URLSearchParams(location.search));
  renderer.setPixelRatio(quality.ratio);
  return quality;
}

// The city has a separate travel guide and continuous clock. Destinations
// expose their own authored light states through this common camera.
export function createWorldView({ camera, input, postProcessing, csm, clock, lock, ready, lighting, onPhotoMove }) {
  const { renderer, quality } = postProcessing;
  const shadows = scheduleShadows(csm, camera, quality);
  quality.onChange = () => {
    renderer.setPixelRatio(quality.ratio);
    postProcessing.setSize(innerWidth, innerHeight);
    shadows.refresh();
  };
  const byId = id => document.getElementById(id);
  const panel = byId('worldPanel'), hints = byId('worldHints');
  const profile = byId('worldQuality'), time = byId('worldLight');
  const signal = new AbortController();
  const options = { signal: signal.signal };
  const rotation = new THREE.Euler(0, 0, 0, 'YXZ');
  const move = new THREE.Vector3();
  let photo = null, capture = false;
  const names = { day: 'Jour', sunset: 'Coucher de soleil', night: 'Nuit' };
  const times = lighting ? lighting.times || ['day', 'night'] : [];
  time.replaceChildren(...times.map(t => new Option(names[t], t)));
  time.parentElement.style.display = lighting ? '' : 'none';
  hints.textContent = 'PHOTO   ·   Espace / Ctrl   hauteur   ·   ' +
    (lighting ? '− / +   lumière   ·   ' : '') + 'H   masquer   ·   Entrée   enregistrer   ·   P   quitter';

  function changeLight(value) {
    lighting.set(value);
    shadows.refresh();
  }
  function togglePhoto() {
    input.keys.clear();
    input.endFrame();
    if (photo) {
      camera.position.copy(photo.position);
      camera.quaternion.copy(photo.rotation);
      input.yaw = photo.yaw;
      input.pitch = photo.pitch;
      photo = null;
      capture = false;
      shadows.refresh();
    } else {
      photo = { position: camera.position.clone(), rotation: camera.quaternion.clone(),
        yaw: input.yaw, pitch: input.pitch };
      rotation.setFromQuaternion(camera.quaternion);
      input.yaw = rotation.y;
      input.pitch = rotation.x;
    }
    hints.hidden = !photo;
    document.body.classList.toggle('world-photo', !!photo);
  }
  function settings() {
    profile.value = quality.name;
    if (lighting) time.value = lighting.get();
    panel.hidden = false;
    input.keys.clear();
    input.endFrame();
    if (document.pointerLockElement) document.exitPointerLock();
    profile.focus();
  }
  function resume() {
    panel.hidden = true;
    input.keys.clear();
    input.endFrame();
    lock();
  }
  profile.addEventListener('change', () => quality.select(profile.value), options);
  time.addEventListener('change', () => changeLight(time.value), options);
  byId('worldResume').addEventListener('click', resume, options);
  byId('worldPhoto').addEventListener('click', () => { resume(); togglePhoto(); }, options);
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.altKey || (e.ctrlKey && !photo)) return;
    if (!panel.hidden) {
      if (e.code === 'Escape' || e.code === 'KeyO') {
        e.preventDefault();
        if (!e.repeat) resume();
      }
      e.stopImmediatePropagation();
      return;
    }
    if (!photo && (!ready() || e.target.closest?.('input,select,textarea,[contenteditable]'))) return;
    if (e.code === 'KeyP' || (photo && e.code === 'Escape')) {
      if (!e.repeat) togglePhoto();
    } else if (e.code === 'KeyO' && !photo) {
      if (!e.repeat) settings();
    } else if (photo && e.code === 'KeyH') {
      if (!e.repeat) hints.hidden = !hints.hidden;
    } else if (photo && e.code === 'Enter') {
      capture = true;
    } else if (photo && lighting && ['Minus','Equal','NumpadAdd','NumpadSubtract'].includes(e.code)) {
      const step = ['Minus','NumpadSubtract'].includes(e.code) ? -1 : 1;
      if (!e.repeat) changeLight(times[(times.indexOf(lighting.get()) + times.length + step) % times.length]);
    } else if (photo) {
      input.keys.add(e.code);
    } else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { ...options, capture: true });

  let suspended = false;
  document.addEventListener('visibilitychange', () => { suspended = true; }, options);
  function frame(paused) {
    if (paused || document.hidden) {
      suspended = true;
      return null;
    }
    let elapsed = clock.getDelta();
    if (suspended) {
      clock.elapsedTime -= elapsed;
      elapsed = 0;
      suspended = false;
    }
    if (!photo && panel.hidden) {
      if (ready()) quality.sample(elapsed);
      return elapsed;
    }
    // Keep procedural animation, swimmers and physics on the same timeline.
    clock.elapsedTime -= elapsed;
    if (!photo) return null;
    const dt = Math.min(elapsed, .05);
    const key = code => Number(input.down(code));
    input.updateLook(dt);
    camera.rotation.set(input.pitch, input.yaw, 0, 'YXZ');
    move.set(key('KeyD') - key('KeyA'), 0, key('KeyS') - key('KeyW')).applyQuaternion(camera.quaternion);
    move.y += key('Space') - key('ControlLeft') - key('ControlRight');
    camera.position.addScaledVector(move.normalize(), dt * (key('ShiftLeft') ? 19 : 5));
    camera.updateMatrixWorld();
    quality.photoDetail?.(camera.position);
    onPhotoMove?.(camera.position, dt);
    shadows.update();
    renderer.info.reset();
    postProcessing.render(0);
    if (capture) {
      capture = false;
      renderer.domElement.toBlob(blob => {
        if (!blob || signal.signal.aborted) return;
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'megapolis-' + Date.now() + '.png';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1500);
      });
    }
    input.endFrame();
    return null;
  }

  return {
    frame, shadows,
    get active() { return !!photo || !panel.hidden; },
    dispose() {
      quality.onChange = null;
      signal.abort();
      panel.hidden = hints.hidden = true;
      document.body.classList.remove('world-photo');
    },
  };
}
