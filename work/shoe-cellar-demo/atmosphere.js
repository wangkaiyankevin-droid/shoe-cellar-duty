(() => {
  "use strict";

  const cover = document.querySelector(".splash-plate");
  const booth = document.querySelector(".scene-art");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const layer = document.createElement("div");
  layer.className = "night-yard";
  layer.setAttribute("aria-hidden", "true");

  // Work in the original illustration's coordinates, even while the camera crops it.
  function surface(name, x, y, w, h) {
    const canvas = document.createElement("canvas");
    canvas.className = name;
    canvas.width = w;
    canvas.height = h;
    canvas.style.left = x / 1672 * 100 + "%";
    canvas.style.top = y / 941 * 100 + "%";
    canvas.style.width = w / 1672 * 100 + "%";
    canvas.style.height = h / 941 * 100 + "%";
    layer.append(canvas);
    return canvas;
  }

  const lane = surface("gate-lane", 1114, 493, 297, 24);
  const barrier = surface("gate-arm", 1114, 493, 304, 24);
  const signal = document.createElement("div");
  signal.className = "gate-signal";
  layer.append(signal);

  // The yard, lamps and hinged arm all come from the same plate. Continue the
  // fence posts across the narrow strip that becomes visible when the arm rises.
  const plate = new Image();
  plate.onload = () => {
    const arm = barrier.getContext("2d");
    const road = lane.getContext("2d");
    if (!arm || !road) return;
    arm.drawImage(plate, 1114, 493, 304, 24, 0, 0, 304, 24);
    for (let y = 0; y < lane.height; y++) {
      const depth = Math.floor(Math.min(y, lane.height - y - 1) * .8);
      road.globalAlpha = 1;
      road.drawImage(plate, 1114, 492 - depth, lane.width, 1, 0, y, lane.width, 1);
      road.globalAlpha = y / (lane.height - 1);
      road.drawImage(plate, 1114, 517 + depth, lane.width, 1, 0, y, lane.width, 1);
    }
    layer.classList.add("has-barrier");
  };
  plate.src = window.SHOE_ART.scene;

  const pane = surface("yard-rain", 380, 112, 1146, 582);
  const rain = pane.getContext("2d");
  const random = (low, high) => low + Math.random() * (high - low);
  const showers = [
    { count: 135, color: "rgba(141,188,222,.27)", width: 1, speed: 390, length: 10 },
    { count: 43, color: "rgba(174,213,239,.38)", width: 1.6, speed: 675, length: 22 },
  ];
  for (const shower of showers) {
    shower.streaks = Array.from({ length: shower.count }, () => ({
      x: Math.random() * pane.width,
      y: Math.random() * pane.height,
      scale: random(.66, 1.25),
    }));
  }

  // Glass beads linger on either edge, picking up the wall and sky colors.
  function bead() {
    const left = Math.random() < .5;
    return {
      x: left ? random(5, 174) : random(885, 1143),
      y: random(-50, 5),
      drift: random(-.9, .9),
      speed: random(13, 38),
      color: left ? "#ffc78a" : "#c6e0fb",
    };
  }
  const beads = Array.from({ length: 15 }, () => ({ ...bead(), y: random(0, pane.height) }));
  let request = 0;
  let lastPaint = 0;
  let inView = true;
  let elapsed = 0;

  function paint(now) {
    request = requestAnimationFrame(paint);
    if (now - lastPaint < 1000 / 26) return;
    const delta = Math.min(.065, (now - lastPaint) / 1000);
    lastPaint = now;
    elapsed += delta;
    const breeze = 17 + Math.sin(elapsed * .66) * 14;
    rain.clearRect(0, 0, pane.width, pane.height);
    for (const shower of showers) {
      rain.lineWidth = shower.width;
      rain.strokeStyle = shower.color;
      rain.beginPath();
      for (const streak of shower.streaks) {
        streak.y += shower.speed * streak.scale * delta;
        streak.x -= breeze * delta;
        if (streak.y > pane.height + 30 || streak.x < 0) {
          streak.y = -Math.random() * 48;
          streak.x = Math.random() * pane.width;
        }
        rain.moveTo(streak.x, streak.y);
        rain.lineTo(streak.x + breeze * .04, streak.y - shower.length * streak.scale);
      }
      rain.stroke();
    }
    for (const drop of beads) {
      const slip = Math.max(0, Math.sin(elapsed * 2.1 + drop.x * .15));
      drop.y += drop.speed * (slip * slip * 3 + .12) * delta;
      if (drop.y > pane.height + 40) Object.assign(drop, bead());
      const x = drop.x + drop.drift * Math.sin(drop.y * .069);
      rain.fillStyle = drop.color;
      rain.globalAlpha = .20;
      rain.fillRect(x, drop.y - 8 - slip * 20, 1.35, 8 + slip * 20);
      rain.globalAlpha = .72;
      rain.fillRect(x - .5, drop.y, 2.4, 3);
    }
    rain.globalAlpha = 1;
  }

  function updatePlayback() {
    const paused = document.hidden || !inView || reduced.matches || !layer.isConnected;
    layer.classList.toggle("yard-paused", paused);
    if (paused) {
      cancelAnimationFrame(request);
      request = 0;
      if (reduced.matches) rain?.clearRect(0, 0, pane.width, pane.height);
    } else if (rain && !request) {
      lastPaint = performance.now();
      request = requestAnimationFrame(paint);
    }
  }

  function show(name) {
    if (name === "game") booth.insertBefore(layer, booth.querySelector(".visitor-window"));
    else if (name === "intro") cover.insertBefore(layer, cover.querySelector(".splash-beacon"));
    else layer.remove();
    updatePlayback();
  }

  function verdict(allow) {
    layer.dataset.signal = allow ? "go" : "stop";
    layer.classList.add("gate-active");
  }

  function reset() {
    layer.classList.remove("gate-active");
  }

  reduced.addEventListener("change", updatePlayback);
  document.addEventListener("visibilitychange", updatePlayback);
  if (window.IntersectionObserver) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      updatePlayback();
    }).observe(layer);
  }
  show("intro");
  window.NightScene = Object.freeze({ show, verdict, reset });
})();
