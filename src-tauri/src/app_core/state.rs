use std::path::PathBuf;

use sqlx::SqlitePool;
use tracing_appender::non_blocking::WorkerGuard;

pub struct AppState {
    pub db: SqlitePool,
    pub auth: crate::modules::auth::SessionStore,
    pub data_dir: PathBuf,
    #[allow(dead_code)]
    pub log_guard: WorkerGuard,
}
