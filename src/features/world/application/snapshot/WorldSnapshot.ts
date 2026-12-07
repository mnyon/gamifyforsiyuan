import type { GenerateWorldMapCommand } from '../generation/ChartSpec.js';
import { parseSemanticLayout } from '../semantics/layout/SemanticLayout.js';
import { parseSemanticTerrainConstraints } from '../terrain/SemanticTerrainConstraints.js';

export interface WorldSnapshot {
  version: 1;
  savedAt: string;
  command: GenerateWorldMapCommand;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createWorldSnapshot(
  command: GenerateWorldMapCommand,
  at = new Date(),
): WorldSnapshot {
  return {
    version: 1,
    savedAt: at.toISOString(),
    command,
  };
}

/** Validate the envelope; the generator still validates command semantics. */
export function parseWorldSnapshot(value: unknown): WorldSnapshot | null {
  if (!record(value) || value.version !== 1) return null;
  if (typeof value.savedAt !== 'string' || !record(value.command)) return null;
  const command = value.command;
  if (
    typeof command.seed !== 'number' ||
    typeof command.resolution !== 'number' ||
    typeof command.width !== 'number' ||
    typeof command.height !== 'number'
  ) {
    return null;
  }
  if (
    command.semantics !== undefined &&
    (!record(command.semantics) || command.semantics.version !== 1)
  ) {
    return null;
  }
  if (command.layout !== undefined && !parseSemanticLayout(command.layout)) return null;
  if (
    command.terrainConstraints !== undefined &&
    !parseSemanticTerrainConstraints(command.terrainConstraints)
  ) {
    return null;
  }
  return {
    version: 1,
    savedAt: value.savedAt,
    command: command as unknown as GenerateWorldMapCommand,
  };
}
