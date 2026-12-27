import unittest
from unittest.mock import patch
from io import BytesIO
import json
from dialogue import QUESTIONS, evaluate, next_pick, verified_short_answer
from speech import SpeechResult, _short_window, transcribe_chat
from server import heard, model_retry


class SafetyTests(unittest.TestCase):
    def test_outcome(self):
        for text, item, expected in [
            ('A carrot, please.', 'carrot', 'match'), ('Some WATER', 'water', 'item_only'),
            ('', 'carrot', 'no_speech'), ('A pear, please', 'carrot', 'miss'),
            ('No water please', 'water', 'miss'), ('I don’t want a carrot', 'carrot', 'miss'),
            ('Water and a carrot, please', 'water', 'miss'), ('Watermelon please', 'water', 'miss'),
        ]:
            with self.subTest(text=text):
                self.assertEqual(heard(text, item), expected)

    def test_model_off(self):
        self.assertEqual(model_retry(None, 'water', False), 'retry')


class ConversationTests(unittest.TestCase):
    def test_preference_branch(self):
        q = QUESTIONS['pet-pick']
        for text, score, expected in [
            ('I like dogs!', -0.2, ('correct', 'dog')), ('The cat please', -0.2, ('correct', 'cat')),
            ('I like both cats and dogs', -0.2, ('unclear', None)), ('Not a cat', -0.2, ('unclear', None)),
            ('cat', -1.7, ('unclear', None)), ('', None, ('unclear', None)),
        ]:
            with self.subTest(text=text):
                self.assertEqual(evaluate(q, SpeechResult(text, score, None, 10)), expected)

    def test_supported_answer_and_short_phrase(self):
        cases = [
            ('cat-jump', 'Yes it can', ('correct', 'yes')),
            ('dog-run', 'no it can’t', ('other', None)),
            ('water-word', 'some milk please', ('other', None)),
            ('dog-phrase', 'dog', ('short', 'dog')),
            ('dog-phrase', 'I see a dog', ('correct', 'dog')),
            ('carrot-phrase', 'A carrot please', ('correct', 'carrot')),
            ('carrot-phrase', 'Not a carrot', ('unclear', None)),
        ]
        for key, spoken, expected in cases:
            with self.subTest(spoken=spoken):
                self.assertEqual(evaluate(QUESTIONS[key], SpeechResult(spoken, -0.15, 0.1, 10)), expected)

    def test_experimental_path_requires_clear_authored_reply(self):
        q = QUESTIONS['pet-pick']
        for words, score, silent, expected in (
            ('I like dogs.', -0.2, .05, ('correct', 'dog')),
            ('Cat.', -0.2, .05, ('correct', 'cat')),
            ('Cat.', -0.6, .05, None),
            ('Cat.', -0.2, .3, None),
            ('I do not like cats.', -0.2, .05, None),
            ('Both cats and dogs.', -0.2, .05, None),
            ('', None, None, None),
        ):
            with self.subTest(words=words, score=score, silent=silent):
                self.assertEqual(verified_short_answer(q, SpeechResult(words, score, silent, 5)), expected)

    def test_full_fallback_does_not_inherit_experimental_window(self):
        class BoundedClip:
            ndim, size = 1, 16000
        q = QUESTIONS['pet-pick']
        for failure in (False, True):
            calls = []
            def fake_recognizer(model, audio):
                short = _short_window.get()
                calls.append(short)
                if short and failure:
                    raise RuntimeError('unsupported shape')
                return SpeechResult('Maybe.' if short else 'I like dogs.', -.1, .01, 15)
            with patch('speech.transcribe', side_effect=fake_recognizer):
                result = transcribe_chat(None, BoundedClip(), lambda speech, short: verified_short_answer(q, speech) if short else evaluate(q, speech), fast=True)
            self.assertEqual(calls, [True, False])
            self.assertEqual(result[:2], ('correct', 'dog'))
            self.assertEqual(result[3], 'full-fallback')
            self.assertFalse(_short_window.get())

    def test_picnic_request_distinguishes_items_and_polite_phrase(self):
        for test_id, words, expected in (
            ('picnic-pick', 'An apple.', ('correct', 'apple')),
            ('picnic-pick', 'Some water.', ('correct', 'water')),
            ('picnic-pick', 'An apple and water.', ('unclear', None)),
            ('picnic-pick', 'No apple.', ('unclear', None)),
            ('picnic-water', 'Some water.', ('short', 'water')),
            ('picnic-water', 'Water please.', ('correct', 'water')),
            ('picnic-water', 'An apple, please.', ('other', None)),
            ('picnic-water', 'Apple or water, please.', ('unclear', None)),
            ('picnic-apple', "I don't want an apple.", ('unclear', None)),
            ('picnic-apple', 'Please, an apple.', ('correct', 'apple')),
        ):
            with self.subTest(words=words, question=test_id):
                self.assertEqual(evaluate(QUESTIONS[test_id], SpeechResult(words, -0.15, 0.1, 10)), expected)

    def test_only_curated_model_choice(self):
        class FakeOllama:
            def __init__(self, answer): self.answer = answer
            def open(self, request, timeout):
                call = json.loads(request.data)
                assert request.full_url == 'http://127.0.0.1:11434/api/chat'
                assert set(json.loads(call['messages'][1]['content'])) == {'candidates', 'reason'}
                return BytesIO(json.dumps({'message': {'content': json.dumps(self.answer)}}).encode())

        ids = ['blue-word', 'water-word']
        self.assertEqual(next_pick('local', FakeOllama({'id': 'water-word', 'variant': 1}), ids, 'more'),
                         {'id': 'water-word', 'variant': 1, 'source': 'local-model'})
        self.assertEqual(next_pick('local', FakeOllama({'id': 'dog-phrase', 'variant': 2}), ids, 'more'),
                         {'id': 'blue-word', 'variant': 0, 'source': 'fallback'})


if __name__ == '__main__':
    unittest.main()
