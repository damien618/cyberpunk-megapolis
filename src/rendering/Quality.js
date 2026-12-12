// Discrete steps and long recovery time avoid reallocating targets on short stalls.
const profiles = {eco: .85, balanced: 1.25, ultra: 1.75, auto: 1.25};
export function preferredQuality() {
  try {
    const saved = localStorage.getItem('megapolis.quality');
    if (Object.hasOwn(profiles, saved)) return saved;
  } catch {}
  return 'auto';
}

export function renderQuality(params, onChange) {
  const fixed = Number(params.get('pr'));
  let name = preferredQuality();
  let detailView = false;
  let recoveryLimit = 1.5, ceiling = profiles[name], duration = 0, frames = 0, fast = 0;
  return {
    onChange,
    get name() { return name; },
    setDetailView(enabled) {
      if (enabled === detailView) return;
      const before = this.ratio;
      detailView = enabled;
      if (this.ratio !== before) this.onChange?.();
    },
    get low() { return ceiling < 1; },
    get constrained() { return name === 'auto' && !(fixed > 0) && ceiling <= .875; },
    // Keep broad effects near CSS resolution, even on Retina displays.
    get effectScale() { return Math.min(1, (name === 'ultra' ? 1.5 : 1.04) / this.ratio); },
    get occlusionScale() { return this.low ? .35 : .5 * this.effectScale; },
    get scale() {
      if (name === 'auto' && !(fixed > 0)) return Math.max(.7, Math.min(1, ceiling / 1.25));
      return name === 'eco' ? .74 : name === 'ultra' ? 1.18 : 1;
    },
    get ratio() {
      const limit = detailView && name === 'auto' ? Math.max(profiles.balanced, ceiling) : ceiling;
      return Math.min(devicePixelRatio || 1, fixed > 0 ? fixed : limit);
    },
    select(value) {
      if (!Object.hasOwn(profiles,value)) return;
      name = value;
      try { localStorage.setItem('megapolis.quality',value); } catch {}
      ceiling = profiles[name];
      recoveryLimit = 1.5;
      duration = frames = fast = 0;
      this.onChange?.();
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
      if (fps < 58) {
        ceiling = Math.max(.75, Math.min(ceiling, devicePixelRatio || 1) - (fps < 42 ? .25 : .125));
        recoveryLimit = ceiling;
      }
      if (fast >= 5) {
        ceiling = Math.max(ceiling, Math.min(recoveryLimit, devicePixelRatio || 1, ceiling + .125));
        recoveryLimit = Math.min(1.5, recoveryLimit + .125);
        fast = 0;
      }
      if (ceiling !== old) this.onChange?.();
    },
  };
}
