use boa_engine::{Context, JsValue, Source};

use crate::GateError;

const CANONICALIZER: &str = "(function (x) { \
var s = function (y) { \
if (Array.isArray(y)) { return y.map(s); } \
if (y && typeof y === 'object') { \
var o = {}; \
var ks = Object.keys(y).sort(); \
for (var i = 0; i < ks.length; i++) { o[ks[i]] = s(y[ks[i]]); } \
return o; \
} \
return y; \
}; \
return JSON.stringify(s(x)); \
})";

pub fn encode(value: &JsValue, context: &mut Context) -> Result<String, GateError> {
    let function = context
        .eval(Source::from_bytes(CANONICALIZER))
        .map_err(|e| GateError::Runtime(format!("canonicalizer setup failed: {e}")))?;
    let callable = function
        .as_callable()
        .ok_or_else(|| GateError::Runtime("canonicalizer is not callable".into()))?;
    let encoded = crate::limit::as_js_result(callable.call(
        &JsValue::undefined(),
        &[value.clone()],
        context,
    ))?;
    let text = crate::limit::as_js_result(encoded.to_string(context))?;
    Ok(text.to_std_string_escaped())
}

#[cfg(test)]
mod tests {
    use super::encode;
    use boa_engine::{Context, Source};

    fn enc(source: &str) -> String {
        let mut context = Context::default();
        let value = context.eval(Source::from_bytes(source)).unwrap();
        encode(&value, &mut context).unwrap()
    }

    #[test]
    fn sorts_object_keys() {
        assert_eq!(enc("({ b: 1, a: 2 })"), r#"{"a":2,"b":1}"#);
    }

    #[test]
    fn sorts_keys_at_depth() {
        assert_eq!(
            enc("({ z: { y: 1, x: 2 }, a: [{ d: 4, c: 3 }] })"),
            r#"{"a":[{"c":3,"d":4}],"z":{"x":2,"y":1}}"#
        );
    }

    #[test]
    fn large_number_uses_scientific_notation() {
        assert_eq!(enc("1e21"), "1e+21");
    }

    #[test]
    fn tiny_number_uses_scientific_notation() {
        assert_eq!(enc("1e-7"), "1e-7");
    }

    #[test]
    fn ordinary_numbers_unchanged() {
        assert_eq!(enc("[0, -1, 1.5, 9007199254740991]"), "[0,-1,1.5,9007199254740991]");
    }

    #[test]
    fn lone_surrogate_escaped_once() {
        assert_eq!(enc(r#""\ud800""#), r#""\ud800""#);
    }

    #[test]
    fn control_characters_use_short_escapes() {
        assert_eq!(enc(r#""\b\f""#), r#""\b\f""#);
    }

    #[test]
    fn skips_non_enumerable_properties() {
        assert_eq!(
            enc("(() => { var o = { a: 1 }; Object.defineProperty(o, 'hidden', { value: 2, enumerable: false }); return o; })()"),
            r#"{"a":1}"#
        );
    }
}
