// Minimal typing for culori (dev-only oracle in colour tests); the package ships no types.
declare module 'culori' {
  export function converter(mode: string): (c: unknown) => Record<string, number | undefined>
  export function parse(s: string): unknown
  export function wcagContrast(a: unknown, b: unknown): number
  export function wcagLuminance(c: unknown): number
}
