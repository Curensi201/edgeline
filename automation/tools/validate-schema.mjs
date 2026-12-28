// Dependency-free JSON Schema checker (subset) for the EdgeLine contract files.
// Supports: type, const, enum, required, properties, additionalProperties (false), items, pattern,
// minimum, maximum, minItems, anyOf, $ref to "#/$defs/<name>" or "./<file>.json" (same folder).
import { readFileSync } from "node:fs";
import path from "node:path";

const cache = new Map();
function loadSchema(file) {
  if (!cache.has(file)) cache.set(file, JSON.parse(readFileSync(file, "utf8")));
  return cache.get(file);
}
const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
const isType = (v, t) => (t === "number" ? typeof v === "number" : t === "integer" ? Number.isInteger(v) : typeOf(v) === t);

function resolve(ref, root, dir) {
  if (ref.startsWith("#/$defs/")) return { schema: root.$defs[ref.slice(8)], root, dir };
  if (ref.startsWith("./")) { const f = path.join(dir, ref.slice(2)); const s = loadSchema(f); return { schema: s, root: s, dir }; }
  throw new Error("unsupported $ref " + ref);
}

function check(v, s, root, dir, p, errs) {
  if (errs.length > 50) return;
  if (s.$ref) { const r = resolve(s.$ref, root, dir); check(v, r.schema, r.root, r.dir, p, errs); return; }
  if (s.anyOf) {
    const ok = s.anyOf.some((sub) => { const e = []; check(v, sub, root, dir, p, e); return e.length === 0; });
    if (!ok) errs.push(p + ": matches none of anyOf");
    return;
  }
  if (s.type) { const ts = Array.isArray(s.type) ? s.type : [s.type]; if (!ts.some((t) => isType(v, t))) { errs.push(p + ": expected " + ts.join("|") + ", got " + typeOf(v)); return; } }
  if ("const" in s && JSON.stringify(v) !== JSON.stringify(s.const)) errs.push(p + ": expected const " + JSON.stringify(s.const));
  if (s.enum && !s.enum.some((e) => JSON.stringify(e) === JSON.stringify(v))) errs.push(p + ": " + JSON.stringify(v) + " not in enum");
  if (typeof v === "string" && s.pattern && !new RegExp(s.pattern).test(v)) errs.push(p + ": " + JSON.stringify(v) + " does not match " + s.pattern);
  if (typeof v === "number") {
    if (s.minimum != null && v < s.minimum) errs.push(p + ": " + v + " < minimum " + s.minimum);
    if (s.maximum != null && v > s.maximum) errs.push(p + ": " + v + " > maximum " + s.maximum);
  }
  if (Array.isArray(v)) {
    if (s.minItems != null && v.length < s.minItems) errs.push(p + ": fewer than " + s.minItems + " items");
    if (s.items) v.forEach((x, i) => check(x, s.items, root, dir, p + "[" + i + "]", errs));
  }
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const k of s.required || []) if (!(k in v)) errs.push(p + ": missing " + k);
    for (const [k, sub] of Object.entries(s.properties || {})) if (k in v) check(v[k], sub, root, dir, p + "." + k, errs);
    if (s.additionalProperties === false) for (const k of Object.keys(v)) if (!(s.properties && k in s.properties)) errs.push(p + ": unexpected " + k);
  }
}

// Returns [] when valid, otherwise a list of error strings.
export function validateFile(data, schemaPath) {
  const root = loadSchema(schemaPath);
  const errs = [];
  check(data, root, root, path.dirname(schemaPath), "$", errs);
  return errs;
}
