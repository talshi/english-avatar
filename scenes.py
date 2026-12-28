"""The A01 scene: the animal cafe.

A short authored script with four beats. Pipkin's lines are prerecorded; the only
thing this module does is decide what the child meant, so the page can move to the
next beat or ask again.
"""
from __future__ import annotations

import re

ITEMS = {
    'water': ('water', 'some water', 'a water'),
    'juice': ('juice', 'some juice', 'orange juice', 'apple juice'),
    'milk': ('milk', 'some milk', 'a milk'),
}
CONTAINERS = {'bottle': ('bottle', 'a bottle'), 'cup': ('cup', 'a cup', 'glass', 'a glass')}
POLITE = ('please', 'can i have', 'could i have', 'may i have', 'i would like', 'id like')
YES = ('yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'please')
NO = ('no', 'nope', 'no thank you', 'not now')


def clean(text: str) -> str:
    return ' '.join(re.findall(r"[a-z']+", (text or '').lower().replace('’', "'")))


def _has(words: str, forms) -> bool:
    padded = f' {words} '
    return any(f' {form} ' in padded for form in forms)


def read_turn(text: str, beat: str) -> dict:
    """Return what the child meant at this beat: request, clarify, yes, no or other."""
    words = clean(text)
    result = {'intent': 'other', 'item': '', 'container': '', 'polite': False, 'heard': words}
    if not words:
        return result
    result['polite'] = _has(words, POLITE)
    item = next((name for name, forms in ITEMS.items() if _has(words, forms)), '')
    container = next((name for name, forms in CONTAINERS.items() if _has(words, forms)), '')
    if beat == 'request':
        if item:
            result.update(intent='request', item=item)
        return result
    if beat == 'clarify':
        if container:
            result.update(intent='clarify', container=container, item=item)
        elif item:
            # The child repeated the drink instead of choosing a container.
            result.update(intent='request', item=item)
        return result
    if beat == 'extra':
        if _has(words, NO):
            result['intent'] = 'no'
        elif _has(words, YES):
            result['intent'] = 'yes'
        return result
    return result
