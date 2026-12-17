"""Display equivalence only; source IDs and model classes remain distinct."""
import re
import unicodedata

SOURCE_SUFFIX = re.compile(r'(?:\s*\[(?:sheet[- :][^\]]+|pdf-[^\]]+|pec-[^\]]+|u:[^\]]+)\])+\s*$', re.I)


def legend_description(name):
    return SOURCE_SUFFIX.sub('', name).strip()


def meaning_key(name):
    label = re.sub(r'\s*\((new|old)\)\s*$', '', legend_description(name), flags=re.I)
    return ' '.join(unicodedata.normalize('NFKC', label).casefold().split())


def same_meaning(names):
    keys = {meaning_key(name) for name in names}
    return len(keys) == 1 and not re.search(r'\b(unknown|unresolved|unclassified|unspecified)\b', next(iter(keys), ''))


def canonical_ids(legends):
    """Legend id -> canonical id: identical names (after the source tag) are one symbol.

    The canonical entry is the lowest active id with that meaning (the lowest id when none
    is active). Names with an unknown/unresolved meaning stay their own entry. The other
    ids remain valid aliases; nothing is renamed or deleted.
    """
    groups = {}
    for legend in legends:
        key = meaning_key(legend.name)
        if not same_meaning([legend.name]):
            key = ('id', legend.id)
        groups.setdefault(key, []).append(legend)
    result = {}
    for rows in groups.values():
        canonical = min(rows, key=lambda row: (not row.is_active, row.id)).id
        result.update({row.id: canonical for row in rows})
    return result
