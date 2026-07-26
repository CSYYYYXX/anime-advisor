import unittest

from scripts.sync_archive import normalize_tags, parse_end_date, parse_episode_count


class ArchiveParsingTests(unittest.TestCase):
    def test_episode_count(self):
        self.assertEqual(parse_episode_count("|话数= 25\r\n|导演= 某人"), 25)
        self.assertIsNone(parse_episode_count("|话数= 未定"))

    def test_end_date(self):
        self.assertEqual(parse_end_date("|播放结束= 2008年9月28日\r\n"), "2008-09-28")
        self.assertEqual(parse_end_date("|放送结束= 2024-03-30\r\n"), "2024-03-30")
        self.assertIsNone(parse_end_date("|播放结束= 未定\r\n"))

    def test_tags_are_bounded_and_normalized(self):
        tags = normalize_tags([{"name": "科幻", "count": 10}, "原创", {"bad": True}])
        self.assertEqual(tags, [{"name": "科幻", "count": 10}, {"name": "原创", "count": 0}])


if __name__ == "__main__":
    unittest.main()

