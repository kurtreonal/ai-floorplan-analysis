"""The furniture a plan can have. It is only a look: never a material, a quantity, a price or part of a route."""

# The ids in frontend/src/features/furniture/catalog.json, which describes each kind. A new one goes in both places.
# Never take one away, because saved plans name it.
FURNITURE_KINDS = (
    "bed_single", "bed_double", "bed_double_deck", "wardrobe", "night_table", "chest_of_drawers", "dressing_table",
    "sofa", "sofa_corner", "armchair", "coffee_table", "side_table", "tv_bench", "bookshelf",
    "dining_set_4", "dining_set_6", "dining_set_round", "chair",
    "kitchen_counter", "kitchen_sink", "stove", "fridge",
    "toilet", "wash_basin", "shower", "bathtub",
    "desk_with_chair", "meeting_table", "filing_cabinet",
    "washing_machine", "laundry_sink",
    "rug", "plant",
)
