"""Human-readable audit projection. Machine payloads remain intact for recovery/read cursors."""
import json
import re

LABELS = {
    'NOTIFICATIONS_READ': 'Marked system notifications and comments as read.',
    'WORKSPACE_RESET_SCHEDULED': 'Scheduled workspace cleanup with a five-minute cancellation period.',
    'WORKSPACE_RESET_COMPLETED': 'Completed workspace cleanup. Floor plans, BOMs, settings and catalog files were preserved.',
    'MATERIAL_SELECTION_UPDATED': 'Updated device or wiring material choices. Historical estimates were kept.',
    'DEFAULTS_UPDATED': 'Updated shared planning defaults. Existing saved estimates were kept.',
}
TECHNICAL = re.compile(r'token|password|secret|fingerprint|request.?id|digest|hash|revision|(?:^|_)id$|^schema', re.I)
OBJECT_START = re.compile(r'\{\s*(?:"[^"\n]+"\s*:|\})|\[\s*(?:"|\{|\[|-?\d|true|false|null|\])')


def label(key):
    return re.sub(r'([a-z])([A-Z])', r'\1 \2', str(key)).replace('_', ' ').strip().capitalize()


def descriptions(data, depth=0):
    if not isinstance(data, dict) or depth > 2:
        return []
    result = []
    for key, value in data.items():
        if TECHNICAL.search(key) or value is None:
            continue
        if isinstance(value, dict):
            result.extend(descriptions(value, depth + 1))
        elif isinstance(value, bool):
            result.append(f'{label(key)}: {"enabled" if value else "disabled"}')
        elif isinstance(value, (str, int, float)):
            if isinstance(value, str) and (OBJECT_START.search(value) or len(value) > 180):
                continue
            result.append(f'{label(key)}: {str(value).replace("_", " ")}')
        elif isinstance(value, list) and all(isinstance(item, (str, int, float)) for item in value):
            result.append(f'{label(key)}: {", ".join(str(item).replace("_", " ") for item in value[:8])}')
        if len(result) >= 8:
            break
    return result[:8]


def readable_summary(event):
    summary = (event.summary or '').strip()
    match = OBJECT_START.search(summary)
    if not match:
        if summary.startswith(('{', '[')):
            return LABELS.get(event.action, label(event.action) + '.')
        # Empty objects/arrays are technical payloads too.
        if summary not in ('{}', '[]'):
            return summary or label(event.action) + '.'
        return LABELS.get(event.action, label(event.action) + '.')
    prefix = summary[:match.start()].strip(' .:')
    try:
        data, _ = json.JSONDecoder().raw_decode(summary[match.start():])
    except (ValueError, TypeError):
        return LABELS.get(event.action, prefix + '.' if prefix else label(event.action) + '.')
    if event.action == 'NOTIFICATIONS_READ':
        return LABELS[event.action]
    if isinstance(data, dict):
        for key in ('comment', 'reason', 'message', 'description', 'summary'):
            text = data.get(key)
            if isinstance(text, str) and not OBJECT_START.search(text):
                return f'{LABELS.get(event.action, prefix or label(event.action))} {text}'.strip()
    changes = descriptions(data)
    heading = LABELS.get(event.action, prefix or label(event.action) + '.')
    return heading + (' ' + '; '.join(changes) + '.' if changes else '')
