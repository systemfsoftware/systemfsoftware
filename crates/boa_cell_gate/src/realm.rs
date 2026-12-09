use boa_engine::{
    Context, JsObject, JsValue, Source,
    builtins::promise::PromiseState,
    js_string,
    module::Module,
    object::builtins::JsArray,
    property::PropertyKey,
};

use crate::{GateError, limit};

pub struct Evaluator {
    context: Context,
    namespace: boa_engine::JsObject,
}

impl Evaluator {
    pub fn new(source: &str) -> Result<Self, GateError> {
        let mut context = Context::default();
        limit::install(&mut context);
        empty_realm(&mut context)?;

        let module = Module::parse(Source::from_bytes(source), None, &mut context)
            .map_err(|error| GateError::Parse(error.to_string()))?;
        let promise = module.load_link_evaluate(&mut context);
        limit::as_js_result(context.run_jobs())?;
        match promise.state() {
            PromiseState::Rejected(reason) => {
                return Err(GateError::Runtime(reason.display().to_string()));
            }
            PromiseState::Fulfilled(_) | PromiseState::Pending => {}
        }
        let namespace = module.namespace(&mut context);
        Ok(Self { context, namespace })
    }

    pub fn call(&mut self, export: &str, args: &[JsValue]) -> Result<JsValue, GateError> {
        let default = limit::as_js_result(
            self.namespace
                .get(js_string!("default"), &mut self.context),
        )?;
        let object = default
            .as_object()
            .ok_or_else(|| GateError::Runtime("the module has no default export object".into()))?;
        let value = limit::as_js_result(
            object.get(boa_engine::JsString::from(export), &mut self.context),
        )?;
        let function = value.as_object().ok_or_else(|| {
            GateError::Runtime(format!("the default export has no function named {export}"))
        })?;
        let result = limit::as_js_result(function.call(
            &JsValue::undefined(),
            args,
            &mut self.context,
        ))?;
        if result.is_promise() {
            return Err(GateError::Runtime(format!(
                "export {export} returned a Promise; cell exports must be synchronous"
            )));
        }
        Ok(result)
    }

    pub fn context(&mut self) -> &mut Context {
        &mut self.context
    }

    pub fn global_keys(&mut self, export: &str) -> Result<String, GateError> {
        let value = self.call(export, &[])?;
        value
            .as_string()
            .map(|text| text.to_std_string_escaped())
            .ok_or_else(|| GateError::Runtime("global key listing is not a string".into()))
    }

    pub fn json_array(&mut self, value: &serde_json::Value) -> Result<JsValue, GateError> {
        match value {
            serde_json::Value::Null => Ok(JsValue::null()),
            serde_json::Value::Bool(flag) => Ok(JsValue::new(*flag)),
            serde_json::Value::Number(number) => number
                .as_f64()
                .map(JsValue::new)
                .ok_or_else(|| GateError::Runtime("a case argument is not a finite number".into())),
            serde_json::Value::String(text) => Ok(JsValue::new(boa_engine::JsString::from(
                text.as_str(),
            ))),
            serde_json::Value::Array(items) => {
                let mut values = Vec::with_capacity(items.len());
                for item in items {
                    values.push(self.json_array(item)?);
                }
                Ok(JsArray::from_iter(values, &mut self.context).into())
            }
            serde_json::Value::Object(entries) => {
                let object = JsObject::with_object_proto(self.context.intrinsics());
                for (name, item) in entries {
                    let value = self.json_array(item)?;
                    limit::as_js_result(object.set(
                        boa_engine::JsString::from(name.as_str()),
                        value,
                        false,
                        &mut self.context,
                    ))?;
                }
                Ok(object.into())
            }
        }
    }
}

const STRIP_CONSTRUCTORS: &str = "(function () { \
var seen = []; \
var add = function (p) { if (p && seen.indexOf(p) < 0) { seen.push(p); } }; \
add(Object.getPrototypeOf(function () {})); \
add(Object.getPrototypeOf(function* () {})); \
add(Object.getPrototypeOf(async function () {})); \
add(Object.getPrototypeOf(async function* () {})); \
var names = Object.getOwnPropertyNames(globalThis); \
for (var i = 0; i < names.length; i++) { \
try { var v = globalThis[names[i]]; if (v && (typeof v === 'function' || typeof v === 'object') && v.prototype) { add(v.prototype); } } catch (e) {} \
} \
for (var j = 0; j < seen.length; j++) { try { delete seen[j].constructor; } catch (e) {} } \
})()";

fn empty_realm(context: &mut Context) -> Result<(), GateError> {
    for name in ["Date", "Intl", "Function", "eval"] {
        remove(context, name)?;
    }
    let global = context.global_object();
    let math = limit::as_js_result(global.get(js_string!("Math"), context))?;
    if let Some(math) = math.as_object() {
        limit::as_js_result(math.delete_property_or_throw(js_string!("random"), context))?;
    }
    limit::as_js_result(context.eval(Source::from_bytes(STRIP_CONSTRUCTORS)))?;
    Ok(())
}

fn remove(context: &mut Context, name: &str) -> Result<(), GateError> {
    let global = context.global_object();
    let key = boa_engine::JsString::from(name);
    if limit::as_js_result(global.has_property(key.clone(), context))? {
        limit::as_js_result(global.delete_property_or_throw(key, context))?;
    }
    Ok(())
}

pub fn property_name(key: &PropertyKey) -> String {
    key.to_string()
}
