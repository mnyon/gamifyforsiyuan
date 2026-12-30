import { cafeStudy } from '../application/characters/CafePoses.js';
import { compilePixelPortrait } from '../domain/PixelArtwork.js';
import { pixelCharacterSvg } from './PixelCharacterArt.js';

const options = [
  ['bust', '原立绘', 'quiet'],
  ['reading', '侧望阅读', 'looking-room'],
  ['turning', '低头翻页', 'looking'],
  ['holding', '捧杯', 'smiling'],
  ['resting', '托腮望窗', 'looking-room'],
  ['writing', '写纸条', 'quiet'],
] as const;

export function studySelector(scene: HTMLElement) {
  const select = document.createElement('select');
  select.className = 'cafe-study';
  select.setAttribute('aria-label', '立绘试览');
  for (const [pose, label] of options) select.add(new Option(label, pose));
  select.onchange = () => {
    scene.querySelector('.cafe-study-art')?.remove();
    const [pose, label, expression] = options[select.selectedIndex];
    scene.classList.toggle('trying-pose', pose !== 'bust');
    if (pose === 'bust') return;
    const character = cafeStudy(pose, new Date().getMonth());
    const art = pixelCharacterSvg(
      compilePixelPortrait(character, pose, expression),
      'story-dialogue-portrait cafe-study-art',
    );
    art.removeAttribute('aria-hidden');
    art.setAttribute('role', 'img');
    art.setAttribute('aria-label', '少女 · ' + label);
    scene.append(art);
  };
  return select;
}
