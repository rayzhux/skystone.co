// The same shapes on a 2D canvas, for whatever has to lie over the whole page: the transitions and the menu.
import { Shapes } from './shapes.js';
import { css } from './math.js';

export class Sheet extends Shapes {
  constructor(canvas) {
    super();
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.p = [];
    this.w = this.h = this.scale = 1;
  }

  resize(w, h, scale) {
    this.w = w;
    this.h = h;
    this.scale = scale;
    this.canvas.width = Math.round(w * scale);
    this.canvas.height = Math.round(h * scale);
  }

  begin() {
    this.p.length = 0;
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
  }

  start(x, y, c) {
    this.fill();
    this.c = c;
    this.p.push(x, y);
  }

  vert(x, y) { this.p.push(x, y); }

  /** A strip zigzags between its two edges: down one, and back up the other, it is an outline. */
  fill() {
    const { p, g } = this, n = p.length;
    if (n > 5) {
      g.fillStyle = css(this.c);
      g.beginPath();
      g.moveTo(p[0], p[1]);
      for (let i = 4; i < n; i += 4) g.lineTo(p[i], p[i + 1]);
      for (let i = n - (n % 4 ? 4 : 2); i > 0; i -= 4) g.lineTo(p[i], p[i + 1]);
      g.closePath();
      g.fill();
    }
    p.length = 0;
  }

  end() { this.fill(); }
}
