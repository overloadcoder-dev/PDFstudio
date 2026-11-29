let pending: File | undefined
export function handoff(file: File) { pending = file }
export function takeFile() {
  const file = pending
  pending = undefined
  return file
}
