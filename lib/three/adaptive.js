// Adaptive sharpness (pseudocode 24): draw fewer pixels when frames come late,
// and put the sharp picture back for good if that did not help.
export class AdaptiveDpr {
  constructor(renderer, touch) {
    this.renderer = renderer;
    this.max = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 1.75);
    this.floor = touch ? 1.1 : 0.85;
    this.ratio = this.max;
    this.late = 0;
    this.usual = 16.7;
    this.trial = null;
    this.settled = false;
    renderer.setPixelRatio(this.ratio);
  }

  /** feed one frame's duration in ms; returns true when the ratio changed */
  frame(d) {
    if (d > 200) return false;
    this.usual += (d - this.usual) * 0.05;
    if (this.trial) {
      this.trial.frames.push(d);
      if (this.trial.frames.length < 40) return false;
      const avg = this.trial.frames.reduce((a, b) => a + b, 0) / this.trial.frames.length;
      const helped = avg <= this.trial.before * 0.88;
      this.trial = null;
      if (!helped) {
        // pixels were not the problem: sharp picture back, never try again
        this.ratio = this.trialFrom;
        this.settled = true;
        this.renderer.setPixelRatio(this.ratio);
        return true;
      }
      return false;
    }
    if (this.settled) return false;
    this.late = d > 24 ? this.late + 1 : Math.max(0, this.late - 1);
    if (this.late > 45 && this.ratio > this.floor) {
      this.trialFrom = this.ratio;
      this.trial = { before: this.usual, frames: [] };
      this.ratio = Math.max(this.floor, this.ratio * 0.8);
      this.late = 0;
      this.renderer.setPixelRatio(this.ratio);
      return true;
    }
    return false;
  }
}

export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
export const yieldToPage = () =>
  new Promise((r) => {
    if ('scheduler' in window && window.scheduler.yield) window.scheduler.yield().then(r);
    else setTimeout(r, 0);
  });
