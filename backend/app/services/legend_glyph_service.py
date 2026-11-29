"""Read exact, source-bound legend artwork without changing originals."""
from functools import lru_cache
from io import BytesIO
import json
import re
from PIL import Image, ImageOps
import numpy as np

from app.core.config import REPOSITORY_ROOT
from app.services.pdf_legend_catalog import SOURCES, _verified_file


@lru_cache(maxsize=256)
def _drawing_glyph(name):
    identity = re.search(r'\[(pdf-([a-f0-9]{12}):p(\d+):(L\d{2}))\]$', name)
    if identity is None:
        return None
    for folder, manifest_hash, source_hash, page_number, _ in SOURCES:
        if source_hash[:12] != identity[2] or page_number != int(identity[3]):
            continue
        directory = REPOSITORY_ROOT / 'storage/training' / folder
        manifest = json.loads(_verified_file(directory, 'manifest.json', manifest_hash, 256000))
        row = next((r for r in manifest['regions'] if r['region_id'] == identity[4] and r['page_number'] == page_number), None)
        # The first pinned preparation predates annotation_layer. Lxx entries
        # are authored legend crops; wiring entries also have real artwork.
        if row is None or row.get('annotation_layer', 'symbols') not in ('symbols', 'wiring'):
            return None
        content = _verified_file(directory, row['filename'], row['crop_sha256'], 5 * 1024 * 1024)
        with Image.open(BytesIO(content)) as source:
            image = source.convert('RGB')
            ink = ImageOps.invert(image.convert('L')).point(lambda value: 255 if value > 80 else 0)
            bounds = ink.getbbox()
            if bounds:
                image = ImageOps.expand(image.crop(bounds), border=4, fill='white')
            image.thumbnail((256, 256))
            output = BytesIO(); image.save(output, format='PNG')
            return output.getvalue()
    return None


def publication_artwork(database_session, publication):
    """Include only artwork referenced by an already-authorized publication."""
    from base64 import b64encode
    from sqlalchemy import or_, select
    from app.models import SymbolLegend

    ids, classes = set(), set()
    for layout in publication['layouts']:
        if layout.get('kind') == 'approved_draft':
            for symbol in layout['draft']['symbols']:
                if symbol.get('disposition') == 'rejected':
                    continue
                if type(symbol.get('symbol_legend_id')) is int:
                    ids.add(symbol['symbol_legend_id'])
                if type(symbol.get('class_id')) is int:
                    classes.add(symbol['class_id'])
        else:
            classes.update(symbol['class']['id'] for symbol in layout.get('geometry', {}).get('symbols', []))
    images = {}
    for legend in database_session.scalars(select(SymbolLegend).where(or_(SymbolLegend.id.in_(ids), SymbolLegend.class_id.in_(classes)))):
        content = resolved_glyph(database_session, legend.id)
        if content:
            data = 'data:image/png;base64,' + b64encode(content).decode('ascii')
            images[str(legend.id)] = data
            images[f'class:{legend.class_id}'] = data
    return {**publication, 'legend_artwork': images}


@lru_cache(maxsize=256)
def glyph_png(name):
    drawing = _drawing_glyph(name)
    if drawing is not None:
        return drawing
    from app.services.pec_legend_artwork import matched_reference_png
    return matched_reference_png(name)


def _display_png(content):
    """Remove white paper for display; stored source pixels remain unchanged."""
    with Image.open(BytesIO(content)) as source:
        rgba = source.convert('RGBA')
        image = Image.new('RGB', rgba.size, 'white')
        image.paste(rgba, mask=rgba.getchannel('A'))
        bounds = ImageOps.invert(image.convert('L')).point(lambda value: 255 if value > 80 else 0).getbbox()
        if bounds:
            image = ImageOps.expand(image.crop(bounds), border=4, fill='white')
        image.thumbnail((256, 256))
        # Unmatte white, including enclosed white areas and antialiased edges.
        # Color ink stays colored; existing alpha was composited on white above.
        rgb = np.asarray(image, dtype=np.float32)
        alpha = (255 - rgb.min(axis=2)) / 255
        alpha[rgb.min(axis=2) >= 245] = 0
        color = np.clip((rgb - 255 * (1 - alpha[..., None])) / np.maximum(alpha[..., None], 1 / 255), 0, 255)
        image = Image.fromarray(np.dstack((color, alpha * 255)).astype(np.uint8), 'RGBA')
        output = BytesIO()
        image.save(output, format='PNG', optimize=True)
        return output.getvalue()


def reference_display_png(reference_id):
    from app.services.pec_legend_artwork import reference_png
    return _display_png(reference_png(reference_id))


def resolved_glyph(database_session, legend_id):
    """Resolve display artwork without changing source or class identities."""
    from sqlalchemy import select
    from app.models import SymbolLegend
    from app.services.legend_artwork_service import latest
    from app.services.legend_identity import same_meaning

    legend = database_session.get(SymbolLegend, legend_id)
    if legend is None:
        return None

    def content(row):
        uploaded = latest(database_session, row.id)
        if uploaded:
            return uploaded.png
        try:
            return glyph_png(row.name)
        except (OSError, ValueError, KeyError):
            return None

    primary = content(legend)
    if primary is not None:
        return _display_png(primary)
    aliases = database_session.scalars(select(SymbolLegend).where(SymbolLegend.id != legend_id)
        .order_by(SymbolLegend.is_active.desc(), SymbolLegend.id))
    for alias in aliases:
        if same_meaning([legend.name, alias.name]):
            image = content(alias)
            if image is not None:
                return _display_png(image)
    return None
