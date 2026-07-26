#!/usr/bin/env python3
"""Create a tiny local DB for UI development when the full Archive is unavailable."""

from __future__ import annotations

import json
from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
DATABASE = ROOT / "data" / "bangumi.db"

SUBJECTS = [
    (8, "コードギアス 反逆のルルーシュR2", "Code Geass 反叛的鲁路修R2", "少年鲁路修以假面 ZERO 的身份向帝国发起反抗。", "2008-04-06", 2008, "TV", 8.3, 85, 18452, 32300, 25, ["原创", "机战", "战斗", "智斗"]),
    (253, "カウボーイビバップ", "星际牛仔", "在太阳系各处追捕逃犯的赏金猎人们，踏上一段段爵士乐般的旅程。", "1998-04-03", 1998, "TV", 8.9, 2, 17092, 30000, 26, ["科幻", "公路", "原创", "成人"]),
    (265, "新世紀エヴァンゲリオン", "新世纪福音战士", "少年少女驾驶巨大人形兵器迎击使徒，也面对各自的内心。", "1995-10-04", 1995, "TV", 8.8, 11, 34000, 59000, 26, ["科幻", "机战", "心理", "原创"]),
    (326, "攻殻機動隊 STAND ALONE COMPLEX", "攻壳机动队 STAND ALONE COMPLEX", "公安九课调查高度网络化社会中的复杂犯罪。", "2002-10-01", 2002, "TV", 8.8, 8, 13500, 24000, 26, ["科幻", "赛博朋克", "悬疑", "政治"]),
    (115908, "響け！ユーフォニアム", "吹响！悠风号", "高中吹奏乐部的少女们向全国大赛发起挑战。", "2015-04-07", 2015, "TV", 8.3, 91, 24000, 41000, 13, ["青春", "音乐", "校园", "成长"]),
    (218971, "よりもい", "比宇宙更远的地方", "四名少女以南极为目标，展开改变人生的旅程。", "2018-01-02", 2018, "TV", 8.6, 25, 22000, 39000, 13, ["青春", "旅行", "原创", "成长"]),
]


def main() -> None:
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    DATABASE.unlink(missing_ok=True)
    connection = sqlite3.connect(DATABASE)
    connection.executescript((ROOT / "src/lib/schema.sql").read_text(encoding="utf-8"))
    for item in SUBJECTS:
        *base, tag_names = item
        tags = [{"name": tag, "count": 100} for tag in tag_names]
        connection.execute(
            """INSERT INTO subjects (
              id,name,name_cn,summary,date,end_date,year,platform,score,rank,votes,favorite,episode_count,tags_json
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (base[0], base[1], base[2], base[3], base[4], None, *base[5:], json.dumps(tags, ensure_ascii=False)),
        )
        connection.execute(
            "INSERT INTO subject_fts(rowid,name,name_cn,summary,tags) VALUES (?,?,?,?,?)",
            (base[0], base[1], base[2], base[3], " ".join(tag_names)),
        )
    connection.execute("INSERT INTO metadata VALUES ('archive_date', 'sample')")
    connection.execute("INSERT INTO metadata VALUES ('subject_count', ?)", (str(len(SUBJECTS)),))
    connection.commit()
    connection.close()
    print(f"Created sample database at {DATABASE}")


if __name__ == "__main__":
    main()
