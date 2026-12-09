use boa_cell_gate::{GateError, realm::Evaluator, subset};

fn refuses(src: &str) -> bool {
    matches!(subset::check(src, "case.mjs"), Err(GateError::Subset(_)))
}

#[test]
fn refuses_try() {
    assert!(refuses("try { f(); } catch (e) {}"));
}

#[test]
fn refuses_with() {
    assert!(matches!(
        subset::check("with (o) {}", "case.mjs"),
        Err(GateError::Parse(_)) | Err(GateError::Subset(_))
    ));
}

#[test]
fn refuses_class_declaration() {
    assert!(refuses("class Widget {}"));
}

#[test]
fn refuses_class_expression() {
    assert!(refuses("const w = class {};"));
}

#[test]
fn refuses_date() {
    assert!(refuses("const now = Date.now();"));
}

#[test]
fn refuses_intl() {
    assert!(refuses("const f = Intl.NumberFormat;"));
}

#[test]
fn refuses_function_constructor() {
    assert!(refuses("const f = Function('return 1');"));
}

#[test]
fn refuses_constructor_property() {
    assert!(refuses("export default { f: () => (() => 0).constructor('return 1')() };"));
}

#[test]
fn refuses_computed_constructor_property() {
    assert!(refuses("const f = (() => 0)[\"constructor\"]('return 1');"));
}

#[test]
fn refuses_computed_prototype_property() {
    assert!(refuses("const p = ({}).constructor[\"prototype\"];"));
}

#[test]
fn refuses_eval() {
    assert!(refuses("eval('1');"));
}

#[test]
fn refuses_math_random() {
    assert!(refuses("const r = Math.random();"));
}

#[test]
fn refuses_a_number_throw() {
    assert!(refuses("throw 42;"));
}

#[test]
fn refuses_an_object_throw() {
    assert!(refuses("throw { a: 1 };"));
}

#[test]
fn refuses_a_new_error_from_a_number() {
    assert!(refuses("throw new Error(42);"));
}

#[test]
fn admits_a_string_literal_throw() {
    assert!(subset::check("throw \"bend: runtime fail-stop\";", "case.mjs").is_ok());
}

#[test]
fn admits_a_new_error_of_strings_and_identifiers() {
    assert!(subset::check("throw new Error(\"bad: \" + detail);", "case.mjs").is_ok());
}

fn runs(source: &str, export: &str) -> Result<(), GateError> {
    let mut evaluator = Evaluator::new(source)?;
    evaluator.call(export, &[]).map(|_| ())
}

#[test]
fn stops_an_endless_loop_at_the_loop_limit() {
    let source = "export default { spin: () => { let i = 0; while (true) { i = i + 1; } return i; } };";
    assert!(matches!(runs(source, "spin"), Err(GateError::Limit { .. })));
}

#[test]
fn stops_unbounded_recursion_at_the_recursion_or_stack_limit() {
    let source = "export default { deep: () => { const f = (n) => f(n + 1); return f(0); } };";
    assert!(matches!(runs(source, "deep"), Err(GateError::Limit { .. })));
}

#[test]
fn refuses_a_promise_export() {
    let source = "export default { go: () => Promise.resolve(1) };";
    assert!(matches!(runs(source, "go"), Err(GateError::Runtime(_))));
}

fn value(source: &str, export: &str) -> boa_engine::JsValue {
    let mut evaluator = Evaluator::new(source).expect("evaluator");
    evaluator.call(export, &[]).expect("call")
}

#[test]
fn does_not_drain_microtasks_before_returning() {
    let source = "export default { go: () => { var f = false; Promise.resolve().then(() => { f = true; }); return f; } };";
    assert_eq!(value(source, "go").as_boolean(), Some(false));
}

#[test]
fn function_constructor_is_unreachable_at_runtime() {
    let source = "export default { go: () => (() => 0)['constructor'] === undefined };";
    assert_eq!(value(source, "go").as_boolean(), Some(true));
}

#[test]
fn generator_constructor_is_unreachable_at_runtime() {
    let source = "export default { go: () => (function* () {})['constructor'] === undefined };";
    assert_eq!(value(source, "go").as_boolean(), Some(true));
}

#[test]
fn object_constructor_is_unreachable_at_runtime() {
    let source = "export default { go: () => ({})['constructor'] === undefined };";
    assert_eq!(value(source, "go").as_boolean(), Some(true));
}

#[test]
fn refuses_a_host_global_at_runtime() {
    let source = "export default { touch: () => console.log('x') };";
    assert!(matches!(runs(source, "touch"), Err(GateError::Runtime(_))));
}
