/** A frame around the whole drawing for someone who gets there with Tab. A shortcut key after a click does not show it. */
export const keyboardRing = {
  onFocus: event => { if (event.target === event.currentTarget) event.currentTarget.toggleAttribute('data-ring', event.currentTarget.matches(':focus-visible')) },
  onBlur: event => { if (event.target === event.currentTarget) event.currentTarget.removeAttribute('data-ring') },
}
export const ringClass = 'outline-none data-ring:outline-3 data-ring:-outline-offset-3 data-ring:outline-ring'
