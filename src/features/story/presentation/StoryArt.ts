export function storyAssetUrl(asset: string): string {
  return '/plugins/gamify-for-siyuan/assets/' + asset;
}

export function storyImage(asset: string, className: string): HTMLImageElement {
  const art = document.createElement('img');
  art.className = className;
  art.alt = '';
  art.src = storyAssetUrl(asset);
  art.draggable = false;
  return art;
}
