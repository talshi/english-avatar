"""Closed-set conversation content and recognition policy. No transcript persistence."""
import json
import re
from pathlib import Path
from urllib.request import Request

CONTENT = json.loads((Path(__file__).parent / 'web' / 'dialogue.json').read_text(encoding='utf-8'))
QUESTIONS = {q['id']: q for q in CONTENT['questions']}
CHAT_CASES = ('correct', 'short', 'other', 'unclear', 'unavailable')


def clean(text):
    return ' '.join(re.findall('[a-z]+', text.lower().replace('’', '').replace("'", '')))


def assess(question, speech):
    clean_text = clean(speech.text)
    if not clean_text or (speech.logprob is not None and speech.logprob < -1.15):
        # A conservative heuristic for dropping uncertain words, not calibrated confidence.
        return 'unclear'
    if set(question['options']) == {'yes', 'no'}:
        words = clean_text.split()
        yes_words, no_words = {'yes', 'yeah', 'yep'}, {'no', 'nope'}
        if set(words) & yes_words and set(words) & no_words:
            return 'unclear'
        beginning = words[0]
        if beginning in yes_words | no_words:
            pick = 'yes' if beginning in {'yes', 'yeah', 'yep'} else 'no'
            return 'correct' if pick == question['answer'] else 'other'
        if clean_text in set(map(clean, question['forms'])):
            return 'correct'
        if clean_text in set(map(clean, question['otherForms'])):
            return 'other'
        return 'unclear'

    if set(clean_text.split()) & {'not', 'no', 'dont', 'isnt', 'cant', 'never', 'instead'}:
        return 'unclear'

    def any_phrase(forms):
        return any(f' {clean(word)} ' in f' {clean_text} ' for word in forms)

    correct = any_phrase(question['forms'])
    short = any_phrase(question.get('shortForms', []))
    other = any_phrase(question['otherForms'])
    if other and (correct or short):
        return 'unclear'
    if correct:
        if question.get('requirePlease') and 'please' not in clean_text.split():
            return 'short'
        return 'correct'
    if short:
        return 'short'
    return 'other' if other else 'unclear'



def evaluate(question, speech):
    if question.get('kind') == 'preference':
        text = clean(speech.text)
        if not text or (speech.logprob is not None and speech.logprob < -1.15):
            return 'unclear', None
        matches = [key for key, branch in question['branches'].items()
                   if any(f' {clean(form)} ' in f' {text} ' for form in branch['forms'])]
        if len(matches) != 1 or set(text.split()) & {'not', 'no', 'dont', 'cant', 'never', 'instead'}:
            return 'unclear', None
        return 'correct', matches[0]
    outcome = assess(question, speech)
    return outcome, question['answer'] if outcome in ('correct', 'short') else None


def verified_short_answer(question, speech):
    """The shortcut is for clear, exact authored answers, not a new scoring policy."""
    if (speech.logprob is None or speech.logprob < -0.5 or
            speech.no_speech is None or speech.no_speech > 0.25):
        return None
    outcome, option = evaluate(question, speech)
    if outcome not in {'correct', 'short'} or option is None:
        return None
    phrase = clean(speech.text)
    if question.get('kind') == 'preference':
        candidates = {clean(x) for x in question['branches'][option]['forms']}
        candidates |= {f'{lead} {x}' for lead in ('i like', 'i love', 'i choose') for x in tuple(candidates)}
    else:
        candidates = set(map(clean, question['forms'])) | set(map(clean, question.get('shortForms', [])))
        if question.get('requirePlease'):
            candidates |= {f'{x} please' for x in tuple(candidates)}
    return (outcome, option) if phrase in candidates else None


def next_pick(model, opener, choices, reason):
    """Return a vetted ID and authored phrasing. Untrusted model output cannot change content."""
    if not choices:
        raise ValueError('no candidates')
    fallback = {'id': choices[0], 'variant': 0, 'source': 'fallback'}
    if not model:
        return fallback
    opts = [{'id': id_, 'topic': QUESTIONS[id_]['topic'], 'phrases': QUESTIONS[id_]['prompts']} for id_ in choices]
    schema = {'type': 'object', 'properties': {'id': {'enum': choices}, 'variant': {'type': 'integer', 'enum': [0, 1]}},
              'required': ['id', 'variant'], 'additionalProperties': False}
    payload = {'model': model, 'format': schema, 'stream': False, 'think': False, 'keep_alive': '10m',
               'options': {'temperature': 0, 'num_predict': 40}, 'messages': [
                   {'role': 'system', 'content': 'Pick one friendly next question only from these curriculum candidates. Select variant 0 or 1, which are already written. Never generate new text. Return only the JSON object specified.'},
                   {'role': 'user', 'content': json.dumps({'candidates': opts, 'reason': reason})}]}
    try:
        req = Request('http://127.0.0.1:11434/api/chat', json.dumps(payload).encode(), {'Content-Type': 'application/json'})
        with opener.open(req, timeout=0.5) as response:
            choice = json.loads(json.loads(response.read(16384))['message']['content'])
        id_, version = choice['id'], choice['variant']
        if id_ in choices and type(version) is int and version in (0, 1):
            return {'id': id_, 'variant': version, 'source': 'local-model'}
    except (ValueError, OSError, KeyError, TypeError):
        pass
    return fallback
