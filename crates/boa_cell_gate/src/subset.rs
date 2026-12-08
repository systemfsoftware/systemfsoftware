use std::ops::ControlFlow;

use boa_ast::{
    Module,
    expression::{
        Expression, Identifier,
        access::{PropertyAccess, PropertyAccessField},
        literal::LiteralKind,
    },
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

impl<'a> Subset<'a> {
    fn text(&self, node: &Identifier) -> String {
        self.interner
            .resolve(node.sym())
            .map(|value| value.to_string())
            .unwrap_or_default()
    }

    fn admitted_throw(&self, expression: &Expression) -> bool {
        match unparen(expression) {
            Expression::Literal(literal) => matches!(literal.kind(), LiteralKind::String(_)),
            Expression::New(new) => {
                let names_error = matches!(unparen(new.constructor()), Expression::Identifier(id) if self.text(id) == "Error");
                names_error && new.arguments().iter().all(|argument| self.admitted_junction(argument))
            }
            _ => false,
        }
    }

    fn admitted_junction(&self, expression: &Expression) -> bool {
        match unparen(expression) {
            Expression::Literal(literal) => matches!(literal.kind(), LiteralKind::String(_)),
            Expression::Identifier(_) => true,
            Expression::Binary(binary) => {
                binary.op()
                    == boa_ast::expression::operator::binary::BinaryOp::Arithmetic(
                        boa_ast::expression::operator::binary::ArithmeticOp::Add,
                    )
                    && self.admitted_junction(binary.lhs())
                    && self.admitted_junction(binary.rhs())
            }
            _ => false,
        }
    }
}

fn unparen(mut expression: &Expression) -> &Expression {
    while let Expression::Parenthesized(inner) = expression {
        expression = inner.expression();
    }
    expression
}

impl<'ast> Visitor<'ast> for Subset<'_> {
    type BreakTy = String;

    fn visit_identifier(&mut self, node: &'ast Identifier) -> ControlFlow<String> {
        let name = self.text(node);
        if DENIED_NAMES.contains(&name.as_str()) {
            return ControlFlow::Break(format!("identifier {name}"));
        }
        node.visit_with(self)
    }

    fn visit_property_access(&mut self, node: &'ast PropertyAccess) -> ControlFlow<String> {
        if let PropertyAccess::Simple(simple) = node {
            if let PropertyAccessField::Const(identifier) = simple.field() {
                if self.text(identifier) == "constructor" {
                    return ControlFlow::Break("constructor property".into());
                }
            }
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

    fn visit_throw(&mut self, node: &'ast Throw) -> ControlFlow<String> {
        if !self.admitted_throw(node.target()) {
            return ControlFlow::Break("throw statement".into());
        }
        node.visit_with(self)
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
