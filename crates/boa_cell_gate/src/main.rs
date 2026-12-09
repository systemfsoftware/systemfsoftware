use std::{fs, io::Read, process::ExitCode};

use boa_cell_gate::{GateError, canonical, realm::Evaluator, subset};

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("boa-cell-gate: {error}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<(), GateError> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let Some(command) = args.first().map(String::as_str) else {
        return Err(GateError::Runtime(usage().into()));
    };
    match command {
        "--version" | "version" => {
            println!("boa-cell-gate 0.1.0");
            Ok(())
        }
        "subset" => {
            let path = args.get(1).ok_or_else(|| GateError::Runtime(usage().into()))?;
            let source = fs::read_to_string(path).map_err(read_error)?;
            subset::check(&source, path)
        }
        "run" => {
            let path = args.get(1).ok_or_else(|| GateError::Runtime(usage().into()))?;
            let export = args.get(2).ok_or_else(|| GateError::Runtime(usage().into()))?;
            let source = fs::read_to_string(path).map_err(read_error)?;
            subgroup(&source, path)?;
            let mut evaluator = Evaluator::new(&source)?;
            let mut values = Vec::new();
            for argument in &args[3..] {
                let json: serde_json::Value = serde_json::from_str(argument)
                    .map_err(|error| GateError::Runtime(format!("bad argument: {error}")))?;
                values.push(evaluator.json_array(&json)?);
            }
            let value = evaluator.call(export, &values)?;
            println!("{}", canonical::encode(&value, evaluator.context())?);
            Ok(())
        }
        "cases" => {
            let path = args.get(1).ok_or_else(|| GateError::Runtime(usage().into()))?;
            let export = args.get(2).ok_or_else(|| GateError::Runtime(usage().into()))?;
            let cases_path = args.get(3).ok_or_else(|| GateError::Runtime(usage().into()))?;
            let source = fs::read_to_string(path).map_err(read_error)?;
            subgroup(&source, path)?;
            let cases = read_cases(cases_path)?;
            let mut evaluator = Evaluator::new(&source)?;
            for (index, line) in cases.lines().enumerate() {
                let line = line.trim();
                if line.is_empty() {
                    continue;
                }
                let json: serde_json::Value = serde_json::from_str(line).map_err(|error| {
                    GateError::Runtime(format!("case {index} of {export}: bad json: {error}"))
                })?;
                let items = json.as_array().ok_or_else(|| {
                    GateError::Runtime(format!(
                        "case {index} of {export}: a case must be a JSON array of arguments"
                    ))
                })?;
                let mut values = Vec::with_capacity(items.len());
                for item in items {
                    values.push(evaluator.json_array(item)?);
                }
                let value = evaluator.call(export, &values).map_err(|error| match error {
                    GateError::Runtime(message) => {
                        GateError::Runtime(format!("case {index} of {export}: {message}"))
                    }
                    other => other,
                })?;
                println!("{}", canonical::encode(&value, evaluator.context())?);
            }
            Ok(())
        }
        _ => Err(GateError::Runtime(usage().into())),
    }
}

fn read_cases(path: &str) -> Result<String, GateError> {
    if path == "-" {
        let mut buffer = String::new();
        std::io::stdin()
            .read_to_string(&mut buffer)
            .map_err(read_error)?;
        return Ok(buffer);
    }
    fs::read_to_string(path).map_err(read_error)
}

fn subgroup(source: &str, path: &str) -> Result<(), GateError> {
    subset::check(source, path)
}

fn read_error(error: std::io::Error) -> GateError {
    GateError::Runtime(error.to_string())
}

fn usage() -> &'static str {
    "usage: boa-cell-gate subset <file.mjs> | run <file.mjs> <export> [json...] | cases <file.mjs> <export> <cases-file>"
}
