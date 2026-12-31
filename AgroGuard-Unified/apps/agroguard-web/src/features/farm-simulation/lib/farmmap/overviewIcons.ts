import { translate, type Lang } from '../i18n.ts';
import { MAP_COLOR } from './farmMapTheme.ts';
import type { Country } from './farmMapTypes.ts';
import { loadImage } from './iconTheme.ts';
import { ACHEIK, INK, SCENE_SIZE, sceneDrop, sceneSvg } from './overviewArt.ts';
import { countryName, readSceneId } from './overviewMap.ts';
import type { StyleImage } from './basemapImagesTheme.ts';

const RATIO = 3;
const LABEL_HEIGHT = 48;
const RIVER_INK = '#1d5a8c';
const FONT = '"Segoe UI", system-ui, "Noto Sans Myanmar", "Noto Sans Khmer", "Noto Sans Thai", sans-serif';

const drawing = (svg: string) => loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);

function surface(width: number, height: number) {
  const cv = document.createElement('canvas');
  cv.width = Math.round(width * RATIO);
  cv.height = Math.round(height * RATIO);
  const g = cv.getContext('2d');
  g?.scale(RATIO, RATIO);
  return { cv, g };
}

async function acheikImage(): Promise<StyleImage | null> {
  const { width, height, svg } = ACHEIK;
  const { cv, g } = surface(width, height);
  const art = await drawing(svg);
  if (!g || !art) return null;
  g.drawImage(art, 0, 0, width, height);
  return { data: g.getImageData(0, 0, cv.width, cv.height), pixelRatio: RATIO };
}

interface Line {
  text: string;
  font: string;
  y: number;
}

function textWidth(lines: readonly Line[]): number {
  const g = surface(1, 1).g;
  if (!g) return 0;
  return Math.ceil(Math.max(...lines.map(({ text, font }) => {
    g.font = font;
    return g.measureText(text).width + 12;
  })));
}

function drawLines(g: CanvasRenderingContext2D, lines: readonly Line[], x: number, color = INK) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 5;
  g.strokeStyle = MAP_COLOR.white;
  g.fillStyle = color;
  lines.forEach(({ text, font, y }) => {
    g.font = font;
    g.strokeText(text, x, y);
    g.fillText(text, x, y);
  });
}

function labelImage(text: string, color?: string): StyleImage | null {
  const lines = [{ text, font: `700 14px ${FONT}`, y: 14 }];
  const width = textWidth(lines);
  const { cv, g } = surface(width, 28);
  if (!g) return null;
  drawLines(g, lines, width / 2, color);
  return { data: g.getImageData(0, 0, cv.width, cv.height), pixelRatio: RATIO };
}

// The name and count are painted into the picture because map text needs an outside font server.
async function sceneImage(country: Country, farms: number, lang: Lang): Promise<StyleImage | null> {
  const lines = [
    { text: countryName(country, lang), font: `700 20px ${FONT}`, y: SCENE_SIZE.height + 13 },
    { text: translate(lang, 'farmMap.tip.farms', { n: farms }), font: `600 18px ${FONT}`, y: SCENE_SIZE.height + 35 },
  ];
  const width = Math.max(SCENE_SIZE.width, textWidth(lines));
  const { cv, g } = surface(width, SCENE_SIZE.height + LABEL_HEIGHT);
  if (!g) return null;
  const art = await drawing(sceneSvg(country, farms));
  if (art) g.drawImage(art, (width - SCENE_SIZE.width) / 2, sceneDrop(farms), SCENE_SIZE.width, SCENE_SIZE.height);
  drawLines(g, lines, width / 2);
  return { data: g.getImageData(0, 0, cv.width, cv.height), pixelRatio: RATIO };
}

export async function overviewImage(id: string): Promise<StyleImage | null> {
  if (id === 'ov-acheik') return acheikImage();
  if (id.startsWith('ov-label|')) return labelImage(id.slice('ov-label|'.length));
  if (id.startsWith('ov-river|')) return labelImage(id.slice('ov-river|'.length), RIVER_INK);
  const scene = readSceneId(id);
  return scene ? sceneImage(scene.country, scene.farms, scene.lang) : null;
}
