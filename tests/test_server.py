import unittest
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


if __name__ == '__main__':
    unittest.main()
