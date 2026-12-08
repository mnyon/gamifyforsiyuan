import type { DiagnosticReportContext, Diagnostics } from './Diagnostics.js';

export function downloadDiagnostics(
  diagnostics: Diagnostics,
  context: DiagnosticReportContext = {},
  mobile = false,
): void {
  const url = URL.createObjectURL(
    new Blob([diagnostics.export(context)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download =
    diagnostics.filename() || 'gamify-diagnostics-' + (mobile ? 'mobile' : 'desktop') + '.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
