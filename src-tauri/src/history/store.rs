//! Saved files go through `write_atomic`, and the dashboard's small JSON stores live in `<app data>/store/`.

use std::io::Write;
use std::path::Path;

/// Write `bytes` to a temp file next to `path`, flush it to disk, then rename it over `path`:
/// a crash or a full disk leaves the old file whole instead of a cut one. Each call has its own temp file,
/// so two threads saving the same file never write into one temp.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = N.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let tmp = path.with_extension(format!("{n}.tmp"));
    let done = std::fs::File::create(&tmp)
        .and_then(|mut f| f.write_all(bytes).and_then(|_| f.sync_all()))
        .and_then(|_| std::fs::rename(&tmp, path));
    if done.is_err() {
        // A full disk or a locked target: no half-written temp left behind.
        let _ = std::fs::remove_file(&tmp);
    }
    done
}

/// The stores the dashboard may read and write (one JSON file each, with its own `v`).
const STORES: &[&str] = &["runs", "training", "pvp"];

fn store_path(app_data_dir: &Path, name: &str) -> Result<std::path::PathBuf, String> {
    if !STORES.contains(&name) {
        return Err(format!("Unknown store: {name}"));
    }
    Ok(app_data_dir.join("store").join(format!("{name}.json")))
}

/// The store's JSON text, or None when it was never written.
#[tauri::command]
pub fn pm_store_read(state: tauri::State<'_, crate::AppState>, name: String) -> Result<Option<String>, String> {
    match std::fs::read_to_string(store_path(&state.app_data_dir, &name)?) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Read error: {e}")),
    }
}

#[tauri::command]
pub fn pm_store_write(state: tauri::State<'_, crate::AppState>, name: String, text: String) -> Result<(), String> {
    let path = store_path(&state.app_data_dir, &name)?;
    serde_json::from_str::<serde_json::Value>(&text).map_err(|e| format!("Not JSON: {e}"))?;
    std::fs::create_dir_all(path.parent().unwrap_or(&state.app_data_dir)).map_err(|e| format!("Write error: {e}"))?;
    write_atomic(&path, text.as_bytes()).map_err(|e| format!("Write error: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn atomic_write_replaces_the_file_and_leaves_no_temp() {
        let dir = std::env::temp_dir().join(format!("pm_store_test_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("a.json");
        write_atomic(&path, b"{\"v\":1}").unwrap();
        write_atomic(&path, b"{\"v\":2}").unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{\"v\":2}");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_known_stores() {
        let dir = Path::new("x");
        assert!(store_path(dir, "runs").is_ok());
        assert!(store_path(dir, "../settings").is_err());
    }
}
