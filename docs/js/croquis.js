// Croquis Timer Controller (Uses board images for timed gesture drawing)

export class CroquisController {
  constructor() {
    this.duration = 60;
    this.remaining = 60;
    this.running = false;
    this.index = 0;
    this.order = [];
    this.gray = false;
    this.flip = false;
    this.timerId = null;
    this.onTick = null;
  }

  stop() {
    this.running = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  toggle(itemCount) {
    if (this.running) {
      this.stop();
    } else {
      this.running = true;
      this.timerId = setInterval(() => {
        if (!this.running || itemCount <= 0) return;
        if (this.remaining > 1) {
          this.remaining -= 1;
        } else {
          this.index = (this.index + 1) % itemCount;
          this.remaining = this.duration;
        }
        this.onTick?.();
      }, 1000);
    }
  }

  setDuration(sec) {
    this.duration = sec;
    this.remaining = sec;
  }

  move(delta, count) {
    if (count <= 0) return;
    this.index = (this.index + delta + count) % count;
    this.remaining = this.duration;
  }

  shuffle(items) {
    const ids = items.map((i) => i.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    this.order = ids;
    this.index = 0;
    this.remaining = this.duration;
  }

  getOrderedItems(items) {
    if (!this.order.length) return items;
    const map = new Map(items.map((i) => [i.id, i]));
    const ordered = this.order.map((id) => map.get(id)).filter(Boolean);
    return ordered.length ? ordered : items;
  }

  formatTime() {
    const m = Math.floor(this.remaining / 60);
    const s = this.remaining % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
}
