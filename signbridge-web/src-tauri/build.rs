use std::{env, fs, path::PathBuf};

fn main() {
    let target = env::var("TARGET").unwrap_or_default();
    if !target.is_empty() {
        let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
        let binaries_dir = manifest_dir.join("binaries");
        let source_name = if target.contains("windows") {
            "backend.exe"
        } else {
            "backend"
        };
        let source = binaries_dir.join(source_name);

        if source.exists() {
            let target_name = if target.contains("windows") {
                format!("backend-{}.exe", target)
            } else {
                format!("backend-{}", target)
            };
            let target_path = binaries_dir.join(target_name);

            if let Err(error) = fs::copy(&source, &target_path) {
                println!(
                    "cargo:warning=Could not prepare Tauri sidecar {}: {}",
                    target_path.display(),
                    error
                );
            }
        } else {
            println!("cargo:warning=Sidecar backend not found at {}", source.display());
        }
    }

    tauri_build::build();
}
