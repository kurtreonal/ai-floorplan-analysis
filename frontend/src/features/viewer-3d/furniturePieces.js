// The sample furniture, piece by piece: for the house on the landing page and for the rooms of a plan in 3D.
// Only for the look. A piece is never on a plan, in a count, a price or a report.
// Each piece is made from boxes, rounds and balls, in meters. Its back is at y = 0 and it stands into the room,
// so a piece can be put against any wall. A piece with `free` stands in the room, around its middle.

const legs = (kit, wood, w, d, h, x, y) => { for (const a of [-1, 1]) for (const b of [-1, 1]) kit.box(wood, [.05, .05, h], [x + a * (w / 2 - .05), y + b * (d / 2 - .05)], { soft: .01 }) }
const chair = (kit, x, y, turn) => {
  legs(kit, 'oak', .42, .42, .44, x, y)
  kit.box('stone', [.44, .44, .06], [x, y, .43], { turn, soft: .025 })
  kit.box('oak', [.42, .04, .34], [x + Math.sin(turn) * .19, y + Math.cos(turn) * .19, .52], { turn })
}

/** `size` is the room a piece takes: along the wall and into the room. `high` is its height without a tap or a vase on it.
 *  `front` is what stays free before it. */
export const PIECES = {
  bed: {
    size: ({ wide }) => [wide + .16, 2.16], high: .95, front: .4,
    draw(kit, { wide, cover = 'stone' }) {
      kit.box('walnut', [wide + .12, 2.12, .26], [0, 1.1, .06])
      kit.box('walnut', [wide + .16, .08, .95], [0, .07])
      kit.box('linen', [wide, 2, .24], [0, 1.1, .28], { soft: .09 })
      kit.box(cover, [wide + .06, 1.25, .12], [0, 1.5, .43], { soft: .055 })
      for (const side of wide > 1.3 ? [-wide / 4, wide / 4] : [0]) kit.box('trim', [.6, .38, .15], [side, .37, .5], { soft: .07 })
    },
  },
  nightTable: {
    size: ({ lamp }) => [lamp ? .44 : .4, .44], high: .8, front: 0,
    draw(kit, { lamp }) {
      kit.box('oak', [lamp ? .44 : .4, .4, .45], [0, .24])
      if (!lamp) return
      kit.round('charcoal', [.05, .2, .07], [0, .22, .45]); kit.round('linen', [.09, .17, .13], [0, .22, .63])
    },
  },
  drawers: {
    size: () => [1.1, .49], high: .8, front: .5,
    draw(kit) { kit.box('oak', [1.1, .46, .8], [0, .26]); kit.box('trim', [.3, .4, .05], [.2, .26, .8]); kit.round('rust', [.07, .24, .05], [-.3, .26, .8]) },
  },
  desk: {
    size: () => [1.15, 1.06], high: 1.12, front: .3,
    draw(kit) {
      kit.box('oak', [1.15, .55, .04], [0, .32, .7]); legs(kit, 'charcoal', 1.15, .55, .7, 0, .32)
      kit.box('black', [.5, .03, .3], [0, .16, .82]); kit.box('black', [.2, .12, .08], [0, .18, .74]); chair(kit, 0, .8, 0)
    },
  },
  // `side` is where the other wall of its corner is: 1 at the right, -1 at the left.
  shower: {
    size: () => [.98, 1.4], high: 2.02, front: .4,
    draw(kit, { side = 1 }) {
      kit.box('trim', [.95, 1.35, .06], [0, .72]); kit.box('glass', [.02, 1.35, 1.95], [-.47 * side, .72, .06], { soft: 0 })
      kit.round('steel', [.02, 1.9], [.43 * side, .22, .1]); kit.round('steel', [.11, .02], [.26 * side, .22, 2])
    },
  },
  toilet: {
    size: () => [.42, .72], high: .78, front: .45,
    draw(kit) { kit.box('ceramic', [.4, .19, .38], [0, .12, .4], { soft: .05 }); kit.box('ceramic', [.36, .52, .4], [0, .44], { soft: .14 }); kit.box('trim', [.38, .46, .04], [0, .46, .4], { soft: .018 }) },
  },
  basin: {
    size: ({ long = 1 }) => [long + .04, .57], high: .9, front: .45,
    draw(kit, { long = 1 }) {
      kit.box('oak', [long, .5, .72], [0, .3]); kit.box('counter', [long + .04, .54, .04], [0, .3, .72], { soft: .01 })
      kit.round('ceramic', [.2, .11, .15], [0, .3, .76]); kit.round('steel', [.014, .24], [0, .09, .76])
    },
  },
  sofa: {
    size: ({ long = 2.1 }) => [long + .04, 1], high: .92, front: .3,
    draw(kit, { long = 2.1 }) {
      const seat = (long - .44) / 2
      kit.box('stone', [long, .86, .24], [0, .57, .14], { soft: .06 }); kit.box('stone', [long, .24, .72], [0, .24, .12], { soft: .08 })
      for (const side of [-1, 1]) { kit.box('stone', [.22, .86, .5], [side * (long / 2 - .09), .57, .12], { soft: .07 }); kit.box('linen', [seat, .62, .17], [side * (seat / 2 + .01), .65, .36], { soft: .06 }) }
      kit.box('trim', [.42, .16, .4], [.4 - long / 2, .5, .52], { soft: .07, turn: -.25 }); kit.box('sage', [.42, .16, .4], [long / 2 - .4, .5, .52], { soft: .07, turn: .3 })
    },
  },
  tvBench: {
    size: () => [1.8, .48], high: 1.34, front: .4,
    draw(kit) { kit.box('walnut', [1.8, .42, .42], [0, .27, .08]); kit.box('black', [1.35, .04, .76], [0, .18, .58], { soft: .01 }); kit.box('black', [.4, .2, .08], [0, .24, .5]) },
  },
  counter: {
    size: ({ long }) => [long, .67], high: .9, front: .7,
    draw(kit, { long }) {
      const doors = Math.round(long / .58), sink = long > 2.2 ? -.04 : .43 - long / 2
      kit.box('charcoal', [long - .08, .52, .08], [0, .3]); kit.box('trim', [long - .04, .58, .78], [0, .32, .08], { soft: .008 }); kit.box('counter', [long, .62, .04], [0, .34, .86], { soft: .008 })
      for (let line = 1; line < doors; line++) kit.box('charcoal', [.008, .01, .72], [(line / doors - .5) * 2.9 * long / 2.94, .613, .11], { soft: 0 })
      kit.box('steel', [.6, .4, .012], [-sink, .37, .895], { soft: .005 }); kit.round('steel', [.014, .28], [-sink, .12, .9])
      if (long > 1.5) kit.box('black', [.56, .48, .012], [long / 2 - .48, .36, .897], { soft: .005 })
    },
  },
  fridge: {
    size: () => [.64, .71], high: 1.75, front: .6,
    draw(kit) { kit.box('steel', [.62, .66, 1.72], [0, .36], { soft: .025 }); kit.box('charcoal', [.6, .012, .008], [0, .69, 1.05], { soft: 0 }) },
  },
  armchair: {
    size: () => [.8, .84], high: .88, front: .2,
    draw(kit) { kit.box('linen', [.78, .78, .26], [0, .43, .16], { soft: .09 }); kit.box('linen', [.78, .2, .7], [0, .1, .16], { soft: .08 }) },
  },
  plant: {
    size: () => [.56, .56], high: 1.3, front: 0,
    draw(kit) {
      kit.round('charcoal', [.2, .38, .15], [0, .28])
      for (let leaf = 0; leaf < 11; leaf++) { const turn = leaf * 2.4, out = .06 + leaf * .013; kit.ball('leaf', .13 - leaf * .003, [Math.cos(turn) * out, .28 + Math.sin(turn) * out, .5 + leaf * .055]) }
    },
  },
  rug: { free: true, flat: true, size: ({ wide = 2.9 }) => [wide, wide * 20 / 29], high: .02, draw(kit, { wide = 2.9 }) { kit.box('rug', [wide, wide * 20 / 29, .015], [0, 0], { soft: .005 }) } },
  lowTable: {
    free: true, size: () => [1.1, .6], high: .46,
    draw(kit) { kit.box('walnut', [1.1, .6, .05], [0, 0, .33]); legs(kit, 'charcoal', 1, .5, .33, 0, 0); kit.box('trim', [.28, .2, .03], [-.2, -.05, .38], { soft: .005 }); kit.round('ceramic', [.08, .07, .05], [.3, .05, .38]) },
  },
  sideTable: { free: true, size: () => [.48, .48], high: .48, draw(kit) { kit.round('oak', [.24, .03], [0, 0, .45]); kit.round('charcoal', [.02, .45, .02], [0, 0]) } },
  diningTable: {
    free: true, size: ({ two }) => [two ? 1.2 : 2.1, 2.1], high: .87,
    draw(kit, { two }) {
      kit.round('oak', [.58, .04], [0, 0, .71]); kit.round('charcoal', [.045, .7], [0, 0]); kit.round('charcoal', [.28, .02], [0, 0]); kit.round('ceramic', [.13, .06, .07], [0, 0, .75])
      for (const [x, y, turn] of [[0, -.83, Math.PI], [0, .83, 0], [-.82, 0, -Math.PI / 2], [.82, 0, Math.PI / 2]].slice(0, two ? 2 : 4)) chair(kit, x, y, turn)
    },
  },
}

/** Draws pieces, each { piece, x, y, turn } with what is special about it. */
export function drawPieces(kit, list) { for (const { piece, x, y, turn = 0, ...own } of list) PIECES[piece].draw(kit.at(x, y, turn), own) }
