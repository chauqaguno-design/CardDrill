use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs, io, path::{Component, Path, PathBuf}, process::{Command, Stdio},
    sync::{Mutex, atomic::{AtomicU64, Ordering}}, time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use walkdir::WalkDir;

type Result<T> = std::result::Result<T, String>;
const SKILLS: [&str; 8] = ["interviewer-bagu", "interviewer-algo", "interviewer-project", "distill-xiaolin", "diagnose-forgetting", "plan-daily", "tutor-bagu", "qa-assistant"];
static SEQ: AtomicU64 = AtomicU64::new(0);
fn err(e: impl std::fmt::Display) -> String { e.to_string() }
fn unique() -> String {
    format!("{}-{}-{}", std::process::id(), SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos(), SEQ.fetch_add(1, Ordering::Relaxed))
}
#[derive(Clone, Serialize, Deserialize)]
struct Paths { deck: PathBuf, xiaolin: PathBuf }
struct Workspace { paths: Mutex<Paths>, config: PathBuf }
impl Workspace {
    fn get(&self) -> Result<Paths> { Ok(self.paths.lock().map_err(err)?.clone()) }
    fn update(&self, f: impl FnOnce(&mut Paths)) -> Result<()> {
        let mut paths = self.paths.lock().map_err(err)?;
        let mut next = paths.clone();
        f(&mut next);
        atomic_write(&self.config, &serde_json::to_vec_pretty(&next).map_err(err)?)?;
        *paths = next;
        Ok(())
    }
}
fn atomic_write(path: &Path, data: &[u8]) -> Result<()> {
    let parent = path.parent().ok_or("无效路径")?;
    fs::create_dir_all(parent).map_err(err)?;
    let tmp = parent.join(format!(".carddrill-{}.tmp", unique()));
    let result = (|| -> io::Result<()> {
        use std::io::Write;
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&tmp)?;
        file.write_all(data)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)
    })();
    if result.is_err() { let _ = fs::remove_file(&tmp); }
    result.map_err(err)
}
fn markdown_path(root: &Path, rel: &str) -> Result<PathBuf> {
    let rel = Path::new(rel);
    if rel.extension().and_then(|s| s.to_str()) != Some("md") || rel.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err("非法 Markdown 相对路径".into());
    }
    let root = root.canonicalize().map_err(err)?;
    let path = root.join(rel);
    let mut existing = path.as_path();
    while !existing.exists() { existing = existing.parent().ok_or("无效路径")?; }
    if !existing.canonicalize().map_err(err)?.starts_with(&root) { return Err("路径超出工作目录".into()); }
    Ok(path)
}
fn markdown_files(root: &Path) -> Vec<(String, PathBuf)> {
    let mut files: Vec<_> = WalkDir::new(root).follow_links(false).into_iter()
        .filter_map(|e| e.ok()).filter(|e| e.file_type().is_file() && e.path().extension().and_then(|x| x.to_str()) == Some("md"))
        .filter_map(|e| Some((e.path().strip_prefix(root).ok()?.to_string_lossy().replace('\\', "/"), e.path().to_path_buf()))).collect();
    files.sort_by(|a,b| a.0.cmp(&b.0)); files
}
fn split_card_blocks(text: &str) -> Vec<&str> {
    let mut starts = Vec::new();
    let mut offset = 0;
    for line in text.split_inclusive('\n') {
        if line.starts_with("## ") { starts.push(offset); }
        offset += line.len();
    }
    starts.iter().enumerate().map(|(i, &s)| {
        let e = starts.get(i + 1).copied().unwrap_or(text.len());
        text[s..e].trim()
    }).collect()
}
fn card_key(block: &str) -> &str {
    block.lines().next().unwrap_or("").trim_start_matches("## ").split_whitespace().next().unwrap_or("")
}
fn fnv1a_hex(bytes: &[u8]) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        h ^= u64::from(b);
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}
fn install_defaults(source: &Path, target: &Path) -> Result<()> {
    fs::create_dir_all(target).map_err(err)?;
    let track_hashes = source.join("cards").is_dir();
    let hash_file = target.join(".carddrill/bundled-hashes.json");
    let mut hashes: std::collections::BTreeMap<String, String> = if track_hashes {
        fs::read(&hash_file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    } else {
        std::collections::BTreeMap::new()
    };
    let mut hashes_dirty = false;
    for (rel, path) in markdown_files(source) {
        let dest = target.join(&rel);
        let src_bytes = fs::read(&path).map_err(err)?;
        let src_hash = fnv1a_hex(&src_bytes);
        if !dest.exists() {
            atomic_write(&dest, &src_bytes)?;
            if track_hashes { hashes.insert(rel, src_hash); hashes_dirty = true; }
        } else if rel.starts_with("cards/") {
            if let (Ok(src_txt), Ok(dst_bytes)) = (String::from_utf8(src_bytes), fs::read(&dest)) {
                let dst_hash = fnv1a_hex(&dst_bytes);
                let prev_hash = hashes.get(&rel).cloned();
                let dst_txt = String::from_utf8_lossy(&dst_bytes);
                let is_legacy_bagu = rel.starts_with("cards/1.八股基础/")
                    && prev_hash.is_none()
                    && (!dst_txt.contains("面试追问点") || !dst_txt.contains("- related:"));
                if (prev_hash.as_deref() == Some(dst_hash.as_str()) && dst_hash != src_hash) || is_legacy_bagu {
                    let src_keys: std::collections::HashSet<&str> = split_card_blocks(&src_txt).into_iter().map(card_key).filter(|k| !k.is_empty()).collect();
                    let user_extras: Vec<&str> = split_card_blocks(&dst_txt).into_iter().filter(|b| {
                        let k = card_key(b);
                        !k.is_empty() && !src_keys.contains(k)
                    }).collect();
                    let upgraded = if user_extras.is_empty() {
                        src_txt.clone()
                    } else {
                        format!("{}\n\n{}\n", src_txt.trim_end(), user_extras.join("\n\n"))
                    };
                    atomic_write(&dest, upgraded.as_bytes())?;
                    if track_hashes { hashes.insert(rel, fnv1a_hex(upgraded.as_bytes())); hashes_dirty = true; }
                } else {
                    let existing: std::collections::HashSet<&str> = split_card_blocks(&dst_txt).into_iter().map(card_key).filter(|k| !k.is_empty()).collect();
                    let missing: Vec<&str> = split_card_blocks(&src_txt).into_iter().filter(|b| {
                        let k = card_key(b);
                        !k.is_empty() && !existing.contains(k)
                    }).collect();
                    if !missing.is_empty() {
                        let merged = format!("{}\n\n{}\n", dst_txt.trim_end(), missing.join("\n\n"));
                        atomic_write(&dest, merged.as_bytes())?;
                        if track_hashes { hashes.insert(rel, fnv1a_hex(merged.as_bytes())); hashes_dirty = true; }
                    } else if track_hashes && prev_hash.is_none() && dst_hash == src_hash {
                        hashes.insert(rel, src_hash);
                        hashes_dirty = true;
                    }
                }
            }
        }
    }
    if track_hashes && hashes_dirty {
        atomic_write(&hash_file, &serde_json::to_vec_pretty(&hashes).map_err(err)?)?;
    }
    let legacy = target.join("cards/1.八股基础/1.4 计算机网络与操作系统.md");
    if legacy.is_file() && target.join("cards/1.八股基础/1.5 计算机网络.md").is_file() && target.join("cards/1.八股基础/1.6 操作系统.md").is_file() {
        if fs::metadata(&legacy).map(|m| m.len() < 4096).unwrap_or(false) { let _ = fs::remove_file(&legacy); }
    }
    Ok(())
}
#[tauri::command]
async fn pick_deck_dir(app: AppHandle, state: State<'_, Workspace>) -> Result<Option<String>> {
    let path = app.dialog().file().blocking_pick_folder().map(|p| p.into_path().map_err(err)).transpose()?;
    if let Some(path) = path {
        let defaults = app.path().app_data_dir().map_err(err)?.join("deck/skills");
        install_defaults(&defaults, &path.join("skills"))?;
        fs::create_dir_all(path.join("cards")).map_err(err)?;
        state.update(|p| { p.xiaolin = path.join("sources/CS-Base"); p.deck = path.clone(); })?;
        Ok(Some(path.to_string_lossy().into_owned()))
    } else { Ok(None) }
}
#[tauri::command]
async fn pick_xiaolin_dir(app: AppHandle, state: State<'_, Workspace>) -> Result<Option<String>> {
    let path = app.dialog().file().blocking_pick_folder().map(|p| p.into_path().map_err(err)).transpose()?;
    if let Some(path) = path {
        state.update(|p| p.xiaolin = path.clone())?;
        Ok(Some(path.to_string_lossy().into_owned()))
    } else { Ok(None) }
}
#[tauri::command]
fn scan_deck(state: State<'_, Workspace>) -> Result<Value> {
    let paths = state.get()?;
    let files = markdown_files(&paths.deck.join("cards")).into_iter().map(|(rel,p)| {
        Ok(json!({"relativePath":format!("cards/{rel}"),"content":fs::read_to_string(p).map_err(err)?}))
    }).collect::<Result<Vec<_>>>()?;
    let skills = SKILLS.iter().map(|s| (s.to_string(), Value::String(fs::read_to_string(paths.deck.join(format!("skills/{s}.md"))).unwrap_or_default()))).collect::<serde_json::Map<_,_>>();
    let chapters: Vec<_> = markdown_files(&paths.xiaolin).into_iter().map(|(r,_)| r).filter(|r| ["network/", "os/", "mysql/", "redis/"].iter().any(|prefix| r.starts_with(prefix))).collect();
    Ok(json!({"syncedAt":iso_now(),"deckDirLabel":paths.deck.to_string_lossy(),"files":files,"skills":skills,"xiaolinChapters":chapters}))
}
// Convert Unix time to ISO UTC without adding chrono to the shell.
fn iso_now() -> String {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    let mut days = (secs / 86400) as i64 + 719468;
    let era = days / 146097; days -= era * 146097;
    let yoe = (days - days / 1460 + days / 36524 - days / 146096) / 365;
    let mut y = yoe + era * 400;
    let doy = days - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    if m <= 2 { y += 1; }
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", secs / 3600 % 24, secs / 60 % 60, secs % 60)
}
#[tauri::command]
fn load_progress(state: State<'_, Workspace>) -> Result<Option<Value>> {
    match fs::read(state.get()?.deck.join(".carddrill/progress.json")) {
        Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes).map_err(err)?)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(err(e))
    }
}
#[tauri::command]
fn save_progress(state: State<'_, Workspace>, store: Value) -> Result<()> {
    if store.get("version").and_then(Value::as_u64) != Some(1) { return Err("进度版本无效".into()); }
    atomic_write(&state.get()?.deck.join(".carddrill/progress.json"), &serde_json::to_vec_pretty(&store).map_err(err)?)
}
#[tauri::command]
fn save_markdown_file(state: State<'_, Workspace>, relative_path: String, content: String) -> Result<()> {
    let rel = relative_path.replace('\\', "/");
    if !rel.starts_with("cards/") && !SKILLS.iter().any(|id| rel == format!("skills/{id}.md")) { return Err("仅可修改题库与 Skill".into()); }
    atomic_write(&markdown_path(&state.get()?.deck, &rel)?, content.as_bytes())
}
#[tauri::command]
fn save_skill(state: State<'_, Workspace>, skill_id: String, content: String) -> Result<()> {
    if !SKILLS.contains(&skill_id.as_str()) { return Err("未知 Skill".into()); }
    save_markdown_file(state, format!("skills/{skill_id}.md"), content)
}
#[tauri::command]
fn read_xiaolin_file(state: State<'_, Workspace>, relative_path: String) -> Result<String> {
    fs::read_to_string(markdown_path(&state.get()?.xiaolin, &relative_path)?).map_err(err)
}
fn hidden_command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)] { use std::os::windows::process::CommandExt; command.creation_flags(0x08000000); }
    command
}
#[tauri::command]
async fn sync_xiaolin_repo(state: State<'_, Workspace>, target_dir: Option<String>) -> Result<Value> {
    let target = target_dir.map(PathBuf::from).unwrap_or(state.get()?.xiaolin);
    let target_copy = target.clone();
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<()> {
        let mut git = hidden_command("git");
        if target_copy.join(".git").exists() { git.arg("-C").arg(&target_copy).args(["pull", "--ff-only"]); }
        else {
            if let Some(parent) = target_copy.parent() { fs::create_dir_all(parent).map_err(err)?; }
            git.args(["clone", "--depth", "1", "https://github.com/xiaolincoder/CS-Base.git"]).arg(&target_copy);
        }
        let output = git.env("GIT_TERMINAL_PROMPT", "0").output().map_err(err)?;
        if output.status.success() { Ok(()) } else { Err(String::from_utf8_lossy(&output.stderr).into_owned()) }
    }).await.map_err(err)?;
    match result {
        Ok(()) => { state.update(|p| p.xiaolin = target.clone())?; Ok(json!({"ok":true,"path":target.to_string_lossy(),"message":"同步完成"})) }
        Err(e) => Ok(json!({"ok":false,"message":e}))
    }
}
fn find_program(name: &str) -> Vec<PathBuf> {
    let names = if cfg!(windows) { vec![format!("{name}.exe"), format!("{name}.cmd"), name.to_owned()] } else { vec![name.to_owned()] };
    let mut found = Vec::new();
    if let Some(path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path) {
            if !dir.is_absolute() { continue; }
            for name in &names { let p = dir.join(name); if p.is_file() { found.push(p); } }
        }
    }
    if name == "agy" {
        let mut extras: Vec<PathBuf> = Vec::new();
        #[cfg(windows)]
        {
            if let Some(local) = std::env::var_os("LOCALAPPDATA") {
                extras.push(PathBuf::from(local).join("agy").join("bin").join("agy.exe"));
            }
            if let Some(profile) = std::env::var_os("USERPROFILE") {
                extras.push(PathBuf::from(profile).join(".local").join("bin").join("agy.exe"));
            }
        }
        #[cfg(not(windows))]
        {
            if let Some(home) = std::env::var_os("HOME") {
                extras.push(PathBuf::from(home).join(".local").join("bin").join("agy"));
            }
        }
        for p in extras {
            if p.is_file() && !found.contains(&p) { found.push(p); }
        }
    }
    found
}
// Prefer native executables. Resolve npm launchers to their JS entrypoints rather
// than placing untrusted prompt text on a Windows command-interpreter command line.
fn cli_command(provider: &str) -> Result<Command> {
    for path in find_program(provider) {
        if !cfg!(windows) || path.extension().and_then(|x| x.to_str()) == Some("exe") { return Ok(hidden_command(path)); }
        if let Some(parent) = path.parent() {
            let candidates: &[&str] = if provider == "gemini" {
                &["node_modules/@google/gemini-cli/dist/index.js", "node_modules/@google/gemini-cli/bundle/gemini.js"]
            } else {
                &["node_modules/@openai/codex/bin/codex.js"]
            };
            let js = candidates.iter().map(|entry| parent.join(entry)).find(|p| p.is_file());
            if let Some(js) = js {
                let local_node = parent.join("node.exe");
                let node = if local_node.is_file() { local_node } else if let Some(p) = find_program("node").into_iter().find(|p|p.extension().and_then(|s|s.to_str())==Some("exe")) { p } else { continue };
                let mut cmd = hidden_command(node);
                cmd.arg(js);
                return Ok(cmd);
            }
            if cfg!(windows) && path.extension().and_then(|x| x.to_str()) == Some("cmd") {
                let mut cmd = hidden_command("cmd.exe");
                cmd.args(["/C"]).arg(&path);
                return Ok(cmd);
            }
        }
    }
    Err(format!("未找到可执行 {provider} CLI，请安装并加入 PATH"))
}
#[tauri::command]
fn check_cli_status() -> Value {
    json!({"agy":cli_command("agy").is_ok(),"gemini":cli_command("gemini").is_ok(),"codex":cli_command("codex").is_ok(),"mode":"tauri"})
}
struct TempDir(PathBuf);
impl Drop for TempDir { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
fn decode_base64(input: &str) -> Result<Vec<u8>> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\n' | b'\r' | b' ' | b'\t' => continue,
            _ => return Err("音频 Base64 编码无效".into()),
        };
        buf = (buf << 6) | u32::from(val);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    Ok(out)
}
fn valid_model(m: &str) -> bool {
    let t = m.trim();
    !t.is_empty() && t.len() <= 80 && t.as_bytes()[0].is_ascii_alphanumeric()
        && t.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b':' | b'/' | b' ' | b'(' | b')'))
}
fn valid_thinking(t: &str) -> Option<&'static str> {
    match t.trim() {
        "off" => Some("off"),
        "low" => Some("low"),
        "medium" => Some("medium"),
        "high" => Some("high"),
        "xhigh" => Some("xhigh"),
        "max" => Some("max"),
        _ => None,
    }
}
fn parse_agy_stream_output(raw: &str) -> Result<String> {
    let mut last_result: Option<Value> = None;
    for line in raw.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with('{') { continue; }
        if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
            if val.get("event").and_then(Value::as_str) == Some("result") || val.get("result").is_some() {
                last_result = Some(val);
            }
        }
    }
    if let Some(val) = last_result {
        let inner = val.get("result").unwrap_or(&val);
        if let Some(status) = inner.get("status").and_then(Value::as_str) {
            if !status.eq_ignore_ascii_case("SUCCESS") {
                let msg = inner.get("error").and_then(Value::as_str)
                    .or_else(|| inner.get("message").and_then(Value::as_str))
                    .unwrap_or("Antigravity CLI 执行失败");
                return Err(msg.to_string());
            }
        }
        if let Some(resp) = inner.get("response").and_then(Value::as_str) {
            if !resp.trim().is_empty() { return Ok(resp.trim().to_string()); }
        }
    }
    Ok(raw.trim().to_string())
}
fn run_cli(provider: &str, prompt: &str, timeout_ms: u64, audio_base64: Option<&str>, model: Option<&str>, thinking: Option<&str>) -> Result<String> {
    if !["agy","gemini","codex"].contains(&provider) || prompt.trim().is_empty() { return Err("无效 CLI 请求".into()); }
    if audio_base64.is_some() && provider != "agy" && provider != "gemini" {
        return Err("当前仅 Antigravity (agy) 与 Gemini CLI 支持直传语音录音，请切换引擎或改用文本作答".into());
    }
    let clean_model = model.map(str::trim).filter(|m| valid_model(m));
    let clean_thinking = thinking.and_then(valid_thinking);
    let path = std::env::temp_dir().join(format!("carddrill-{}", unique()));
    fs::create_dir(&path).map_err(err)?;
    let dir = TempDir(path);
    let input = dir.0.join("input.txt"); let stdout = dir.0.join("stdout.txt"); let stderr = dir.0.join("stderr.txt"); let out = dir.0.join("result.txt");
    let has_audio = if let Some(b64) = audio_base64 {
        let wav = decode_base64(b64)?;
        if wav.is_empty() { return Err("录音数据为空".into()); }
        if wav.len() > 15 * 1024 * 1024 { return Err("录音文件超过 15 MB 上限，请缩短口述时长".into()); }
        fs::write(dir.0.join("answer.wav"), &wav).map_err(err)?;
        true
    } else {
        false
    };
    if provider == "agy" {
        let full_prompt = if has_audio {
            format!("请先使用 read_file 读取当前工作目录的音频文件 answer.wav 作为候选人口述作答，再严格按以下 JSON 指令输出（仅输出 JSON，不要修改文件）：\n\n{prompt}")
        } else {
            prompt.to_string()
        };
        let mut ndjson = serde_json::to_vec(&json!({"event":"user","message":{"content":full_prompt}})).map_err(err)?;
        ndjson.push(b'\n');
        fs::write(&input, &ndjson).map_err(err)?;
    } else {
        fs::write(&input, prompt.as_bytes()).map_err(err)?;
    }
    let mut cmd = cli_command(provider)?;
    if provider == "agy" {
        cmd.args(["--input-format", "stream-json", "--output-format", "stream-json"]);
        if let Some(m) = clean_model { cmd.args(["--model", m]); }
        let is_orchestrator = clean_model.map(|m| m.to_ascii_lowercase().starts_with("orchestrator")).unwrap_or(false);
        if let Some(level) = clean_thinking {
            if !is_orchestrator {
                let effort = if level == "off" { "low" } else { level };
                cmd.args(["--effort", effort]);
            }
        }
    } else if provider == "gemini" {
        if let Some(level) = clean_thinking {
            let budget: u32 = match level { "off" => 0, "low" => 2048, "medium" => 8192, "high" => 16384, "xhigh" => 24576, _ => 32768 };
            let level_str = match level { "off" | "low" => "LOW", "medium" => "MEDIUM", "high" => "HIGH", _ => "XHIGH" };
            let cfg_25 = json!({"generateContentConfig":{"thinkingConfig":{"includeThoughts": level != "off", "thinkingBudget": budget}}});
            let cfg_modern = json!({"generateContentConfig":{"thinkingConfig":{"includeThoughts": true, "thinkingLevel": level_str}}});
            let overrides = if let Some(m) = clean_model {
                let is_25 = m.starts_with("gemini-2.") || m.starts_with("gemini-2-");
                json!([{"match":{"model": m}, "modelConfig": if is_25 { cfg_25 } else { cfg_modern }}])
            } else {
                json!([
                    {"match":{"model": "chat-base-3"}, "modelConfig": cfg_modern},
                    {"match":{"model": "chat-base-2.5"}, "modelConfig": cfg_25}
                ])
            };
            let settings_path = dir.0.join("gemini-thinking-settings.json");
            fs::write(&settings_path, serde_json::to_vec(&json!({"modelConfigs":{"customOverrides": overrides}})).map_err(err)?).map_err(err)?;
            cmd.env("GEMINI_CLI_SYSTEM_SETTINGS_PATH", &settings_path);
        }
        let instruction = if has_audio {
            "Listen to @answer.wav as the candidate spoken answer and follow the task from standard input. Return the requested JSON only."
        } else {
            "Read the task from standard input and return the requested JSON only."
        };
        cmd.arg("--skip-trust");
        if let Some(m) = clean_model { cmd.args(["-m", m]); }
        cmd.args(["-p", instruction, "--output-format", "json"]);
    } else {
        cmd.arg("exec");
        if let Some(m) = clean_model { cmd.args(["-m", m]); }
        if let Some(level) = clean_thinking {
            let effort = match level { "off" => "low", "max" => "xhigh", other => other };
            cmd.args(["-c", &format!("model_reasoning_effort=\"{effort}\"")]);
        }
        cmd.args(["--sandbox","read-only","--skip-git-repo-check","-o"]).arg(&out).arg("-");
    }
    let mut child = cmd.current_dir(&dir.0).stdin(fs::File::open(input).map_err(err)?).stdout(Stdio::from(fs::File::create(&stdout).map_err(err)?)).stderr(Stdio::from(fs::File::create(&stderr).map_err(err)?)).spawn().map_err(err)?;
    let start = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(err)? { break status; }
        if start.elapsed() >= Duration::from_millis(timeout_ms.clamp(1000, 120000)) {
            #[cfg(windows)] { let _ = hidden_command("taskkill.exe").args(["/PID", &child.id().to_string(), "/T", "/F"]).output(); }
            let _ = child.kill(); let _ = child.wait();
            return Err("CLI 调用超时，请手动判分".into());
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    if !status.success() {
        let se = fs::read_to_string(&stderr).unwrap_or_default();
        let so = fs::read_to_string(&stdout).unwrap_or_default();
        let detail = if !se.trim().is_empty() { se } else { so };
        return Err(format!("CLI 执行失败：{}", detail.trim()));
    }
    let raw = fs::read_to_string(if provider == "codex" && out.exists() { out } else { stdout }).map_err(err)?;
    if raw.trim().is_empty() { return Err("CLI 返回为空".into()); }
    if provider == "agy" { return parse_agy_stream_output(&raw); }
    Ok(raw)
}
#[tauri::command]
async fn run_cli_prompt(provider: String, prompt: String, timeout_ms: Option<u64>, audio_base64: Option<String>, model: Option<String>, thinking: Option<String>) -> Value {
    match tauri::async_runtime::spawn_blocking(move || run_cli(&provider,&prompt,timeout_ms.unwrap_or(30000),audio_base64.as_deref(),model.as_deref(),thinking.as_deref())).await {
        Ok(Ok(raw)) => json!({"ok":true,"raw":raw}),
        Ok(Err(error)) => json!({"ok":false,"raw":"","error":error}),
        Err(e) => json!({"ok":false,"raw":"","error":e.to_string()})
    }
}
#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<()> {
    let parsed = tauri::Url::parse(&url).map_err(err)?;
    if parsed.scheme() != "https" { return Err("仅允许 HTTPS 链接".into()); }
    app.opener().open_url(url, None::<&str>).map_err(err)
}
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            let deck = data.join("deck");
            let mut resources = app.path().resource_dir()?.join("deck");
            #[cfg(debug_assertions)]
            if !resources.join("cards").is_dir() { resources = Path::new(env!("CARGO_MANIFEST_DIR")).join("../deck"); }
            if !resources.join("cards").is_dir() { return Err(io::Error::new(io::ErrorKind::NotFound, "Bundled deck resources missing").into()); }
            install_defaults(&resources, &deck).map_err(io::Error::other)?;
            let config = data.join("workspace.json");
            let paths = fs::read(&config).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_else(|| Paths { xiaolin:deck.join("sources/CS-Base"),deck });
            app.manage(Workspace { paths:Mutex::new(paths),config });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![pick_deck_dir,pick_xiaolin_dir,scan_deck,load_progress,save_progress,save_markdown_file,save_skill,read_xiaolin_file,sync_xiaolin_repo,check_cli_status,run_cli_prompt,open_external_url])
        .run(tauri::generate_context!()).expect("CardDrill desktop startup failed");
}
