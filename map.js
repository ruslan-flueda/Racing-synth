const tile = 108;
const lead = 3;
const pointer = new Path2D(
  "M 0 -18 Q 1 -18 2 -15 L 17 13 Q 19 17 15 16 L 1 11 Q 0 10.5 -1 11 L -15 16 Q -19 17 -17 13 L -2 -15 Q -1 -18 0 -18 Z"
);

function random(seed) {
  let state = seed | 0;
  return () => {
    state = Math.imul(state, 1664525) + 1013904223 | 0;
    return (state >>> 0) / 4294967296;
  };
}

export class NavigatorMap {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(canvas);
    this.reset();
  }

  reset() {
    this.seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.x = 0;
    this.distance = 0;
    this.last = -3;
    this.nodes = new Map();
    this.momentum = 0;
    this.advance(0, { root: 40, energy: .3, patch: 0 });
  }

  advance(distance, music) {
    this.distance = distance;
    const row = Math.floor(distance / tile);
    while (this.last <= row + lead) {
      const index = this.last++;
      const rng = random(this.seed ^ Math.imul(index, 8219) ^ (music.root * 703) ^ (music.patch * 16339));
      this.nodes.set(index, { x: this.x, rngSeed: rng() * 2 ** 32, energy: music.energy });
      const direction = rng() < .5 ? -1 : 1;
      this.momentum = .34 * this.momentum + direction * (22 + rng() * (42 + music.energy * 55));
      this.x += this.momentum;
    }
    for (const index of this.nodes.keys()) {
      if (index < row - 5) this.nodes.delete(index);
    }
  }

  road(distance) {
    const row = Math.floor(distance / tile);
    const start = this.nodes.get(row);
    const end = this.nodes.get(row + 1);
    if (!start || !end) return start?.x ?? end?.x ?? 0;
    const t = (distance - row * tile) / tile;
    return start.x + (end.x - start.x) * t * t * (3 - 2 * t);
  }

  drawDistrict(ctx, index, node) {
    const rng = random(node.rngSeed);
    const y = index * tile;
    const left = Math.floor(node.x / 47) * 47 - 470;
    const localDensity = node.energy > .54 ? 34 : 47;
    ctx.strokeStyle = "#28292b";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + 940, y);
    ctx.stroke();

    for (let x = left; x < left + 940; x += localDensity) {
      const lean = (rng() - .5) * 29;
      const gap = 11 + rng() * 12;
      const intersection = y + 30 + rng() * 43;
      const park = rng() > .83;
      ctx.fillStyle = park ? "#111914" : (rng() > .54 ? "#121315" : "#161415");
      ctx.fillRect(x + 3, y + 4, localDensity - 7, tile - 9);
      ctx.strokeStyle = "#323235";
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean, y + tile);
      ctx.moveTo(x + 3, intersection);
      ctx.lineTo(x + localDensity - 2, intersection + lean * .3);
      ctx.stroke();
      if (!park) {
        ctx.fillStyle = "#1c1c20";
        ctx.fillRect(x + 9, y + 13, localDensity - 20, gap);
        ctx.fillRect(x + 10, y + 83, localDensity - 22, 14);
      }
    }
  }

  draw() {
    const canvas = this.canvas;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const ctx = this.context;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const pointerY = height * .63;
    const zoom = Math.max(.68, Math.min(1.2, height / 325));
    const roadX = this.road(this.distance);
    ctx.save();
    ctx.translate(width * .5 - roadX * zoom, pointerY + this.distance * zoom);
    ctx.scale(zoom, -zoom);
    for (const [index, node] of this.nodes) this.drawDistrict(ctx, index, node);
    const route = new Path2D();
    for (let delta = -160; delta <= 298; delta += 3) {
      const along = this.distance + delta;
      const x = this.road(along);
      if (delta === -160) route.moveTo(x, along);
      else route.lineTo(x, along);
    }
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#100c0d";
    ctx.lineWidth = 12;
    ctx.stroke(route);
    ctx.strokeStyle = "#a52b23";
    ctx.lineWidth = 5;
    ctx.shadowColor = "#eb2118";
    ctx.shadowBlur = 17;
    ctx.stroke(route);
    ctx.strokeStyle = "#ff7351";
    ctx.lineWidth = 1.5;
    ctx.stroke(route);
    ctx.restore();

    const heading = Math.atan2(this.road(this.distance + 5) - this.road(this.distance - 5), 10);
    ctx.save();
    ctx.translate(width * .5, pointerY);
    ctx.rotate(heading);
    ctx.scale(.73, .73);
    const paint = ctx.createLinearGradient(0, -18, 0, 16);
    paint.addColorStop(0, "#ff6320");
    paint.addColorStop(1, "#ff4304");
    ctx.fillStyle = paint;
    ctx.strokeStyle = "#ffccad";
    ctx.lineWidth = 1.65;
    ctx.lineJoin = "round";
    ctx.shadowColor = "#ff591f";
    ctx.shadowBlur = 12;
    ctx.fill(pointer);
    ctx.shadowBlur = 0;
    ctx.stroke(pointer);
    ctx.restore();

    ctx.globalCompositeOperation = "destination-in";
    const fade = ctx.createRadialGradient(width * .5, height * .49, Math.min(width, height) * .19, width * .5, height * .49, width * .55);
    fade.addColorStop(0, "#000");
    fade.addColorStop(.59, "#000d");
    fade.addColorStop(1, "#0000");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, width, height);
    const band = ctx.createLinearGradient(0, 0, 0, height);
    band.addColorStop(0, "#0000");
    band.addColorStop(.22, "#000");
    band.addColorStop(.76, "#000");
    band.addColorStop(1, "#0000");
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
  }
}
