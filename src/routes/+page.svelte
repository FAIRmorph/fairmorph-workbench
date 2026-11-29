<script lang="ts">
  import { onMount } from 'svelte';
  import { canInitializeProject, importsReady, resourceBindingsComplete, runButtonReady, sourceFileName, type SourceFile } from '$lib/project-setup';
  import { invoke } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import {
    ApprovedDatasetMetadata, DatasetMetadataStatus, HandshakeResult,
    ProgressEvent, RunResult, StagedDatasetMetadata, CreatedProject, ImportedResource, RulesTemplate, SavedRulesDraft, RegisteredRules, SelectedRules, RulesStatus, RulesApproval, FieldFacts, RevisedField, ProjectVerification, ExistingProjectResources, engineErrorCode,
    type DatasetMetadata, type Progress, type RunSummary, type RulesTemplateInfo, type RulesApprovalInfo, type FieldFactsInfo, type ProjectVerificationResult, type ExistingProjectResource
  } from '$lib/engine-protocol';

  let project = $state('');
  let newName = $state('');
  let parentFolder = $state('');
  let folderName = $state('');
  let setupProject = $state('');
  let setupFiles = $state<SourceFile[]>([]);
  let setupMessage = $state('');
  let rulesTemplate = $state<RulesTemplateInfo | null>(null);
  let resourceBindings = $state<Record<string, string>>({});
  let resourceFormats = $state<Record<string, 'csv' | 'parquet'>>({});
  let rulesSaved = $state(false);
  let rulesSha = $state('');
  let selectedRulesSha = $state('');
  let rulesApproval = $state<RulesApprovalInfo | null>(null);
  let rulesConfirmer = $state('');
  let parentRulesSha = $state('');
  let questionField = $state('');
  let facts = $state<FieldFactsInfo | null>(null);
  let answerType = $state('');
  let answerDescription = $state('');
  let answerUnit = $state('');
  let answerMinimum = $state('');
  let answerMaximum = $state('');
  let answerZero = $state('');
  let answerEmptyMeaning = $state('');
  let answerBasis = $state('');
  let answerReady = $derived(!!facts && !!answerType && !!answerDescription.trim() && !!answerZero
    && (facts.empty === 0 || !!answerEmptyMeaning.trim())
    && (!answerMinimum.trim() || Number.isFinite(Number(answerMinimum)))
    && (!answerMaximum.trim() || Number.isFinite(Number(answerMaximum))));
  let resourceProject = $state('');
  let projectResources = $state<ExistingProjectResource[]>([]);
  let resourcesBusy = $state(false);
  let resourcesMessage = $state('');
  let resourcesError = $state('');
  let canConfigureRules = $derived(!!project.trim() && project.trim() === resourceProject && projectResources.length > 0);
  let canRunSelectedRules = $derived(runButtonReady(project, resourceProject, selectedRulesSha));
  let rulesBusy = $state(false);
  let rulesError = $state('');
  let rulesMessage = $state('');
  let bindingsComplete = $derived(resourceBindingsComplete(rulesTemplate?.inputs,
    projectResources.map(resource => ({ imported: true, resourceId: resource.resource_id })),
    resourceBindings, resourceFormats));
  let setupBusy = $state(false);
  let setupError = $state('');
  let setupReady = $derived(!!setupProject && setupFiles.some(file => file.imported));
  let canInitialize = $derived(canInitializeProject(newName, parentFolder, folderName));
  let busy = $state(false);
  let engineVersion = $state('');
  let error = $state('');
  let information = $state('');
  let progress = $state<Progress | null>(null);
  let run = $state<RunSummary | null>(null);
  let verification = $state<ProjectVerificationResult | null>(null);
  let verificationError = $state('');
  let verificationBusy = $state(false);
  let dataset = $state<DatasetMetadata | null>(null);
  let title = $state('');
  let confirmingUser = $state('');
  let stagedSha = $state<string | null>(null);
  let savedDraft = $state(false);
  let currentProject = $state('');

  function invalidateRules() {
    rulesTemplate = null;
    resourceBindings = {};
    resourceFormats = {};
    rulesSaved = false;
    rulesSha = '';
    selectedRulesSha = '';
    rulesApproval = null;
    parentRulesSha = '';
    closeQuestions();
    rulesError = '';
    rulesMessage = '';
    resourceProject = '';
    projectResources = [];
    resourcesMessage = '';
    resourcesError = '';
  }

  function invalidateEditor() {
    verification = null;
    verificationError = '';
    dataset = null;
    stagedSha = null;
    savedDraft = false;
    information = '';
    title = '';
  }

  onMount(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    listen<unknown>('engine-progress', ({ payload }) => {
      if (!busy || disposed) return;
      const parsed = ProgressEvent.safeParse(payload);
      if (parsed.success) progress = parsed.data;
      else error = 'Ungültiges Fortschrittsereignis der Engine.';
    }).then(stop => {
      if (disposed) stop();
      else unsubscribe = stop;
    }).catch(e => error = String(e));
    return () => { disposed = true; unsubscribe?.(); };
  });

  async function loadExistingResources() {
    const target = project.trim();
    if (!target) {
      resourcesError = 'Bitte zuerst einen Projektordner auswählen oder einen Projektpfad eintragen.';
      return;
    }
    if (busy || setupBusy || rulesBusy || verificationBusy || resourcesBusy) {
      resourcesError = 'Der Ladevorgang ist derzeit durch eine andere laufende Aktion gesperrt.';
      return;
    }
    resourcesBusy = true;
    invalidateRules();
    error = '';
    resourcesMessage = 'Importierte Projektressourcen werden eingelesen …';
    try {
      const result = ExistingProjectResources.parse(await invoke('list_project_resources', { project: target }));
      if (project.trim() === target) {
        projectResources = result.resources;
        resourceProject = target;
        const count = result.resources.length;
        resourcesMessage = count > 0
          ? count + ' importierte Ressource(n) geladen. Die Regeldatei kann konfiguriert werden.'
          : 'Das Projekt wurde gelesen, enthält aber noch keine importierten Ressourcen.';
      }
    } catch (e) {
      if (project.trim() === target) {
        resourcesMessage = '';
        resourcesError = 'Projektressourcen konnten nicht geladen werden: ' + String(e);
      }
    } finally {
      resourcesBusy = false;
    }
  }

  async function chooseExistingProject() {
    if (busy || setupBusy || rulesBusy || verificationBusy || resourcesBusy) return;
    error = '';
    try {
      const selected = await invoke<string | null>('choose_existing_project');
      // Cancellation must preserve the current selection and editor state.
      if (selected) {
        if (selected !== project.trim()) {
          project = selected;
          invalidateEditor();
          invalidateRules();
          run = null;
          progress = null;
        }
        // Re-selecting the same directory must refresh resource discovery too.
        await loadExistingResources();
      }
    } catch (e) {
      error = String(e);
    }
  }

  async function chooseParent() {
    if (busy || setupBusy) return;
    setupError = '';
    try {
      const selected = await invoke<string | null>('choose_project_parent');
      if (selected) parentFolder = selected;
    } catch (e) {
      setupError = String(e);
    }
  }

  async function addSources() {
    if (!setupProject || setupBusy || busy) return;
    setupError = '';
    try {
      const paths = await invoke<string[]>('choose_source_files');
      for (const path of paths) {
        if (!setupFiles.some(file => file.path === path)) {
          setupFiles = [...setupFiles, { path, role: '', imported: false, checksum: '', resourceId: '' }];
        }
      }
    } catch (e) {
      setupError = String(e);
    }
  }

  async function initializeNewProject() {
    if (!canInitialize || busy || setupBusy || setupProject) return;
    setupBusy = true;
    setupError = '';
    setupMessage = '';
    const folder = parentFolder.replace(/[\\/]$/, '');
    const target = folder + (folder.endsWith(':') ? '/' : '/') + folderName.trim();
    try {
      const created = CreatedProject.parse(await invoke('create_project', {
        project: target,
        name: newName.trim()
      }));
      setupProject = created.project_path;
      project = created.project_path;
      invalidateEditor();
      invalidateRules();
      setupMessage = 'Projekt angelegt. Bitte Originaldateien auswählen und deren Rollen festlegen.';
    } catch (e) {
      setupError = String(e);
    } finally {
      setupBusy = false;
    }
  }

  async function importSources() {
    if (!setupProject || busy || setupBusy) return;
    const pending = setupFiles.filter(file => !file.imported);
    if (!importsReady(setupFiles)) {
      setupError = 'Jeder noch nicht importierten Datei muss explizit events oder counts zugeordnet werden.';
      return;
    }
    setupBusy = true;
    setupError = '';
    setupMessage = '';
    try {
      for (const file of pending) {
        const imported = ImportedResource.parse(await invoke('import_project_source', {
          project: setupProject,
          source: file.path,
          role: file.role
        }));
        setupFiles = setupFiles.map(item => item.path === file.path
          ? { ...item, imported: true, checksum: imported.sha256, resourceId: imported.resource_id }
          : item);
      }
      if (project.trim() === setupProject) {
        resourceProject = setupProject;
        projectResources = setupFiles.filter(item => item.imported).map(item => ({
          original_name: sourceFileName(item.path), role: item.role,
          resource_id: item.resourceId, sha256: item.checksum
        }));
      }
      setupMessage = 'Dateien unverändert importiert. Das Projekt kann jetzt konfiguriert werden.';
    } catch (e) {
      setupError = String(e) + ' Erfolgreiche Importe bleiben registriert; fehlgeschlagene Dateien können erneut importiert werden.';
    } finally {
      setupBusy = false;
    }
  }

  function removePendingSource(path: string) {
    setupFiles = setupFiles.filter(file => file.path !== path || file.imported);
  }

  async function chooseRulesTemplate() {
    if (!canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    rulesMessage = '';
    try {
      const result = await invoke<unknown | null>('choose_rules_template');
      if (result) {
        const template = RulesTemplate.parse(result);
        rulesTemplate = template;
        resourceBindings = {};
        resourceFormats = Object.fromEntries(
          template.inputs.map(input => [input.name, input.format])
        );
        rulesSaved = false;
        rulesSha = '';
        selectedRulesSha = '';
        rulesApproval = null;
      }
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  function resetRulesDraft() {
    rulesSaved = false;
    rulesSha = '';
    selectedRulesSha = '';
    rulesApproval = null;
    rulesMessage = '';
  }

  async function saveRulesDraft() {
    if (!rulesTemplate || !bindingsComplete || !canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      const bindings = rulesTemplate.inputs.map(input => ({
        slot: input.name,
        resource_id: resourceBindings[input.name],
        format: resourceFormats[input.name]
      }));
      SavedRulesDraft.parse(await invoke('save_project_rules_draft', {
        project: resourceProject,
        template: rulesTemplate.path,
        bindings
      }));
      rulesSaved = true;
      rulesMessage = 'Regeldatei als bearbeitbarer Projekt-Entwurf gespeichert.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function registerRules() {
    if (!rulesSaved || !canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      const registered = RegisteredRules.parse(await invoke('register_project_rules', {
        project: resourceProject
      }));
      rulesSha = registered.rules_sha256;
      rulesApproval = await readRulesStatus(resourceProject, rulesSha);
      rulesMessage = 'Unveränderliche Regeldatei registriert. Nichts ist bestätigt; vor dem RUN muss eine Person sie bestätigen.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function readRulesStatus(target: string, sha: string): Promise<RulesApprovalInfo> {
    const status = RulesStatus.parse(await invoke('show_project_rules', {
      project: target, rulesSha256: sha
    }));
    return status.approval;
  }

  async function confirmRules() {
    if (!rulesSha || !rulesConfirmer.trim() || !canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      rulesApproval = RulesApproval.parse(await invoke('confirm_project_rules', {
        project: resourceProject,
        rulesSha256: rulesSha,
        confirmedBy: rulesConfirmer.trim(),
        fields: null
      }));
      rulesMessage = 'Regelsatz und alle definierten Felder ausdrücklich bestätigt.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  function closeQuestions() {
    questionField = '';
    facts = null;
  }

  /** Open the questions for one field. Only the person's own earlier answer is shown again. */
  async function openQuestions(key: string) {
    if (!rulesSha || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      const result = FieldFacts.parse(await invoke('inspect_project_field', {
        project: resourceProject, rulesSha256: rulesSha, field: key
      }));
      const own = result.definition?.fairmorph.status === 'defined' ? result.definition : null;
      const constraints = (own?.constraints ?? {}) as { minimum?: number; maximum?: number };
      const extension = (own?.fairmorph ?? {}) as Record<string, unknown>;
      const meanings = (extension.missing_meanings ?? {}) as Record<string, string>;
      answerType = own ? String(own.type ?? '') : '';
      answerDescription = own ? String(own.description ?? '') : '';
      answerUnit = own ? String(extension.counting_unit ?? '') : '';
      answerMinimum = constraints.minimum !== undefined ? String(constraints.minimum) : '';
      answerMaximum = constraints.maximum !== undefined ? String(constraints.maximum) : '';
      answerZero = own ? String(extension.zero_meaning ?? '') : '';
      answerEmptyMeaning = meanings[''] ?? '';
      answerBasis = own ? String(extension.basis ?? '') : '';
      facts = result;
      questionField = key;
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function saveAnswer() {
    if (!facts || !answerReady || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    const parent = rulesSha;
    try {
      const revised = RevisedField.parse(await invoke('answer_project_field', {
        project: resourceProject,
        rulesSha256: parent,
        answer: {
          field: questionField,
          field_type: answerType,
          description: answerDescription,
          counting_unit: answerUnit.trim() || null,
          minimum: answerMinimum.trim() ? Number(answerMinimum) : null,
          maximum: answerMaximum.trim() ? Number(answerMaximum) : null,
          zero_meaning: answerZero,
          empty_meaning: facts.empty > 0 ? answerEmptyMeaning : null,
          basis: answerBasis.trim() || null
        }
      }));
      rulesSha = revised.rules_sha256;
      parentRulesSha = revised.parent_sha256;
      selectedRulesSha = '';
      rulesApproval = await readRulesStatus(resourceProject, rulesSha);
      closeQuestions();
      rulesMessage = 'Antwort zu ' + revised.field.key + ' als neue Revision der Regeldatei gespeichert. Sie zählt, sobald sie bestätigt ist; danach die neue Revision auswählen.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function confirmField(key: string) {
    if (!rulesSha || !rulesConfirmer.trim() || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      rulesApproval = RulesApproval.parse(await invoke('confirm_project_rules', {
        project: resourceProject, rulesSha256: rulesSha,
        confirmedBy: rulesConfirmer.trim(), fields: [key]
      }));
      rulesMessage = 'Feld ' + key + ' ausdrücklich bestätigt.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function selectRules() {
    if (!rulesSha || !canConfigureRules || busy || setupBusy || rulesBusy || resourcesBusy) return;
    rulesBusy = true;
    rulesError = '';
    try {
      const selected = SelectedRules.parse(await invoke('select_registered_rules', {
        project: resourceProject,
        rulesSha256: rulesSha
      }));
      selectedRulesSha = selected.active_rules_sha256;
      rulesMessage = 'Regeldatei aktiv. Ein RUN wird nicht automatisch gestartet.';
    } catch (e) {
      rulesError = String(e);
    } finally {
      rulesBusy = false;
    }
  }

  async function checkEngine() {
    busy = true;
    error = '';
    try {
      const response = HandshakeResult.parse(await invoke('engine_handshake'));
      for (const command of [
        'init-project', 'import-resource', 'register-rules', 'show-rules', 'confirm-rules', 'inspect-field', 'revise-field', 'select-rules', 'run', 'show-dataset-metadata',
        'stage-dataset-metadata', 'approve-dataset-metadata'
      ]) {
        if (!response.commands.includes(command)) {
          throw new Error('Engine unterstützt ' + command + ' nicht.');
        }
      }
      engineVersion = response.engine_version;
    } catch (e) {
      engineVersion = '';
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function loadDataset() {
    if (busy || !project.trim()) return;
    busy = true;
    error = '';
    information = '';
    stagedSha = null;
    savedDraft = false;
    const target = project.trim();
    try {
      const response = DatasetMetadataStatus.parse(
        await invoke('dataset_metadata_status', { project: target })
      );
      dataset = response;
      currentProject = target;
      title = response.title ?? '';
    } catch (e) {
      invalidateEditor();
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function saveDraft() {
    if (busy || !dataset || project.trim() !== currentProject) return;
    busy = true;
    error = '';
    information = '';
    stagedSha = null;
    savedDraft = false;
    try {
      await invoke('save_dataset_metadata_draft', {
        project: currentProject,
        title,
        parentRevisionSha256: dataset.revision_sha256
      });
      savedDraft = true;
      information = 'Entwurf gespeichert, noch nicht registriert oder bestätigt.';
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function stageDraft() {
    if (!savedDraft || busy || project.trim() !== currentProject) return;
    busy = true;
    error = '';
    stagedSha = null;
    try {
      const staged = StagedDatasetMetadata.parse(
        await invoke('stage_dataset_metadata', { project: currentProject })
      );
      stagedSha = staged.revision_sha256;
      information = 'Unveränderliche Revision registriert, aber noch nicht freigegeben.';
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function confirmDraft() {
    if (!stagedSha || !confirmingUser.trim() || busy || project.trim() !== currentProject) return;
    busy = true;
    error = '';
    const revision = stagedSha;
    try {
      const approved = ApprovedDatasetMetadata.parse(
        await invoke('confirm_dataset_metadata', {
          project: currentProject,
          revisionSha256: revision,
          confirmedBy: confirmingUser.trim()
        })
      );
      dataset = approved;
      title = approved.title;
      stagedSha = null;
      savedDraft = false;
      information = 'Revision ausdrücklich bestätigt und jetzt für neue RUNs aktiv.';
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  }

  async function verifyCurrentProject() {
    const target = project.trim();
    if (!target || busy || setupBusy || rulesBusy || verificationBusy) return;
    verificationBusy = true;
    verification = null;
    verificationError = '';
    try {
      const result = ProjectVerification.parse(await invoke('verify_project', { project: target }));
      // Never display a result belonging to a project that the user has since changed.
      if (project.trim() === target) verification = result;
    } catch (e) {
      if (project.trim() === target) verificationError = String(e);
    } finally {
      verificationBusy = false;
    }
  }

  async function startRun() {
    if (!canRunSelectedRules || busy || setupBusy || rulesBusy || verificationBusy || !!stagedSha) return;
    busy = true;
    error = '';
    run = null;
    verification = null;
    verificationError = '';
    progress = null;
    const target = project.trim();
    try {
      run = RunResult.parse(await invoke('run_project', { project: target }));
    } catch (e) {
      const message = String(e);
      if (engineErrorCode(message) === 'approval_required') {
        error = 'Bestätigung erforderlich: Die Engine startet keinen RUN, solange der Regelsatz oder ein verwendetes Feld unbestätigt ist. '
          + message.replace(/^(?:Error: )?approval_required: /, '');
        try {
          if (target === resourceProject && selectedRulesSha) {
            rulesApproval = await readRulesStatus(target, selectedRulesSha);
          }
        } catch {
          // The status view is informative only; the RUN error stays visible.
        }
      } else {
        error = message;
      }
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>FAIRmorph Workbench</title></svelte:head>
<main>
  <h1>FAIRmorph Workbench</h1>
  <p class="intro">Proof of Concept · Regeldateien mit bestätigten Felddefinitionen und nachvollziehbaren RUNs.</p>

  <section aria-labelledby="engine-title">
    <h2 id="engine-title">Engine-Verbindung</h2>
    <button disabled={busy} onclick={checkEngine}>Verbindung prüfen</button>
    {#if engineVersion}<p>Engine-Version: <code>{engineVersion}</code></p>{/if}
  </section>

  <section aria-labelledby="setup-title">
    <h2 id="setup-title">Neues Projekt · Einrichtung</h2>
    <p class="note">Vorhandene FAIRmorph-Engine: Projekt initialisieren, Originaldateien importieren und technische Rollen ausdrücklich zuweisen. Keine automatische wissenschaftliche Freigabe.</p>
    <label for="setup-name">Projektname</label>
    <input id="setup-name" bind:value={newName} disabled={setupBusy || !!setupProject} placeholder="Mein Forschungsprojekt" />
    <label for="setup-parent">Übergeordnetes Verzeichnis</label>
    <div class="setup-inline">
      <input id="setup-parent" bind:value={parentFolder} disabled={setupBusy || !!setupProject} placeholder="Absoluter Pfad zum Speicherort" />
      <button onclick={chooseParent} disabled={setupBusy || !!setupProject || busy}>Ordner auswählen</button>
    </div>
    <label for="setup-folder">Name des neuen Projektordners</label>
    <input id="setup-folder" bind:value={folderName} disabled={setupBusy || !!setupProject} placeholder="MeinProjekt.fairmorph" />
    <button onclick={initializeNewProject} disabled={!canInitialize || setupBusy || !!setupProject || busy}>
      {setupBusy ? 'Engine arbeitet …' : 'Projekt anlegen'}
    </button>
    {#if setupProject}
      <p role="status"><strong>Projekt angelegt:</strong> <code>{setupProject}</code></p>
      <h3>Originaldateien und Ressourcenrollen</h3>
      <p class="note">Jede Originaldatei braucht eine ausdrücklich gewählte Rolle. Die Rollen <code>events</code> und <code>counts</code> sind zunächst technische Ressourcenbezeichnungen, keine bestätigte wissenschaftliche Entity-Zuordnung.</p>
      <button onclick={addSources} disabled={setupBusy || busy}>Dateien auswählen</button>
      {#each setupFiles as file (file.path)}
        <div class="source-row">
          <div class="source-info">
            <strong>{sourceFileName(file.path)}</strong>
            <span class="note">{file.path}</span>
            {#if file.imported}
              <span class="note">Importiert · SHA-256: <code>{file.checksum}</code></span>
            {/if}
          </div>
          <label>
            <span>Rolle</span>
            <select disabled={file.imported || setupBusy} value={file.role}
              onchange={(event) => {
                const role = event.currentTarget.value as '' | 'events' | 'counts';
                setupFiles = setupFiles.map(item => item.path === file.path ? { ...item, role } : item);
              }}>
              <option value="">Bitte wählen</option>
              <option value="events">events – Ereignisse</option>
              <option value="counts">counts – Zählungen</option>
            </select>
          </label>
          {#if !file.imported}
            <button onclick={() => removePendingSource(file.path)} disabled={setupBusy}>Entfernen</button>
          {/if}
        </div>
      {/each}
      <button onclick={importSources} disabled={setupBusy || busy || !importsReady(setupFiles)}>
        Originaldateien importieren
      </button>
      {#if setupReady}
        <p class="note">Das Projekt ist initialisiert und enthält importierte Ressourcen. Für einen RUN muss anschließend eine Regeldatei registriert, bestätigt und ausgewählt werden.</p>
      {/if}
    {/if}
    {#if setupMessage}<p role="status">{setupMessage}</p>{/if}
    {#if setupError}<p role="alert" class="error">{setupError}</p>{/if}
  </section>

  <section aria-labelledby="project-title">
    <h2 id="project-title">Projekt</h2>
    <label for="project">Projektverzeichnis</label>
    <div class="setup-inline">
      <input id="project" type="text" bind:value={project}
        disabled={busy || setupBusy || rulesBusy || verificationBusy || resourcesBusy}
        oninput={() => { invalidateEditor(); invalidateRules(); run = null; progress = null; }}
        placeholder="/pfad/zum/fairmorph-projekt" autocomplete="off" />
      <button onclick={chooseExistingProject}
        disabled={busy || setupBusy || rulesBusy || verificationBusy || resourcesBusy}>Projektordner auswählen</button>
    </div>
    <p class="note">Bestehenden Projektordner mit <code>project.json</code> auswählen oder den Pfad manuell eingeben. Nur der Projektpfad wird an den Engine-Prozess übergeben. Fachliche Werte
      werden ausschließlich in Projektdateien gespeichert und von der Engine selbst gelesen.</p>
    <button type="button" onclick={loadExistingResources} disabled={resourcesBusy}>
      {resourcesBusy ? 'Ressourcen werden geladen …' : 'Projektressourcen laden'}
    </button>
    {#if resourcesMessage}<p role="status">{resourcesMessage}</p>{/if}
    {#if resourcesError}<p role="alert" class="error">{resourcesError}</p>{/if}
    {#if busy || setupBusy || rulesBusy || verificationBusy}
      <p class="note" role="status">Während einer anderen Engine-Aktion ist das Laden von Projektressourcen nicht möglich.</p>
    {/if}

    {#if !resourcesMessage && !resourcesError}
      <p class="note">Nach der Projektauswahl werden importierte Ressourcen geladen. Bei manueller Pfadeingabe bitte „Projektressourcen laden“ wählen.</p>
    {/if}
    <button onclick={loadDataset} disabled={busy || !project.trim()}>Projektmetadaten laden</button>
  </section>

  {#if canConfigureRules}
    <section aria-labelledby="rules-title">
      <h2 id="rules-title">Regeldatei konfigurieren</h2>
      <p class="note">Eine Regeldatei (<code>fairmorph.rules/1</code>) enthält Felddefinitionen und deklarative Schritte. Hier wird eine vorbereitete Vorlage gewählt und jede Eingangsressource ausdrücklich mit einer importierten Datei verknüpft. Die Workbench ändert keine Felddefinition und interpretiert keine Daten.</p>
      <button onclick={chooseRulesTemplate} disabled={busy || setupBusy || rulesBusy}>Regeldatei-Vorlage auswählen (JSON)</button>
      {#if rulesTemplate}
        <p><strong>Vorlage:</strong> <code>{rulesTemplate.path}</code></p>
        <p class="note">{rulesTemplate.steps} Schritte · {rulesTemplate.fields} Felddefinitionen · Ausgaben: {rulesTemplate.outputs.join(', ')}</p>
        {#each rulesTemplate.inputs as input (input.name)}
          <div class="source-row">
            <div class="source-info"><strong>Eingang: {input.name}</strong><span class="note">Vorlagenformat: {input.format}</span></div>
            <label>
              <span>Importierte Datei</span>
              <select value={resourceBindings[input.name] ?? ''} disabled={rulesBusy || !!rulesSha}
                onchange={event => {
                  resourceBindings = { ...resourceBindings, [input.name]: event.currentTarget.value };
                  resetRulesDraft();
                }}>
                <option value="">Bitte ausdrücklich zuordnen</option>
                {#each projectResources as resource (resource.resource_id)}
                  <option value={resource.resource_id}>{resource.original_name} ({resource.role})</option>
                {/each}
              </select>
            </label>
            <label>
              <span>Quellformat</span>
              <select value={resourceFormats[input.name] ?? input.format} disabled={rulesBusy || !!rulesSha}
                onchange={event => {
                  resourceFormats = { ...resourceFormats, [input.name]: event.currentTarget.value as 'csv' | 'parquet' };
                  resetRulesDraft();
                }}>
                <option value="csv">CSV</option>
                <option value="parquet">Parquet</option>
              </select>
            </label>
          </div>
        {/each}
        <button onclick={saveRulesDraft} disabled={!bindingsComplete || rulesBusy || busy || setupBusy || !!rulesSha}>1. Entwurf speichern</button>
        <button onclick={registerRules} disabled={!rulesSaved || rulesBusy || busy || setupBusy || !!rulesSha}>2. Regeldatei registrieren</button>
        {#if rulesSha}
          <p class="note">Registrierte Regeldatei (SHA-256): <code>{rulesSha}</code></p>
          {#if parentRulesSha}<p class="note">Revision von <code>{parentRulesSha}</code></p>{/if}
        {/if}
        {#if rulesApproval && rulesApproval.rules_sha256 === rulesSha}
          <h3>Bestätigungsstatus</h3>
          <p>Regelsatz: {#if rulesApproval.rule_set.confirmation}<strong>bestätigt</strong> von {rulesApproval.rule_set.confirmation.confirmed_by} ({rulesApproval.rule_set.confirmation.confirmed_at}){:else}<strong>unbestätigt</strong>{/if}</p>
          {#if rulesApproval.fields.length}
            <table>
              <thead><tr><th>Feld</th><th>Stand</th><th>Verwendet von</th><th>Bestätigung</th><th></th></tr></thead>
              <tbody>
                {#each rulesApproval.fields as field (field.key)}
                  <tr>
                    <td><code>{field.key}</code></td>
                    <td>{field.status === 'defined' ? 'definiert' : 'offen'}</td>
                    <td>{field.used_by.length ? field.used_by.join(', ') : '–'}</td>
                    <td>{field.confirmation ? field.confirmation.confirmed_by + ' (' + field.confirmation.confirmed_at + ')' : 'unbestätigt'}</td>
                    <td>
                      {#if field.used_by.length}
                        <button onclick={() => openQuestions(field.key)} disabled={rulesBusy || busy}>
                          {field.status === 'unresolved' ? 'Fragen beantworten' : 'Antwort ändern'}
                        </button>
                      {/if}
                      {#if field.status === 'defined' && !field.confirmation}
                        <button onclick={() => confirmField(field.key)} disabled={!rulesConfirmer.trim() || rulesBusy || busy}>Feld bestätigen</button>
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
            <p class="note">Offene Felder können nicht bestätigt werden. Nur bestätigte Felder werden auf die Daten angewendet; Felder, die kein Schritt verwendet, blockieren den RUN nicht.</p>
          {:else}
            <p class="note">Die Regeldatei enthält keine Felddefinitionen.</p>
          {/if}
          {#if facts && questionField}
            <div class="question" aria-labelledby="question-title">
              <h3 id="question-title">Fragen zu <code>{questionField}</code></h3>
              <p class="note">Die Werte stammen unverändert aus der importierten Datei. Die Workbench schlägt keine Antwort vor; Ihre Antwort zählt, sobald Sie sie bestätigen.</p>
              <p>{facts.cells} Zellen · <strong>{facts.zero}</strong> mit <code>0</code> · <strong>{facts.empty}</strong> leer · {facts.distinct_values} verschiedene Werte</p>
              {#if facts.samples.length}
                <table>
                  <thead><tr><th>Beispielwert</th><th>Anzahl</th></tr></thead>
                  <tbody>
                    {#each facts.samples as sample (sample.value)}
                      <tr><td><code>{sample.value}</code></td><td>{sample.count}</td></tr>
                    {/each}
                  </tbody>
                </table>
              {/if}
              <label for="answer-description">Was enthält das Feld, was wird gezählt?</label>
              <input id="answer-description" type="text" bind:value={answerDescription} disabled={rulesBusy} />
              <label for="answer-unit">Zähleinheit (optional, z. B. Individuen)</label>
              <input id="answer-unit" type="text" bind:value={answerUnit} disabled={rulesBusy} />
              <label for="answer-zero">Was bedeutet <code>0</code>?</label>
              <select id="answer-zero" bind:value={answerZero} disabled={rulesBusy}>
                <option value="">Bitte wählen</option>
                <option value="true_zero">Gezählt, keine gefunden</option>
                <option value="absence">Abwesenheit festgestellt</option>
                <option value="not_applicable">Trifft nicht zu</option>
                <option value="unknown">Unbekannt</option>
                <option value="other">Andere Bedeutung</option>
              </select>
              {#if facts.empty > 0}
                <fieldset>
                  <legend>Was bedeutet eine leere Zelle?</legend>
                  <label for="answer-empty">Kein Wert erfasst (fehlend, nicht 0) – Bedeutung:</label>
                  <input id="answer-empty" type="text" bind:value={answerEmptyMeaning} disabled={rulesBusy} />
                  <p class="note">Geplant: „keine Tiere vorhanden“ als bestätigte Umwandlung leerer Zellen in <code>0</code>.</p>
                </fieldset>
              {/if}
              <label for="answer-type">Welche Werte sind gültig? Datentyp</label>
              <select id="answer-type" bind:value={answerType} disabled={rulesBusy}>
                <option value="">Bitte wählen</option>
                <option value="integer">Ganze Zahl</option>
                <option value="number">Zahl mit Dezimalstellen</option>
                <option value="string">Text</option>
                <option value="date">Datum (JJJJ-MM-TT)</option>
                <option value="boolean">Ja/Nein</option>
              </select>
              {#if answerType === 'integer' || answerType === 'number'}
                <div class="setup-inline">
                  <label>Minimum (optional)<input type="text" inputmode="decimal" bind:value={answerMinimum} disabled={rulesBusy} /></label>
                  <label>Maximum (optional)<input type="text" inputmode="decimal" bind:value={answerMaximum} disabled={rulesBusy} /></label>
                </div>
              {/if}
              <label for="answer-basis">Grundlage der Antwort (optional, z. B. Datensatzdokumentation)</label>
              <input id="answer-basis" type="text" bind:value={answerBasis} disabled={rulesBusy} />
              <button onclick={saveAnswer} disabled={!answerReady || rulesBusy || busy}>Antwort als neue Revision speichern</button>
              <button onclick={closeQuestions} disabled={rulesBusy}>Abbrechen</button>
              <p class="note">Werte außerhalb der Grenzen bleiben unverändert und werden im Audit als Befund gemeldet; Werte, die nicht zum Datentyp passen, werden abgelehnt und mit ihrem Originalwert aufgeführt.</p>
            </div>
          {/if}
          <label for="rules-confirmer">Bestätigende Person</label>
          <input id="rules-confirmer" type="text" bind:value={rulesConfirmer} disabled={rulesBusy || busy} autocomplete="name" />
          <button onclick={confirmRules} disabled={!rulesConfirmer.trim() || rulesBusy || busy || setupBusy}>3. Regeldatei als Ganzes bestätigen</button>
          <p class="note">Bestätigt den Regelsatz und jede definierte Felddefinition dieser Revision mit Namen und Zeitpunkt.</p>
        {/if}
        <button onclick={selectRules} disabled={!rulesSha || rulesBusy || busy || setupBusy || !!selectedRulesSha}>4. Regeldatei auswählen</button>
        {#if selectedRulesSha}<p role="status">Regeldatei ausgewählt. Der RUN kann unten separat gestartet werden.</p>{/if}
      {/if}
      {#if rulesMessage}<p role="status">{rulesMessage}</p>{/if}
      {#if rulesError}<p role="alert" class="error">{rulesError}</p>{/if}
    </section>
  {/if}

  <section aria-labelledby="metadata-title">
    <h2 id="metadata-title">Datensatztitel · neue Revision</h2>
    {#if dataset && project.trim() === currentProject}
      <p>Aktueller Status: {dataset.status === 'approved' ? 'bestätigt' : 'noch kein Datensatztitel bestätigt'}</p>
      {#if dataset.revision_sha256}
        <p class="note">Aktive Revision: <code>{dataset.revision_sha256}</code></p>
      {/if}
      <label for="title">Datensatztitel</label>
      <input id="title" type="text" bind:value={title} maxlength="255" disabled={busy}
        oninput={() => { stagedSha = null; savedDraft = false; information = ''; }} />
      <button disabled={busy || title.trim().length < 5 || title.trim().length > 255}
        onclick={saveDraft}>1. Entwurf speichern</button>
      <button disabled={busy || !savedDraft} onclick={stageDraft}>2. Revision registrieren</button>
      {#if stagedSha}
        <p class="note">Vorgeschlagene Revision: <code>{stagedSha}</code></p>
        <label for="confirming-user">Verantwortliche Person</label>
        <input id="confirming-user" type="text" bind:value={confirmingUser} disabled={busy} />
        <button disabled={busy || !confirmingUser.trim()} onclick={confirmDraft}>
          3. Diese Revision ausdrücklich bestätigen
        </button>
      {/if}
      {#if information}<p role="status">{information}</p>{/if}
    {:else}
      <p class="note">Zuerst vorhandene Projektmetadaten laden. Kein automatischer Freigabeakt.</p>
    {/if}
  </section>

  <section aria-labelledby="run-title">
    <h2 id="run-title">RUN/2 ausführen</h2>
    <button disabled={!canRunSelectedRules || busy || setupBusy || rulesBusy || verificationBusy || !!stagedSha}
      onclick={startRun}>{busy ? 'Engine arbeitet …' : canRunSelectedRules ? 'RUN starten' : 'Regeldatei auswählen, um RUN zu starten'}</button>
    {#if !canRunSelectedRules}
      <p class="note" role="status">Noch nicht RUN-bereit: Im aktuellen Projekt zuerst eine Regeldatei-Vorlage auswählen, die Ressourcen zuordnen, die Regeldatei registrieren und auswählen.</p>
    {/if}
    <p class="note">Die Engine prüft, ob Regelsatz und verwendete Felder der ausgewählten Regeldatei bestätigt sind, und fixiert
      Bestätigungen und die bestätigte Datensatztitelrevision im neuen RUN-Snapshot. Unbestätigte Entwürfe bleiben unwirksam.</p>
    <div>
      <button disabled={!project.trim() || busy || setupBusy || rulesBusy || verificationBusy}
        onclick={verifyCurrentProject}>{verificationBusy ? 'Integrität wird geprüft …' : 'Projektintegrität prüfen'}</button>
      <span class="note">Unabhängig vom RUN; prüft das aktuelle Projekt, ohne einen RUN zu starten.</span>
    </div>
    {#if verification && verification.project_path === project.trim()}
      <div role="status" aria-label="Ergebnis der Projektintegritätsprüfung">
        <p><strong>Integrität bestätigt:</strong> {verification.status}</p>
        <p>Projekt: <code>{verification.project_path}</code></p>
        <p>Quellobjekte: <strong>{verification.source_objects}</strong> · Abgeschlossene RUNs: <strong>{verification.completed_runs}</strong> · Exporte: <strong>{verification.exports}</strong></p>
        <p class="note">Technische Integrität geprüft; keine Aussage über fachliche oder wissenschaftliche Validität.</p>
      </div>
    {/if}
    {#if verificationError}<p role="alert" class="error">Integritätsprüfung fehlgeschlagen: {verificationError}</p>{/if}
    {#if progress}<p role="status">{progress.stage}: {progress.percentage}% — {progress.message}</p>{/if}
    {#if run}
      <div aria-live="polite">
        <h3>RUN abgeschlossen</h3>
        <p>RUN-ID: <code>{run.run_id}</code></p>
        <p>Audit: {run.counts.changed} geänderte Werte · {run.counts.rejected} abgelehnte Werte · {run.counts.finding} Befunde außerhalb einer Grenze</p>
        <table>
          <thead><tr><th>Ausgabetabelle</th><th>Zeilen</th><th>Spalten</th></tr></thead>
          <tbody>
            {#each run.outputs as output}
              <tr><td>{output.name}</td><td>{output.rows}</td><td>{output.columns.join(', ')}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </section>
  {#if error}<p role="alert" class="error">{error}</p>{/if}
  <p class="note">Geführter Felddialog, Audit-Ansicht und Exporte aus der Workbench sind geplant.</p>
</main>
<style>
  main { max-width: 850px; margin: 2rem auto; padding: 0 1.5rem; font-family: system-ui, sans-serif; }
  .intro, .note { color: #475569; line-height: 1.5; }
  .note { font-size: .9rem; }
  section { border: 1px solid #cbd5e1; padding: 1.25rem; border-radius: 8px; margin: 1rem 0; }
  label { display: block; margin-bottom: .5rem; font-weight: 600; }
  input { display: block; box-sizing: border-box; width: 100%; padding: .6rem; margin-bottom: .75rem; }
  button { padding: .6rem .9rem; margin: 0 .5rem .5rem 0; cursor: pointer; }
  button:disabled { cursor: not-allowed; opacity: .5; }
  .error { color: #9f1239; white-space: pre-wrap; overflow-wrap: anywhere; }
  table { width: 100%; border-collapse: collapse; text-align: left; }
  th, td { border-bottom: 1px solid #cbd5e1; padding: .5rem; }
  code { overflow-wrap: anywhere; }
  .setup-inline { display: flex; align-items: start; gap: .5rem; flex-wrap: wrap; }
  .setup-inline input { flex: 1; min-width: 250px; }
  .source-row { border-top: 1px solid #cbd5e1; padding: .8rem 0; display: flex; align-items: end; gap: .7rem; flex-wrap: wrap; }
  .source-info { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: .3rem; overflow-wrap: anywhere; }
  .source-row label { min-width: 160px; }
  .question { border-top: 1px solid #cbd5e1; margin-top: 1rem; padding-top: .5rem; }
  fieldset { border: 1px solid #cbd5e1; border-radius: 6px; margin: 0 0 .75rem; padding: .75rem; }
  select { display: block; width: 100%; padding: .6rem; margin-top: .3rem; }
</style>
