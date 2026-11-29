import { z } from 'zod';

// The Engine owns this protocol. The Workbench validates only the event envelope
// and known result fields; it never interprets scientific results.
export const ProgressEvent = z.object({
  event: z.literal('progress'),
  stage: z.string().min(1),
  percentage: z.number().finite().min(0).max(100),
  message: z.string()
});
export const RunOutput = z.object({
  name: z.string().min(1),
  rows: z.number().int().nonnegative(),
  columns: z.array(z.string())
});
export const RunResult = z.object({
  run_id: z.string().min(1),
  outputs: z.array(RunOutput),
  counts: z.object({
    changed: z.number().int().nonnegative(),
    rejected: z.number().int().nonnegative(),
    finding: z.number().int().nonnegative()
  })
});
export const HandshakeResult = z.object({
  protocol_version: z.literal('fairmorph.poc.ndjson/1'),
  run_schema_version: z.literal('fairmorph.poc.run/2'),
  engine_version: z.string().min(1),
  commands: z.array(z.string())
});
const Person = z.object({
  given_name: z.string().optional(),
  surname: z.string().min(1),
  organization: z.string().optional(),
  email: z.string().optional(),
  orcid: z.string().optional()
});
export type PersonInfo = z.infer<typeof Person>;
/** Descriptive dataset metadata of the approved revision (used for EML). */
export const DatasetMetadataContent = z.object({
  title: z.string().min(5),
  abstract: z.string().optional(),
  language: z.string().optional(),
  license: z.string().optional(),
  creators: z.array(Person).optional(),
  contacts: z.array(Person).optional()
});
export const DatasetMetadataStatus = z.union([
  z.object({
    status: z.literal('unconfigured'), revision_sha256: z.null(), title: z.null(), metadata: z.null()
  }),
  z.object({
    status: z.literal('approved'),
    revision_sha256: z.string().regex(/^[0-9a-f]{64}$/),
    title: z.string().min(5),
    metadata: DatasetMetadataContent,
    confirmed_by: z.string().min(1),
    confirmed_at: z.string().min(1)
  })
]);
export const StagedDatasetMetadata = z.object({
  status: z.literal('staged'),
  revision_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  title: z.string().min(5)
});
export const ApprovedDatasetMetadata = z.object({
  status: z.literal('approved'),
  revision_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  title: z.string().min(5),
  metadata: DatasetMetadataContent,
  confirmed_by: z.string().min(1),
  confirmed_at: z.string().min(1)
});
export type DatasetMetadata = z.infer<typeof DatasetMetadataStatus>;
export type DatasetMetadataContentInfo = z.infer<typeof DatasetMetadataContent>;
/** The project's dataset description draft: prepared with an example or last saved. */
export const DatasetMetadataDraft = DatasetMetadataContent.nullable();

export const ErrorEvent = z.object({
  event: z.literal('result'),
  status: z.literal('error'),
  message: z.string().min(1)
});
export const EngineEvent = z.union([
  ProgressEvent,
  z.object({ event: z.literal('result'), status: z.literal('success'), data: z.unknown() }),
  ErrorEvent
]);

export type Progress = z.infer<typeof ProgressEvent>;
export type RunSummary = z.infer<typeof RunResult>;

export function parseEngineEvent(raw: unknown) {
  return EngineEvent.parse(typeof raw === 'string' ? JSON.parse(raw) : raw);
}

export const CreatedProject = z.object({
  project_id: z.string().uuid(),
  project_path: z.string().min(1)
});
/** A project as the Workbench opens it: name, selected rule file and imported originals. */
export const OpenedProject = z.object({
  project_path: z.string().min(1),
  project_id: z.string().min(1),
  name: z.string().min(1),
  active_rules_sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  resources: z.array(z.object({
    resource_id: z.string().min(1),
    original_name: z.string().min(1),
    role: z.string().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/)
  }))
});
export type OpenedProjectInfo = z.infer<typeof OpenedProject>;
export type ProjectResource = OpenedProjectInfo['resources'][number];

export const ImportedResource = z.object({
  resource_id: z.string().min(1),
  role: z.enum(['events', 'counts']),
  original_name: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/)
});
export type ImportedSource = z.infer<typeof ImportedResource>;

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const RulesTemplate = z.object({
  path: z.string().min(1),
  inputs: z.array(z.object({
    name: z.string().min(1),
    format: z.enum(['csv', 'parquet'])
  })).min(1),
  outputs: z.array(z.string().min(1)).min(1),
  steps: z.number().int().positive(),
  fields: z.number().int().nonnegative()
});
export const SavedRulesDraft = z.object({
  path: z.string().min(1),
  inputs: z.number().int().positive()
});
export const RegisteredRules = z.object({
  rules_sha256: Sha256
});
export const SelectedRules = z.object({
  project_id: z.string().uuid(),
  active_rules_sha256: Sha256
});
export type RulesTemplateInfo = z.infer<typeof RulesTemplate>;

/** A bundled example: example content, not product (spec 2.12). */
export const ExampleProject = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  template: RulesTemplate,
  files: z.record(z.string(), z.string().min(1)),
  dataset_metadata: z.string().min(1).nullable()
});
export type ExampleProjectInfo = z.infer<typeof ExampleProject>;

/** A named person's confirmation of one revision, as recorded by the Engine. */
const Confirmation = z.object({
  confirmation_id: z.string().min(1),
  confirmed_by: z.string().min(1),
  confirmed_at: z.string().min(1)
}).nullable();
/** Engine approval status of a rule file (show-rules, confirm-rules). */
export const RulesApproval = z.object({
  rules_sha256: Sha256,
  rule_set: z.object({ revision: Sha256, confirmation: Confirmation }),
  fields: z.array(z.object({
    key: z.string().min(1),
    revision: Sha256,
    status: z.enum(['defined', 'unresolved']),
    used_by: z.array(z.string()),
    confirmation: Confirmation
  }))
});
/** One field definition of a rule file: Table Schema plus the `fairmorph` extension. */
export const RuleField = z.object({
  resource: z.string().min(1),
  name: z.string().min(1),
  type: z.string().optional(),
  description: z.string().optional(),
  missingValues: z.array(z.string()).optional(),
  constraints: z.record(z.string(), z.unknown()).optional(),
  fairmorph: z.object({
    status: z.enum(['defined', 'unresolved']),
    counting_unit: z.string().optional(),
    zero_meaning: z.string().optional(),
    missing_meanings: z.record(z.string(), z.string()).optional(),
    conversions: z.record(z.string(), z.object({ value: z.number(), meaning: z.string() }).passthrough()).optional(),
    basis: z.string().optional(),
    suggestion: z.object({ origin: z.string() }).passthrough().optional()
  }).passthrough()
}).passthrough();
export type RuleFieldInfo = z.infer<typeof RuleField>;
const DwcaTable = z.object({
  row_type: z.string().min(1),
  table: z.string().min(1),
  terms: z.record(z.string(), z.unknown())
}).passthrough();
/** A registered rule file (`fairmorph.rules/1`) as show-rules returns it. */
export const RuleFile = z.object({
  schema_version: z.literal('fairmorph.rules/1'),
  title: z.string().optional(),
  parent_sha256: Sha256.nullable().optional(),
  fields: z.array(RuleField),
  steps: z.array(z.object({
    id: z.string().min(1),
    operator: z.string().min(1),
    purpose: z.string().optional(),
    uses: z.array(z.string()).optional()
  }).passthrough()),
  outputs: z.array(z.string()),
  mappings: z.object({
    dwca: z.object({ core: DwcaTable, extensions: z.array(DwcaTable).optional() }).passthrough().optional()
  }).passthrough().optional()
}).passthrough();
export type RuleFileInfo = z.infer<typeof RuleFile>;
export const RulesStatus = z.object({
  rules: RuleFile,
  approval: RulesApproval
});
export type RulesStatusInfo = z.infer<typeof RulesStatus>;
export type RulesApprovalInfo = z.infer<typeof RulesApproval>;

/** Engine facts about a field's source column (inspect-field); no suggested answer. */
export const FieldFacts = z.object({
  rules_sha256: Sha256,
  field: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*\/.+$/),
  source_object: Sha256,
  cells: z.number().int().nonnegative(),
  empty: z.number().int().nonnegative(),
  zero: z.number().int().nonnegative(),
  distinct_values: z.number().int().nonnegative(),
  samples: z.array(z.object({ value: z.string(), count: z.number().int().positive() })),
  definition: z.object({ fairmorph: z.object({ status: z.enum(['defined', 'unresolved']) }).passthrough() })
    .passthrough().nullable(),
  revision: Sha256.nullable(),
  confirmation: Confirmation
});
export type FieldFactsInfo = z.infer<typeof FieldFacts>;
/** A recorded answer: a new rule file revision naming its parent (revise-field). */
export const RevisedField = z.object({
  rules_sha256: Sha256,
  parent_sha256: Sha256,
  field: z.object({
    key: z.string().min(1),
    revision: Sha256,
    status: z.enum(['defined', 'unresolved']),
    confirmation: Confirmation
  })
});

/** Engine error code prefixed by the Workbench bridge, e.g. "approval_required: …". */
export function engineErrorCode(message: string): string | null {
  const match = /^(?:Error: )?([a-z_]+): /.exec(message);
  return match ? match[1] : null;
}

const AuditValue = z.object({
  type: z.enum(['missing', 'boolean', 'integer', 'number', 'date', 'string']),
  value: z.union([z.string(), z.number(), z.boolean()]).optional()
});
export type AuditValueInfo = z.infer<typeof AuditValue>;
const Count = z.number().int().nonnegative();
/** A verified RUN for people (show-run): decisions, counts and located audit entries. */
export const RunView = z.object({
  run_id: z.string().min(1),
  started_at: z.string().min(1),
  engine_version: z.string().min(1),
  rules_sha256: Sha256,
  verified: z.literal(true),
  approval: RulesApproval.omit({ fields: true }).extend({
    fields: z.array(RulesApproval.shape.fields.element.omit({ status: true }).passthrough())
  }),
  sources: z.array(z.object({
    name: z.string().min(1),
    sha256: Sha256,
    original_names: z.array(z.string())
  }).passthrough()),
  fields: z.array(z.object({
    key: z.string().min(1),
    revision: Sha256,
    used_by: z.array(z.string()),
    confirmed: z.boolean(),
    type: z.string().optional(),
    read: Count.optional(),
    missing: Count.optional(),
    changed: Count.optional(),
    valid: Count.optional(),
    zeros: Count.optional(),
    rejected: Count.optional(),
    findings: Count.optional(),
    definition: z.object({
      type: z.string(),
      missingValues: z.array(z.string()).optional(),
      constraints: z.record(z.string(), z.unknown()).optional()
    }).passthrough().nullable()
  })),
  steps: z.array(z.object({
    step_id: z.string().min(1),
    operator: z.string().min(1),
    purpose: z.string().nullable(),
    uses: z.array(z.string()),
    input_rows: z.array(Count),
    output_rows: Count,
    records_left_out: Count,
    values_changed: Count
  }).passthrough()),
  outputs: z.array(RunOutput),
  counts: RunResult.shape.counts,
  has_dwca_mapping: z.boolean(),
  entries: z.array(z.object({
    kind: z.enum(['changed', 'rejected', 'finding']),
    rule: z.string().min(1),
    rule_revision: z.string().min(1),
    source_object: Sha256.nullable(),
    source_row: z.number().int().nullable(),
    source_column: z.string().nullable(),
    before: AuditValue,
    after: AuditValue,
    message: z.string().nullable()
  })),
  entries_total: Count,
  exports: z.array(z.object({
    export_id: z.string().min(1),
    profile_id: z.string().min(1),
    created_at: z.string().min(1),
    artifacts: z.array(z.string())
  }))
});
export type RunViewInfo = z.infer<typeof RunView>;

/** Darwin Core Archive with EML written by the Engine (export-dwca). */
export const DwcaExport = z.object({
  export_id: z.string().min(1),
  source_run_id: z.string().min(1),
  format: z.literal('dwca'),
  archive_path: z.string().min(1),
  archive_sha256: Sha256,
  dataset_metadata_revision_sha256: Sha256,
  tables: z.array(z.object({ row_type: z.string().min(1), file: z.string().min(1), rows: Count })),
  derived_terms: z.array(z.object({
    row_type: z.string().min(1),
    term: z.string().min(1),
    from_term: z.string().min(1),
    fields: z.array(z.string()),
    other_fields: z.array(z.string()),
    absent: Count,
    present: Count,
    not_set: Count
  }).passthrough()).default([]),
  eml_schema_validated: z.literal(true),
  meta_xml_schema_validated: z.literal(true)
});
export type DwcaExportInfo = z.infer<typeof DwcaExport>;

/** All RUNs of a project with the rule file and answer revisions each relied on (list-runs). */
export const RunList = z.object({
  runs: z.array(z.union([
    z.object({
      run_id: z.string().min(1),
      intact: z.literal(true),
      started_at: z.string().min(1),
      engine_version: z.string().min(1),
      rules_sha256: Sha256,
      rule_set_revision: Sha256,
      fields: z.array(z.object({
        key: z.string().min(1),
        revision: Sha256,
        confirmed_at: z.string().nullable(),
        changed: Count.optional(),
        missing: Count.optional(),
        zeros: Count.optional()
      }).passthrough()),
      counts: RunResult.shape.counts
    }),
    z.object({ run_id: z.string().min(1), intact: z.literal(false), problem: z.string() })
  ]))
});
export type RunListInfo = z.infer<typeof RunList>;
