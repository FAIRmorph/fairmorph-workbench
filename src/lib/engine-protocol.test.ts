import { describe, expect, it } from 'vitest';
import { ApprovedDatasetMetadata, DatasetMetadataStatus, CreatedProject, ImportedResource, RulesTemplate, SavedRulesDraft, RegisteredRules, SelectedRules, RulesStatus, engineErrorCode, FieldFacts, RevisedField, ProjectVerification, ExistingProjectResources, EngineEvent, HandshakeResult, ProgressEvent, RunResult, StagedDatasetMetadata, parseEngineEvent } from './engine-protocol';

describe('Engine RUN/2 boundary', () => {
  it('accepts Engine handshake and run support', () => {
    expect(HandshakeResult.parse({
      protocol_version: 'fairmorph.poc.ndjson/1',
      run_schema_version: 'fairmorph.poc.run/2',
      engine_version: '0.1.0',
      commands: ['run']
    }).commands).toContain('run');
  });

  it('rejects an incompatible run contract', () => {
    expect(() => HandshakeResult.parse({
      protocol_version: 'fairmorph.poc.ndjson/1',
      run_schema_version: 'fairmorph.poc.run/1',
      engine_version: '0.1.0',
      commands: ['run']
    })).toThrow();
  });

  it('parses valid RUN output summaries', () => {
    const result = RunResult.parse({run_id: '20261110T120000Z-123456abcdef',
      outputs: [{name: 'selected_events', rows: 2, columns: ['id', 'date']}],
      counts: {changed: 0, rejected: 1, finding: 0}});
    expect(result.outputs[0].rows).toBe(2);
    expect(result.counts.rejected).toBe(1);
  });

  it('rejects missing RUN result fields and invalid counts', () => {
    expect(() => RunResult.parse({run_id: 'foo'})).toThrow();
    expect(() => RunResult.parse({run_id: 'foo',
      outputs: [{name: 'events', rows: -1, columns: []}], counts: {changed: 0, rejected: 0, finding: 0}})).toThrow();
    expect(() => RunResult.parse({run_id: 'foo', outputs: []})).toThrow();
  });

  it('parses NDJSON progress', () => {
    expect(parseEngineEvent(JSON.stringify({
      event: 'progress', stage: 'PROCESSING', percentage: 50, message: 'Running'
    })).event).toBe('progress');
  });

  it('rejects impossible percentages and unexpected events', () => {
    expect(ProgressEvent.safeParse({
      event: 'progress', stage: 'RUN', percentage: 101, message: 'Error'
    }).success).toBe(false);
    expect(EngineEvent.safeParse({event: 'benchmark'}).success).toBe(false);
  });

  it('rejects malformed output and accepts an Engine error envelope', () => {
    expect(() => parseEngineEvent('{invalid')).toThrow();
    expect(parseEngineEvent({event: 'result', status: 'error', message: 'Approval required: rule set'}))
      .toMatchObject({status: 'error'});
  });
});

describe('Project-file dataset metadata revision responses', () => {
  const sha = 'a'.repeat(64);
  it('accepts unconfigured and explicitly approved metadata', () => {
    expect(DatasetMetadataStatus.parse({
      status: 'unconfigured', title: null, revision_sha256: null, metadata: null
    }).status).toBe('unconfigured');
    const approved = DatasetMetadataStatus.parse({
      status: 'approved', title: 'Confirmed scientific title',
      metadata: { title: 'Confirmed scientific title', creators: [{ surname: 'Example' }] },
      revision_sha256: sha, confirmed_by: 'curator', confirmed_at: '2026-11-10T12:00:00Z'
    });
    expect(approved.status === 'approved' && approved.metadata.creators?.[0].surname).toBe('Example');
  });
  it('rejects malformed staged SHA and missing approving user', () => {
    expect(StagedDatasetMetadata.safeParse({
      status: 'staged', revision_sha256: 'bad', title: 'A title'
    }).success).toBe(false);
    expect(ApprovedDatasetMetadata.safeParse({
      status: 'approved', revision_sha256: sha, title: 'A title',
      confirmed_by: '', confirmed_at: '2026-11-10'
    }).success).toBe(false);
  });
});

describe('Project setup Engine result contracts', () => {
  it('accepts Engine-generated project identity', () => {
    expect(CreatedProject.parse({
      project_id: '12345678-1234-4234-8234-123456789abc',
      project_path: '/tmp/my-project.fairmorph'
    }).project_path).toBe('/tmp/my-project.fairmorph');
  });
  it('requires a recognized role and valid source checksum', () => {
    const source = {
      resource_id: 'resource-events-abc', role: 'events',
      original_name: 'events.csv', sha256: 'a'.repeat(64)
    };
    expect(ImportedResource.parse(source).role).toBe('events');
    expect(ImportedResource.safeParse({ ...source, role: 'unknown' }).success).toBe(false);
    expect(ImportedResource.safeParse({ ...source, sha256: 'broken' }).success).toBe(false);
  });
});

describe('rule file setup protocol', () => {
  const sha = 'b'.repeat(64);
  const project_id = '12345678-1234-4234-8234-123456789abc';

  it('accepts explicit input slots, outputs, step and field counts', () => {
    expect(RulesTemplate.parse({
      path: '/tmp/template.json',
      inputs: [{name: 'survey', format: 'csv'}, {name: 'counts', format: 'parquet'}],
      outputs: ['normalized'], steps: 2, fields: 0
    }).inputs).toHaveLength(2);
  });
  it('rejects missing inputs, malformed formats and unpopulated templates', () => {
    const template = {
      path: '/tmp/template.json',
      inputs: [{name: 'events', format: 'csv'}], outputs: ['out'], steps: 1, fields: 1
    };
    expect(RulesTemplate.safeParse({...template, inputs: []}).success).toBe(false);
    expect(RulesTemplate.safeParse({...template, inputs: [{name: 'events', format: 'json'}]}).success).toBe(false);
    expect(RulesTemplate.safeParse({...template, steps: 0}).success).toBe(false);
    expect(RulesTemplate.safeParse({...template, fields: -1}).success).toBe(false);
  });
  it('requires real Engine registration and selection identities', () => {
    expect(SavedRulesDraft.parse({path: '/tmp/project/configurations/drafts/rules.json', inputs: 2}).inputs).toBe(2);
    expect(RegisteredRules.parse({rules_sha256: sha}).rules_sha256).toBe(sha);
    expect(SelectedRules.parse({project_id, active_rules_sha256: sha}).active_rules_sha256).toBe(sha);
    expect(RegisteredRules.safeParse({rules_sha256: '123'}).success).toBe(false);
    expect(SelectedRules.safeParse({project_id, active_rules_sha256: 'not-a-sha'}).success).toBe(false);
  });
  it('reads the confirmation status of the rule set and every field', () => {
    const confirmation = {confirmation_id: 'c1', confirmed_by: 'A. Researcher', confirmed_at: '2026-11-29T10:00:00+00:00'};
    const status = RulesStatus.parse({
      rules: {schema_version: 'fairmorph.rules/1', steps: []},
      approval: {
        rules_sha256: sha,
        rule_set: {revision: 'c'.repeat(64), confirmation},
        fields: [
          {key: 'counts/pup_count', revision: 'd'.repeat(64), status: 'defined', used_by: ['omit'], confirmation: null},
          {key: 'counts/note', revision: 'e'.repeat(64), status: 'unresolved', used_by: [], confirmation: null}
        ]
      }
    });
    expect(status.approval.rule_set.confirmation?.confirmed_by).toBe('A. Researcher');
    expect(status.approval.fields.map(f => f.status)).toEqual(['defined', 'unresolved']);
    expect(RulesStatus.safeParse({...status, rules: {schema_version: 'fairmorph.pipeline/1'}}).success).toBe(false);
  });
  it('reads field facts and a recorded answer, without any suggested answer', () => {
    const facts = FieldFacts.parse({
      rules_sha256: sha, field: 'counts/pup_count', source_object: 'f'.repeat(64),
      cells: 2144, empty: 200, zero: 1598, distinct_values: 30,
      samples: [{value: '0', count: 1598}], definition: {fairmorph: {status: 'unresolved'}, type: 'string'},
      revision: 'a'.repeat(64), confirmation: null
    });
    expect(facts.empty).toBe(200);
    expect(FieldFacts.safeParse({...facts, field: 'pup_count'}).success).toBe(false);
    expect(FieldFacts.safeParse({...facts, zero: -1}).success).toBe(false);
    const revised = RevisedField.parse({
      rules_sha256: 'c'.repeat(64), parent_sha256: sha,
      field: {key: 'counts/pup_count', revision: 'd'.repeat(64), status: 'defined', confirmation: null}
    });
    expect(revised.parent_sha256).toBe(sha);
    expect(RevisedField.safeParse({...revised, parent_sha256: 'x'}).success).toBe(false);
  });
  it('recognises the approval_required error code from the bridge', () => {
    expect(engineErrorCode('approval_required: Approval required: rule set')).toBe('approval_required');
    expect(engineErrorCode('Error: approval_required: Approval required: counts/pup_count')).toBe('approval_required');
    expect(engineErrorCode('Rule file checksum mismatch')).toBeNull();
  });
});

describe('Engine project integrity verification contract', () => {
  const valid = {
    project_path: '/tmp/project.fairmorph',
    source_objects: 2,
    completed_runs: 1,
    exports: 0,
    status: 'verified'
  };

  it('accepts the Engine verify-project result and zero exports', () => {
    expect(ProjectVerification.parse(valid)).toEqual(valid);
    expect(ProjectVerification.parse({ ...valid, completed_runs: 0 }).completed_runs).toBe(0);
  });

  it('rejects failed status and malformed or negative counters', () => {
    expect(ProjectVerification.safeParse({ ...valid, status: 'invalid' }).success).toBe(false);
    expect(ProjectVerification.safeParse({ ...valid, source_objects: -1 }).success).toBe(false);
    expect(ProjectVerification.safeParse({ ...valid, completed_runs: 1.5 }).success).toBe(false);
    expect(ProjectVerification.safeParse({ ...valid, exports: '0' }).success).toBe(false);
    expect(ProjectVerification.safeParse({ ...valid, project_path: '' }).success).toBe(false);
  });
});

describe('existing project resource catalog contract', () => {
  const valid = { resources: [{
    resource_id: 'resource-counts-' + 'a'.repeat(64),
    role: 'counts',
    original_name: 'counts.csv',
    sha256: 'a'.repeat(64)
  }] };

  it('accepts imported resources in existing projects', () => {
    expect(ExistingProjectResources.parse(valid).resources[0].original_name).toBe('counts.csv');
    expect(ExistingProjectResources.parse({ resources: [] }).resources).toEqual([]);
  });

  it('rejects malformed resource identifiers and checksums', () => {
    expect(ExistingProjectResources.safeParse({ resources: [{ ...valid.resources[0], sha256: 'bad' }] }).success).toBe(false);
    expect(ExistingProjectResources.safeParse({ resources: [{ ...valid.resources[0], resource_id: '' }] }).success).toBe(false);
    expect(ExistingProjectResources.safeParse({ resources: [{ ...valid.resources[0], original_name: '' }] }).success).toBe(false);
  });
});
