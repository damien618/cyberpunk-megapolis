// Discrete steps and long recovery time avoid reallocating targets on short stalls.
const profiles = {eco: .85, balanced: 1.25, ultra: 1.75, auto: 1.25};
export function preferredQuality() {
  try {
    const saved = localStorage.getItem('megapolis.quality');
    if (Object.hasOwn(profiles, saved)) return saved;
  } catch {}
  return 'auto';
}

export function worldResolution(cap) {
  const override = Number(new URLSearchParams(location.search).get('pr'));
  return Math.min(devicePixelRatio || 1, override > 0 ? override : Math.min(cap, profiles[preferredQuality()]));
}

export function cityQuality(params, onChange) {
  const fixed = Number(params.get('pr'));
  let name = preferredQuality();
  let ceiling = profiles[name], duration = 0, frames = 0, fast = 0;
  return {
    get name() { return name; },
    get low() { return ceiling < 1; },
    get scale() { return name === 'eco' ? .74 : name === 'ultra' ? 1.18 : 1; },
    get ratio() { return Math.min(devicePixelRatio || 1, fixed > 0 ? fixed : ceiling); },
    select(value) {
      if (!Object.hasOwn(profiles,value)) return;
      name = value;
      try { localStorage.setItem('megapolis.quality',value); } catch {}
      ceiling = profiles[name];
      duration = frames = fast = 0;
      onChange();
    },
    sample(dt) {
      if (fixed > 0 || name !== 'auto' || dt <= 0 || dt > .12) return;
      duration += dt;
      frames++;
      if (duration < 3) return;
      const fps = frames/duration;
      duration = frames = 0;
      fast = fps > 59 ? fast + 1 : 0;
      const old = ceiling;
      if (fps < 54) ceiling = Math.max(.75, Math.min(ceiling,devicePixelRatio || 1) - .125);
      if (fast >= 5) {
        ceiling = Math.max(ceiling, Math.min(1.5,devicePixelRatio || 1,ceiling + .125));
        fast = 0;
      }
      if (ceiling !== old) onChange();
    },
  };
}
