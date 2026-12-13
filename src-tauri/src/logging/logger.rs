use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use parking_lot::Mutex;
use tracing_subscriber::EnvFilter;
use tracing_subscriber::Layer;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

use crate::capture::captured_payload::CapturedPayload;

pub fn init_logging() {
    // Console layer: respects RUST_LOG env var, defaults to "info"
    let console_filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info"));
    let fmt_layer = tracing_subscriber::fmt::layer()
        .with_target(false)
        .with_filter(console_filter);

    // File layer: captures ALL events (debug+) when enabled — no filtering
    // The DebugFileLayer checks DEBUG_ENABLED internally
    let file_filter = EnvFilter::new("debug");

    tracing_subscriber::registry()
        .with(fmt_layer)
        .with(DebugFileLayer.with_filter(file_filter))
        .init();
}

// ===== Debug File Logger (tracing layer) =====

static DEBUG_ENABLED: AtomicBool = AtomicBool::new(false);
static DEBUG_WRITER: Mutex<Option<DebugFileWriter>> = Mutex::new(None);

struct DebugFileWriter {
    writer: std::io::BufWriter<std::fs::File>,
    bytes_written: u64,
}

const MAX_DEBUG_LOG_SIZE: u64 = 5 * 1024 * 1024; // 5 MB

/// Custom tracing layer that writes debug+ events to debug.log when enabled.
struct DebugFileLayer;

impl<S: tracing::Subscriber> tracing_subscriber::Layer<S> for DebugFileLayer {
    fn on_event(
        &self,
        event: &tracing::Event<'_>,
        _ctx: tracing_subscriber::layer::Context<'_, S>,
    ) {
        if !DEBUG_ENABLED.load(Ordering::Relaxed) {
            return;
        }
        // Use try_lock to avoid deadlock if tracing is called while we hold the lock
        let mut guard = match DEBUG_WRITER.try_lock() {
            Some(g) => g,
            None => return,
        };
        let logger = match guard.as_mut() {
            Some(l) => l,
            None => return,
        };
        if logger.bytes_written > MAX_DEBUG_LOG_SIZE {
            return;
        }

        let now = chrono::Local::now().format("%H:%M:%S%.3f");
        let level = match *event.metadata().level() {
            tracing::Level::ERROR => "ERROR",
            tracing::Level::WARN => "WARN",
            tracing::Level::INFO => "INFO",
            tracing::Level::DEBUG => "DEBUG",
            tracing::Level::TRACE => "TRACE",
        };
        let module = event.metadata().module_path().unwrap_or("");
        // Extract short module name (last segment)
        let short_module = module.rsplit("::").next().unwrap_or(module);

        let mut visitor = MessageVisitor(String::new());
        event.record(&mut visitor);

        // Truncate long messages like the Kotlin version (240 chars max)
        let msg = if visitor.0.len() > 240 {
            format!("{}...", &visitor.0[..237])
        } else {
            visitor.0
        };

        let line = format!("{} {} {} - {}\n", now, level, short_module, msg);
        let len = line.len() as u64;
        if logger.writer.write_all(line.as_bytes()).is_ok() {
            logger.bytes_written += len;
            let _ = logger.writer.flush();
        }
    }
}

struct MessageVisitor(String);

impl tracing::field::Visit for MessageVisitor {
    fn record_debug(&mut self, field: &tracing::field::Field, value: &dyn std::fmt::Debug) {
        if field.name() == "message" {
            self.0 = format!("{:?}", value);
        } else if !self.0.is_empty() {
            self.0.push_str(&format!(" {}={:?}", field.name(), value));
        } else {
            self.0 = format!("{}={:?}", field.name(), value);
        }
    }

    fn record_str(&mut self, field: &tracing::field::Field, value: &str) {
        if field.name() == "message" {
            self.0 = value.to_string();
        } else if !self.0.is_empty() {
            self.0.push_str(&format!(" {}={}", field.name(), value));
        } else {
            self.0 = format!("{}={}", field.name(), value);
        }
    }
}

pub fn set_debug_enabled(enabled: bool, log_dir: &std::path::Path) {
    let prev = DEBUG_ENABLED.swap(enabled, Ordering::SeqCst);
    if enabled && !prev {
        let path = log_dir.join("debug.log");
        if let Ok(file) = std::fs::OpenOptions::new()
            .create(true).append(true).open(&path)
        {
            {
                let mut guard = DEBUG_WRITER.lock();
                let bytes = file.metadata().map(|m| m.len()).unwrap_or(0);
                *guard = Some(DebugFileWriter {
                    writer: std::io::BufWriter::new(file),
                    bytes_written: bytes,
                });
            } // guard dropped before tracing
            tracing::info!("Debug file logging started: {}", path.display());
        }
    } else if !enabled && prev {
        {
            let mut guard = DEBUG_WRITER.lock();
            *guard = None;
        } // guard dropped before tracing
        tracing::info!("Debug file logging stopped");
    }
}

pub fn is_debug_enabled() -> bool {
    DEBUG_ENABLED.load(Ordering::Relaxed)
}

// ===== Raw Packet Logger =====

static PACKET_LOG_ENABLED: AtomicBool = AtomicBool::new(false);
static PACKET_LOGGER: Mutex<Option<PacketFileLogger>> = Mutex::new(None);

struct PacketFileLogger {
    writer: std::io::BufWriter<std::fs::File>,
    path: PathBuf,
}

pub fn set_packet_log_enabled(enabled: bool, log_dir: &std::path::Path) {
    let prev = PACKET_LOG_ENABLED.swap(enabled, Ordering::SeqCst);
    if enabled && !prev {
        let now = chrono::Local::now();
        let stamp = now.format("%Y%m%d_%H%M%S");
        let path = log_dir.join(format!("packets_{}.txt", stamp));
        if let Ok(file) = std::fs::OpenOptions::new()
            .create(true).write(true).open(&path)
        {
            let mut writer = std::io::BufWriter::new(file);
            let header = format!(
                "# Packet capture started at {}\n# Format: TIMESTAMP|STREAMKEY|HEX_DATA\n\n",
                now.format("%+")
            );
            let _ = writer.write_all(header.as_bytes());
            let _ = writer.flush();
            {
                let mut guard = PACKET_LOGGER.lock();
                *guard = Some(PacketFileLogger { writer, path: path.clone() });
            }
            tracing::info!("Raw packet logging started: {}", path.display());
        }
    } else if !enabled && prev {
        let stopped_path = {
            let mut guard = PACKET_LOGGER.lock();
            let p = guard.as_ref().map(|l| l.path.display().to_string());
            *guard = None;
            p
        };
        if let Some(p) = stopped_path {
            tracing::info!("Raw packet logging stopped: {}", p);
        }
    }
}

pub fn is_packet_log_enabled() -> bool {
    PACKET_LOG_ENABLED.load(Ordering::Relaxed)
}

/// A packet recording on disk (`packets_*.txt` in the app data folder): file name, bytes, last write (ms), and
/// whether it is the one being written now.
#[derive(serde::Serialize)]
pub struct PacketLogFile {
    pub name: String,
    pub size: u64,
    pub modified: i64,
    pub open: bool,
}

fn is_packet_log(name: &str) -> bool {
    name.starts_with("packets_") && name.ends_with(".txt")
}

/// The recordings in `dir`, newest first.
pub fn list_packet_logs(dir: &std::path::Path) -> Vec<PacketLogFile> {
    let open = PACKET_LOGGER.lock().as_ref().map(|l| l.path.clone());
    let mut files: Vec<PacketLogFile> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let meta = e.metadata().ok().filter(|m| m.is_file() && is_packet_log(&name))?;
            let modified = meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as i64;
            Some(PacketLogFile { open: open.as_deref() == Some(e.path().as_path()), name, size: meta.len(), modified })
        })
        .collect();
    files.sort_by(|a, b| b.modified.cmp(&a.modified));
    files
}

/// Deletes the recordings in `dir` last written more than `days` days before `now_ms`, never the open one;
/// `days` 0 deletes nothing. Returns how many went.
pub fn prune_packet_logs(dir: &std::path::Path, days: u32, now_ms: i64) -> usize {
    if days == 0 {
        return 0;
    }
    let cutoff = now_ms - days as i64 * 86_400_000;
    list_packet_logs(dir)
        .into_iter()
        .filter(|f| !f.open && f.modified < cutoff && std::fs::remove_file(dir.join(&f.name)).is_ok())
        .count()
}

/// `outbound`: client→server, logged as `Out:<server port>` so log readers keep the two streams apart
/// (the ping's request is only seen on that side).
pub fn log_packet(cap: &CapturedPayload, outbound: bool) {
    if !PACKET_LOG_ENABLED.load(Ordering::Relaxed) { return; }
    write_packet(cap, &if outbound { format!("Out:{}", cap.dst_port) } else { format!("Client:{}", cap.src_port) });
}

/// Another connection of the game than the combat one, `OtherOut:` / `OtherIn:` and the server's port.
pub fn log_other_packet(cap: &CapturedPayload, outbound: bool) {
    if !PACKET_LOG_ENABLED.load(Ordering::Relaxed) { return; }
    write_packet(cap, &if outbound { format!("OtherOut:{}", cap.dst_port) } else { format!("OtherIn:{}", cap.src_port) });
}

fn write_packet(cap: &CapturedPayload, key: &str) {
    let mut guard = PACKET_LOGGER.lock();
    if let Some(ref mut logger) = *guard {
        let ts = chrono::Local::now().format("%+");
        let hex: String = cap.data.iter().map(|b| format!("{:02X}", b)).collect();
        let line = format!("{}|{}|{}\n", ts, key, hex);
        if logger.writer.write_all(line.as_bytes()).is_ok() {
            let _ = logger.writer.flush();
        }
    }
}

#[cfg(test)]
mod packet_log_tests {
    use super::*;

    #[test]
    fn only_old_recordings_go_and_only_recordings() {
        let dir = std::env::temp_dir().join(format!("pm_packets_test_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for name in ["packets_20260101_000000.txt", "packets_20260102_000000.txt", "settings.json", "packets_x.log"] {
            std::fs::write(dir.join(name), "x").unwrap();
        }
        let names = |dir: &std::path::Path| list_packet_logs(dir).into_iter().map(|f| f.name).collect::<Vec<_>>();
        assert_eq!(names(&dir).len(), 2);
        let now = chrono::Utc::now().timestamp_millis();
        // Just written: younger than a day, nothing goes; off (0) never deletes.
        assert_eq!(prune_packet_logs(&dir, 1, now), 0);
        assert_eq!(prune_packet_logs(&dir, 0, now + 400 * 86_400_000), 0);
        // Seen 8 days later with a 7-day limit: both recordings go, the other files stay.
        assert_eq!(prune_packet_logs(&dir, 7, now + 8 * 86_400_000), 2);
        assert!(names(&dir).is_empty());
        assert!(dir.join("settings.json").exists() && dir.join("packets_x.log").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Gerardo 13-12 (5.5): the recording being written is never deleted, however old the limit says it is.
    #[test]
    fn the_open_recording_never_goes() {
        let dir = std::env::temp_dir().join(format!("pm_packets_open_test_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        set_packet_log_enabled(true, &dir);
        let listed = list_packet_logs(&dir);
        assert_eq!(listed.len(), 1);
        assert!(listed[0].open, "the recording being written is marked open");
        let far = chrono::Utc::now().timestamp_millis() + 400 * 86_400_000;
        assert_eq!(prune_packet_logs(&dir, 7, far), 0);
        assert!(dir.join(&listed[0].name).exists());
        set_packet_log_enabled(false, &dir);
        // Closed, the same file is an ordinary old recording and goes.
        assert_eq!(prune_packet_logs(&dir, 7, far), 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
