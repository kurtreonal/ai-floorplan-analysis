/** For a dialog opened from a menu: the menu item is gone when it closes, so focus goes to the menu's button.
 *  With several ids, the first one still on the page. */
export const focusBack = ids => event => {
  const button = [ids].flat().map(id => id && document.getElementById(id)).find(Boolean)
  if (button) { event.preventDefault(); button.focus() }
}
