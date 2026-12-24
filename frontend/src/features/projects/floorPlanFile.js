// Which floor plan files VED reads. The server checks every file again.
export const FLOOR_PLAN_ACCEPT = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf'

const MIME_BY_EXTENSION = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' }

/** Why this file can't be a floor plan, or null. */
export function fileProblem(file) {
  const expected = MIME_BY_EXTENSION[/\.([^.]+)$/.exec(file.name)?.[1].toLowerCase()]
  if (!expected) return 'Choose a PDF, JPG or PNG file.'
  return file.type?.toLowerCase() === expected ? null : 'This file is not what its name says. Save it again as a PDF, JPG or PNG.'
}
