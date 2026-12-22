import { clock, seasonName, styles, type Season } from './words';

/** The season as a picture for Discord. Drawn right here, nothing gets uploaded. */
export async function saveCard(season: Season, name: string | null, page: HTMLElement) {
  const css = getComputedStyle(page);
  const [tall, line, glow, ground] = ['--tall', '--line', '--glow', '--ground'].map(v => css.getPropertyValue(v));
  await document.fonts.load(`800 100px ${tall}`);
  const canvas = document.createElement('canvas');
  const w = canvas.width = 1080, h = canvas.height = 1350;
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#080d12');
  sky.addColorStop(1, ground);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // One ridge per week, the way old maps stack a coastline. Taller means you played more.
  const from = season.start, week = 7 * 86400000;
  const weeks = Math.max(6, Math.ceil(((season.last ?? from) - from) / week));
  for (let i = 0; i < weeks; i++) {
    const base = 470 + i * 380 / weeks;
    const days = season.calendar.filter(d => Math.floor((Date.parse(d.day) - from) / week) === i);
    ctx.beginPath();
    ctx.moveTo(-10, h);
    for (let x = -10; x <= w + 10; x += 6) {
      let y = Math.sin(x * .011 + i * 1.9) * 7 + Math.sin(x * .031 + i) * 3;
      for (const d of days) {
        const mid = 150 + (Date.parse(d.day) - from) % week / 86400000 * 130;
        y += 62 * Math.sqrt(d.seconds / 3600) * Math.exp(-(((x - mid) / 62) ** 2));
      }
      ctx.lineTo(x, base - Math.min(y, 210));
    }
    ctx.lineTo(w + 10, h);
    ctx.fillStyle = '#0a1118';
    ctx.globalAlpha = .82;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = days.length ? glow : line;
    ctx.lineWidth = days.length ? 3 : 1.5;
    ctx.stroke();
  }

  const t = season.totals;
  const style = styles[season.style.style ?? ''];
  function write(text: string, x: number, y: number, size: number, color: string, width = w - 140) {
    ctx.fillStyle = color;
    ctx.font = `800 ${size}px ${tall}`;
    while (ctx.measureText(text).width > width && size > 30) ctx.font = `800 ${size -= 4}px ${tall}`;
    ctx.fillText(text, x, y);
  }
  write(seasonName(season.season), 70, 130, 58, line);
  write(name ?? 'A CDN survivor', 70, 250, 130, '#fff');
  if (style) write(style[0], 70, 335, 72, glow);
  const [played, unit] = clock(t.seconds ?? 0);
  const best = season.longestShot;
  const facts: [string, string][] = [
    [played, unit], [String(t.kills), t.kills === 1 ? 'kill' : 'kills'],
    [String(t.deaths), t.deaths === 1 ? 'death' : 'deaths'],
    best ? [Math.round(best.distance) + ' m', 'longest shot'] : [String(t.days), t.days === 1 ? 'day out there' : 'days out there'],
  ];
  facts.forEach(([value, label], i) => {
    const x = 70 + i % 2 * 480, y = 1040 + Math.floor(i / 2) * 170;
    write(value, x, y, 120, '#fff', 440);
    write(label, x, y + 46, 40, line, 440);
  });
  write('cdndayz.com', w - 250, 130, 40, line);

  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
  if (!blob) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `cdn-${season.season}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
