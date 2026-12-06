//! Build-time gate for a compiled Bend cell.

pub mod canonical;
pub mod limit;
pub mod realm;
pub mod subset;

use std::fmt;

/// A gate failure that names the construct or limit it came from.
#[derive(Debug)]
pub enum GateError {
    /// The source did not parse.
    Parse(String),
    /// The source used a construct outside Bend's emitted set.
    Subset(String),
    /// A loop, recursion or stack limit was hit.
    Limit {
        /// Which limit was hit.
        kind: limit::LimitKind,
    },
    /// The core or a case raised a JavaScript error.
    Runtime(String),
}

impl fmt::Display for GateError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Parse(message) => write!(f, "parse error: {message}"),
            Self::Subset(construct) => write!(f, "subset violation: {construct}"),
            Self::Limit { kind } => write!(f, "{kind} limit exceeded"),
            Self::Runtime(message) => write!(f, "runtime error: {message}"),
        }
    }
}

impl std::error::Error for GateError {}
