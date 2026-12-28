"""The A01 scene matcher: does the child's turn mean what the beat expects?

Run: python tests/scene_matcher.py
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import scenes  # noqa: E402

REQUEST = [
    ('Can I have some water, please?', 'water', True),
    ('water please', 'water', True),
    ('juice', 'juice', False),
    ('Can I have some milk', 'milk', True),
    ('I would like an orange juice please', 'juice', True),
]
NOT_REQUEST = ['hello', 'a bottle', 'yes', '']
CLARIFY = [
    ('A bottle, please', 'bottle'),
    ('a cup', 'cup'),
    ('a glass please', 'cup'),
]
YES = ['yes', 'yes please', 'sure']
NO = ['no', 'no thank you', 'nope']


def main():
    failures = []
    for text, item, polite in REQUEST:
        got = scenes.read_turn(text, 'request')
        if got['intent'] != 'request' or got['item'] != item or got['polite'] != polite:
            failures.append(f'request {text!r}: {got}')
    for text in NOT_REQUEST:
        got = scenes.read_turn(text, 'request')
        if got['intent'] == 'request':
            failures.append(f'{text!r} should not count as a request: {got}')
    for text, container in CLARIFY:
        got = scenes.read_turn(text, 'clarify')
        if got['intent'] != 'clarify' or got['container'] != container:
            failures.append(f'clarify {text!r}: {got}')
    got = scenes.read_turn('water', 'clarify')
    if got['intent'] != 'request':
        failures.append(f'repeating the drink at the clarify beat should ask again: {got}')
    for text in YES:
        if scenes.read_turn(text, 'extra')['intent'] != 'yes':
            failures.append(f'{text!r} should be yes')
    for text in NO:
        if scenes.read_turn(text, 'extra')['intent'] != 'no':
            failures.append(f'{text!r} should be no')

    if failures:
        print(f'{len(failures)} failures:')
        for item in failures:
            print(' -', item)
        return 1
    print(f'Cafe matcher: {len(REQUEST)} requests, {len(CLARIFY)} container answers, '
          f'{len(YES)} yes and {len(NO)} no, plus {len(NOT_REQUEST)} turns that should not pass.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
