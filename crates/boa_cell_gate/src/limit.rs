use std::fmt;

use boa_engine::{Context, JsError, JsResult};

pub use boa_engine::builtins::promise::PromiseState;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LimitKind {
    Loop,
    Recursion,
    Stack,
}

impl fmt::Display for LimitKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Loop => f.write_str("loop iteration"),
            Self::Recursion => f.write_str("recursion"),
            Self::Stack => f.write_str("stack size"),
        }
    }
}

pub const LOOP_LIMIT: u64 = 1_000_000;
pub const RECURSION_LIMIT: usize = 256;
pub const STACK_LIMIT: usize = 16_384;

pub fn install(context: &mut Context) {
    let limits = context.runtime_limits_mut();
    limits.set_loop_iteration_limit(LOOP_LIMIT);
    limits.set_recursion_limit(RECURSION_LIMIT);
    limits.set_stack_size_limit(STACK_LIMIT);
}

pub fn classify(error: &JsError) -> Option<LimitKind> {
    let text = error.to_string().to_lowercase();
    if text.contains("loop iteration") || text.contains("iteration loop") {
        Some(LimitKind::Loop)
    } else if text.contains("recursion") || text.contains("recursive call") {
        Some(LimitKind::Recursion)
    } else if text.contains("stack") {
        Some(LimitKind::Stack)
    } else {
        None
    }
}

pub fn map_runtime(error: JsError) -> crate::GateError {
    match classify(&error) {
        Some(kind) => crate::GateError::Limit { kind },
        None => crate::GateError::Runtime(error.to_string()),
    }
}

pub fn as_js_result<T>(result: JsResult<T>) -> Result<T, crate::GateError> {
    result.map_err(map_runtime)
}
