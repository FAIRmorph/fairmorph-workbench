import { describe, expect, it } from 'vitest';
import { RuleFile, RulesApproval, RunList } from './engine-protocol';
import { fieldAnswerLines, mappingLines, questionKeys } from './rule-file';
import { followingStep, nextStep, stepStates } from './workflow';

const sha = (c: string) => c.repeat(64);
const confirmation = { confirmation_id: 'x', confirmed_by: 'Curator', confirmed_at: '2026-11-29' };
const approval = (pups: 'defined' | 'unresolved', confirmed: { pups: boolean; date: boolean; set: boolean }, rules = 'a') =>
  RulesApproval.parse({
    rules_sha256: sha(rules),
    rule_set: { revision: sha('b'), confirmation: confirmed.set ? confirmation : null },
    fields: [
      { key: 'counts/pup_count', revision: sha('c'), status: pups, used_by: ['pups'],
        confirmation: confirmed.pups ? confirmation : null },
      { key: 'events/date', revision: sha('d'), status: 'defined', used_by: ['events'],
        confirmation: confirmed.date ? confirmation : null },
      { key: 'events/notes', revision: sha('e'), status: 'defined', used_by: [], confirmation: null }
    ]
  });
const run = (id: string, rules: string, pups: string) => ({
  run_id: id, intact: true, started_at: '2026-11-29T03:00:00+00:00', engine_version: '0.1.0',
  rules_sha256: sha(rules), rule_set_revision: sha('b'),
  fields: [{ key: 'counts/pup_count', revision: sha(pups), confirmed_at: '2026-11-29' }],
  counts: { changed: 0, rejected: 0, finding: 0 }
});

describe('demonstrator steps', () => {
  const first = approval('unresolved', { pups: false, date: false, set: false });

  it('asks for the fields the first revision left open, also after they are answered', () => {
    const answered = approval('defined', { pups: true, date: false, set: false }, 'f');
    expect(questionKeys(first, first)).toEqual(['counts/pup_count']);
    expect(questionKeys(first, answered)).toEqual(['counts/pup_count']);
    expect(questionKeys(answered, answered)).toEqual([]);
  });

  it('opens nothing but the project before a rule file exists', () => {
    const states = stepStates({ project: true, approval: null, questionKeys: [], runList: null, exported: false });
    expect(states).toMatchObject({ project: 'todo', questions: 'locked', run: 'locked', result: 'locked' });
    expect(nextStep(states)).toBe('project');
  });

  it('leads through questions, approval, run, export and the changed answer', () => {
    const keys = ['counts/pup_count'];
    let states = stepStates({ project: true, approval: first, questionKeys: keys, runList: null, exported: false });
    expect(states).toMatchObject({ project: 'done', questions: 'todo', decisions: 'todo', run: 'todo', result: 'locked' });
    expect(nextStep(states)).toBe('questions');

    const answered = approval('defined', { pups: true, date: false, set: false });
    states = stepStates({ project: true, approval: answered, questionKeys: keys, runList: null, exported: false });
    expect(states.questions).toBe('done');
    expect(nextStep(states)).toBe('decisions');

    const approved = approval('defined', { pups: true, date: true, set: true });
    const one = RunList.parse({ runs: [run('20261129T030000Z-aaaaaaaaaaaa', 'a', 'c')] });
    states = stepStates({ project: true, approval: approved, questionKeys: keys, runList: one, exported: false });
    expect(states).toMatchObject({ decisions: 'done', run: 'done', result: 'done', export: 'todo', compare: 'todo' });
    expect(nextStep(states)).toBe('export');

    const changed = approval('defined', { pups: true, date: true, set: true }, '9');
    states = stepStates({ project: true, approval: changed, questionKeys: keys, runList: one, exported: true });
    expect(states.run).toBe('todo');
    const two = RunList.parse({ runs: [...one.runs, run('20261129T031000Z-bbbbbbbbbbbb', '9', '7')] });
    states = stepStates({ project: true, approval: changed, questionKeys: keys, runList: two, exported: true });
    expect(states).toMatchObject({ run: 'done', compare: 'done' });
    expect(nextStep(states)).toBe('result');
  });
});

describe('continue', () => {
  it('leads to the following step and ends after the last', () => {
    expect(followingStep('project')).toBe('questions');
    expect(followingStep('export')).toBe('compare');
    expect(followingStep('compare')).toBeNull();
  });
});

describe('rule file as readable answers', () => {
  const rules = RuleFile.parse({
    schema_version: 'fairmorph.rules/1',
    resources: { counts: { resource_id: 'resource-counts-x', format: 'csv' } },
    fields: [{
      resource: 'counts', name: 'pup_count', type: 'integer', description: 'Pups counted per colony.',
      missingValues: [''], constraints: { minimum: 0 },
      fairmorph: { status: 'defined', zero_meaning: 'absence', counting_unit: 'individuals',
        missing_meanings: { '': 'Not counted' } }
    }],
    steps: [{ id: 'pups', operator: 'table.select/1', purpose: 'Keep the pup count.', uses: ['counts/pup_count'] }],
    outputs: ['pups'],
    mappings: { dwca: { core: { row_type: 'Event', table: 'events', id: 'event_id', terms: { eventID: 'event_id' } } } }
  });

  it('restates every answer of a field definition', () => {
    expect(fieldAnswerLines(rules.fields[0])).toEqual([
      'Pups counted per colony.',
      'Data type: whole number, minimum 0',
      'Counting unit: individuals',
      '0 means: counted, none found – not observed in the surveyed area',
      'Missing values: empty cell – Not counted'
    ]);
  });

  it('lists the Darwin Core terms with their source columns', () => {
    expect(mappingLines(rules)).toEqual([{ rowType: 'Event', table: 'events', terms: ['eventID ← event_id'] }]);
  });
});
