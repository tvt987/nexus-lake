/**
 * TVT Wave 12 — Pillar 1 Static CI Verifier (`wgslContractValidator.ts`).
 * Dev/Vitest-only (0 B browser bundle overhead!).
 *
 * Guarantees WGSL compute kernels NEVER silently rot on SwiftShader CI:
 *  1. Balanced braces & zero illegal constructs (`f64`, `while (true)`, `eval`, unbound samplers)
 *  2. `@compute @workgroup_size(X)` with X in {64, 128, 256} matching manifest
 *  3. Exact `@group(g) @binding(b) var<...>` match against declared `expectedBindings`
 *  4. Exact WGSL struct field alignment & byte-size computation:
 *     - Asserts uniform struct `byteSize % 16 === 0` & equals `expectedUniformBytes`
 *     - Explicitly rejects `vec3<*>` alignment/padding traps inside uniform structs!
 */

import type { ComputeKernelManifest, WgslBindingContract } from './wgslShaders';

export interface ParsedWgslField {
  readonly name: string;
  readonly type: string;
  readonly align: number;
  readonly size: number;
  readonly offset: number;
}

export interface ParsedWgslStruct {
  readonly name: string;
  readonly fields: readonly ParsedWgslField[];
  readonly maxAlign: number;
  readonly byteSize: number;
  readonly hasVec3Field: boolean;
}

export interface WgslValidationResult {
  readonly valid: boolean;
  readonly kernelId: string;
  readonly workgroupSize: number | null;
  readonly bindingsFound: readonly WgslBindingContract[];
  readonly structs: readonly ParsedWgslStruct[];
  readonly errors: readonly string[];
}

const WGSL_TYPE_LAYOUT: Readonly<Record<string, { align: number; size: number }>> = {
  f32: { align: 4, size: 4 },
  u32: { align: 4, size: 4 },
  i32: { align: 4, size: 4 },
  'vec2<f32>': { align: 8, size: 8 },
  'vec2<u32>': { align: 8, size: 8 },
  'vec2<i32>': { align: 8, size: 8 },
  'vec3<f32>': { align: 16, size: 12 },
  'vec3<u32>': { align: 16, size: 12 },
  'vec3<i32>': { align: 16, size: 12 },
  'vec4<f32>': { align: 16, size: 16 },
  'vec4<u32>': { align: 16, size: 16 },
  'vec4<i32>': { align: 16, size: 16 },
  'mat4x4<f32>': { align: 16, size: 64 },
};

function alignUp(offset: number, align: number): number {
  const rem = offset % align;
  return rem === 0 ? offset : offset + (align - rem);
}

function stripWgslComments(src: string): string {
  return src.replace(/\/\/[^\r\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

export function parseWgslStructs(wgslSource: string): ParsedWgslStruct[] {
  const cleaned = stripWgslComments(wgslSource);
  const results: ParsedWgslStruct[] = [];
  const structRe = /struct\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = structRe.exec(cleaned)) !== null) {
    const structName = m[1];
    const body = m[2];
    const fields: ParsedWgslField[] = [];
    let cursor = 0;
    let maxAlign = 4;
    let hasVec3Field = false;

    const lines = body
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const line of lines) {
      const fm = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([A-Za-z0-9_<>]+)$/);
      if (!fm) continue;
      const fieldName = fm[1];
      const fieldType = fm[2];
      const layout = WGSL_TYPE_LAYOUT[fieldType];
      if (!layout) {
        fields.push({ name: fieldName, type: fieldType, align: 0, size: 0, offset: cursor });
        continue;
      }
      if (fieldType.startsWith('vec3<')) hasVec3Field = true;
      const offset = alignUp(cursor, layout.align);
      if (layout.align > maxAlign) maxAlign = layout.align;
      fields.push({ name: fieldName, type: fieldType, align: layout.align, size: layout.size, offset });
      cursor = offset + layout.size;
    }

    const byteSize = alignUp(cursor, maxAlign);
    results.push({ name: structName, fields, maxAlign, byteSize, hasVec3Field });
  }
  return results;
}

export function validateWgslKernelContract(manifest: ComputeKernelManifest): WgslValidationResult {
  const errors: string[] = [];
  const src = stripWgslComments(manifest.wgslSource);

  // 1. Balanced braces check
  let braceDepth = 0;
  for (let i = 0; i < src.length; i += 1) {
    if (src[i] === '{') braceDepth += 1;
    else if (src[i] === '}') braceDepth -= 1;
    if (braceDepth < 0) {
      errors.push('UNBALANCED_CLOSING_BRACE');
      break;
    }
  }
  if (braceDepth !== 0) errors.push(`UNBALANCED_BRACES_DEPTH_${braceDepth}`);

  // 2. Illegal construct guard
  if (/\bf64\b/.test(src)) errors.push('ILLEGAL_F64_TYPE_IN_WGSL');
  if (/\bwhile\s*\(\s*true\s*\)/.test(src)) errors.push('ILLEGAL_INFINITE_WHILE_TRUE');
  if (/\beval\s*\(/.test(src)) errors.push('ILLEGAL_EVAL_CALL');
  if (/\bsampler\b/.test(src) && !/@binding\(\d+\)\s*var\s+\w+\s*:\s*sampler/.test(src)) {
    errors.push('UNBOUND_SAMPLER_HAZARD');
  }

  // 3. @compute @workgroup_size(64|128|256)
  const wgMatch = src.match(/@compute\s+@workgroup_size\(\s*(\d+)(?:\s*,\s*\d+)*\s*\)/);
  const workgroupSize = wgMatch ? Number(wgMatch[1]) : null;
  if (workgroupSize === null) {
    errors.push('MISSING_COMPUTE_WORKGROUP_SIZE');
  } else if (workgroupSize !== 64 && workgroupSize !== 128 && workgroupSize !== 256) {
    errors.push(`INVALID_WORKGROUP_SIZE_${workgroupSize}_MUST_BE_64_128_OR_256`);
  } else if (workgroupSize !== manifest.workgroupSize) {
    errors.push(`WORKGROUP_SIZE_MISMATCH_GOT_${workgroupSize}_EXPECTED_${manifest.workgroupSize}`);
  }

  // 4. @group(g) @binding(b) var<...> extraction & 1:1 verification
  const bindRe =
    /@group\(\s*(\d+)\s*\)\s*@binding\(\s*(\d+)\s*\)\s*var<\s*(uniform|storage\s*,\s*read_write|storage\s*,\s*read)\s*>\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/g;
  const bindingsFound: WgslBindingContract[] = [];
  let bm: RegExpExecArray | null;
  while ((bm = bindRe.exec(src)) !== null) {
    const rawSpace = bm[3].replace(/\s+/g, '');
    const addressSpace: WgslBindingContract['addressSpace'] =
      rawSpace === 'uniform'
        ? 'uniform'
        : rawSpace === 'storage,read_write'
          ? 'storage_read_write'
          : 'storage_read';
    bindingsFound.push({
      group: Number(bm[1]),
      binding: Number(bm[2]),
      addressSpace,
      name: bm[4],
    });
  }

  if (bindingsFound.length !== manifest.expectedBindings.length) {
    errors.push(
      `BINDING_COUNT_MISMATCH_GOT_${bindingsFound.length}_EXPECTED_${manifest.expectedBindings.length}`,
    );
  }
  for (const exp of manifest.expectedBindings) {
    const matched = bindingsFound.find(
      (f) =>
        f.group === exp.group &&
        f.binding === exp.binding &&
        f.addressSpace === exp.addressSpace &&
        f.name === exp.name,
    );
    if (!matched) {
      errors.push(`MISSING_OR_MISMATCHED_BINDING_G${exp.group}_B${exp.binding}_${exp.name}`);
    }
  }

  // 5. Uniform struct 16-byte alignment & vec3 padding-trap check
  const structs = parseWgslStructs(manifest.wgslSource);
  const uniformStruct = structs.find((s) => s.name === manifest.uniformStructName);
  if (!uniformStruct) {
    errors.push(`MISSING_UNIFORM_STRUCT_${manifest.uniformStructName}`);
  } else {
    if (uniformStruct.fields.some((f) => f.size === 0)) {
      errors.push(`UNKNOWN_FIELD_TYPE_IN_${manifest.uniformStructName}`);
    }
    if (uniformStruct.hasVec3Field) {
      errors.push(`UNIFORM_VEC3_ALIGNMENT_HAZARD_IN_${manifest.uniformStructName}`);
    }
    if (uniformStruct.byteSize % 16 !== 0) {
      errors.push(`UNIFORM_NOT_16BYTE_ALIGNED_${uniformStruct.byteSize}B`);
    }
    if (uniformStruct.byteSize !== manifest.expectedUniformBytes) {
      errors.push(
        `UNIFORM_SIZE_MISMATCH_GOT_${uniformStruct.byteSize}B_EXPECTED_${manifest.expectedUniformBytes}B`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    kernelId: manifest.id,
    workgroupSize,
    bindingsFound,
    structs,
    errors,
  };
}
