use boa_cell_gate::{GateError, canonical, limit::LimitKind, realm::Evaluator, subset};

fn fixture(name: &str) -> String {
    format!("{}/tests/fixtures/{name}", env!("CARGO_MANIFEST_DIR"))
}

fn read(name: &str) -> String {
    std::fs::read_to_string(fixture(name)).expect("fixture")
}

#[test]
fn allowed_constructs_pass() {
    subset::check(&read("allowed.mjs"), "allowed.mjs").expect("allowed");
}

#[test]
fn denied_globals_fail_subset() {
    for name in ["date.mjs", "eval.mjs", "function.mjs", "intl.mjs", "random.mjs"] {
        let error = subset::check(&read(name), name).expect_err(name);
        assert!(matches!(error, GateError::Subset(_)), "{name}: {error}");
    }
}

#[test]
fn date_fails_the_empty_realm() {
    let mut evaluator = Evaluator::new(&read("date.mjs")).expect("module");
    let error = evaluator.call("now", &[]).expect_err("Date is gone");
    assert!(matches!(error, GateError::Runtime(_)), "{error}");
}

#[test]
fn random_fails_the_empty_realm() {
    let mut evaluator = Evaluator::new(&read("random.mjs")).expect("module");
    let error = evaluator.call("random", &[]).expect_err("Math.random is gone");
    assert!(matches!(error, GateError::Runtime(_)), "{error}");
}

#[test]
fn global_keys_carry_no_host_objects() {
    let mut evaluator = Evaluator::new(&read("globals.mjs")).expect("module");
    let keys = evaluator.global_keys("keys").expect("keys");
    for denied in ["Date", "Intl", "Function", "eval"] {
        assert!(!keys.split(',').any(|key| key == denied), "{denied} present in {keys}");
    }
}

#[test]
fn loop_limit_is_typed() {
    let mut evaluator = Evaluator::new(&read("loop.mjs")).expect("module");
    let error = evaluator.call("spin", &[]).expect_err("loop limit");
    assert!(
        matches!(error, GateError::Limit { kind: LimitKind::Loop }),
        "{error}"
    );
}

#[test]
fn recursion_limit_is_typed() {
    let mut evaluator = Evaluator::new(&read("recursion.mjs")).expect("module");
    let error = evaluator.call("deep", &[]).expect_err("recursion limit");
    assert!(
        matches!(error, GateError::Limit { kind: LimitKind::Recursion }),
        "{error}"
    );
}

#[test]
fn cases_are_deterministic() {
    let mut evaluator = Evaluator::new(&read("globals.mjs")).expect("module");
    let first = evaluator.call("twice", &[boa_engine::JsValue::new(21)]).expect("first");
    let second = evaluator.call("twice", &[boa_engine::JsValue::new(21)]).expect("second");
    let encode = |value: &boa_engine::JsValue, evaluator: &mut Evaluator| {
        canonical::encode(value, evaluator.context()).expect("encode")
    };
    assert_eq!(encode(&first, &mut evaluator), encode(&second, &mut evaluator));
}
