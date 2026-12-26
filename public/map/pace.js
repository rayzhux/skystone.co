// How finely the map is drawn: as finely as the screen can show, for as long as the machine keeps up.
//
//   const pace = new Pace(2);      the finest it may be, in drawn points along one CSS pixel
//   pace.after(16.7);              the wait before each frame, in milliseconds; answers 'same', 'changed' or 'hopeless'
//
// It goes by the middle one of twenty waits, so a hitch while the page loads counts for nothing. When frames come late
// it takes a step down, to fewer points and a looser grid. A step has to pay for itself: where it brings no more
// frames, something else is holding them back (a battery saver, a browser that slows pages shown inside other pages)
// and the step is taken back. After some seconds without a late frame the finer drawing is tried again.
const LATE = 27, HOPELESS = 95;     // milliseconds from one frame to the next

export class Pace {
  constructor(finest) { Object.assign(this, { finest, step: 0, slow: 0, waits: [], late: LATE, from: null, good: 0, patience: 16, rising: false }); }

  /** The steps: the finest; half a point less, on the looser grid; and one point to a pixel. */
  get last() { return this.finest > 1.5 ? 2 : 1; }
  get dpr() { return this.step === 0 ? this.finest : this.step === 1 ? Math.max(1, this.finest - 0.5) : 1; }
  get loose() { return this.step > 0; }

  after(ms) {
    const { waits, last } = this;
    waits.push(Math.min(ms, 400));
    // eight very long waits in a row are enough to tell
    if (waits.length < 20 && !(waits.length >= 8 && waits.every((w) => w > HOPELESS))) return 'same';
    const slow = waits.sort((a, b) => a - b)[waits.length >> 1], { from } = this, step = Math.min(this.step, last);
    // what the last step could make of it at best: as many times quicker as there are fewer points, and half as quick again for the grid
    const best = step === last ? slow : slow / (1.5 * this.dpr ** 2);
    Object.assign(this, { slow, waits: [], from: null });
    if (best > HOPELESS) return 'hopeless';
    if (from && slow > from.slow * 0.85 && slow < HOPELESS) { this.late = slow * 1.35; return this.go(from.step); }
    if (slow < 20) this.late = LATE;
    if (slow <= this.late) {
      if (!step || ++this.good < this.patience) return 'same';
      this.rising = true;
      return this.go(step - 1);
    }
    if (this.rising) { this.rising = false; this.patience *= 3; }      // it was too soon: wait longer before the next try
    this.good = 0;
    if (step === last) return 'same';
    this.from = { step, slow };
    return this.go(slow > 60 ? last : step + 1);
  }
  go(step) { this.step = step; this.good = 0; return 'changed'; }
}
