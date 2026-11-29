import { describe, expect, it } from 'vitest';
import {
  bindingsByRole, canCreateProject, inputsChosen, projectFolderName, projectTarget, sourceFileName
} from './project-setup';

const inputs = [
  { name: 'events', format: 'csv' as const },
  { name: 'counts', format: 'csv' as const }
];
const resource = (role: string, c: string) => ({
  resource_id: `resource-${role}-${c.repeat(64)}`, original_name: `${role}.csv`, role, sha256: c.repeat(64)
});

describe('project setup', () => {
  it('derives a safe folder name from the project name', () => {
    expect(projectFolderName(' Seal census 2026 ')).toBe('Seal-census-2026');
    expect(projectFolderName('../outside')).toBe('outside');
    expect(projectFolderName('a/b\\c')).toBe('a-b-c');
    for (const name of ['', '   ', '..', '.', '///']) expect(projectFolderName(name)).toBe('');
  });

  it('places the project folder inside the chosen location', () => {
    expect(projectTarget('/home/me/', 'Seals')).toBe('/home/me/Seals');
    expect(projectTarget('C:\\Users\\me', 'Seals')).toBe('C:\\Users\\me\\Seals');
    expect(projectTarget('', 'Seals')).toBe('');
    expect(projectTarget('/home/me', '..')).toBe('');
  });

  it('requires a name, a location and one original file per rule file input', () => {
    const files = { events: '/raw/events.csv', counts: '/raw/counts.csv' };
    expect(inputsChosen(inputs, files)).toBe(true);
    expect(canCreateProject('Seals', '/home/me', inputs, files)).toBe(true);
    expect(canCreateProject('Seals', '/home/me', inputs, { events: '/raw/events.csv' })).toBe(false);
    expect(canCreateProject('Seals', '/home/me', undefined, files)).toBe(false);
    expect(canCreateProject('', '/home/me', inputs, files)).toBe(false);
  });

  it('connects inputs only to the one imported original of the same role', () => {
    const result = bindingsByRole(inputs, [resource('events', 'a'), resource('counts', 'b')]);
    expect(result.missing).toEqual([]);
    expect(result.bindings).toEqual([
      { slot: 'events', resource_id: `resource-events-${'a'.repeat(64)}`, format: 'csv' },
      { slot: 'counts', resource_id: `resource-counts-${'b'.repeat(64)}`, format: 'csv' }
    ]);
    const ambiguous = bindingsByRole(inputs, [resource('events', 'a'), resource('counts', 'b'), resource('counts', 'c')]);
    expect(ambiguous.missing).toEqual(['counts']);
    expect(bindingsByRole(inputs, []).missing).toEqual(['events', 'counts']);
  });

  it('shows file names without their folders', () => {
    expect(sourceFileName('/raw/counts.csv')).toBe('counts.csv');
    expect(sourceFileName('C:\\raw\\counts.csv')).toBe('counts.csv');
  });
});
