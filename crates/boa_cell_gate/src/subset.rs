use std::ops::ControlFlow;

use boa_ast::{
    Module,
    expression::Identifier,
    function::{ClassDeclaration, ClassExpression},
    statement::{Throw, Try, With},
    visitor::{VisitWith, Visitor},
};
use boa_interner::Interner;
use boa_parser::Parser;

use crate::GateError;

const DENIED_NAMES: &[&str] = &["Date", "Intl", "Function", "eval"];
const DENIED_TEXT: &[&str] = &["Math.random"];

struct Subset<'a> {
    interner: &'a Interner,
}

impl<'ast> Visitor<'ast> for Subset<'_> {
    type BreakTy = String;

    fn visit_identifier(&mut self, node: &'ast Identifier) -> ControlFlow<String> {
        let name = self
            .interner
            .resolve(node.sym())
            .map(|value| value.to_string())
            .unwrap_or_default();
        if DENIED_NAMES.contains(&name.as_str()) {
            return ControlFlow::Break(format!("identifier {name}"));
        }
        node.visit_with(self)
    }

    fn visit_with(&mut self, _node: &'ast With) -> ControlFlow<String> {
        ControlFlow::Break("with statement".into())
    }

    fn visit_class_declaration(&mut self, _node: &'ast ClassDeclaration) -> ControlFlow<String> {
        ControlFlow::Break("class declaration".into())
    }

    fn visit_class_expression(&mut self, _node: &'ast ClassExpression) -> ControlFlow<String> {
        ControlFlow::Break("class expression".into())
    }

    fn visit_try(&mut self, _node: &'ast Try) -> ControlFlow<String> {
        ControlFlow::Break("try statement".into())
    }

    fn visit_throw(&mut self, _node: &'ast Throw) -> ControlFlow<String> {
        ControlFlow::Break("throw statement".into())
    }
}

pub fn check(source: &str, path: &str) -> Result<(), GateError> {
    for denied in DENIED_TEXT {
        if source.contains(denied) {
            return Err(GateError::Subset(format!("{denied} in {path}")));
        }
    }
    let mut interner = Interner::default();
    let mut parser = Parser::new(boa_engine::Source::from_bytes(source));
    let module: Module = parser
        .parse_module(&boa_ast::scope::Scope::new_global(), &mut interner)
        .map_err(|error| GateError::Parse(format!("{path}: {error}")))?;
    let mut visitor = Subset { interner: &interner };
    match module.visit_with(&mut visitor) {
        ControlFlow::Continue(()) => Ok(()),
        ControlFlow::Break(construct) => Err(GateError::Subset(format!("{construct} in {path}"))),
    }
}
