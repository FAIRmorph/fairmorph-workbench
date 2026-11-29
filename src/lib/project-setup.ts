/** Pure project setup rules shared by Svelte and Vitest. No scientific inference. */
import type { ProjectResource } from './engine-protocol';

export type RuleInput = { name: string; format: 'csv' | 'parquet' };
export type ResourceBinding = { slot: string; resource_id: string; format: 'csv' | 'parquet' };

export function sourceFileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** A safe folder name derived from the project name; empty when nothing usable is left. */
export function projectFolderName(name: string): string {
  const folder = name.trim().replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  return folder === '.' || folder === '..' ? '' : folder;
}

/** The new project folder inside the chosen location, using the location's separator. */
export function projectTarget(parent: string, name: string): string {
  const folder = projectFolderName(name);
  const base = parent.trim().replace(/[\\/]+$/, '');
  if (!base || !folder) return '';
  const separator = base.includes('\\') && !base.includes('/') ? '\\' : '/';
  return base + separator + folder;
}

/** Every rule file input has a chosen original file. */
export function inputsChosen(inputs: RuleInput[] | undefined, files: Record<string, string>): boolean {
  return !!inputs?.length && inputs.every(input => !!files[input.name]?.trim());
}

export function canCreateProject(
  name: string, parent: string, inputs: RuleInput[] | undefined, files: Record<string, string>
): boolean {
  return !!projectTarget(parent, name) && inputsChosen(inputs, files);
}

/**
 * Connect each rule file input to the imported original of the same role. Roles are
 * the input names the file was imported for, so nothing is guessed.
 */
export function bindingsByRole(
  inputs: RuleInput[], resources: ProjectResource[]
): { bindings: ResourceBinding[]; missing: string[] } {
  const bindings: ResourceBinding[] = [];
  const missing: string[] = [];
  for (const input of inputs) {
    const matches = resources.filter(resource => resource.role === input.name);
    if (matches.length === 1) {
      bindings.push({ slot: input.name, resource_id: matches[0].resource_id, format: input.format });
    } else {
      missing.push(input.name);
    }
  }
  return { bindings, missing };
}
