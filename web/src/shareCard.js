// Draws a 1080x1920 share card (listing photo, price, title, place) on a canvas and returns a JPEG blob.
// Done in the browser so the system fonts cover Cyrillic and no font files are needed on the server.
const W = 1080;
const H = 1920;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth || !cur) { cur = next; } else { lines.push(cur); cur = w; }
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

function draw(ctx, { img, priceLabel, title, place, brand, cta, emoji }) {
  // background
  if (img) {
    const r = Math.max(W / img.width, (H * 0.72) / img.height);
    const w = img.width * r;
    const h = img.height * r;
    ctx.fillStyle = '#0b1f1d';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, (W - w) / 2, (H * 0.72 - h) / 2, w, h);
  } else {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0f766e');
    g.addColorStop(1, '#14b8a6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.font = `300px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji || '🛍️', W / 2, H * 0.36);
  }
  // dark fade at the bottom for the text, light fade at the top for the brand
  const bottom = ctx.createLinearGradient(0, H * 0.42, 0, H);
  bottom.addColorStop(0, 'rgba(6,20,19,0)');
  bottom.addColorStop(0.5, 'rgba(6,20,19,0.95)');
  bottom.addColorStop(1, 'rgba(6,20,19,0.97)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, H * 0.42, W, H * 0.58);
  const top = ctx.createLinearGradient(0, 0, 0, 280);
  top.addColorStop(0, 'rgba(6,20,19,0.55)');
  top.addColorStop(1, 'rgba(6,20,19,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 280);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // brand
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 54px ${FONT}`;
  ctx.fillText('Duboard', 72, 130);
  ctx.fillStyle = '#5eead4';
  ctx.beginPath();
  ctx.arc(72 + ctx.measureText('Duboard').width + 24, 112, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = `500 30px ${FONT}`;
  ctx.fillText(brand, 72, 176);

  // price
  let y = 1190;
  ctx.fillStyle = '#fbbf24';
  ctx.font = `800 120px ${FONT}`;
  let pf = 120;
  while (ctx.measureText(priceLabel).width > W - 144 && pf > 60) { pf -= 6; ctx.font = `800 ${pf}px ${FONT}`; }
  ctx.fillText(priceLabel, 72, y);
  // title
  y += 40;
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 64px ${FONT}`;
  const lines = wrapLines(ctx, title, W - 144, 3);
  for (const ln of lines) { y += 80; ctx.fillText(ln, 72, y); }
  // place
  if (place) {
    y += 76;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = `500 42px ${FONT}`;
    ctx.fillText(`📍 ${place}`, 72, y);
  }
  // call to action
  const bh = 120;
  const by = H - 150 - bh;
  ctx.fillStyle = '#14b8a6';
  ctx.beginPath();
  ctx.roundRect(72, by, W - 144, bh, 60);
  ctx.fill();
  ctx.fillStyle = '#04201d';
  ctx.font = `800 44px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cta, W / 2, by + bh / 2 + 2);
}

const toBlob = (canvas) => new Promise((resolve, reject) => {
  try { canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', 0.88); } catch (e) { reject(e); }
});

export async function makeShareCard(opts) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = await loadImage(opts.photoUrl);
  try {
    draw(ctx, { ...opts, img });
    return await toBlob(canvas);
  } catch {
    // a photo without CORS headers taints the canvas: draw again without it
    ctx.clearRect(0, 0, W, H);
    draw(ctx, { ...opts, img: null });
    return toBlob(canvas);
  }
}
