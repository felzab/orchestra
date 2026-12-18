// Checks a value against the part of JSON Schema the program reads.
import { fieldTexts } from '../text/fields.ts'
import type { JsonObject, JsonValue, Schema, SchemaType } from './types.ts'

/**
 * What does not fit, as the field and what it allows, or `null` where the value fits. It is a clause without a full stop,
 * names a field inside another as `set.name` or `request[0]`, and never holds the value.
 */
export function findMisfit(schema: Schema, value: JsonValue): string | null {
  return misfitAt('', schema, value)
}

/** The types a schema lets through. Its `type` holds beside `enum` and `anyOf`, and one without any of them lets all by. */
export function typesOf(schema: Schema): readonly SchemaType[] {
  if (schema.type !== undefined) return typeof schema.type === 'string' ? [schema.type] : schema.type
  if (schema.enum) return schema.enum.map(typeOf)
  if (schema.anyOf) return schema.anyOf.flatMap(typesOf)
  return ['string', 'number', 'boolean', 'object', 'array', 'null']
}

/** Whether a value has one of these types. A whole number is a `number` too. */
export function isOfType(types: readonly SchemaType[], value: JsonValue): boolean {
  const type = typeOf(value)
  return types.includes(type) || (type === 'integer' && types.includes('number'))
}

/** The schema of one field. A name such as `constructor` is no field only because every object has it. */
export function fieldOf(schema: Schema, name: string): Schema | undefined {
  return schema.properties && Object.hasOwn(schema.properties, name) ? schema.properties[name] : undefined
}

function typeOf(value: JsonValue): SchemaType {
  if (value === null) return 'null'
  if (isList(value)) return 'array'
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number'
  return typeof value as 'string' | 'boolean' | 'object'
}

function isList(value: JsonValue): value is readonly JsonValue[] {
  return Array.isArray(value)
}

function misfitAt(field: string, schema: Schema, value: JsonValue): string | null {
  const refused = (): string => fieldTexts.takes(field, allowedBy(schema))
  if (!isOfType(typesOf(schema), value)) return refused()
  if (schema.enum && !schema.enum.some((one) => isSame(one, value))) return refused()
  if (schema.anyOf) {
    const misfits = schema.anyOf.map((one) => misfitAt(field, one, value))
    if (!misfits.includes(null)) {
      // What an alternative of the value's type says names the field further down.
      const near = misfits.filter(
        (misfit, index): misfit is string => misfit !== null && isOfType(typesOf(schema.anyOf?.[index] ?? {}), value),
      )
      return near.length === 0 ? refused() : fieldTexts.either(near)
    }
  }
  if (typeof value === 'string') return isTextOf(schema, value) ? null : refused()
  if (typeof value === 'number') {
    const { minimum = -Infinity, maximum = Infinity } = schema
    return Number.isFinite(value) && value >= minimum && value <= maximum ? null : refused()
  }
  if (typeof value === 'boolean' || value === null) return null
  if (!isList(value)) return misfitInside(field, schema, value)
  if (value.length < (schema.minItems ?? 0)) return refused()
  const { items } = schema
  return items ? firstOf(value.map((entry, index) => () => misfitAt(`${field}[${String(index)}]`, items, entry))) : null
}

function misfitInside(field: string, schema: Schema, value: JsonObject): string | null {
  const inside = (name: string): string => (field === '' ? name : `${field}.${name}`)
  const names = Object.keys(value)
  // First, since a misspelt field is missing under its right name too.
  if (schema.additionalProperties === false) {
    const unknown = names.find((name) => fieldOf(schema, name) === undefined)
    if (unknown !== undefined) return fieldTexts.unknown(inside(unknown), Object.keys(schema.properties ?? {}))
  }
  const missing = schema.required?.find((name) => !Object.hasOwn(value, name))
  if (missing !== undefined) {
    const its = fieldOf(schema, missing)
    return fieldTexts.missing(inside(missing), its ? allowedBy(its) : null)
  }
  return firstOf(names.map((name) => () => misfitAt(inside(name), fieldOf(schema, name) ?? {}, value[name] ?? null)))
}

function firstOf(checks: readonly (() => string | null)[]): string | null {
  for (const check of checks) {
    const misfit = check()
    if (misfit !== null) return misfit
  }
  return null
}

function isTextOf({ minLength = 0, pattern }: Schema, text: string): boolean {
  // By the specification a length counts code points and a pattern is read with the flag `u`.
  return Array.from(text).length >= minLength && (pattern === undefined || new RegExp(pattern, 'u').test(text))
}

function isSame(one: JsonValue, other: JsonValue): boolean {
  if (typeof one !== 'object' || typeof other !== 'object' || one === null || other === null) return one === other
  if (isList(one) !== isList(other)) return false
  const right = new Map(Object.entries<JsonValue>(other))
  const left = Object.entries<JsonValue>(one)
  return (
    left.length === right.size &&
    left.every(([name, value]) => right.has(name) && isSame(value, right.get(name) ?? null))
  )
}

/** In words, what a schema lets through, as `findMisfit` says it. */
export function allowedBy(schema: Schema): string {
  if (schema.enum) {
    return fieldTexts.either(schema.enum.map((one) => (typeof one === 'string' ? one : JSON.stringify(one))))
  }
  if (schema.type !== undefined) return fieldTexts.either(typesOf(schema).map((type) => allowedOf(type, schema)))
  return schema.anyOf ? fieldTexts.either(schema.anyOf.map(allowedBy)) : fieldTexts.anything
}

function allowedOf(type: SchemaType, schema: Schema): string {
  const { minLength = 0, minimum, maximum, minItems = 0, pattern, description, items } = schema
  switch (type) {
    case 'string':
      return pattern === undefined ? fieldTexts.text(minLength) : fieldTexts.textOfForm(pattern, description)
    case 'integer':
      return fieldTexts.wholeNumber(minimum, maximum)
    case 'number':
      return fieldTexts.number(minimum, maximum)
    case 'boolean':
      return fieldTexts.yesOrNo
    case 'null':
      return fieldTexts.nothing
    case 'object':
      return fieldTexts.object
    case 'array':
      return fieldTexts.list(minItems, items ? allowedBy(items) : null)
  }
}
