import unittest
from io import BytesIO
import json
from dialogue import QUESTIONS, evaluate, next_pick
from speech import SpeechResult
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
