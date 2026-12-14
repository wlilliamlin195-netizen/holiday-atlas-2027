const worldMap = Array.isArray(window.HOLIDAY_ATLAS_WORLD_MAP) ? window.HOLIDAY_ATLAS_WORLD_MAP : [];
const globeState = {
  lon: -18,
  tilt: 5,
  dragging: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  moved: false,
  lastX: 0,
  lastY: 0,
  velocityLon: 0,
  velocityTilt: 0,
};
const globeRad = Math.PI / 180;
const globeConfig = {
  radiusRatio: 0.42,
  frontThreshold: 0.015,
  markerThreshold: 0.04,
};
let globeCanvas = null;
let globeCtx = null;
let globeRotor = null;
let globeAnimation = 0;
let landMaskCanvas = null;
let landMaskCtx = null;
let landMaskPixels = null;
const trackedCountryByIso = {
  ARG: "ar", AUS: "au", BGR: "bg", BIH: "ba", BOL: "bo", BRA: "br",
  CHL: "cl", COL: "co", CZE: "cz", DEU: "de", DNK: "dk", DOM: "do",
  ECU: "ec", ESP: "es", FIN: "fi", FRA: "fr", HRV: "hr", HUN: "hu",
  IDN: "id", ITA: "it", JOR: "jo", JPN: "jp", KHM: "kh", KOR: "kr",
  LTU: "lt", MAR: "ma", MDA: "md", MEX: "mx", MKD: "mk", MMR: "mm",
  MYS: "my", NOR: "no", OMN: "om", PAK: "pk", PER: "pe", PHL: "ph",
  POL: "pl", PRT: "pt", QAT: "qa", ROU: "ro", RUS: "ru", SGP: "sg",
  SRB: "rs", SVK: "sk", SWE: "se", THA: "th", TUN: "tn", TUR: "tr",
  CHN: "cn-mainland", GRC: "gr", IRQ: "iq", TWN: "tw", UKR: "ua", VEN: "ve", VNM: "vn",
};

function wrapLongitude(value) {
  return ((value + 540) % 360) - 180;
}

function normalizeRing(ring) {
  const normalized = [];
  let previous = null;
  ring.forEach(([rawLon, lat]) => {
    let lon = rawLon;
    if (previous !== null) {
      while (lon - previous > 180) lon -= 360;
      while (lon - previous < -180) lon += 360;
    }
    normalized.push([lon, lat]);
    previous = lon;
  });
  return normalized;
}

function polygonsForGeometry(geometry) {
  if (!geometry) return [];
  if (geometry.t === "Polygon") return [geometry.c || []];
  if (geometry.t === "MultiPolygon") return geometry.c || [];
  return [];
}

function globeProject(lon, lat) {
  const center = globeCanvas.width / 2;
  const radius = globeCanvas.width * globeConfig.radiusRatio;
  const relative = wrapLongitude(lon - globeState.lon) * globeRad;
  const latitude = lat * globeRad;
  const tilt = globeState.tilt * globeRad;
  const x = Math.cos(latitude) * Math.sin(relative);
  const z = Math.cos(latitude) * Math.cos(relative);
  const y = Math.sin(latitude);
  const projectedY = y * Math.cos(tilt) - z * Math.sin(tilt);
  const projectedZ = y * Math.sin(tilt) + z * Math.cos(tilt);
  return {
    x: center + x * radius,
    y: center - projectedY * radius,
    z: projectedZ,
  };
}

function drawProjectedLine(points, close = false) {
  let segment = [];
  const flush = (shouldClose = false) => {
    if (segment.length > 1) {
      globeCtx.beginPath();
      globeCtx.moveTo(segment[0].x, segment[0].y);
      segment.slice(1).forEach((point) => globeCtx.lineTo(point.x, point.y));
      if (shouldClose) globeCtx.closePath();
      globeCtx.stroke();
    }
    segment = [];
  };

  points.forEach((point) => {
    const projected = globeProject(point[0], point[1]);
    if (projected.z > globeConfig.frontThreshold) segment.push(projected);
    else flush(false);
  });
  flush(close);
}

function drawRing(ring, { fill = false, stroke = true } = {}) {
  if (!Array.isArray(ring) || ring.length < 3) return;
  const normalized = normalizeRing(ring);
  let segment = [];
  const flush = (shouldClose = false) => {
    if (segment.length > 1) {
      globeCtx.beginPath();
      globeCtx.moveTo(segment[0].x, segment[0].y);
      segment.slice(1).forEach((point) => globeCtx.lineTo(point.x, point.y));
      if (shouldClose) globeCtx.closePath();
      if (fill) globeCtx.fill();
      if (stroke) globeCtx.stroke();
    }
    segment = [];
  };

  for (let index = 0; index < normalized.length; index += 1) {
    const start = normalized[index];
    const end = normalized[(index + 1) % normalized.length];
    const steps = Math.max(1, Math.ceil(Math.abs(end[0] - start[0]) / 3));
    for (let step = 0; step <= steps; step += 1) {
      const ratio = step / steps;
      const projected = globeProject(
        start[0] + (end[0] - start[0]) * ratio,
        start[1] + (end[1] - start[1]) * ratio,
      );
      if (projected.z > -globeConfig.frontThreshold) segment.push(projected);
      else flush(false);
    }
  }
  flush(true);
}

function drawGraticule() {
  globeCtx.save();
  globeCtx.strokeStyle = "rgba(169,231,239,.2)";
  globeCtx.lineWidth = Math.max(0.7, globeCanvas.width / 1100);
  for (let latitude = -60; latitude <= 60; latitude += 30) {
    const line = [];
    for (let longitude = -180; longitude <= 180; longitude += 3) {
      line.push([longitude, latitude]);
    }
    drawProjectedLine(line);
  }
  for (let longitude = -150; longitude <= 180; longitude += 30) {
    const line = [];
    for (let latitude = -88; latitude <= 88; latitude += 3) {
      line.push([longitude, latitude]);
    }
    drawProjectedLine(line);
  }
  globeCtx.restore();
}

function drawWorldMap() {
  globeCtx.save();
  globeCtx.lineWidth = Math.max(0.85, globeCanvas.width / 720);
  worldMap.forEach((feature) => {
    const trackedId = trackedCountryByIso[feature.iso];
    const isSelected = typeof selectedId !== "undefined" && trackedId === selectedId;
    globeCtx.fillStyle = isSelected
      ? "rgba(245,117,84,.88)"
      : trackedId
        ? "rgba(85,181,128,.78)"
        : "rgba(104,181,125,.52)";
    globeCtx.strokeStyle = isSelected ? "rgba(255,246,235,.95)" : "rgba(28,93,76,.74)";
    polygonsForGeometry(feature.g).forEach((polygon) => {
      drawRing(polygon[0], { fill: true, stroke: true });
    });
  });
  globeCtx.restore();

  globeCtx.save();
  globeCtx.strokeStyle = "rgba(235,255,240,.7)";
  globeCtx.lineWidth = Math.max(0.45, globeCanvas.width / 1450);
  worldMap.forEach((feature) => {
    polygonsForGeometry(feature.g).forEach((polygon) => {
      polygon.slice(1).forEach((ring) => drawRing(ring, { fill: false, stroke: true }));
    });
  });
  globeCtx.restore();
}

function updateGlobeDots() {
  if (!globeCanvas || typeof globeLocations === "undefined") return;
  document.querySelectorAll("#mapDots .map-dot").forEach((dot) => {
    const location = globeLocations[dot.dataset.country];
    if (!location) return;
    const projected = globeProject(location[0], location[1]);
    if (projected.z < globeConfig.markerThreshold) {
      dot.classList.add("is-hidden");
      return;
    }
    dot.classList.remove("is-hidden");
    dot.style.left = `${projected.x / globeCanvas.width * 100}%`;
    dot.style.top = `${projected.y / globeCanvas.height * 100}%`;
    dot.style.zIndex = String(Math.round(10 + projected.z * 10));
  });
}

function pointInRing(lon, lat, ring) {
  const normalized = normalizeRing(ring);
  if (normalized.length < 3) return false;
  const anchor = normalized[0][0];
  let testLon = lon;
  while (testLon - anchor > 180) testLon -= 360;
  while (testLon - anchor < -180) testLon += 360;
  let inside = false;
  for (let index = 0, previous = normalized.length - 1; index < normalized.length; previous = index, index += 1) {
    const [currentLon, currentLat] = normalized[index];
    const [previousLon, previousLat] = normalized[previous];
    const intersects = ((currentLat > lat) !== (previousLat > lat))
      && testLon < ((previousLon - currentLon) * (lat - currentLat)) / (previousLat - currentLat) + currentLon;
    if (intersects) inside = !inside;
  }
  return inside;
}

function countryIdAtPointer(event) {
  const bounds = globeCanvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width * globeCanvas.width;
  const y = (event.clientY - bounds.top) / bounds.height * globeCanvas.height;
  const center = globeCanvas.width / 2;
  const radius = globeCanvas.width * globeConfig.radiusRatio;
  const sx = (x - center) / radius;
  const sy = (y - center) / radius;
  const rr = sx * sx + sy * sy;
  if (rr > 1) return null;
  const nz = Math.sqrt(1 - rr);
  const tilt = globeState.tilt * globeRad;
  const tiltedY = -sy;
  const latitudeY = tiltedY * Math.cos(tilt) + nz * Math.sin(tilt);
  const longitudeZ = -tiltedY * Math.sin(tilt) + nz * Math.cos(tilt);
  const lon = wrapLongitude(globeState.lon + Math.atan2(sx, longitudeZ) / globeRad);
  const lat = Math.asin(Math.max(-1, Math.min(1, latitudeY))) / globeRad;
  for (const feature of worldMap) {
    const trackedId = trackedCountryByIso[feature.iso];
    if (!trackedId) continue;
    const polygons = polygonsForGeometry(feature.g);
    if (polygons.some((polygon) => pointInRing(lon, lat, polygon[0]))) return trackedId;
  }
  return null;
}

function initLandMask() {
  landMaskCanvas = document.createElement("canvas");
  landMaskCanvas.width = 720;
  landMaskCanvas.height = 360;
  landMaskCtx = landMaskCanvas.getContext("2d");
  landMaskCtx.fillStyle = "#000";
  landMaskCtx.fillRect(0, 0, landMaskCanvas.width, landMaskCanvas.height);
  landMaskCtx.fillStyle = "#fff";
  worldMap.forEach((feature) => {
    polygonsForGeometry(feature.g).forEach((polygon) => {
      const ring = normalizeRing(polygon[0]);
      [-360, 0, 360].forEach((shift) => {
        const path = new Path2D();
        ring.forEach(([lon, lat], index) => {
          const x = (lon + shift + 180) / 360 * landMaskCanvas.width;
          const y = (90 - lat) / 180 * landMaskCanvas.height;
          if (index === 0) path.moveTo(x, y);
          else path.lineTo(x, y);
        });
        path.closePath();
        landMaskCtx.fill(path);
      });
    });
  });
  landMaskPixels = landMaskCtx.getImageData(0, 0, landMaskCanvas.width, landMaskCanvas.height).data;
}

function isLandAt(lon, lat) {
  if (!landMaskPixels) return false;
  const x = ((Math.floor((lon + 180) / 360 * landMaskCanvas.width) % landMaskCanvas.width) + landMaskCanvas.width) % landMaskCanvas.width;
  const y = Math.max(0, Math.min(landMaskCanvas.height - 1, Math.floor((90 - lat) / 180 * landMaskCanvas.height)));
  return landMaskPixels[(y * landMaskCanvas.width + x) * 4] > 90;
}

function textureNoise(lon, lat, scale) {
  const value = Math.sin((lon * 12.9898 + lat * 78.233) * scale) * 43758.5453;
  return value - Math.floor(value);
}

function drawGlobe() {
  if (!globeCanvas || !globeCtx) return;
  const size = globeCanvas.width;
  const center = size / 2;
  const radius = size * globeConfig.radiusRatio;
  const image = globeCtx.createImageData(size, size);
  const pixels = image.data;
  const tilt = globeState.tilt * globeRad;
  const cosTilt = Math.cos(tilt);
  const sinTilt = Math.sin(tilt);
  const light = [-0.42, -0.56, 0.72];

  for (let py = Math.max(0, Math.floor(center - radius - 2)); py <= Math.min(size - 1, Math.ceil(center + radius + 2)); py += 1) {
    for (let px = Math.max(0, Math.floor(center - radius - 2)); px <= Math.min(size - 1, Math.ceil(center + radius + 2)); px += 1) {
      const sx = (px - center) / radius;
      const sy = (py - center) / radius;
      const rr = sx * sx + sy * sy;
      if (rr > 1) continue;
      const nz = Math.sqrt(1 - rr);
      const tiltedY = -sy;
      const y = tiltedY * cosTilt + nz * sinTilt;
      const z = -tiltedY * sinTilt + nz * cosTilt;
      const lon = globeState.lon + Math.atan2(sx, z) / globeRad;
      const lat = Math.asin(Math.max(-1, Math.min(1, y))) / globeRad;
      const land = isLandAt(lon, lat);
      const noise = textureNoise(lon, lat, 0.65) * 2 - 1;
      const fineNoise = textureNoise(lon + 31, lat - 17, 1.8) * 2 - 1;
      let red;
      let green;
      let blue;
      if (land) {
        const absoluteLatitude = Math.abs(lat);
        const tropical = Math.max(0, 1 - absoluteLatitude / 38);
        const arid = Math.max(0, 1 - Math.abs(absoluteLatitude - 25) / 28);
        const cold = Math.max(0, (absoluteLatitude - 48) / 38);
        red = 58 + arid * 57 + cold * 105 + noise * 16 + fineNoise * 7;
        green = 118 + tropical * 35 - arid * 38 - cold * 45 + noise * 21;
        blue = 62 + tropical * 17 - arid * 25 + cold * 38 + fineNoise * 16;
        if (absoluteLatitude > 67) {
          const ice = Math.min(1, (absoluteLatitude - 67) / 12);
          red = red * (1 - ice) + 224 * ice;
          green = green * (1 - ice) + 237 * ice;
          blue = blue * (1 - ice) + 231 * ice;
        }
      } else {
        const depth = Math.cos(lat * globeRad);
        red = 8 + depth * 7 + noise * 4;
        green = 52 + depth * 27 + noise * 7;
        blue = 102 + depth * 50 + noise * 10;
      }
      const diffuse = Math.max(0.28, Math.min(1, (sx * light[0] + (-sy) * light[1] + nz * light[2]) * 0.72 + 0.42));
      const cloudWave = (Math.sin((lon + lat * 1.7) * 0.075) + Math.sin((lon * 0.19 - lat * 0.31) * 0.13) + 2) / 4;
      const cloud = Math.max(0, Math.min(0.24, (cloudWave - 0.56) * 0.75));
      red = Math.max(0, Math.min(255, (red * (1 - cloud) + 244 * cloud) * diffuse));
      green = Math.max(0, Math.min(255, (green * (1 - cloud) + 249 * cloud) * diffuse));
      blue = Math.max(0, Math.min(255, (blue * (1 - cloud) + 246 * cloud) * diffuse));
      const alpha = Math.max(0, Math.min(255, Math.round((1 - Math.max(0, Math.sqrt(rr) - 0.965) * 28) * 255)));
      const offset = (py * size + px) * 4;
      pixels[offset] = red;
      pixels[offset + 1] = green;
      pixels[offset + 2] = blue;
      pixels[offset + 3] = alpha;
    }
  }

  globeCtx.clearRect(0, 0, size, size);
  globeCtx.putImageData(image, 0, 0);
  globeCtx.save();
  globeCtx.beginPath();
  globeCtx.arc(center, center, radius, 0, Math.PI * 2);
  globeCtx.clip();
  const glow = globeCtx.createRadialGradient(center - radius * 0.55, center - radius * 0.62, radius * 0.03, center - radius * 0.15, center - radius * 0.15, radius * 1.22);
  glow.addColorStop(0, "rgba(255,255,255,.18)");
  glow.addColorStop(0.45, "rgba(255,255,255,0)");
  glow.addColorStop(1, "rgba(5,31,60,.24)");
  globeCtx.fillStyle = glow;
  globeCtx.fillRect(0, 0, size, size);
  drawGraticule();
  drawWorldMap();
  globeCtx.restore();

  globeCtx.beginPath();
  globeCtx.arc(center, center, radius, 0, Math.PI * 2);
  globeCtx.strokeStyle = "rgba(153,236,255,.62)";
  globeCtx.lineWidth = Math.max(3, size / 125);
  globeCtx.stroke();
  globeCtx.beginPath();
  globeCtx.arc(center - radius * 0.08, center - radius * 0.08, radius * 1.015, Math.PI * 1.05, Math.PI * 1.72);
  globeCtx.strokeStyle = "rgba(255,255,255,.28)";
  globeCtx.lineWidth = Math.max(2, size / 220);
  globeCtx.stroke();
  updateGlobeDots();
}

function startGlobeInertia() {
  cancelAnimationFrame(globeAnimation);
  const step = () => {
    if (globeState.dragging) return;
    if (Math.abs(globeState.velocityLon) + Math.abs(globeState.velocityTilt) < 0.02) return;
    globeState.lon = wrapLongitude(globeState.lon + globeState.velocityLon);
    globeState.tilt = Math.max(-38, Math.min(38, globeState.tilt + globeState.velocityTilt));
    globeState.velocityLon *= 0.94;
    globeState.velocityTilt *= 0.94;
    drawGlobe();
    globeAnimation = requestAnimationFrame(step);
  };
  globeAnimation = requestAnimationFrame(step);
}

function initGlobe() {
  globeCanvas = $("#globeCanvas");
  globeRotor = $("#globeRotor");
  if (!globeCanvas || !globeRotor) return;
  globeCtx = globeCanvas.getContext("2d");
  initLandMask();

  const resize = () => {
    const bounds = globeRotor.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const requestedSize = Math.round(Math.min(bounds.width, bounds.height) * ratio);
    const size = Math.min(900, Math.max(420, requestedSize));
    if (globeCanvas.width !== size || globeCanvas.height !== size) {
      globeCanvas.width = size;
      globeCanvas.height = size;
    }
    drawGlobe();
  };
  resize();
  window.addEventListener("resize", resize);

  globeRotor.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".map-dot")) return;
    cancelAnimationFrame(globeAnimation);
    globeState.dragging = true;
    globeState.pointerId = event.pointerId;
    globeState.startX = event.clientX;
    globeState.startY = event.clientY;
    globeState.moved = false;
    globeState.lastX = event.clientX;
    globeState.lastY = event.clientY;
    globeState.velocityLon = 0;
    globeState.velocityTilt = 0;
    globeRotor.classList.add("is-dragging");
    globeRotor.setPointerCapture(event.pointerId);
  });
  globeRotor.addEventListener("pointermove", (event) => {
    if (!globeState.dragging || event.pointerId !== globeState.pointerId) return;
    const deltaX = event.clientX - globeState.lastX;
    const deltaY = event.clientY - globeState.lastY;
    if (Math.hypot(event.clientX - globeState.startX, event.clientY - globeState.startY) > 6) {
      globeState.moved = true;
    }
    globeState.lastX = event.clientX;
    globeState.lastY = event.clientY;
    globeState.lon = wrapLongitude(globeState.lon - deltaX * 0.42);
    globeState.tilt = Math.max(-38, Math.min(38, globeState.tilt + deltaY * 0.3));
    globeState.velocityLon = -deltaX * 0.42;
    globeState.velocityTilt = deltaY * 0.3;
    drawGlobe();
  });
  const release = (event) => {
    if (!globeState.dragging || event.pointerId !== globeState.pointerId) return;
    const wasClick = !globeState.moved;
    globeState.dragging = false;
    globeRotor.classList.remove("is-dragging");
    try {
      globeRotor.releasePointerCapture(event.pointerId);
    } catch (error) {}
    if (wasClick) {
      const countryId = countryIdAtPointer(event);
      if (countryId && typeof selectCountry === "function") {
        selectCountry(countryId, { scroll: true });
        return;
      }
    }
    startGlobeInertia();
  };
  globeRotor.addEventListener("pointerup", release);
  globeRotor.addEventListener("pointercancel", release);
  globeRotor.addEventListener("keydown", (event) => {
    const amount = event.shiftKey ? 10 : 4;
    if (event.key === "ArrowLeft") globeState.lon = wrapLongitude(globeState.lon - amount);
    if (event.key === "ArrowRight") globeState.lon = wrapLongitude(globeState.lon + amount);
    if (event.key === "ArrowUp") globeState.tilt = Math.max(-38, globeState.tilt - amount);
    if (event.key === "ArrowDown") globeState.tilt = Math.min(38, globeState.tilt + amount);
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      drawGlobe();
    }
  });
}
