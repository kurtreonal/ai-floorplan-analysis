// One line for the next page to show, for example that a project was deleted. It is shown once.
let left = null
export const leaveNote = text => { left = text }
export const readNote = () => left
export const clearNote = () => { left = null }
