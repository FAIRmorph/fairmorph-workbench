//! Project-scoped Workbench-to-Engine process transport and draft-file editor.
//! Scientific values and configuration are read by the Engine from project files.
use serde_json::{json, Value};
use std::fs;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use tauri::{AppHandle, Emitter};
use tauri_plugin_dialog::DialogExt;

#[cfg(not(debug_assertions))]
use tauri::Manager;

#[cfg(debug_assertions)]
fn resolve_python_bin() -> Result<PathBuf, String> {
    if let Ok(candidate) = std::env::var("FAIRMORPH_ENGINE_PYTHON") {
        let path = PathBuf::from(candidate);
        if path.is_file() {
            return Ok(path);
        }
    }
    #[cfg(target_os = "windows")]
    let candidates = [
        "../../fairmorph-engine/.venv/Scripts/python.exe",
        "../fairmorph-engine/.venv/Scripts/python.exe",
    ];
    #[cfg(not(target_os = "windows"))]
    let candidates = [
        "../../fairmorph-engine/.venv/bin/python",
        "../fairmorph-engine/.venv/bin/python",
    ];
    let base = std::env::current_dir().map_err(|e| e.to_string())?;
    for candidate in candidates {
        // A venv interpreter is a symlink; resolve `..` without following it, so that
        // Python sees the venv path it expects (no sys.prefix warning, venv kept).
        let path = lexically_normalized(&base.join(candidate));
        if path.is_file() {
            return Ok(path);
        }
    }
    Err("Engine Python not found; set FAIRMORPH_ENGINE_PYTHON".into())
}

/// Remove `.` and `..` components without touching the file system.
fn lexically_normalized(path: &Path) -> PathBuf {
    use std::path::Component;
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                if !normalized.pop() {
                    normalized.push("..");
                }
            }
            other => normalized.push(other.as_os_str()),
        }
    }
    normalized
}

fn validate_project(project: &str) -> Result<PathBuf, String> {
    if project.trim().is_empty() {
        return Err("A project directory is required".into());
    }
    let path = PathBuf::from(project);
    if path.is_symlink() || !path.is_dir() {
        return Err("Project must be an existing non-symlink directory".into());
    }
    let descriptor = path.join("project.json");
    if descriptor.is_symlink() || !descriptor.is_file() {
        return Err("The selected directory has no regular project.json".into());
    }
    dunce::canonicalize(&path).map_err(|e| format!("Project path error: {e}"))
}

fn engine_command(app: &AppHandle) -> Result<Command, String> {
    #[cfg(debug_assertions)]
    {
        let mut command = Command::new(resolve_python_bin()?);
        command.args(["-m", "fairmorph_engine.cli"]);
        let _ = app;
        Ok(command)
    }
    #[cfg(not(debug_assertions))]
    {
        let dir = app.path().resource_dir().map_err(|e| e.to_string())?;
        #[cfg(target_os = "windows")]
        let binary = dir.join("engine/fairmorph-engine.exe");
        #[cfg(not(target_os = "windows"))]
        let binary = dir.join("engine/fairmorph-engine");
        if !binary.is_file() {
            return Err(format!("Engine executable missing: {}", binary.display()));
        }
        Ok(Command::new(binary))
    }
}

fn execute(app: AppHandle, action: &str, project: Option<&Path>) -> Result<Value, String> {
    let mut cmd = engine_command(&app)?;
    match action {
        "handshake" => { cmd.arg("handshake"); }
        "run" | "list-runs" | "verify-project" | "show-dataset-metadata" | "stage-dataset-metadata" | "approve-dataset-metadata" => {
            let directory = project.ok_or("RUN requires a project")?;
            cmd.arg(action).arg("--project").arg(directory);
        }
        _ => return Err("Unsupported Engine command".into()),
    }
    execute_command(app, cmd)
}

fn execute_command(app: AppHandle, mut cmd: Command) -> Result<Value, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // The bundled PyInstaller Engine is a console program. Keep its piped
        // NDJSON/stdout and diagnostics/stderr, but don't show a console window
        // when the Windows GUI launches it (also applies to development Python).
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("Cannot start Engine: {e}"))?;
    let stdout = child.stdout.take().ok_or("Missing Engine stdout")?;
    let mut stderr = child.stderr.take().ok_or("Missing Engine stderr")?;
    let stderr_reader = std::thread::spawn(move || {
        let mut message = String::new();
        let _ = stderr.read_to_string(&mut message);
        message
    });
    let mut final_result: Option<Value> = None;
    let mut protocol_error: Option<String> = None;
    for line in BufReader::new(stdout).lines() {
        match line {
            Ok(line) if line.trim().is_empty() => continue,
            Ok(line) => {
                match serde_json::from_str::<Value>(&line) {
                    Ok(message) => {
                        match message.get("event").and_then(Value::as_str) {
                            Some("progress") => {
                                if let Err(error) = app.emit("engine-progress", &message) {
                                    protocol_error = Some(format!("Cannot display progress: {error}"));
                                    break;
                                }
                            }
                            Some("result") => {
                                if final_result.is_some() {
                                    protocol_error = Some("Multiple Engine results".into());
                                    break;
                                }
                                final_result = Some(message);
                            }
                            _ => {
                                protocol_error = Some("Unexpected Engine event".into());
                                break;
                            }
                        }
                    }
                    Err(error) => {
                        protocol_error = Some(format!("Invalid Engine NDJSON: {error}"));
                        break;
                    }
                }
            }
            Err(error) => {
                protocol_error = Some(format!("Cannot read Engine stdout: {error}"));
                break;
            }
        }
    }
    if protocol_error.is_some() {
        let _ = child.kill();
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    let diagnostic = stderr_reader.join().map_err(|_| "stderr reader failed")?;
    if let Some(error) = protocol_error {
        return Err(error);
    }
    let result = final_result.ok_or_else(|| format!("Engine returned no result: {diagnostic}"))?;
    if !status.success() || result.get("status").and_then(Value::as_str) != Some("success") {
        let message = result.get("message").and_then(Value::as_str).unwrap_or("Engine failed");
        // A machine-readable Engine error code (e.g. approval_required) prefixes the message.
        let code = result.get("code").and_then(Value::as_str)
            .map(|code| format!("{code}: ")).unwrap_or_default();
        return Err(format!("{code}{message}{}", if diagnostic.is_empty() { String::new() } else { format!(": {diagnostic}") }));
    }
    result.get("data").cloned().ok_or("Engine success has no data".into())
}

fn new_project_target(target: &str, name: &str) -> Result<PathBuf, String> {
    if name.trim().is_empty() {
        return Err("A project name is required".into());
    }
    let path = PathBuf::from(target);
    if !path.is_absolute() || path.exists() || path.is_symlink() {
        return Err("Choose a new absolute project path; existing folders are not overwritten".into());
    }
    let parent = path.parent().ok_or("Missing parent directory")?;
    if !parent.is_dir() || parent.is_symlink() {
        return Err("Parent directory must exist and not be a symlink".into());
    }
    let parent = dunce::canonicalize(parent).map_err(|e| e.to_string())?;
    let file_name = path.file_name().ok_or("Missing project directory name")?;
    Ok(parent.join(file_name))
}

fn import_source_path(source: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(source);
    if !path.is_absolute() || !path.is_file() || path.is_symlink() {
        return Err("Source must be an existing regular file at an absolute path".into());
    }
    dunce::canonicalize(&path).map_err(|e| e.to_string())
}

/// A rule file input name: a letter, then letters, digits, `_` or `-`.
fn valid_input_name(name: &str) -> bool {
    name.bytes().next().is_some_and(|c| c.is_ascii_alphabetic())
        && name.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

/// The role of an imported original is the name of the rule file input it is for.
fn resource_role(role: &str) -> Result<&str, String> {
    if valid_input_name(role) {
        Ok(role)
    } else {
        Err("The input name must start with a letter and use only letters, digits, _ or -".into())
    }
}

#[tauri::command]
pub async fn choose_project_parent(app: AppHandle) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = app.dialog().file().blocking_pick_folder();
        path.map(|item| item.into_path()
            .map(|p| p.to_string_lossy().into_owned())
            .map_err(|e| e.to_string()))
            .transpose()
    }).await.map_err(|e| e.to_string())?
}

/// Select an already initialized FAIRmorph project, without creating or changing files.
#[tauri::command]
pub async fn choose_existing_project(app: AppHandle) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app.dialog().file().blocking_pick_folder();
        match picked {
            None => Ok(None),
            Some(folder) => {
                let path = folder.into_path().map_err(|e| e.to_string())?;
                let canonical = validate_project(&path.to_string_lossy())?;
                Ok(Some(canonical.to_string_lossy().into_owned()))
            }
        }
    }).await.map_err(|e| e.to_string())?
}

/// Read Engine-created import manifests. Resource IDs follow the Engine's
/// immutable import identity: resource-{role}-{source_sha256}.
fn project_imported_resources(project: &Path) -> Result<Value, String> {
    let imports = project.join("imports");
    if !imports.is_dir() || imports.is_symlink() {
        return Err("Project has no regular imports directory".into());
    }
    let mut resources = Vec::new();
    for item in fs::read_dir(&imports).map_err(|e| e.to_string())? {
        let item = item.map_err(|e| e.to_string())?;
        let directory = item.path();
        if item.file_type().map_err(|e| e.to_string())?.is_symlink() || !directory.is_dir() {
            return Err("Unsafe import record directory".into());
        }
        let manifest_path = directory.join("manifest.json");
        if manifest_path.is_symlink() || !manifest_path.is_file() {
            return Err("Missing regular import manifest".into());
        }
        let manifest: Value = serde_json::from_slice(
            &fs::read(&manifest_path).map_err(|e| e.to_string())?
        ).map_err(|e| format!("Invalid import manifest: {e}"))?;
        if manifest.get("schema_version").and_then(Value::as_str) != Some("fairmorph.import/1") {
            return Err("Unsupported import manifest schema".into());
        }
        let id = manifest.get("import_id").and_then(Value::as_str)
            .ok_or("Missing import identity")?;
        let sha = manifest.get("sha256").and_then(Value::as_str)
            .ok_or("Missing source checksum")?;
        let role = manifest.get("role").and_then(Value::as_str)
            .ok_or("Missing import role")?;
        let name = manifest.get("original_name").and_then(Value::as_str)
            .ok_or("Missing original filename")?;
        if !role.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-' | b'.'))
            || role.is_empty() || id != format!("{role}-{sha}")
            || sha.len() != 64 || !sha.bytes().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
            || name.is_empty() || item.file_name().to_string_lossy() != id
            || manifest.get("object_path").and_then(Value::as_str)
                != Some(format!("objects/sha256/{}/{}", &sha[..2], sha).as_str()) {
            return Err("Inconsistent import manifest identity".into());
        }
        let object = project.join("objects/sha256").join(&sha[..2]).join(sha);
        if object.is_symlink() || !object.is_file() {
            return Err("Imported source object missing or unsafe".into());
        }
        resources.push(json!({
            "resource_id": format!("resource-{id}"),
            "original_name": name,
            "role": role,
            "sha256": sha
        }));
    }
    resources.sort_by(|a, b| a["resource_id"].as_str().cmp(&b["resource_id"].as_str()));
    Ok(json!({"resources": resources}))
}

/// What the Workbench shows when a project is opened: its name, the rule file the
/// project has selected (if any) and the imported originals. Read-only.
fn project_overview(project: &Path) -> Result<Value, String> {
    let descriptor: Value = serde_json::from_slice(
        &fs::read(project.join("project.json")).map_err(|e| e.to_string())?
    ).map_err(|e| format!("Invalid project.json: {e}"))?;
    let name = descriptor.get("name").and_then(Value::as_str)
        .filter(|name| !name.trim().is_empty()).ok_or("project.json has no project name")?;
    let project_id = descriptor.get("project_id").and_then(Value::as_str)
        .ok_or("project.json has no project identifier")?;
    let rules = match descriptor.get("active_rules_sha256") {
        None | Some(Value::Null) => Value::Null,
        Some(Value::String(sha)) => {
            validate_revision_sha(sha)?;
            Value::String(sha.clone())
        }
        Some(_) => return Err("Invalid selected rule file in project.json".into()),
    };
    let resources = project_imported_resources(project)?;
    Ok(json!({
        "project_path": project.to_string_lossy(),
        "project_id": project_id,
        "name": name,
        "active_rules_sha256": rules,
        "resources": resources["resources"]
    }))
}

#[tauri::command]
pub async fn open_project(project: String) -> Result<Value, String> {
    let project = validate_project(&project)?;
    tauri::async_runtime::spawn_blocking(move || project_overview(&project))
        .await.map_err(|e| e.to_string())?
}

/// Pick one original file for a rule file input of the given format.
#[tauri::command]
pub async fn choose_source_file(app: AppHandle, format: String) -> Result<Option<String>, String> {
    let (label, extension) = match format.as_str() {
        "csv" => ("CSV table", "csv"),
        "parquet" => ("Parquet table", "parquet"),
        _ => return Err("Unknown input format".into()),
    };
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().add_filter(label, &[extension]).blocking_pick_file()
            .map(|item| item.into_path()
                .map(|p| p.to_string_lossy().into_owned())
                .map_err(|e| e.to_string()))
            .transpose()
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn create_project(
    app: AppHandle, project: String, name: String,
) -> Result<Value, String> {
    let target = new_project_target(&project, &name)?;
    let name = name.trim().to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("init-project").arg("--project").arg(&target)
            .arg("--name").arg(name);
        let result = execute_command(app, cmd)?;
        if result.get("project_id").and_then(Value::as_str).is_none() {
            return Err("Engine did not return a project identifier".into());
        }
        Ok(result)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn import_project_source(
    app: AppHandle, project: String, source: String, role: String,
) -> Result<Value, String> {
    let project = validate_project(&project)?;
    let source = import_source_path(&source)?;
    let role = resource_role(&role)?.to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("import-resource").arg("--project").arg(&project)
            .arg("--source").arg(&source).arg("--role").arg(&role);
        let result = execute_command(app, cmd)?;
        if result.get("resource_id").and_then(Value::as_str).is_none()
            || result.get("sha256").and_then(Value::as_str).is_none() {
            return Err("Engine did not return source identity and checksum".into());
        }
        Ok(result)
    }).await.map_err(|e| e.to_string())?
}


#[derive(serde::Deserialize)]
pub struct ResourceBinding {
    slot: String,
    resource_id: String,
    format: String,
}

/// Read a rule file template (`fairmorph.rules/1`). The Engine validates it fully on
/// registration; this check only keeps unrelated or Engine-owned keys out of a draft.
fn rules_template(template: &Path) -> Result<Value, String> {
    if !template.is_absolute() || !template.is_file() || template.is_symlink() {
        return Err("Rule file template must be an existing regular JSON file".into());
    }
    let data: Value = serde_json::from_slice(
        &fs::read(template).map_err(|e| format!("Cannot read rule file template: {e}"))?
    ).map_err(|e| format!("Invalid rule file JSON: {e}"))?;
    let obj = data.as_object().ok_or("Rule file must be a JSON object")?;
    if obj.keys().any(|key| !matches!(key.as_str(),
        "schema_version" | "title" | "resources" | "fields" | "steps" | "outputs" | "mappings")) {
        return Err("A rule file template may contain only schema_version, title, resources, fields, steps, outputs and mappings".into());
    }
    if data.get("schema_version").and_then(Value::as_str) != Some("fairmorph.rules/1") {
        return Err("Unsupported rule file schema_version; expected fairmorph.rules/1".into());
    }
    let fields = data.get("fields").and_then(Value::as_array)
        .ok_or("Template requires a fields array (it may be empty)")?;
    if !fields.iter().all(Value::is_object) {
        return Err("Invalid field definitions".into());
    }
    let steps = data.get("steps").and_then(Value::as_array)
        .filter(|a| !a.is_empty()).ok_or("Template requires a nonempty steps array")?;
    let outputs = data.get("outputs").and_then(Value::as_array)
        .filter(|a| !a.is_empty()).ok_or("Template requires a nonempty outputs array")?;
    if !outputs.iter().all(Value::is_string) {
        return Err("Invalid rule file outputs".into());
    }
    for step in steps {
        let purpose = step.get("purpose").and_then(Value::as_str).unwrap_or("");
        if purpose.trim().is_empty() || !step.get("uses").map(Value::is_array).unwrap_or(false) {
            return Err("Every step needs a readable purpose and the list of fields it uses".into());
        }
    }
    let resources = data.get("resources").and_then(Value::as_object)
        .filter(|m| !m.is_empty()).ok_or("Template requires declared resource slots")?;
    for (slot, binding) in resources {
        if !valid_input_name(slot) {
            return Err("Invalid template resource slot".into());
        }
        if !binding.is_object() {
            return Err("Invalid template resource binding".into());
        }
        if !matches!(binding.get("format").and_then(Value::as_str), Some("csv" | "parquet")) {
            return Err("Template resource format must be csv or parquet".into());
        }
    }
    Ok(data)
}

fn configured_rules(template: &Path, bindings: &[ResourceBinding]) -> Result<Value, String> {
    let mut config = rules_template(template)?;
    let resources = config.get_mut("resources").and_then(Value::as_object_mut)
        .ok_or("Template resources missing")?;
    if bindings.len() != resources.len() {
        return Err("Every declared resource must be bound exactly once".into());
    }
    let mut seen = std::collections::HashSet::new();
    for binding in bindings {
        if !seen.insert(binding.slot.as_str()) {
            return Err("Duplicate resource binding".into());
        }
        if binding.resource_id.trim().is_empty()
            || !matches!(binding.format.as_str(), "csv" | "parquet") {
            return Err("Invalid resource identity or input format".into());
        }
        let input = resources.get_mut(&binding.slot)
            .ok_or("Binding refers to an unknown template resource slot")?;
        *input = json!({"resource_id": binding.resource_id, "format": binding.format});
    }
    Ok(config)
}

#[tauri::command]
pub async fn choose_rules_template(app: AppHandle) -> Result<Option<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app.dialog().file().add_filter("Rule file JSON", &["json"])
            .blocking_pick_file();
        match picked {
            None => Ok(None),
            Some(file) => template_info(&file.into_path().map_err(|e| e.to_string())?).map(Some),
        }
    }).await.map_err(|e| e.to_string())?
}

/// What the new-project form shows about a rule file: its inputs, outputs and size.
fn template_info(path: &Path) -> Result<Value, String> {
    let config = rules_template(path)?;
    let inputs: Vec<Value> = config["resources"].as_object().ok_or("No resources")?
        .iter().map(|(name, binding)| json!({
            "name": name, "format": binding["format"]
        })).collect();
    Ok(json!({
        "path": path.to_string_lossy(),
        "inputs": inputs,
        "outputs": config["outputs"],
        "steps": config["steps"].as_array().map(Vec::len).unwrap_or(0),
        "fields": config["fields"].as_array().map(Vec::len).unwrap_or(0)
    }))
}

// ---- Bundled examples ------------------------------------------------------------
//
// An example is example content, not product: a folder with original files, a
// prepared rule file and optionally a prepared dataset description, described by
// `example.json`. The Workbench knows no example by name; it lists what is bundled.

/// The bundled examples: `examples/` next to the Engine in a release build,
/// the repository's `examples/` folder in a development build.
fn examples_directory(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(debug_assertions)]
    {
        let _ = app;
        Ok(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../examples"))
    }
    #[cfg(not(debug_assertions))]
    {
        Ok(app.path().resource_dir().map_err(|e| e.to_string())?.join("examples"))
    }
}

/// One file of an example, named in `example.json` by its plain file name.
fn example_file(example: &Path, name: &str) -> Result<PathBuf, String> {
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\']) {
        return Err(format!("Example file name not allowed: {name}"));
    }
    let path = example.join(name);
    if path.is_symlink() || !path.is_file() {
        return Err(format!("Example file missing: {name}"));
    }
    dunce::canonicalize(&path).map_err(|e| e.to_string())
}

/// Read one example folder: its title, the rule file with its inputs, one original per
/// input and the prepared dataset description, if any.
fn read_example(example: &Path) -> Result<Value, String> {
    let id = example.file_name().and_then(|n| n.to_str()).ok_or("Invalid example folder")?;
    let manifest: Value = serde_json::from_slice(
        &fs::read(example_file(example, "example.json")?).map_err(|e| e.to_string())?
    ).map_err(|e| format!("Invalid example.json: {e}"))?;
    if manifest.get("schema_version").and_then(Value::as_str) != Some("fairmorph.workbench-example/1") {
        return Err("Unsupported example.json schema_version".into());
    }
    let title = manifest.get("title").and_then(Value::as_str)
        .filter(|t| !t.trim().is_empty()).ok_or("Example has no title")?;
    let rules = example_file(example, manifest.get("rules").and_then(Value::as_str).ok_or("Example names no rule file")?)?;
    let template = template_info(&rules)?;
    let inputs = manifest.get("inputs").and_then(Value::as_object).ok_or("Example names no input files")?;
    let mut files = serde_json::Map::new();
    for input in template["inputs"].as_array().ok_or("No inputs")? {
        let name = input["name"].as_str().ok_or("Invalid input")?;
        let file = inputs.get(name).and_then(Value::as_str)
            .ok_or_else(|| format!("Example has no file for input {name}"))?;
        files.insert(name.into(), json!(example_file(example, file)?.to_string_lossy()));
    }
    if files.len() != inputs.len() {
        return Err("Example names a file for an input the rule file does not have".into());
    }
    let dataset = match manifest.get("dataset_metadata") {
        None | Some(Value::Null) => Value::Null,
        Some(Value::String(name)) => {
            prepared_dataset_metadata(&example_file(example, name)?)?;
            json!(name)
        }
        Some(_) => return Err("Invalid dataset_metadata in example.json".into()),
    };
    Ok(json!({"id": id, "title": title.trim(), "template": template, "files": files, "dataset_metadata": dataset}))
}

/// The bundled examples, sorted by folder name. No examples folder means none.
fn list_examples(directory: &Path) -> Result<Vec<Value>, String> {
    if !directory.is_dir() {
        return Ok(vec![]);
    }
    let mut folders: Vec<PathBuf> = fs::read_dir(directory).map_err(|e| e.to_string())?
        .filter_map(Result::ok).map(|item| item.path())
        .filter(|path| path.is_dir() && !path.is_symlink()).collect();
    folders.sort();
    folders.iter().map(|folder| read_example(folder)).collect()
}

#[tauri::command]
pub async fn list_example_projects(app: AppHandle) -> Result<Vec<Value>, String> {
    let directory = examples_directory(&app)?;
    tauri::async_runtime::spawn_blocking(move || list_examples(&directory))
        .await.map_err(|e| e.to_string())?
}

/// A prepared dataset description in the Engine's format, read into a draft. Unknown
/// keys are refused, so nothing in the file is dropped without notice.
fn prepared_dataset_metadata(path: &Path) -> Result<DatasetMetadataDraft, String> {
    #[derive(serde::Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Prepared {
        schema_version: String,
        title: String,
        #[serde(rename = "abstract")]
        abstract_text: Option<String>,
        language: Option<String>,
        license: Option<String>,
        #[serde(default)]
        creators: Vec<Person>,
        #[serde(default)]
        contacts: Vec<Person>,
        #[allow(dead_code)]
        parent_revision_sha256: Option<String>,
    }
    let prepared: Prepared = serde_json::from_slice(&fs::read(path).map_err(|e| e.to_string())?)
        .map_err(|e| format!("Invalid prepared dataset description: {e}"))?;
    if prepared.schema_version != "fairmorph.dataset-metadata/1" {
        return Err("Unsupported prepared dataset description schema_version".into());
    }
    let draft = DatasetMetadataDraft {
        title: prepared.title, abstract_text: prepared.abstract_text, language: prepared.language,
        license: prepared.license, creators: prepared.creators, contacts: prepared.contacts,
        parent_revision_sha256: None,
    };
    dataset_metadata_document(&draft)?;
    Ok(draft)
}

/// Store an example's prepared dataset description in a new project as a draft. A draft
/// is not a revision and not a confirmation: the person reviews and confirms it in the
/// export step. A project that already has a description keeps it.
#[tauri::command]
pub async fn prepare_example_dataset_metadata(
    app: AppHandle, project: String, example: String,
) -> Result<(), String> {
    let project = validate_project(&project)?;
    if !valid_input_name(&example) {
        return Err("Invalid example".into());
    }
    let folder = examples_directory(&app)?.join(&example);
    tauri::async_runtime::spawn_blocking(move || {
        let manifest = read_example(&folder)?;
        let name = manifest["dataset_metadata"].as_str().ok_or("This example has no prepared dataset description")?;
        if draft_directory(&project)?.join("dataset-metadata.json").exists() {
            return Err("The project already has a dataset description draft".into());
        }
        let draft = prepared_dataset_metadata(&example_file(&folder, name)?)?;
        atomic_draft_write(&project, "dataset-metadata.json", &dataset_metadata_document(&draft)?)
    }).await.map_err(|e| e.to_string())?
}

/// The project's dataset description draft, if there is one: prepared with an example
/// or last saved for confirmation. Read-only; `null` without a draft.
#[tauri::command]
pub async fn dataset_metadata_draft(project: String) -> Result<Value, String> {
    let project = validate_project(&project)?;
    let path = project.join("configurations/drafts/dataset-metadata.json");
    if !path.exists() {
        return Ok(Value::Null);
    }
    if path.is_symlink() || !path.is_file() {
        return Err("Unsafe dataset description draft".into());
    }
    serde_json::from_slice(&fs::read(&path).map_err(|e| e.to_string())?)
        .map_err(|e| format!("Invalid dataset description draft: {e}"))
}

#[tauri::command]
pub async fn save_project_rules_draft(
    project: String, template: String, bindings: Vec<ResourceBinding>,
) -> Result<Value, String> {
    let project = validate_project(&project)?;
    let template = PathBuf::from(&template);
    let config = configured_rules(&template, &bindings)?;
    atomic_draft_write(&project, "rules.json", &config)?;
    Ok(json!({"path": project.join("configurations/drafts/rules.json")
        .to_string_lossy(), "inputs": bindings.len()}))
}

#[tauri::command]
pub async fn register_project_rules(
    app: AppHandle, project: String,
) -> Result<Value, String> {
    let project = validate_project(&project)?;
    let definition = project.join("configurations/drafts/rules.json");
    if !definition.is_file() || definition.is_symlink() {
        return Err("Save the rule file draft before registration".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("register-rules").arg("--project").arg(&project)
            .arg("--definition").arg(&definition);
        let result = execute_command(app, cmd)?;
        if result.get("rules_sha256").and_then(Value::as_str).is_none() {
            return Err("Engine returned no rule file SHA-256".into());
        }
        Ok(result)
    }).await.map_err(|e| e.to_string())?
}

/// Read a registered rule file with the revision and confirmation of the rule set
/// and of every field. Read-only.
#[tauri::command]
pub async fn show_project_rules(
    app: AppHandle, project: String, rules_sha256: String,
) -> Result<Value, String> {
    let project = validate_project(&project)?;
    validate_revision_sha(&rules_sha256)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("show-rules").arg("--project").arg(&project)
            .arg("--rules-sha256").arg(&rules_sha256);
        execute_command(app, cmd)
    }).await.map_err(|e| e.to_string())?
}

/// Confirm the rule file as a whole: its rule set revision and every field revision
/// that is not unresolved. The person's name is the only value passed.
#[tauri::command]
pub async fn confirm_project_rules(
    app: AppHandle, project: String, rules_sha256: String, confirmed_by: String,
    fields: Option<Vec<String>>,
) -> Result<Value, String> {
    let project = validate_project(&project)?;
    validate_revision_sha(&rules_sha256)?;
    let confirmed_by = confirmed_by.trim().to_owned();
    if confirmed_by.is_empty() {
        return Err("A confirming person is required".into());
    }
    let fields = fields.unwrap_or_default();
    for field in &fields {
        split_field_key(field)?;
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("confirm-rules").arg("--project").arg(&project)
            .arg("--rules-sha256").arg(&rules_sha256)
            .arg("--confirmed-by").arg(&confirmed_by);
        // With named fields only those are confirmed; otherwise the rule file as a whole.
        for field in &fields {
            cmd.arg("--field").arg(field);
        }
        execute_command(app, cmd)
    }).await.map_err(|e| e.to_string())?
}

/// Split a field key `<resource>/<column>`; the resource follows the rule file name rule.
fn split_field_key(key: &str) -> Result<(&str, &str), String> {
    let (resource, name) = key.split_once('/').ok_or("A field is named <resource>/<column>")?;
    if resource.is_empty() || !resource.bytes().next().unwrap_or(b' ').is_ascii_alphabetic()
        || !resource.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
        || name.is_empty() {
        return Err("A field is named <resource>/<column>".into());
    }
    Ok((resource, name))
}

/// Facts about a field's source column (cells, empty cells, zeros, samples). Read-only;
/// the Engine offers no suggested answer.
#[tauri::command]
pub async fn inspect_project_field(
    app: AppHandle, project: String, rules_sha256: String, field: String,
) -> Result<Value, String> {
    let project = validate_project(&project)?;
    validate_revision_sha(&rules_sha256)?;
    split_field_key(&field)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("inspect-field").arg("--project").arg(&project)
            .arg("--rules-sha256").arg(&rules_sha256).arg("--field").arg(&field);
        execute_command(app, cmd)
    }).await.map_err(|e| e.to_string())?
}

/// The person's answers about one field. Nothing here is prefilled by the Workbench.
#[derive(serde::Deserialize)]
pub struct FieldAnswer {
    field: String,
    field_type: String,
    description: String,
    counting_unit: Option<String>,
    minimum: Option<f64>,
    maximum: Option<f64>,
    zero_meaning: String,
    empty_meaning: Option<String>,
    /// The empty cell stands for "none present" and is read as 0: a confirmed conversion.
    #[serde(default)]
    empty_as_zero: bool,
    basis: Option<String>,
}

fn limit(value: f64, field_type: &str) -> Result<Value, String> {
    if !value.is_finite() {
        return Err("A limit must be a finite number".into());
    }
    if field_type == "integer" {
        if value.fract() != 0.0 || value.abs() > 9.0e15 {
            return Err("Limits of a whole-number field must be whole numbers".into());
        }
        return Ok(json!(value as i64));
    }
    Ok(json!(value))
}

/// Turn the answers into a Table Schema field definition with the `fairmorph` extension.
fn field_definition(answer: &FieldAnswer) -> Result<Value, String> {
    let (resource, name) = split_field_key(&answer.field)?;
    let field_type = answer.field_type.as_str();
    if !matches!(field_type, "integer" | "number" | "string" | "boolean" | "date") {
        return Err("Choose a data type".into());
    }
    let description = answer.description.trim();
    if description.is_empty() {
        return Err("Describe what the field holds".into());
    }
    if !matches!(answer.zero_meaning.as_str(), "measured_value" | "absence" | "not_applicable" | "unknown" | "other") {
        return Err("Choose what zero means".into());
    }
    let mut constraints = serde_json::Map::new();
    if answer.minimum.is_some() || answer.maximum.is_some() {
        if !matches!(field_type, "integer" | "number") {
            return Err("Limits need a numeric data type".into());
        }
        if let (Some(min), Some(max)) = (answer.minimum, answer.maximum) {
            if min > max {
                return Err("The minimum is larger than the maximum".into());
            }
        }
    }
    if let Some(min) = answer.minimum {
        constraints.insert("minimum".into(), limit(min, field_type)?);
    }
    if let Some(max) = answer.maximum {
        constraints.insert("maximum".into(), limit(max, field_type)?);
    }
    let mut extension = serde_json::Map::new();
    extension.insert("status".into(), json!("defined"));
    if let Some(unit) = answer.counting_unit.as_deref().map(str::trim).filter(|u| !u.is_empty()) {
        extension.insert("counting_unit".into(), json!(unit));
    }
    extension.insert("zero_meaning".into(), json!(answer.zero_meaning));
    let missing_values = match answer.empty_meaning.as_deref().map(str::trim) {
        Some("") => return Err("Say what an empty cell means".into()),
        // An empty cell read as 0 is a change; the Engine records every converted cell.
        Some(meaning) if answer.empty_as_zero => {
            if !matches!(field_type, "integer" | "number") {
                return Err("Only a numeric field can read an empty cell as 0".into());
            }
            extension.insert("conversions".into(), json!({"": {"value": 0, "meaning": meaning}}));
            json!([])
        }
        Some(meaning) => {
            extension.insert("missing_meanings".into(), json!({"": meaning}));
            json!([""])
        }
        None if answer.empty_as_zero => return Err("Say what an empty cell means".into()),
        // Not declared missing: an empty cell is a value and is checked against the type.
        None => json!([]),
    };
    if let Some(basis) = answer.basis.as_deref().map(str::trim).filter(|b| !b.is_empty()) {
        extension.insert("basis".into(), json!(basis));
    }
    let mut definition = json!({
        "resource": resource,
        "name": name,
        "type": field_type,
        "description": description,
        "missingValues": missing_values,
        "fairmorph": extension,
    });
    if !constraints.is_empty() {
        definition["constraints"] = Value::Object(constraints);
    }
    Ok(definition)
}

/// Record the answers as a new rule file revision through the Engine; nothing is confirmed.
#[tauri::command]
pub async fn answer_project_field(
    app: AppHandle, project: String, rules_sha256: String, answer: FieldAnswer,
) -> Result<Value, String> {
    let project = validate_project(&project)?;
    validate_revision_sha(&rules_sha256)?;
    let definition = field_definition(&answer)?;
    atomic_draft_write(&project, "field-answer.json", &definition)?;
    let path = project.join("configurations/drafts/field-answer.json");
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("revise-field").arg("--project").arg(&project)
            .arg("--rules-sha256").arg(&rules_sha256).arg("--definition").arg(&path);
        let result = execute_command(app, cmd)?;
        if result.get("parent_sha256").and_then(Value::as_str) != Some(rules_sha256.as_str()) {
            return Err("Engine did not record the answer as a revision of this rule file".into());
        }
        Ok(result)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn select_registered_rules(
    app: AppHandle, project: String, rules_sha256: String,
) -> Result<Value, String> {
    let project = validate_project(&project)?;
    validate_revision_sha(&rules_sha256)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("select-rules").arg("--project").arg(&project)
            .arg("--rules-sha256").arg(&rules_sha256);
        let result = execute_command(app, cmd)?;
        if result.get("active_rules_sha256").and_then(Value::as_str)
            != Some(rules_sha256.as_str()) {
            return Err("Engine did not select the requested rule file revision".into());
        }
        Ok(result)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn engine_handshake(app: AppHandle) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || execute(app, "handshake", None))
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn run_project(app: AppHandle, project: String) -> Result<Value, String> {
    let project = validate_project(&project)?;
    tauri::async_runtime::spawn_blocking(move || execute(app, "run", Some(&project)))
        .await.map_err(|e| e.to_string())?
}


fn validate_revision_sha(sha: &str) -> Result<(), String> {
    if sha.len() != 64 || !sha.bytes().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()) {
        return Err("Invalid revision SHA-256".into());
    }
    Ok(())
}

fn draft_directory(project: &Path) -> Result<PathBuf, String> {
    let config = project.join("configurations");
    if !config.is_dir() || config.is_symlink() {
        return Err("Missing or unsafe configurations directory".into());
    }
    let dir = config.join("drafts");
    if dir.exists() && (!dir.is_dir() || dir.is_symlink()) {
        return Err("Unsafe drafts directory".into());
    }
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create draft directory: {e}"))?;
    Ok(dir)
}

fn atomic_draft_write(project: &Path, name: &str, document: &Value) -> Result<(), String> {
    let dir = draft_directory(project)?;
    let path = dir.join(name);
    if path.is_symlink() || (path.exists() && !path.is_file()) {
        return Err("Unsafe draft file".into());
    }
    let temporary = dir.join(format!(".{name}.{}.{}.tmp", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e| e.to_string())?.as_nanos()));
    let bytes = serde_json::to_vec_pretty(document).map_err(|e| e.to_string())?;
    let result = (|| {
        use std::io::Write;
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&temporary)
            .map_err(|e| e.to_string())?;
        file.write_all(&bytes).map_err(|e| e.to_string())?;
        file.write_all(b"\n").map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        fs::rename(&temporary, &path).map_err(|e| e.to_string())
    })();
    let _ = fs::remove_file(&temporary);
    result
}

#[tauri::command]
pub async fn dataset_metadata_status(app: AppHandle, project: String) -> Result<Value, String> {
    let project = validate_project(&project)?;
    tauri::async_runtime::spawn_blocking(move || {
        execute(app, "show-dataset-metadata", Some(&project))
    }).await.map_err(|e| e.to_string())?
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Person {
    given_name: Option<String>,
    surname: String,
    organization: Option<String>,
    email: Option<String>,
    orcid: Option<String>,
}

#[derive(serde::Deserialize)]
pub struct DatasetMetadataDraft {
    title: String,
    abstract_text: Option<String>,
    #[serde(default)]
    language: Option<String>,
    license: Option<String>,
    creators: Vec<Person>,
    contacts: Vec<Person>,
    parent_revision_sha256: Option<String>,
}

const LICENSES: [&str; 3] = [
    "https://creativecommons.org/publicdomain/zero/1.0/legalcode",
    "https://creativecommons.org/licenses/by/4.0/legalcode",
    "https://creativecommons.org/licenses/by-nc/4.0/legalcode",
];

fn trimmed(value: &Option<String>) -> Option<&str> {
    value.as_deref().map(str::trim).filter(|v| !v.is_empty())
}

fn person(person: &Person) -> Result<Value, String> {
    let surname = person.surname.trim();
    if surname.is_empty() {
        return Err("Every named person needs a surname".into());
    }
    let mut entry = serde_json::Map::new();
    entry.insert("surname".into(), json!(surname));
    for (key, value) in [("given_name", &person.given_name), ("organization", &person.organization),
                         ("email", &person.email), ("orcid", &person.orcid)] {
        if let Some(value) = trimmed(value) {
            entry.insert(key.into(), json!(value));
        }
    }
    Ok(Value::Object(entry))
}

/// The dataset metadata draft as the Engine contract expects it. A draft is not an approval.
fn dataset_metadata_document(draft: &DatasetMetadataDraft) -> Result<Value, String> {
    let title = draft.title.trim();
    if title.chars().count() < 5 || title.chars().count() > 255 {
        return Err("Title must be between 5 and 255 characters".into());
    }
    if let Some(ref sha) = draft.parent_revision_sha256 {
        validate_revision_sha(sha)?;
    }
    let mut document = json!({
        "schema_version": "fairmorph.dataset-metadata/1",
        "title": title,
        "parent_revision_sha256": draft.parent_revision_sha256,
    });
    if let Some(text) = trimmed(&draft.abstract_text) {
        document["abstract"] = json!(text);
    }
    if let Some(language) = trimmed(&draft.language) {
        if !(2..=3).contains(&language.len()) || !language.bytes().all(|c| c.is_ascii_lowercase()) {
            return Err("Language must be a two- or three-letter ISO 639 code such as en".into());
        }
        document["language"] = json!(language);
    }
    if let Some(license) = trimmed(&draft.license) {
        if !LICENSES.contains(&license) {
            return Err("Choose one of the offered licences".into());
        }
        document["license"] = json!(license);
    }
    let creators = draft.creators.iter().map(person).collect::<Result<Vec<_>, _>>()?;
    let contacts = draft.contacts.iter().map(person).collect::<Result<Vec<_>, _>>()?;
    if !creators.is_empty() {
        document["creators"] = json!(creators);
    }
    if !contacts.is_empty() {
        document["contacts"] = json!(contacts);
    }
    Ok(document)
}

#[tauri::command]
pub async fn save_dataset_metadata_draft(
    project: String, draft: DatasetMetadataDraft,
) -> Result<(), String> {
    let project = validate_project(&project)?;
    // A draft is NOT a revision or an approval. The Engine verifies the parent
    // against the current pointer on stage, before registering immutable bytes.
    atomic_draft_write(&project, "dataset-metadata.json", &dataset_metadata_document(&draft)?)
}

#[tauri::command]
pub async fn stage_dataset_metadata(app: AppHandle, project: String) -> Result<Value, String> {
    let project = validate_project(&project)?;
    tauri::async_runtime::spawn_blocking(move || {
        execute(app, "stage-dataset-metadata", Some(&project))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn confirm_dataset_metadata(
    app: AppHandle, project: String, revision_sha256: String, confirmed_by: String,
) -> Result<Value, String> {
    let project = validate_project(&project)?;
    validate_revision_sha(&revision_sha256)?;
    let confirmed_by = confirmed_by.trim();
    if confirmed_by.is_empty() {
        return Err("A confirming user is required".into());
    }
    // The confirmation is intentionally a separate project-local decision file.
    // No semantic or review value is passed to Python via CLI arguments.
    atomic_draft_write(&project, "dataset-metadata-approval.json", &json!({
        "schema_version": "fairmorph.dataset-metadata-approval/1",
        "decision": "approve",
        "revision_sha256": revision_sha256,
        "confirmed_by": confirmed_by,
    }))?;
    tauri::async_runtime::spawn_blocking(move || {
        execute(app, "approve-dataset-metadata", Some(&project))
    }).await.map_err(|e| e.to_string())?
}

fn validate_run_id(run_id: &str) -> Result<(), String> {
    // RUN and export identifiers: YYYYMMDDTHHMMSSZ-<12 hex>.
    let bytes = run_id.as_bytes();
    let valid = bytes.len() == 29
        && bytes[..8].iter().all(u8::is_ascii_digit)
        && bytes[8] == b'T'
        && bytes[9..15].iter().all(u8::is_ascii_digit)
        && bytes[15] == b'Z'
        && bytes[16] == b'-'
        && bytes[17..].iter().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(c));
    if valid { Ok(()) } else { Err("Invalid RUN or export identifier".into()) }
}

/// Verified RUN with its confirmations, counts and audit entries (Engine `show-run`).
#[tauri::command]
pub async fn show_run(app: AppHandle, project: String, run_id: String) -> Result<Value, String> {
    let project = validate_project(&project)?;
    validate_run_id(&run_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("show-run").arg("--project").arg(&project).arg("--run-id").arg(&run_id);
        let result = execute_command(app, cmd)?;
        if result.get("run_id").and_then(Value::as_str) != Some(run_id.as_str()) {
            return Err("Engine returned a different RUN".into());
        }
        Ok(result)
    }).await.map_err(|e| e.to_string())?
}

/// All RUNs of the project with the rule file and answer revisions each relied on
/// (Engine `list-runs`). Checks checksums; `show_run` verifies a RUN by re-execution.
#[tauri::command]
pub async fn list_runs(app: AppHandle, project: String) -> Result<Value, String> {
    let project = validate_project(&project)?;
    tauri::async_runtime::spawn_blocking(move || execute(app, "list-runs", Some(&project)))
        .await.map_err(|e| e.to_string())?
}

/// Darwin Core Archive with EML from a verified RUN (Engine `export-dwca`).
#[tauri::command]
pub async fn export_dwca(app: AppHandle, project: String, run_id: String) -> Result<Value, String> {
    let project = validate_project(&project)?;
    validate_run_id(&run_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = engine_command(&app)?;
        cmd.arg("export-dwca").arg("--project").arg(&project).arg("--run-id").arg(&run_id);
        let result = execute_command(app, cmd)?;
        if result.get("source_run_id").and_then(Value::as_str) != Some(run_id.as_str()) {
            return Err("Engine exported a different RUN".into());
        }
        Ok(result)
    }).await.map_err(|e| e.to_string())?
}

fn export_archive(project: &Path, export_id: &str) -> Result<PathBuf, String> {
    validate_run_id(export_id)?;
    let directory = project.join("exports").join(export_id);
    let archive = directory.join("package").join("dwca.zip");
    if directory.is_symlink() || archive.is_symlink() || !archive.is_file()
        || !directory.join("export-manifest.json").is_file() {
        return Err("Export archive not found in the project".into());
    }
    Ok(archive)
}

/// Copy a finished archive out of the project to a place the user chooses.
#[tauri::command]
pub async fn save_export_archive(
    app: AppHandle, project: String, export_id: String,
) -> Result<Option<String>, String> {
    let project = validate_project(&project)?;
    let archive = export_archive(&project, &export_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app.dialog().file().add_filter("Darwin Core Archive", &["zip"])
            .set_file_name(format!("dwca-{export_id}.zip")).blocking_save_file();
        let Some(target) = picked else { return Ok(None) };
        let target = target.into_path().map_err(|e| e.to_string())?;
        if target.starts_with(&project) {
            return Err("Save the archive outside the project folder".into());
        }
        fs::copy(&archive, &target).map_err(|e| format!("Cannot save archive: {e}"))?;
        Ok(Some(target.display().to_string()))
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{list_examples, read_example, prepared_dataset_metadata,
        atomic_draft_write, validate_project, new_project_target, resource_role, import_source_path, configured_rules, ResourceBinding,
        dataset_metadata_document, validate_run_id, export_archive, DatasetMetadataDraft, Person};
    use serde_json::json;

    #[test]
    fn validates_new_project_location_and_role() {
        let root = std::env::temp_dir();
        let target = root.join(format!("fairmorph-proposed-{}-unused", std::process::id()));
        let expected = dunce::canonicalize(&root).unwrap().join(target.file_name().unwrap());
        assert_eq!(new_project_target(target.to_str().unwrap(), "Survey").unwrap(), expected);
        assert!(new_project_target("", "Survey").is_err());
        assert!(new_project_target(root.to_str().unwrap(), "Survey").is_err());
        assert!(new_project_target(target.to_str().unwrap(), "").is_err());
        assert!(resource_role("events").is_ok());
        assert!(resource_role("counts").is_ok());
        assert!(resource_role("site_visits-2").is_ok());
        for invalid in ["", "2counts", "../counts", "counts.csv", "counts list"] {
            assert!(resource_role(invalid).is_err(), "{invalid}");
        }
        assert!(import_source_path(target.to_str().unwrap()).is_err());
    }

    #[test]
    fn paths_passed_to_the_engine_have_no_extended_length_prefix() {
        // On Windows `canonicalize` returns `\\?\C:\…`; the Engine and the person get `C:\…`.
        let root = std::env::temp_dir();
        let target = root.join(format!("fairmorph-plain-{}-unused", std::process::id()));
        let project = new_project_target(target.to_str().unwrap(), "Survey").unwrap();
        assert!(!project.to_string_lossy().starts_with(r"\\?\"), "{}", project.display());
        assert!(project.is_absolute());
    }


    fn select_step(uses: serde_json::Value) -> serde_json::Value {
        json!({
            "id": "keep", "operator": "table.select/1",
            "inputs": ["survey"], "output": "selected",
            "parameters": {"columns": ["id"]},
            "purpose": "Keep the identifier column.", "uses": uses
        })
    }

    #[test]
    fn rules_binding_requires_all_explicit_slots_and_preserves_steps_and_fields() {
        let dir = std::env::temp_dir().join(format!(
            "fairmorph-template-test-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .unwrap().as_nanos()
        ));
        std::fs::create_dir(&dir).unwrap();
        let path = dir.join("template.json");
        let source = json!({
            "schema_version": "fairmorph.rules/1",
            "resources": {"survey": {"resource_id": "UNBOUND", "format": "csv"}},
            "fields": [{"resource": "survey", "name": "id", "type": "string",
                "description": "Record identifier", "fairmorph": {"status": "defined"}}],
            "steps": [select_step(json!(["survey/id"]))],
            "outputs": ["selected"]
        });
        std::fs::write(&path, serde_json::to_vec(&source).unwrap()).unwrap();
        let bindings = vec![ResourceBinding {
            slot: "survey".into(), resource_id: "resource-a".into(), format: "parquet".into()
        }];
        let compiled = configured_rules(&path, &bindings).unwrap();
        assert_eq!(compiled["steps"], source["steps"]);
        assert_eq!(compiled["fields"], source["fields"]);
        assert_eq!(compiled["resources"]["survey"]["resource_id"], "resource-a");
        assert_eq!(compiled["resources"]["survey"]["format"], "parquet");
        assert!(configured_rules(&path, &[]).is_err());
        assert!(configured_rules(&path, &[ResourceBinding {
            slot: "unknown".into(), resource_id: "resource-a".into(), format: "csv".into()
        }]).is_err());
        for key in ["entities", "profile_bindings", "parent_sha256"] {
            let mut extended = source.clone();
            extended[key] = json!({});
            std::fs::write(&path, serde_json::to_vec(&extended).unwrap()).unwrap();
            assert!(configured_rules(&path, &bindings).is_err(), "accepted {key}");
        }
        std::fs::remove_dir_all(dir).unwrap();
    }


    #[test]
    fn invalid_rules_templates_are_rejected_without_writing_anything() {
        use super::rules_template;
        let dir = std::env::temp_dir().join(format!(
            "fairmorph-invalid-template-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .unwrap().as_nanos()
        ));
        std::fs::create_dir(&dir).unwrap();
        let file = dir.join("template.json");
        let step = r#"{"id":"s","purpose":"Keep id.","uses":[]}"#;
        let invalid = [
            "not json".to_string(),
            "[]".to_string(),
            format!(r#"{{"schema_version":"fairmorph.unknown/1","resources":{{"events":{{"format":"csv"}}}},"fields":[],"steps":[{step}],"outputs":["out"]}}"#),
            format!(r#"{{"schema_version":"fairmorph.rules/1","resources":{{}},"fields":[],"steps":[{step}],"outputs":["out"]}}"#),
            format!(r#"{{"schema_version":"fairmorph.rules/1","resources":{{"events":{{"format":"json"}}}},"fields":[],"steps":[{step}],"outputs":["out"]}}"#),
            r#"{"schema_version":"fairmorph.rules/1","resources":{"events":{"format":"csv"}},"fields":[],"steps":[],"outputs":["out"]}"#.to_string(),
            format!(r#"{{"schema_version":"fairmorph.rules/1","resources":{{"events":{{"format":"csv"}}}},"steps":[{step}],"outputs":["out"]}}"#),
            r#"{"schema_version":"fairmorph.rules/1","resources":{"events":{"format":"csv"}},"fields":[],"steps":[{"id":"s","uses":[]}],"outputs":["out"]}"#.to_string(),
            r#"{"schema_version":"fairmorph.rules/1","resources":{"events":{"format":"csv"}},"fields":[],"steps":[{"id":"s","purpose":"Keep id."}],"outputs":["out"]}"#.to_string(),
            format!(r#"{{"schema_version":"fairmorph.rules/1","resources":{{"events":{{"format":"csv"}}}},"fields":[],"steps":[{step}],"outputs":["out"],"entities":{{}}}}"#),
        ];
        for invalid in invalid {
            std::fs::write(&file, &invalid).unwrap();
            assert!(rules_template(&file).is_err(), "accepted {invalid}");
        }
        assert!(rules_template(&dir.join("missing.json")).is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn duplicate_and_incomplete_resource_bindings_are_rejected() {
        let dir = std::env::temp_dir().join(format!(
            "fairmorph-bindings-test-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .unwrap().as_nanos()
        ));
        std::fs::create_dir(&dir).unwrap();
        let template = dir.join("rules.json");
        std::fs::write(&template, serde_json::to_vec(&json!({
            "schema_version": "fairmorph.rules/1",
            "resources": {"events": {"format": "csv"}, "counts": {"format": "csv"}},
            "fields": [],
            "steps": [{"id":"combine","operator":"table.join/1",
                "inputs":["events","counts"],"output":"combined","parameters":{"keys":["id"],"cardinality":"m:1"},
                "purpose": "Attach the event of each count.", "uses": []}],
            "outputs": ["combined"]
        })).unwrap()).unwrap();
        let bind = |slot: &str, format: &str| ResourceBinding {
            slot: slot.into(), resource_id: format!("resource-{slot}"), format: format.into()
        };
        assert!(configured_rules(&template, &[]).is_err());
        assert!(configured_rules(&template, &[bind("events","csv")]).is_err());
        assert!(configured_rules(&template,
            &[bind("events","csv"), bind("events","csv")]).is_err());
        assert!(configured_rules(&template,
            &[bind("events","csv"), bind("missing","csv")]).is_err());
        assert!(configured_rules(&template,
            &[bind("events","csv"), bind("counts","json")]).is_err());
        let valid = configured_rules(&template,
            &[bind("events","csv"), bind("counts","parquet")]).unwrap();
        assert_eq!(valid["resources"]["events"]["resource_id"], "resource-events");
        assert_eq!(valid["resources"]["counts"]["format"], "parquet");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn lists_immutable_existing_imports_without_writing_project() {
        use super::project_imported_resources;
        let dir = std::env::temp_dir().join(format!(
            "fairmorph-import-reader-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .unwrap().as_nanos()
        ));
        let sha = "a".repeat(64);
        let id = format!("counts-{sha}");
        let imports = dir.join("imports").join(&id);
        std::fs::create_dir_all(&imports).unwrap();
        let object = dir.join("objects/sha256/aa").join(&sha);
        std::fs::create_dir_all(object.parent().unwrap()).unwrap();
        std::fs::write(&object, b"species,total_count\\nSeal,0\\n").unwrap();
        let manifest = json!({
            "schema_version": "fairmorph.import/1",
            "import_id": id,
            "role": "counts",
            "original_name": "counts.csv",
            "sha256": sha,
            "object_path": format!("objects/sha256/aa/{sha}")
        });
        let path = imports.join("manifest.json");
        let bytes = serde_json::to_vec(&manifest).unwrap();
        std::fs::write(&path, &bytes).unwrap();
        let result = project_imported_resources(&dir).unwrap();
        assert_eq!(result["resources"][0]["resource_id"], format!("resource-{id}"));
        assert_eq!(result["resources"][0]["original_name"], "counts.csv");
        assert_eq!(result["resources"][0]["role"], "counts");
        assert_eq!(std::fs::read(&path).unwrap(), bytes);
        std::fs::write(&path, b"{}").unwrap();
        assert!(project_imported_resources(&dir).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn opened_project_names_its_selected_rule_file_and_imports() {
        use super::project_overview;
        let dir = std::env::temp_dir().join(format!(
            "fairmorph-open-project-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .unwrap().as_nanos()
        ));
        std::fs::create_dir_all(dir.join("imports")).unwrap();
        let descriptor = dir.join("project.json");
        let mut project = json!({"name": "Seals", "project_id": "46343bbd-7356-46c3-bee4-76a31224355e"});
        std::fs::write(&descriptor, serde_json::to_vec(&project).unwrap()).unwrap();
        let opened = project_overview(&dir).unwrap();
        assert_eq!(opened["name"], "Seals");
        assert!(opened["active_rules_sha256"].is_null());
        assert_eq!(opened["resources"], json!([]));
        project["active_rules_sha256"] = json!("b".repeat(64));
        std::fs::write(&descriptor, serde_json::to_vec(&project).unwrap()).unwrap();
        assert_eq!(project_overview(&dir).unwrap()["active_rules_sha256"], "b".repeat(64));
        project["active_rules_sha256"] = json!("../rules");
        std::fs::write(&descriptor, serde_json::to_vec(&project).unwrap()).unwrap();
        assert!(project_overview(&dir).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn existing_project_folder_requires_regular_project_descriptor() {
        use super::validate_project;
        let dir = std::env::temp_dir().join(format!(
            "fairmorph-project-picker-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .unwrap().as_nanos()
        ));
        std::fs::create_dir(&dir).unwrap();
        assert!(validate_project(dir.to_str().unwrap()).is_err());
        let descriptor = dir.join("project.json");
        std::fs::write(&descriptor, b"{}").unwrap();
        assert_eq!(
            validate_project(dir.to_str().unwrap()).unwrap(),
            dunce::canonicalize(&dir).unwrap()
        );
        std::fs::remove_file(&descriptor).unwrap();
        std::fs::create_dir(&descriptor).unwrap();
        assert!(validate_project(dir.to_str().unwrap()).is_err());
        std::fs::remove_dir(&descriptor).unwrap();
        #[cfg(unix)]
        {
            let other = dir.join("other.json");
            std::fs::write(&other, b"{}").unwrap();
            std::os::unix::fs::symlink(&other, &descriptor).unwrap();
            assert!(validate_project(dir.to_str().unwrap()).is_err());
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn rejects_symlink_source_and_does_not_modify_existing_project() {
        let dir = std::env::temp_dir().join(format!(
            "fairmorph-source-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .unwrap().as_nanos()
        ));
        std::fs::create_dir(&dir).unwrap();
        let source = dir.join("raw.csv");
        std::fs::write(&source, b"id,count\\n1,0\\n").unwrap();
        let saved = std::fs::read(&source).unwrap();
        assert_eq!(import_source_path(source.to_str().unwrap()).unwrap(), dunce::canonicalize(&source).unwrap());
        assert!(new_project_target(dir.to_str().unwrap(), "Existing").is_err());
        assert_eq!(std::fs::read(&source).unwrap(), saved);
        #[cfg(unix)]
        {
            let link = dir.join("source-link.csv");
            std::os::unix::fs::symlink(&source, &link).unwrap();
            assert!(import_source_path(link.to_str().unwrap()).is_err());
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn rules_draft_write_preserves_unrelated_immutable_configuration() {
        let dir = std::env::temp_dir().join(format!(
            "fairmorph-draft-safety-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .unwrap().as_nanos()
        ));
        std::fs::create_dir_all(dir.join("configurations/rules")).unwrap();
        let pinned = dir.join("configurations/rules/immutable.json");
        std::fs::write(&pinned, "pinned").unwrap();
        let draft = json!({"schema_version": "fairmorph.rules/1", "resources": {},
            "fields": [], "steps": [], "outputs": []});
        atomic_draft_write(&dir, "rules.json", &draft).unwrap();
        assert_eq!(std::fs::read_to_string(&pinned).unwrap(), "pinned");
        assert_eq!(serde_json::from_slice::<serde_json::Value>(
            &std::fs::read(dir.join("configurations/drafts/rules.json")).unwrap()
        ).unwrap(), draft);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn field_answers_become_a_definition_without_added_values() {
        use super::{field_definition, FieldAnswer};
        let answer = |field_type: &str, minimum: Option<f64>, empty: Option<&str>| FieldAnswer {
            field: "counts/pup_count".into(), field_type: field_type.into(),
            description: " Pups counted ".into(), counting_unit: Some("individual".into()),
            minimum, maximum: None, zero_meaning: "absence".into(),
            empty_meaning: empty.map(str::to_owned), empty_as_zero: false, basis: None,
        };
        let definition = field_definition(&answer("integer", Some(0.0), Some("no count recorded"))).unwrap();
        assert_eq!(definition, json!({
            "resource": "counts", "name": "pup_count", "type": "integer",
            "description": "Pups counted", "missingValues": [""],
            "constraints": {"minimum": 0},
            "fairmorph": {"status": "defined", "counting_unit": "individual",
                "zero_meaning": "absence", "missing_meanings": {"": "no count recorded"}}
        }));
        let undeclared = field_definition(&answer("integer", None, None)).unwrap();
        assert_eq!(undeclared["missingValues"], json!([]));
        assert!(undeclared.get("constraints").is_none());
        assert!(undeclared["fairmorph"].get("missing_meanings").is_none());
        assert!(field_definition(&answer("integer", Some(0.5), None)).is_err());
        assert!(field_definition(&answer("string", Some(0.0), None)).is_err());
        assert!(field_definition(&answer("text", None, None)).is_err());
        assert!(field_definition(&answer("integer", None, Some("  "))).is_err());
        let mut bad = answer("integer", None, None);
        bad.field = "pup_count".into();
        assert!(field_definition(&bad).is_err());
        let mut bounds = answer("number", Some(5.0), None);
        bounds.maximum = Some(1.0);
        assert!(field_definition(&bounds).is_err());
        let mut zero = answer("integer", None, None);
        zero.zero_meaning = "".into();
        assert!(field_definition(&zero).is_err());

        // "No pups present": the empty cell is converted to 0, not declared missing.
        let mut none_present = answer("integer", Some(0.0), Some(" No pups present "));
        none_present.empty_as_zero = true;
        let converted = field_definition(&none_present).unwrap();
        assert_eq!(converted["missingValues"], json!([]));
        assert_eq!(converted["fairmorph"]["conversions"],
            json!({"": {"value": 0, "meaning": "No pups present"}}));
        assert!(converted["fairmorph"].get("missing_meanings").is_none());
        let mut text = answer("string", None, Some("none"));
        text.empty_as_zero = true;
        assert!(field_definition(&text).is_err());
        let mut silent = answer("integer", None, None);
        silent.empty_as_zero = true;
        assert!(field_definition(&silent).is_err());
    }

    #[test]
    fn development_engine_path_is_normalized_without_resolving_symlinks() {
        use super::lexically_normalized;
        use std::path::{Path, PathBuf};
        assert_eq!(lexically_normalized(Path::new("/a/b/src-tauri/../../engine/.venv/bin/python")),
                   PathBuf::from("/a/engine/.venv/bin/python"));
        assert_eq!(lexically_normalized(Path::new("/a/./b/../c")), PathBuf::from("/a/c"));
    }

    #[test]
    fn rejects_missing_project() {
        assert!(validate_project("").is_err());
        assert!(validate_project("/not/a/real/fairmorph/project").is_err());
    }

    #[test]
    fn requires_project_descriptor() {
        let temporary = std::env::temp_dir().join(format!("fairmorph-workbench-{}", std::process::id()));
        std::fs::create_dir_all(&temporary).unwrap();
        assert!(validate_project(temporary.to_str().unwrap()).is_err());
        std::fs::remove_dir_all(&temporary).unwrap();
    }
    #[test]
    fn only_draft_file_changes_when_editing_title() {
        let temporary = std::env::temp_dir().join(format!(
            "fairmorph-draft-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
        ));
        std::fs::create_dir_all(temporary.join("configurations/rules")).unwrap();
        let project_json = temporary.join("project.json");
        std::fs::write(&project_json, "{}").unwrap();
        let pinned = temporary.join("configurations/rules/pinned.json");
        std::fs::write(&pinned, "unchanged").unwrap();
        let validated = validate_project(temporary.to_str().unwrap()).unwrap();

        atomic_draft_write(&validated, "dataset-metadata.json", &json!({
            "schema_version": "fairmorph.dataset-metadata/1",
            "title": "First scientific dataset title",
            "parent_revision_sha256": null
        })).unwrap();
        let draft = validated.join("configurations/drafts/dataset-metadata.json");
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&std::fs::read_to_string(&draft).unwrap())
                .unwrap()["title"],
            "First scientific dataset title"
        );
        assert_eq!(std::fs::read_to_string(&pinned).unwrap(), "unchanged");

        atomic_draft_write(&validated, "dataset-metadata.json", &json!({
            "schema_version": "fairmorph.dataset-metadata/1",
            "title": "Second scientific dataset title",
            "parent_revision_sha256": null
        })).unwrap();
        assert!(std::fs::read_to_string(&draft).unwrap().contains("Second scientific"));
        assert_eq!(std::fs::read_to_string(&pinned).unwrap(), "unchanged");
        std::fs::remove_dir_all(&temporary).unwrap();
    }

    fn draft(creators: Vec<Person>, license: Option<&str>) -> DatasetMetadataDraft {
        DatasetMetadataDraft {
            title: "  Synthetic survey counts ".into(),
            abstract_text: Some(" ".into()),
            language: None,
            license: license.map(String::from),
            contacts: vec![],
            creators,
            parent_revision_sha256: None,
        }
    }

    fn ada() -> Person {
        Person { given_name: Some("Ada".into()), surname: " Example ".into(),
                 organization: Some("".into()), email: None, orcid: None }
    }

    #[test]
    fn dataset_metadata_draft_keeps_only_given_values() {
        let document = dataset_metadata_document(&draft(vec![ada()],
            Some("https://creativecommons.org/publicdomain/zero/1.0/legalcode"))).unwrap();
        assert_eq!(document["title"], "Synthetic survey counts");
        assert_eq!(document["creators"], json!([{"given_name": "Ada", "surname": "Example"}]));
        assert!(document.get("abstract").is_none());
        assert!(document.get("contacts").is_none());
        assert!(dataset_metadata_document(&draft(vec![], Some("https://example.org/licence"))).is_err());
        let mut nameless = ada();
        nameless.surname = " ".into();
        assert!(dataset_metadata_document(&draft(vec![nameless], None)).is_err());
        let mut language = draft(vec![ada()], None);
        language.language = Some(" en ".into());
        assert_eq!(dataset_metadata_document(&language).unwrap()["language"], "en");
        language.language = Some("English".into());
        assert!(dataset_metadata_document(&language).is_err());
    }

    #[test]
    fn bundled_example_names_its_rule_file_inputs_and_description() {
        let examples = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples");
        let listed = list_examples(&examples).unwrap();
        assert_eq!(listed.len(), 1);
        let example = &listed[0];
        assert_eq!(example["id"], "cs-phoc");
        let inputs: Vec<&str> = example["template"]["inputs"].as_array().unwrap().iter()
            .map(|input| input["name"].as_str().unwrap()).collect();
        assert_eq!(inputs, ["counts", "events"]);
        for input in inputs {
            assert!(std::path::Path::new(example["files"][input].as_str().unwrap()).is_absolute());
        }
        let draft = prepared_dataset_metadata(&examples.join("cs-phoc/dataset-metadata.json")).unwrap();
        let document = dataset_metadata_document(&draft).unwrap();
        assert_eq!(document["creators"].as_array().unwrap().len(), 6);
        assert_eq!(document["language"], "en");
        assert!(document["parent_revision_sha256"].is_null());
        assert!(list_examples(&examples.join("missing")).unwrap().is_empty());
    }

    #[test]
    fn example_files_stay_inside_their_folder() {
        let dir = std::env::temp_dir().join(format!("fairmorph-example-test-{}", std::process::id()));
        let example = dir.join("demo");
        std::fs::create_dir_all(&example).unwrap();
        std::fs::write(example.join("rules.json"), json!({
            "schema_version": "fairmorph.rules/1", "resources": {"counts": {"format": "csv"}},
            "fields": [], "steps": [{"id": "s", "purpose": "Keep all.", "uses": []}], "outputs": ["out"]
        }).to_string()).unwrap();
        std::fs::write(example.join("counts.csv"), "id\n1\n").unwrap();
        let manifest = |inputs: serde_json::Value, extra: serde_json::Value| {
            let mut value = json!({"schema_version": "fairmorph.workbench-example/1", "title": "Demo",
                "rules": "rules.json", "inputs": inputs});
            value.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
            std::fs::write(example.join("example.json"), value.to_string()).unwrap();
        };
        manifest(json!({"counts": "counts.csv"}), json!({}));
        assert!(read_example(&example).unwrap()["dataset_metadata"].is_null());
        manifest(json!({"counts": "../counts.csv"}), json!({}));
        assert!(read_example(&example).is_err());
        manifest(json!({}), json!({}));
        assert!(read_example(&example).is_err());
        manifest(json!({"counts": "counts.csv", "events": "counts.csv"}), json!({}));
        assert!(read_example(&example).is_err());
        std::fs::write(example.join("description.json"), json!({
            "schema_version": "fairmorph.dataset-metadata/1", "title": "Demo counts",
            "creators": [{"surname": "Example", "role": "author"}]
        }).to_string()).unwrap();
        manifest(json!({"counts": "counts.csv"}), json!({"dataset_metadata": "description.json"}));
        assert!(read_example(&example).is_err(), "unknown keys are refused, not dropped");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn run_and_export_identifiers_are_checked_before_use() {
        assert!(validate_run_id("20261129T025621Z-c4951211fb98").is_ok());
        for invalid in ["", "../20261129T025621Z-c495", "20261129T025621Z-C4951211FB98",
                        "20261129T025621Z-c4951211fb98/..", "2026112xT025621Z-c4951211fb98"] {
            assert!(validate_run_id(invalid).is_err(), "{invalid}");
        }
    }

    #[test]
    fn export_archive_must_exist_inside_the_project() {
        let temporary = std::env::temp_dir().join(format!("fairmorph-export-test-{}", std::process::id()));
        let export = temporary.join("exports/20261129T025621Z-c4951211fb98");
        std::fs::create_dir_all(export.join("package")).unwrap();
        assert!(export_archive(&temporary, "20261129T025621Z-c4951211fb98").is_err());
        std::fs::write(export.join("package/dwca.zip"), b"zip").unwrap();
        std::fs::write(export.join("export-manifest.json"), b"{}").unwrap();
        assert!(export_archive(&temporary, "20261129T025621Z-c4951211fb98").unwrap().ends_with("package/dwca.zip"));
        assert!(export_archive(&temporary, "../../etc").is_err());
        std::fs::remove_dir_all(&temporary).unwrap();
    }

}
