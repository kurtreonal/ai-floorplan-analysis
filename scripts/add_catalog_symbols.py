"""Add the approved missing symbols to the catalog (Phase D, docs/SYMBOL_CATALOG_GAPS.md).

The symbols come from the 17 training legend sheets (never the sealed-test legends). Each
glyph is cut from its legend sheet (a private labelling page) or, for UPS convenience outlet
and special purpose outlet, taken from the supplied PEC reference. The owner approved the
list on 16 December 2026. Also deactivates the test leftovers found in the live catalog.

Dry run by default; --apply writes through the normal legend services (history recorded).
Re-running skips symbols already present and test rows already inactive.

    backend\\.venv\\Scripts\\python.exe scripts\\add_catalog_symbols.py
    backend\\.venv\\Scripts\\python.exe scripts\\add_catalog_symbols.py --apply
"""
import argparse
import sys
from io import BytesIO
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from PIL import Image  # noqa: E402
from sqlalchemy import func, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_processed_directory, get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.models import Role, User  # noqa: E402
from app.models.symbol_labelling import LabellingPage  # noqa: E402
from app.models.symbol_legend import SymbolLegend  # noqa: E402
from app.schemas.symbol_legend import SymbolLegendWrite  # noqa: E402
from app.services.legend_identity import same_meaning  # noqa: E402

# (name, group, glyph). glyph = ('page', labelling page id, (x0, y0, x1, y1) in source pixels),
# ('pec', PEC reference glyph id) or None (no clean glyph: hidden by a scan watermark or blank).
ENTRIES = [
    ('Security control panel', 'security', ('page', 37, (45, 190, 170, 295))),
    ('Door access', 'security', ('page', 37, (50, 335, 215, 400))),
    ('Door contact', 'security', ('page', 39, (120, 395, 209, 469))),
    ('Electromagnetic lock', 'security', ('page', 39, (120, 481, 209, 554))),
    ('Proximity card reader', 'security', ('page', 39, (120, 566, 209, 637))),
    ('Card reader', 'security', ('page', 50, (899, 2123, 955, 2174))),
    ('Emergency break glass', 'security', ('page', 39, (120, 651, 209, 722))),
    ('Input module', 'security', ('page', 39, (120, 741, 209, 805))),
    ('Card reader module', 'security', ('page', 39, (114, 824, 215, 893))),
    ('Security management system panel', 'security', ('page', 39, (108, 915, 215, 1052))),
    ('Card access control panel', 'security', ('page', 50, (1336, 2195, 1412, 2245))),
    ('Access control pullbox', 'security', ('page', 50, (1336, 2258, 1415, 2309))),
    ('Security management system layout', 'security', ('page', 39, (44, 1083, 272, 1140))),
    ('Network video recorder', 'cctv', ('page', 39, (95, 1774, 228, 1881))),
    ('IP-based CCTV camera', 'cctv', None),
    ('19" color LCD main monitor block', 'cctv', ('page', 39, (120, 1527, 215, 1641))),
    ('Uninterruptible power supply', 'cctv', ('page', 39, (120, 1672, 209, 1742))),
    ('4" x 4" junction box', 'cctv', ('page', 46, (70, 1205, 150, 1290))),
    ('Junction box', 'cctv', ('page', 39, (120, 1381, 209, 1457))),
    ('Heat detector', 'fire', ('page', 32, (374, 2645, 437, 2696))),
    ('Addressable smoke detector', 'fire', ('page', 39, (120, 1983, 209, 2055))),
    ('Addressable heat detector', 'fire', ('page', 39, (120, 2068, 209, 2141))),
    ('Addressable monitor module', 'fire', ('page', 39, (120, 2150, 209, 2220))),
    ('Addressable control module', 'fire', ('page', 39, (120, 2224, 209, 2293))),
    ('Addressable manual pull station', 'fire', ('page', 39, (120, 2306, 209, 2377))),
    ('Fire alarm strobe light with sounder', 'fire', ('page', 39, (108, 2471, 241, 2547))),
    ("Fireman's telephone jack", 'fire', ('page', 39, (108, 2718, 209, 2800))),
    ('Fire alarm box', 'fire', None),
    ('Building smoke detector (existing)', 'fire', ('page', 37, (80, 705, 170, 770))),
    ('Existing smoke detector', 'fire', ('page', 35, (112, 2254, 212, 2338))),
    ('Existing sprinkler head', 'fire', ('page', 35, (106, 2411, 223, 2500))),
    ('FDAS wiring in conduit concealed in ceiling', 'fire', ('page', 32, (285, 2775, 519, 2815))),
    ('Fire alarm system layout', 'fire', ('page', 39, (44, 2815, 272, 2870))),
    ('Single or duplex telephone outlet with 1 or 2 RJ-type 8-conductor plug Cat6 cable', 'cabling', ('page', 41, (50, 240, 330, 380))),
    ('Single or duplex voice outlet with 1 or 2 RJ-type 8-conductor plug Cat6 UTP cable', 'cabling', ('page', 46, (30, 255, 290, 375))),
    ('Single or duplex data outlet with 1 or 2 RJ-type 8-conductor plug Cat6 cable', 'cabling', ('page', 41, (50, 415, 330, 545))),
    ('Telephone outlet', 'cabling', ('page', 35, (123, 424, 246, 525))),
    ('Data outlet', 'cabling', ('page', 35, (123, 603, 246, 698))),
    ('Data outlet, modular type', 'cabling', ('page', 39, (51, 3047, 272, 3119))),
    ('Simplex data outlet', 'cabling', ('page', 54, (272, 350, 338, 392))),
    ('Duplex data outlet', 'cabling', ('page', 54, (272, 410, 338, 448))),
    ('Telephone terminal cabinet', 'cabling', ('page', 46, (90, 600, 225, 735))),
    ('Stainless telephone terminal cabinet', 'cabling', ('page', 46, (90, 1690, 225, 1800))),
    ('Datacom rack (DCC) / data & server', 'cabling', ('page', 41, (50, 630, 320, 740))),
    ('WiFi access point (ceiling mounted)', 'cabling', ('page', 44, (14, 2831, 129, 2900))),
    ('Cat6 cable homerun', 'cabling', None),
    ('Circuit run embedded in floor or wall', 'raceway', ('page', 46, (50, 1355, 240, 1430))),
    ('Circuit run concealed inside partitions or ceiling void', 'raceway', ('page', 46, (50, 1535, 240, 1610))),
    ('UPS convenience outlet', 'power', ('pec', 'R1_20_11-as_shown')),
    ('Special purpose outlet', 'power', ('pec', 'R1_20_15-as_shown')),
]
TEST_LEFTOVERS = ('TEST', 'j5-7b352b0b02474b408003e8edb72e80da-active',
                  'j5-7b352b0b02474b408003e8edb72e80da-inactive', 'j5-7b352b0b02474b408003e8edb72e80da-second')


def glyph_png(session, glyph):
    if glyph is None:
        return None, None
    if glyph[0] == 'pec':
        from app.services.pec_legend_artwork import reference_png
        return reference_png(glyph[1]), glyph[1]
    from app.services.symbol_labelling_service import _stored_path
    _, page_id, box = glyph
    page = session.get(LabellingPage, page_id)
    if page is None or page.page_kind != 'legend':
        raise SystemExit(f'Labelling page {page_id} is not a legend sheet.')
    with Image.open(_stored_path(get_processed_directory(get_settings()), page)) as source:
        output = BytesIO()
        source.convert('RGB').crop(box).save(output, format='PNG')
    return output.getvalue(), None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--apply', action='store_true', help='write to the database; without it, only report')
    args = parser.parse_args(argv)
    from app.services.legend_artwork_service import save as save_artwork
    from app.services.symbol_legend_service import create_symbol_legend, set_legend_availability
    with Session(get_engine()) as session:
        admin = session.scalar(select(User).join(Role).where(Role.name == 'ADMIN').order_by(User.id).limit(1))
        if admin is None:
            raise SystemExit('No Admin account to record as the author.')
        names = [row.name for row in session.scalars(select(SymbolLegend))]
        next_class = (session.scalar(select(func.max(SymbolLegend.class_id))) or 0) + 1
        added = 0
        for name, group, glyph in ENTRIES:
            if any(same_meaning([existing, name]) for existing in names):
                print(f'skip (already in catalog): {name}')
                continue
            png, reference = glyph_png(session, glyph)
            print(f"{'add' if args.apply else 'would add'} [{group}] class {next_class}: {name}"
                  f"{'' if png else '  (no glyph)'}")
            if args.apply:
                legend = create_symbol_legend(session, current_user=admin,
                                              data=SymbolLegendWrite(class_id=next_class, name=name, is_active=True))
                if png:
                    save_artwork(session, admin, legend.id, png, reference_id=reference)
                added += 1
            names.append(name)
            next_class += 1
        leftovers = [row for row in session.scalars(select(SymbolLegend).where(SymbolLegend.name.in_(TEST_LEFTOVERS)))
                     if row.is_active]
        for row in leftovers:
            print(f"{'deactivate' if args.apply else 'would deactivate'} test leftover: {row.name}")
        if args.apply and leftovers:
            from types import SimpleNamespace
            for row in leftovers:  # one call each: the leftovers do not share a meaning
                set_legend_availability(session, current_user=admin,
                                        data=SimpleNamespace(legend_ids=[row.id], is_active=False))
        if args.apply:
            print(f'Added {added} symbol(s); deactivated {len(leftovers)} test leftover(s).')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
