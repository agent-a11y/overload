import { METAL } from '../components/RankPlate';
import { stepOf, type Tier } from '../engine/ranks';

export interface CardRow { name: string; rating: number }
const W = 1080;
const font = (size: number, weight: number, stretch: CanvasFontStretch = 'normal') => ({ font: `${weight} ${size}px 'Archivo Variable', sans-serif`, stretch });

function plate(c: CanvasRenderingContext2D, x: number, y: number, r: number, tier: Tier) {
  const [light, base, dark] = METAL[tier];
  const circle = (radius: number, fill: string | CanvasGradient) => { c.beginPath(); c.arc(x, y, radius, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); };
  const g = c.createLinearGradient(x - r * 0.7, y - r, x + r * 0.7, y + r);
  g.addColorStop(0, light); g.addColorStop(0.5, base); g.addColorStop(1, dark);
  circle(r, g);
  c.beginPath(); c.arc(x, y, r * 0.86, 0, Math.PI * 2); c.strokeStyle = dark; c.lineWidth = r * 0.03; c.stroke();
  const small = r < 100;
  circle(r * (small ? 0.34 : 0.24), dark); circle(r * (small ? 0.27 : 0.19), light); circle(r * (small ? 0.15 : 0.11), '#121110');
}

/** Draws the ranks as a picture for sharing. It holds tiers and ratings only, never bodyweight. */
export async function drawRankCard({ overall, rows: all, credit, date }: { overall: number | null; rows: CardRow[]; credit: string; date: string }): Promise<File> {
  await Promise.all([document.fonts.load("800 40px 'Archivo Variable'"), document.fonts.load("500 40px 'Archivo Variable'")]);
  const rows = [...all].sort((a, b) => b.rating - a.rating);
  const top = overall == null ? 250 : 760;
  const H = top + rows.length * 96 + 130;
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = canvas.getContext('2d')!;
  const text = (s: string, x: number, y: number, f: ReturnType<typeof font>, color = '#f4f0e8', align: CanvasTextAlign = 'left') => {
    c.font = f.font; if ('fontStretch' in c) c.fontStretch = f.stretch; c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y);
  };

  c.fillStyle = '#121110'; c.fillRect(0, 0, W, H);
  text('Strength ranks', 72, 128, font(60, 800, 'semi-expanded'));
  text(date, W - 72, 128, font(34, 500), '#b0a89c', 'right');
  if (overall != null) {
    const { tier, label } = stepOf(overall);
    plate(c, W / 2, 430, 240, tier);
    text(String(overall), W / 2, 335, font(116, 850, 'condensed'), '#14120f', 'center');
    text(label, W / 2, 570, font(52, 800), '#14120f', 'center');
  }
  rows.forEach((l, i) => {
    const y = top + i * 96;
    const { tier, label } = stepOf(l.rating);
    if (i) { c.fillStyle = 'rgba(244,240,232,0.1)'; c.fillRect(72, y - 14, W - 144, 2); }
    plate(c, 104, y + 34, 32, tier);
    text(l.name, 162, y + 49, font(42, 700));
    text(label, W - 230, y + 49, font(36, 550), '#b0a89c', 'right');
    text(String(l.rating), W - 72, y + 51, font(52, 800, 'condensed'), '#f4f0e8', 'right');
  });
  text(credit, 72, H - 48, font(27, 450), '#b0a89c');

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('The picture could not be made.');
  return new File([blob], 'strength-ranks.png', { type: 'image/png' });
}
