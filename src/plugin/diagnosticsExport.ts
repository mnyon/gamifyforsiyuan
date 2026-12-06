import type { Diagnostics } from './Diagnostics.js';

export function downloadDiagnostics(diagnostics: Diagnostics, mobile: boolean): void {
  const url = URL.createObjectURL(new Blob([diagnostics.export()], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'gamify-diagnostics-' + (mobile ? 'mobile' : 'desktop') + '.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
