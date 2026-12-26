// Copyright 2026 houseme
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

//! Aggregate one fresh verify report per CI job without printing source paths.

use std::{
    env,
    fs::File,
    io::{BufReader, Write},
    process::ExitCode,
};

use anyhow::{Result, ensure};
use serde::Serialize;
use utf8_forge::reporter::{Report, Summary};

#[derive(Default, Serialize)]
struct Batch {
    reports: usize,
    blocked_reports: usize,
    empty_reports: usize,
    warnings: usize,
    checked: u64,
    failed: u64,
}

impl Batch {
    /// Reconcile counters against rows before accepting a CI artifact.
    fn add(&mut self, report: Report) -> Result<()> {
        let Summary::Verify(summary) = report.summary else {
            anyhow::bail!("expected a verify report");
        };
        ensure!(report.tool == "utf8-forge", "unexpected tool");
        let mut failed = 0;
        for row in &report.files {
            match row.action.as_str() {
                "passed" if row.detected.as_deref() == Some("utf-8") && row.error.is_none() => {}
                "failed" => failed += 1,
                _ => anyhow::bail!("invalid verify record"),
            }
        }
        let checked = report.files.len() as u64;
        ensure!(
            summary.total_files == checked
                && summary.candidates == checked
                && summary.passed == checked - failed
                && summary.failed == failed,
            "summary and records disagree"
        );
        self.reports += 1;
        self.checked += checked;
        self.failed += failed;
        self.warnings += report.warnings.len();
        self.empty_reports += usize::from(checked == 0);
        self.blocked_reports +=
            usize::from(checked == 0 || failed > 0 || !report.warnings.is_empty());
        Ok(())
    }
}

fn main() -> ExitCode {
    let mut batch = Batch::default();
    for (index, path) in env::args_os().skip(1).enumerate() {
        let result = File::open(path)
            .map_err(anyhow::Error::from)
            .and_then(|file| Ok(serde_json::from_reader(BufReader::new(file))?))
            .and_then(|report| batch.add(report));
        if result.is_err() {
            eprintln!(
                "Input {} is unreadable or inconsistent. Supply fresh utf8-forge verify reports.",
                index + 1
            );
            return ExitCode::from(2);
        }
    }
    if batch.reports == 0 {
        eprintln!("Usage: verify_batch REPORT.json [REPORT.json ...]");
        return ExitCode::from(2);
    }
    let mut output = std::io::stdout().lock();
    if serde_json::to_writer_pretty(&mut output, &batch).is_err()
        || output
            .write_all(b"\n")
            .and_then(|_| output.flush())
            .is_err()
    {
        return ExitCode::from(2);
    }
    if batch.blocked_reports > 0 {
        ExitCode::from(3)
    } else {
        ExitCode::SUCCESS
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn report() -> serde_json::Value {
        serde_json::json!({
            "tool":"utf8-forge", "version":"test", "mode":"verify", "started_at":"", "duration_ms":0,
            "files":[{"path":"secret.cpp", "action":"passed", "detected":"utf-8", "duration_us":1}],
            "summary":{"total_files":1,"candidates":1,"passed":1,"failed":0},
            "unknown_files":[], "error_files":[]
        })
    }

    #[test]
    fn aggregate_blocks_failures_warnings_and_empty_jobs_without_paths() {
        let mut batch = Batch::default();
        let mut doc = report();
        batch
            .add(serde_json::from_value(doc.clone()).unwrap())
            .unwrap();
        assert_eq!(batch.blocked_reports, 0);
        doc["warnings"] = serde_json::json!(["secret.cpp"]);
        batch
            .add(serde_json::from_value(doc.clone()).unwrap())
            .unwrap();
        doc["warnings"] = serde_json::json!([]);
        doc["files"][0]["action"] = "failed".into();
        doc["summary"]["passed"] = 0.into();
        doc["summary"]["failed"] = 1.into();
        batch
            .add(serde_json::from_value(doc.clone()).unwrap())
            .unwrap();
        doc["files"] = serde_json::json!([]);
        doc["summary"] = serde_json::json!({"total_files":0,"candidates":0,"passed":0,"failed":0});
        batch.add(serde_json::from_value(doc).unwrap()).unwrap();
        assert_eq!(
            serde_json::to_value(batch).unwrap(),
            serde_json::json!({
                "reports":4,"blocked_reports":3,"empty_reports":1,"warnings":1,"checked":3,"failed":1
            })
        );
    }

    #[test]
    fn contradictory_reports_do_not_count() {
        let mut doc = report();
        doc["summary"]["passed"] = 0.into();
        let mut batch = Batch::default();
        assert!(batch.add(serde_json::from_value(doc).unwrap()).is_err());
        assert_eq!(batch.reports, 0);
    }
}
