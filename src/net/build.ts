// The build every online peer must share (vite.config.ts writes it in: the version and the commit).
import { PROTOCOL_VERSION } from './protocol';

declare const __BUILD__: string | undefined;

/** This build, and the netcode's own version: peers that differ in either can't play together. */
export function buildId(): string {
  const b = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
  return `${b}/p${PROTOCOL_VERSION}`;
}
