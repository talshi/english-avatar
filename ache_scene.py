"""The A04 scene: the character is not feeling well.

The child asks what the matter is, says what hurts, and answers one question
about going to the doctor. The scene only rehearses the words: it never gives
medical advice, and it ends by pointing at a grown-up and a doctor.
"""
from __future__ import annotations

import re

SYMPTOMS = {
    'headache': ('headache', 'a headache', 'my head hurts', 'head hurts'),
    'toothache': ('toothache', 'a toothache', 'my tooth hurts', 'tooth hurts'),
    'stomach ache': ('stomach ache', 'stomachache', 'tummy ache', 'my tummy hurts', 'tummy hurts'),
    'cough': ('cough', 'a cough', 'coughing'),
    'tired': ('tired', 'sleepy'),
}
ASKING = ("what's the matter", 'what is the matter', "whats the matter", 'how are you', 'what is wrong', "what's wrong")
YES = ('yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'please')
NO = ('no', 'nope', 'not now')


def clean(text: str) -> str:
    return ' '.join(re.findall(r"[a-z']+", (text or '').lower().replace('\u2019', "'")))


def _has(words: str, forms) -> bool:
    padded = f' {words} '
    return any(f' {form} ' in padded for form in forms)


def read_turn(text: str, beat: str) -> dict:
    words = clean(text)
    result = {'intent': 'other', 'item': '', 'container': '', 'polite': False, 'heard': words}
    if not words:
        return result
    result['polite'] = _has(words, ('please', 'thank you', 'thanks'))
    symptom = next((name for name, forms in SYMPTOMS.items() if _has(words, forms)), '')
    if beat == 'ask':
        if _has(words, ASKING):
            result['intent'] = 'ask'
        return result
    if beat == 'symptom':
        if symptom:
            result.update(intent='symptom', item=symptom)
        return result
    if beat == 'advice':
        if _has(words, YES):
            result['intent'] = 'yes'
        elif _has(words, NO):
            result['intent'] = 'no'
        return result
    return result
