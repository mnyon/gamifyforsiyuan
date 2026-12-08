import type { DiagnosticRuntime } from './DiagnosticTypes.js';

export interface DiagnosticRuntimeInput {
  frontend: string;
  secureContext: boolean;
  webLocks: boolean;
  randomUUID: boolean;
  worker: boolean;
  localStorage: boolean;
  reducedMotion: boolean;
  pluginVersion: string;
  testMode: boolean;
}

function originKind(): DiagnosticRuntime['originKind'] {
  const location = globalThis.location;
  if (!location) return 'unknown';
  if (location.protocol === 'https:') return 'https';
  if (location.protocol !== 'http:') return 'unknown';
  return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) ? 'localhost' : 'lan-http';
}

function fallbackId(): string {
  const random = globalThis.crypto?.getRandomValues?.(new Uint32Array(2));
  if (random) return Array.from(random, (value) => value.toString(16).padStart(8, '0')).join('');
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function createDiagnosticSessionId(): string {
  try {
    const value = globalThis.crypto?.randomUUID?.();
    if (value) return value.replaceAll('-', '').slice(0, 10);
  } catch {
    /* Fall through to a non-secure-context-safe id. */
  }
  return fallbackId().slice(0, 10);
}

export function collectDiagnosticRuntime(input: DiagnosticRuntimeInput): DiagnosticRuntime {
  return {
    frontend: input.frontend,
    secureContext: input.secureContext,
    webLocks: input.webLocks,
    randomUUID: input.randomUUID,
    worker: input.worker,
    localStorage: input.localStorage,
    reducedMotion: input.reducedMotion,
    originKind: originKind(),
    pluginVersion: input.pluginVersion,
    testMode: input.testMode,
  };
}

export function prefersReducedMotion(): boolean {
  try {
    return (
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}
