use boa_engine::{Context, JsValue};

use crate::GateError;

const MAX_DEPTH: usize = 64;

pub fn encode(value: &JsValue, context: &mut Context) -> Result<String, GateError> {
    let mut out = String::new();
    write_value(value, context, &mut out, 0)?;
    Ok(out)
}

fn write_value(
    value: &JsValue,
    context: &mut Context,
    out: &mut String,
    depth: usize,
) -> Result<(), GateError> {
    if depth > MAX_DEPTH {
        return Err(GateError::Runtime("canonical encoding exceeded its depth".into()));
    }
    if value.is_undefined() || value.is_null() {
        out.push_str("null");
        return Ok(());
    }
    if let Some(flag) = value.as_boolean() {
        out.push_str(if flag { "true" } else { "false" });
        return Ok(());
    }
    if let Some(number) = value.as_number() {
        write_number(number, out);
        return Ok(());
    }
    if let Some(big) = value.as_bigint() {
        out.push_str(&big.to_string());
        return Ok(());
    }
    if let Some(text) = value.as_string() {
        write_string(text.to_std_string_escaped().as_str(), out);
        return Ok(());
    }
    if let Some(object) = value.as_object() {
        if object.is_array() {
            let length_value = crate::limit::as_js_result(
                object.get(boa_engine::js_string!("length"), context),
            )?;
            let length = length_value.as_number().unwrap_or(0.0) as usize;
            out.push('[');
            for index in 0..length {
                if index > 0 {
                    out.push(',');
                }
                let item = crate::limit::as_js_result(object.get(index, context))?;
                write_value(&item, context, out, depth + 1)?;
            }
            out.push(']');
            return Ok(());
        }
        let keys = crate::limit::as_js_result(object.own_property_keys(context))?;
        let mut names = Vec::with_capacity(keys.len());
        for key in &keys {
            if let boa_engine::property::PropertyKey::Symbol(_) = key {
                continue;
            }
            names.push(key.to_string());
        }
        names.sort();
        out.push('{');
        for (position, name) in names.iter().enumerate() {
            if position > 0 {
                out.push(',');
            }
            write_string(name, out);
            out.push(':');
            let item = crate::limit::as_js_result(object.get(
                boa_engine::JsString::from(name.as_str()),
                context,
            ))?;
            write_value(&item, context, out, depth + 1)?;
        }
        out.push('}');
        return Ok(());
    }
    Err(GateError::Runtime(format!(
        "cannot canonically encode a value of type {}",
        value.type_of()
    )))
}

fn write_number(number: f64, out: &mut String) {
    if !number.is_finite() {
        out.push_str("null");
        return;
    }
    if number == 0.0 {
        out.push('0');
        return;
    }
    if number.fract() == 0.0 && number.abs() < 1e21 {
        out.push_str(&format!("{number:.0}"));
        return;
    }
    out.push_str(&format!("{number}"));
}

fn write_string(text: &str, out: &mut String) {
    out.push('"');
    for ch in text.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            ch if (ch as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", ch as u32)),
            ch => out.push(ch),
        }
    }
    out.push('"');
}
