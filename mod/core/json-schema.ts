// Checks a value against the part of JSON Schema the program reads.
import { fieldTexts } from '../text/fields.ts'
import type { JsonObject, JsonValue, Schema, SchemaType } from './types.ts'

/**
 * Each thing that does not fit, as the field and what it allows, and none where the value fits. Each is a clause without
 * a full stop, names a field inside another as `set.name` or `request[0]`, and never holds the value. A field nobody
 * named comes before the others of its object, since a misspelt field is missing under its right name too.
 */
export function findMisfits(schema: Schema, value: JsonValue): readonly string[] {
  return misfitsAt('', schema, value)
}

/** The first of `findMisfits`, or `null` where the value fits. */
export function findMisfit(schema: Schema, value: JsonValue): string | null {
  return findMisfits(schema, value)[0] ?? null
}

/**
 * The types a schema lets through, each once, since Claude Code leaves out a tool whose form names one twice. Its `type`
 * holds beside `enum` and `anyOf`, and one without any of them lets all by.
 */
export function typesOf(schema: Schema): readonly SchemaType[] {
  if (schema.type !== undefined) return typeof schema.type === 'string' ? [schema.type] : schema.type
  if (schema.enum) return [...new Set(schema.enum.map(typeOf))]
  if (schema.anyOf) return [...new Set(schema.anyOf.flatMap(typesOf))]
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

function misfitsAt(field: string, schema: Schema, value: JsonValue): readonly string[] {
  const refused = [fieldTexts.takes(field, allowedBy(schema))]
  if (!isOfType(typesOf(schema), value)) return refused
  if (schema.enum && !schema.enum.includes(value)) return refused
  if (schema.anyOf) {
    const misfits = schema.anyOf.map((one) => misfitsAt(field, one, value))
    if (!misfits.some((one) => one.length === 0)) {
      // What an alternative of the value's type says names the field further down, its first misfit for each.
      const near = misfits.flatMap(([first], index) =>
        first !== undefined && isOfType(typesOf(schema.anyOf?.[index] ?? {}), value) ? [first] : [],
      )
      return near.length === 0 ? refused : [fieldTexts.either(near)]
    }
  }
  if (typeof value === 'string') return isTextOf(schema, value) ? [] : refused
  if (typeof value === 'number') {
    const { minimum = -Infinity, maximum = Infinity } = schema
    return Number.isFinite(value) && value >= minimum && value <= maximum ? [] : refused
  }
  if (typeof value === 'boolean' || value === null) return []
  if (!isList(value)) return misfitsInside(field, schema, value)
  if (value.length < (schema.minItems ?? 0)) return refused
  const { items } = schema
  return items ? value.flatMap((entry, index) => misfitsAt(`${field}[${String(index)}]`, items, entry)) : []
}

function misfitsInside(field: string, schema: Schema, value: JsonObject): readonly string[] {
  const inside = (name: string): string => (field === '' ? name : `${field}.${name}`)
  const names = Object.keys(value)
  const known = Object.keys(schema.properties ?? {})
  const unknown =
    schema.additionalProperties === false ? names.filter((name) => fieldOf(schema, name) === undefined) : []
  const missing = (schema.required ?? []).filter((name) => !Object.hasOwn(value, name))
  return [
    ...unknown.map((name) => fieldTexts.unknown(inside(name), known)),
    ...missing.map((name) => {
      const its = fieldOf(schema, name)
      return fieldTexts.missing(inside(name), its ? allowedBy(its) : null)
    }),
    ...names
      .filter((name) => !unknown.includes(name))
      .flatMap((name) => misfitsAt(inside(name), fieldOf(schema, name) ?? {}, value[name] ?? null)),
  ]
}

function isTextOf({ minLength = 0, pattern }: Schema, text: string): boolean {
  // By the specification a length counts code points and a pattern is read with the flag `u`.
  const isLongEnough = minLength === 0 || Array.from(text).length >= minLength
  return isLongEnough && (pattern === undefined || new RegExp(pattern, 'u').test(text))
}

/** In words, what a schema lets through, as `findMisfit` says it. */
export function allowedBy(schema: Schema): string {
  if (schema.enum) {
    return eitherOf(schema.enum.map((one) => (typeof one === 'string' ? one : JSON.stringify(one))))
  }
  if (schema.type !== undefined) return eitherOf(typesOf(schema).map((type) => allowedOf(type, schema)))
  return schema.anyOf ? eitherOf(schema.anyOf.map(allowedBy)) : fieldTexts.anything
}

/**
 * The alternatives joined by "or". Where one of them holds a comma itself, the "or" is set off by a comma too, so that a
 * list that may be null reads "a list, each a text, or null" and not as a list whose each entry may be null.
 */
function eitherOf(allowed: readonly string[]): string {
  const last = allowed.at(-1)
  const isSetOff = allowed.length > 1 && last !== undefined && allowed.some((one) => one.includes(','))
  return isSetOff ? `${allowed.slice(0, -1).join(', ')}, or ${last}` : fieldTexts.either(allowed)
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
