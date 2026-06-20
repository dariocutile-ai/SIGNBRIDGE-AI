#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    net::{SocketAddr, TcpStream},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

use tauri::{Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_shell::{
    process::{CommandChild, CommandEvent},
    ShellExt,
};

const BACKEND_HOST: &str = "127.0.0.1";
const BACKEND_PORT: u16 = 8080;
const BACKEND_READY_TIMEOUT_SECS: u64 = 45;

type SharedBackend = Arc<Mutex<Option<CommandChild>>>;
type SharedLog = Arc<Mutex<File>>;

fn write_backend_log(log_file: &SharedLog, message: impl AsRef<str>) {
    if let Ok(mut file) = log_file.lock() {
        let _ = writeln!(file, "{}", message.as_ref());
        let _ = file.flush();
    }
}

fn open_backend_log(app: &tauri::App) -> tauri::Result<SharedLog> {
    let log_dir = app.path().app_log_dir()?.join("backend");
    fs::create_dir_all(&log_dir)?;
    let file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(log_dir.join("tauri-sidecar.log"))?;
    Ok(Arc::new(Mutex::new(file)))
}

fn prepare_backend_dirs(app: &tauri::App) -> tauri::Result<(PathBuf, PathBuf)> {
    let data_dir = app.path().app_data_dir()?.join("backend");
    let log_dir = app.path().app_log_dir()?.join("backend-python");
    fs::create_dir_all(&data_dir)?;
    fs::create_dir_all(&log_dir)?;
    Ok((data_dir, log_dir))
}

fn backend_healthcheck() -> bool {
    let address = SocketAddr::from(([127, 0, 0, 1], BACKEND_PORT));
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_millis(450)) else {
        return false;
    };

    let _ = stream.set_read_timeout(Some(Duration::from_millis(900)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(900)));

    let request = format!(
        "GET /api/health HTTP/1.1\r\nHost: {}:{}\r\nConnection: close\r\n\r\n",
        BACKEND_HOST, BACKEND_PORT
    );

    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }

    let mut response = String::new();
    if stream.read_to_string(&mut response).is_err() {
        return false;
    }

    response.contains("200 OK") && response.contains("\"status\":\"Online\"")
}

fn wait_for_backend_ready(log_file: &SharedLog, timeout: Duration) -> bool {
    let started_at = Instant::now();
    let mut attempt = 1;

    while started_at.elapsed() < timeout {
        if backend_healthcheck() {
            write_backend_log(
                log_file,
                format!(
                    "[tauri] backend ready after {} ms",
                    started_at.elapsed().as_millis()
                ),
            );
            return true;
        }

        write_backend_log(log_file, format!("[tauri] healthcheck attempt {} failed", attempt));
        attempt += 1;
        thread::sleep(Duration::from_millis(700));
    }

    write_backend_log(
        log_file,
        format!(
            "[tauri] backend did not become ready within {} seconds",
            timeout.as_secs()
        ),
    );
    false
}

fn stop_backend(child: &SharedBackend, log_file: &SharedLog) {
    if let Ok(mut guard) = child.lock() {
        if let Some(process) = guard.take() {
            write_backend_log(log_file, "[tauri] stopping backend sidecar");
            let _ = process.kill();
        }
    }
}

fn path_to_env(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

fn main() {
    let backend_child: SharedBackend = Arc::new(Mutex::new(None));
    let backend_for_setup = Arc::clone(&backend_child);
    let backend_for_window = Arc::clone(&backend_child);
    let backend_for_run = Arc::clone(&backend_child);

    let sidecar_log_for_window: Arc<Mutex<Option<SharedLog>>> = Arc::new(Mutex::new(None));
    let sidecar_log_for_window_event = Arc::clone(&sidecar_log_for_window);
    let sidecar_log_for_run_event = Arc::clone(&sidecar_log_for_window);

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_log::Builder::default().build())
        .setup(move |app| {
            let log_file = open_backend_log(app)?;
            if let Ok(mut log_guard) = sidecar_log_for_window.lock() {
                *log_guard = Some(Arc::clone(&log_file));
            }

            let (backend_data_dir, backend_log_dir) = prepare_backend_dirs(app)?;
            write_backend_log(&log_file, "[tauri] starting SignBridge backend integration");
            write_backend_log(
                &log_file,
                format!("[tauri] backend data dir: {}", backend_data_dir.display()),
            );
            write_backend_log(
                &log_file,
                format!("[tauri] backend log dir: {}", backend_log_dir.display()),
            );

            if !backend_healthcheck() {
                let cors_origins = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000,http://tauri.localhost,https://tauri.localhost,tauri://localhost,asset://localhost";

                let (mut rx, child) = app
                    .shell()
                    .sidecar("backend")?
                    .current_dir(&backend_data_dir)
                    .env("SIGNBRIDGE_HOST", BACKEND_HOST)
                    .env("SIGNBRIDGE_PORT", BACKEND_PORT.to_string())
                    .env("SIGNBRIDGE_RELOAD", "false")
                    .env("SIGNBRIDGE_DESKTOP", "true")
                    .env("SIGNBRIDGE_DATA_DIR", path_to_env(&backend_data_dir))
                    .env("SIGNBRIDGE_LOG_DIR", path_to_env(&backend_log_dir))
                    .env("SIGNBRIDGE_CORS_ORIGINS", cors_origins)
                    .spawn()?;

                if let Ok(mut guard) = backend_for_setup.lock() {
                    *guard = Some(child);
                }

                let log_for_events = Arc::clone(&log_file);
                tauri::async_runtime::spawn(async move {
                    while let Some(event) = rx.recv().await {
                        match event {
                            CommandEvent::Stdout(line) => {
                                write_backend_log(
                                    &log_for_events,
                                    format!(
                                        "[python stdout] {}",
                                        String::from_utf8_lossy(&line).trim_end()
                                    ),
                                );
                            }
                            CommandEvent::Stderr(line) => {
                                write_backend_log(
                                    &log_for_events,
                                    format!(
                                        "[python stderr] {}",
                                        String::from_utf8_lossy(&line).trim_end()
                                    ),
                                );
                            }
                            CommandEvent::Terminated(status) => {
                                write_backend_log(
                                    &log_for_events,
                                    format!("[tauri] backend terminated: {:?}", status),
                                );
                            }
                            _ => {}
                        }
                    }
                });
            } else {
                write_backend_log(
                    &log_file,
                    "[tauri] backend was already online; reusing existing local process",
                );
            }

            let ready = wait_for_backend_ready(
                &log_file,
                Duration::from_secs(BACKEND_READY_TIMEOUT_SECS),
            );

            if let Some(window) = app.get_webview_window("main") {
                if ready {
                    let _ = window.emit("signbridge://backend-ready", true);
                } else {
                    let _ = window.emit("signbridge://backend-timeout", true);
                }
                let _ = window.show();
                let _ = window.set_focus();
            }

            Ok(())
        })
        .on_window_event(move |_window, event| {
            if matches!(event, WindowEvent::CloseRequested { .. }) {
                if let Ok(log_guard) = sidecar_log_for_window_event.lock() {
                    if let Some(log_file) = log_guard.as_ref() {
                        stop_backend(&backend_for_window, log_file);
                    }
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building SignBridge AI")
        .run(move |_app_handle, event| {
            if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
                if let Ok(log_guard) = sidecar_log_for_run_event.lock() {
                    if let Some(log_file) = log_guard.as_ref() {
                        stop_backend(&backend_for_run, log_file);
                    }
                }
            }
        });
}
