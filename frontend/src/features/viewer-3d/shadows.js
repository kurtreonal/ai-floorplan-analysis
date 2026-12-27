/** Has every shadow drawn once more. The view keeps them between two pictures, so say so when something that throws one has changed. */
export function redrawShadows(scene) { scene.traverse(object => { if (object.isLight && object.castShadow) object.shadow.needsUpdate = true }) }
