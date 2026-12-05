from pathlib import Path
import json
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'sdk' / 'python'))
from runlens_trace import Recorder


class RecorderTests(unittest.TestCase):
    def test_success_and_redaction_before_export(self):
        r = Recorder('test')
        with r.step('request', input={'api_key': 'hidden'}, cost_usd=0) as e:
            e['output'] = {'email': 'synthetic@example.com', 'headers': {'Authorization': 'secret'}}
        event = r.to_dict()['events'][0]
        self.assertEqual(event['status'], 'success')
        self.assertEqual(event['cost_usd'], 0)
        self.assertNotIn('secret', json.dumps(event))
        self.assertNotIn('synthetic@example.com', json.dumps(event))

    def test_exception_and_keyboard_interrupt_propagate(self):
        for exception in [ValueError('wrong total'), KeyboardInterrupt()]:
            r = Recorder('test')
            with self.assertRaises(type(exception)):
                with r.step('failure'):
                    raise exception
            self.assertEqual(r.to_dict()['events'][0]['status'], 'error')

    def test_unknown_cost_and_nesting(self):
        r = Recorder('test')
        with r.step('parent', type='decision', cost_usd=0) as p:
            with r.step('child', parent_id=p['id']) as c:
                c['output'] = 'done'
        events = r.to_dict()['events']
        self.assertEqual(events[1]['parent_id'], events[0]['id'])
        self.assertNotIn('cost_usd', events[1])

    def test_atomic_json_and_jsonl(self):
        r = Recorder('test')
        with r.step('step', cost_usd=0):
            pass
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as folder:
            for is_jsonl in [False, True]:
                p = r.write(Path(folder) / 'trace.json', jsonl=is_jsonl)
                if is_jsonl:
                    lines = p.read_text().splitlines()
                    self.assertEqual(json.loads(lines[0])['kind'], 'run')
                    self.assertEqual(json.loads(lines[1])['kind'], 'event')
                else:
                    self.assertEqual(json.loads(p.read_text())['version'], 1)
                self.assertEqual(len(list(Path(folder).glob('*.tmp'))), 0)

    def test_invalid_cost_and_payload(self):
        for cost in [-1, float('nan'), float('inf'), True, '0.1']:
            with self.assertRaises(ValueError):
                with Recorder('test').step('bad', cost_usd=cost):
                    pass
        with self.assertRaises(TypeError):
            with Recorder('test').step('bad', input=object()):
                pass

    def test_cleanup_does_not_mask_the_original_failure(self):
        r = Recorder('failure')
        with self.assertRaisesRegex(ValueError, 'original error'):
            with r.step('bad output') as event:
                event['output'] = object()
                raise ValueError('original error')
        self.assertEqual(r.to_dict()['events'][0]['output'], '[NON_JSON_PAYLOAD_OMITTED]')


if __name__ == '__main__':
    unittest.main()
