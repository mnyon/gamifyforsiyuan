import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  parseStoryContent,
  storyAssetName,
} from '../src/features/story/application/ParseStoryContent.js';

export const storySource = fileURLToPath(
  new URL('../src/features/story/application/defaultStory.json', import.meta.url),
);
export const storyAssetDirectory = fileURLToPath(new URL('../assets/', import.meta.url));

export function storyAssets(): Set<string> {
  return new Set(
    readdirSync(storyAssetDirectory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && storyAssetName.test(entry.name))
      .map((entry) => entry.name)
      .sort(),
  );
}

export function readStorySource(target = storySource) {
  const text = readFileSync(target, 'utf8');
  const assets = storyAssets();
  return { text, content: parseStoryContent(JSON.parse(text), assets) };
}
