"""A dependency-free recorder for RunLens v1 traces. Does not instrument other code."""
from contextlib import contextmanager
import json
import math
from pathlib import Path
import re
import threading
import time
from uuid import uuid4

__version__ = '0.1.0'
_SENSITIVE = re.compile(r'^(authorization|proxy[-_]?authorization|cookie|set[-_]?cookie|password|passwd|secret|client[-_]?secret|api[-_]?key|access[-_]?token|refresh[-_]?token|private[-_]?key|token)$', re.I)


def _clean(value, depth=0):
    if depth > 30:
        return '[DEPTH_LIMIT]'
    if isinstance(value, str):
        value = re.sub(r'\b(?:sk|rk)-(?:proj-)?[A-Za-z0-9_-]{12,}\b', '[REDACTED_KEY]', value)
        value = re.sub(r'\bgh[pousr]_[A-Za-z0-9]{12,}\b', '[REDACTED_KEY]', value)
        value = re.sub(r'\bBearer\s+[A-Za-z0-9._~+/-]+=*', 'Bearer [REDACTED]', value, flags=re.I)
        value = re.sub(r'\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b', '[REDACTED_EMAIL]', value, flags=re.I)
        value = re.sub(r'(https?://)[^/\s:@]+:[^/\s@]+@', r'\1[REDACTED]@', value, flags=re.I)
        value = re.sub(r'([?&](?:api_key|key|token|access_token|secret|password|code)=)[^&#\s]*', r'\1[REDACTED]', value, flags=re.I)
        value = re.sub(r'''((?:authorization|api[-_]?key|password|secret|access[-_]?token)\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,;\n]+)''', r'\1[REDACTED]', value, flags=re.I)
        return value
    if isinstance(value, dict):
        return {_clean(str(key), depth + 1): '[REDACTED]' if _SENSITIVE.fullmatch(str(key)) else _clean(item, depth + 1) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_clean(item, depth + 1) for item in value]
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError('Trace values must be finite. Replace NaN or Infinity before recording.')
    if value is None or isinstance(value, (bool, int, float)):
        return value
    raise TypeError('Record JSON-compatible values; do not pass client objects or file handles.')


class Recorder:
    """Record explicit steps. Exceptions are recorded and ALWAYS re-raised."""

    def __init__(self, name, *, run_id=None, description='', synthetic=False):
        if not isinstance(name, str) or not name.strip() or len(name) > 500:
            raise ValueError('name must contain 1-500 characters')
        self._start = time.monotonic()
        self._lock = threading.RLock()
        self._run = {'version': 1, 'id': run_id or str(uuid4()), 'name': name, 'description': description, 'synthetic': synthetic, 'events': []}

    @contextmanager
    def step(self, name, *, type='tool', input=None, cost_usd=None, parent_id=None, retry_of=None, attempt=None):
        """Yield a mutable JSON event. Set output/tokens/model as needed.

        cost_usd is DIRECT cost for this event only. Leave it None if unknown.
        Set orchestration-only parent costs to zero, not the sum of child costs.
        """
        if type not in {'tool', 'model', 'decision', 'check', 'handoff'}:
            raise ValueError('Unsupported event type')
        if not isinstance(name, str) or not name.strip() or len(name) > 500:
            raise ValueError('Step name must contain 1-500 characters')
        if cost_usd is not None and (isinstance(cost_usd, bool) or not isinstance(cost_usd, (float, int)) or not math.isfinite(cost_usd) or cost_usd < 0):
            raise ValueError('cost_usd must be a finite nonnegative number or None')
        if attempt is not None and (isinstance(attempt, bool) or not isinstance(attempt, int) or attempt < 1):
            raise ValueError('attempt must be a positive integer')
        start = time.monotonic()
        event = {'id': str(uuid4()), 'name': _clean(name), 'type': type, 'status': 'running', 'start_ms': round((start - self._start) * 1000, 3), 'duration_ms': 0}
        if input is not None:
            event['input'] = _clean(input)
        for key, value in [('cost_usd', cost_usd), ('parent_id', parent_id), ('retry_of', retry_of), ('attempt', attempt)]:
            if value is not None:
                event[key] = value
        with self._lock:
            self._run['events'].append(event)
        failed = False
        try:
            yield event
        except BaseException as error:
            failed = True
            with self._lock:
                event['status'] = 'error'
                event['error'] = {'code': type_name(error), 'message': _clean(str(error))}
            raise
        else:
            with self._lock:
                if event['status'] == 'running':
                    event['status'] = 'success'
        finally:
            with self._lock:
                event['duration_ms'] = round((time.monotonic() - start) * 1000, 3)
                try:
                    cleaned = _clean(event)
                except (TypeError, ValueError):
                    cleaned = {key: value for key, value in event.items() if key in {'id', 'name', 'type', 'status', 'start_ms', 'duration_ms', 'error'}}
                    cleaned['output'] = '[NON_JSON_PAYLOAD_OMITTED]'
                    if not failed:
                        event.clear()
                        event.update(cleaned)
                        raise
                event.clear()
                event.update(cleaned)

    def to_dict(self):
        """Return a redacted JSON snapshot. Concurrent unfinished steps stay running."""
        with self._lock:
            return _clean(self._run)

    def write(self, path, *, jsonl=False):
        """Write a snapshot atomically. The caller chooses the local destination."""
        path = Path(path)
        data = self.to_dict()
        if not data['events']:
            raise ValueError('Record at least one event before export')
        if jsonl:
            header = {key: value for key, value in data.items() if key != 'events'}
            text = '\n'.join(json.dumps(row, allow_nan=False) for row in [{'kind': 'run', **header}, *[{'kind': 'event', **event} for event in data['events']]]) + '\n'
        else:
            text = json.dumps(data, indent=2, allow_nan=False) + '\n'
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_name(path.name + '.' + uuid4().hex + '.tmp')
        try:
            temporary.write_text(text, encoding='utf-8')
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
        return path


def type_name(error):
    return error.__class__.__name__
