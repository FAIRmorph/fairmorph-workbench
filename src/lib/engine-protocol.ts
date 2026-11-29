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
export const DatasetMetadataStatus = z.union([
  z.object({ status: z.literal('unconfigured'), revision_sha256: z.null(), title: z.null() }),
  z.object({
    status: z.literal('approved'),
    revision_sha256: z.string().regex(/^[0-9a-f]{64}$/),
    title: z.string().min(5),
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
  confirmed_by: z.string().min(1),
  confirmed_at: z.string().min(1)
});
export type DatasetMetadata = z.infer<typeof DatasetMetadataStatus>;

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
export const ExistingProjectResources = z.object({
  resources: z.array(z.object({
    resource_id: z.string().min(1),
    original_name: z.string().min(1),
    role: z.string().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/)
  }))
});
export type ExistingProjectResource = z.infer<typeof ExistingProjectResources>['resources'][number];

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
export const RulesStatus = z.object({
  rules: z.object({ schema_version: z.literal('fairmorph.rules/1') }).passthrough(),
  approval: RulesApproval
});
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

/** Engine verify-project result; integrity verification is not scientific validation. */
export const ProjectVerification = z.object({
  project_path: z.string().min(1),
  source_objects: z.number().int().nonnegative(),
  completed_runs: z.number().int().nonnegative(),
  exports: z.number().int().nonnegative(),
  status: z.literal('verified')
});
export type ProjectVerificationResult = z.infer<typeof ProjectVerification>;
