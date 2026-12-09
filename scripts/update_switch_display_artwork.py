"""Apply the owner's S1/S2/S3 display convention; preserve classes and artwork history.

Dry run by default. Run with --apply to append the six matching artwork revisions.
Numbers are raster typography in the supplied PEC switch style, not new AI classes.
"""
import argparse
from io import BytesIO
from pathlib import Path
import re
import sys
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
from app.core.database import get_session_factory
from app.models import SymbolLegend, User
from app.services.legend_artwork_service import append_png
from app.services.pec_legend_artwork import reference_png
from sqlalchemy import select


def glyph(number):
    # Validate access to the owner's actual PEC switch reference first.
    reference_png(f'R1_21_{number}-as_shown')
    image = Image.new('RGBA', (480, 400))
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype('C:/Windows/Fonts/times.ttf', 300)
    small = ImageFont.truetype('C:/Windows/Fonts/times.ttf', 190)
    draw.text((20, 0), 'S', font=font, fill='black')
    draw.text((188, 145), str(number), font=small, fill='black')
    image = image.crop(image.getbbox())
    image.thumbnail((128, 128), Image.Resampling.LANCZOS)
    output = BytesIO(); image.save(output, format='PNG')
    return output.getvalue()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(); parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    images = {n: glyph(n) for n in (1, 2, 3)}
    out = ROOT / 'storage/previews/workspace-refinement'; out.mkdir(parents=True, exist_ok=True)
    for n, data in images.items(): (out / f'S{n}.png').write_bytes(data)
    with get_session_factory()() as db:
        admin = db.scalar(select(User).where(User.email == 'kurtpascua026@gmail.com'))
        if not admin or admin.role.name != 'ADMIN': raise ValueError('Authorized Admin unavailable')
        changed = 0
        for legend in db.scalars(select(SymbolLegend).where(SymbolLegend.is_active.is_(True))):
            match = re.match(r'^(One|Two|Three) gang device switch \[pdf-', legend.name)
            if not match: continue
            number = {'One': 1, 'Two': 2, 'Three': 3}[match[1]]
            print(legend.id, f'S{number}')
            if args.apply:
                changed += append_png(db, admin, legend.id, images[number],
                    f'Owner-requested S{number} numeric display convention; supplied PEC switch notation')
        if args.apply: db.commit()
        print('Artwork revisions appended:', changed)
