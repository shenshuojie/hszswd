from __future__ import annotations

import argparse
import json
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
ANSWER_RE = re.compile(r"答案\s*[:：]|答\s*[:：]")
NUMBER_PREFIX_RE = re.compile(r"^\s*\d+\s*[、.．]\s*")
TITLE_RE = re.compile(r"^\s*(《[^》]+》)(.*)$")
APPENDIX_NUMBER_PREFIX_RE = re.compile(r"^\s*\d+\s*(?:[、.．]\s*)?(?=《)")


def read_paragraphs(docx_path: Path) -> list[str]:
    with zipfile.ZipFile(docx_path) as archive:
        document = ET.fromstring(archive.read("word/document.xml"))
    return [
        "".join(node.text or "" for node in paragraph.iter(f"{WORD_NS}t")).strip()
        for paragraph in document.iter(f"{WORD_NS}p")
    ]


def split_question_answer(text: str) -> tuple[str, str]:
    match = ANSWER_RE.search(text)
    if not match:
        return text.strip(), ""
    return text[: match.start()].strip(), text[match.end() :].strip()


def clean_question(text: str) -> str:
    return NUMBER_PREFIX_RE.sub("", text).strip()


def parse_questions(paragraphs: list[str]) -> list[dict]:
    start = paragraphs.index("一、知识问答") + 1
    end = paragraphs.index("二、红色影视剧和纪录片")
    questions: list[dict] = []
    pending_question = ""

    for text in paragraphs[start:end]:
        if not text:
            continue
        question_part, answer_part = split_question_answer(text)
        if answer_part:
            question = clean_question(question_part or pending_question)
            if not question:
                raise ValueError(f"找不到答案对应的题目：{text}")
            questions.append({"question": question, "answer": answer_part})
            pending_question = ""
        else:
            if pending_question:
                raise ValueError(f"题目缺少答案：{pending_question}")
            pending_question = clean_question(text)

    if pending_question:
        raise ValueError(f"最后一题缺少答案：{pending_question}")
    if len(questions) != 100:
        raise ValueError(f"预期 100 道题，实际解析到 {len(questions)} 道")

    for index, question in enumerate(questions, start=1):
        question["id"] = index

    # Keep the enrichment useful when the year is not wrapped in parentheses.
    questions[4]["answer"] = questions[4]["answer"].replace("》1842年", "》（1842年）")

    alias_map = {
        17: ["九一八"],
        28: ["八一宣言", "为抗日救国告全体同胞书"],
        33: ["洛川会议"],
        42: ["三民主义", "民族主义民权主义民生主义"],
        45: ["共产党人发刊词", "《共产党人发刊词》"],
        49: ["浦东开发", "开发浦东"],
        50: ["共同纲领"],
        51: ["十一届三中全会"],
        56: ["卢沟桥事变"],
        58: ["中共七大", "七大"],
        66: ["黄花岗起义"],
        74: ["党的五大", "五大"],
    }
    for question_id, aliases in alias_map.items():
        questions[question_id - 1]["aliases"] = aliases

    return questions


def split_appendix_line(text: str) -> tuple[str, str] | None:
    text = APPENDIX_NUMBER_PREFIX_RE.sub("", text).strip()
    match = TITLE_RE.match(text)
    if not match:
        return None
    return match.group(1), match.group(2).strip(" 　|")


def parse_media_group(paragraphs: list[str], title: str, end_titles: set[str]) -> list[dict]:
    start = paragraphs.index(title) + 1
    end = len(paragraphs)
    for index in range(start, len(paragraphs)):
        if paragraphs[index] in end_titles:
            end = index
            break

    items: list[dict] = []
    for text in paragraphs[start:end]:
        if not text:
            continue
        parsed = split_appendix_line(text)
        if parsed:
            item_title, description = parsed
            items.append({"title": item_title, "description": description})
        elif items:
            items[-1]["description"] = (
                f"{items[-1]['description']} {text}".strip()
            )
    return items


def parse_appendix(paragraphs: list[str]) -> dict[str, list[dict]]:
    return {
        "纪录片": parse_media_group(paragraphs, "一、纪录片", {"二、电影"}),
        "电影": parse_media_group(paragraphs, "二、电影", {"三、电视剧"}),
        "电视剧": parse_media_group(paragraphs, "三、电视剧", {"三、红色歌曲（按照党的历史时期划分）"}),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("docx", type=Path)
    parser.add_argument("--output", type=Path, default=Path("public"))
    args = parser.parse_args()

    paragraphs = read_paragraphs(args.docx)
    questions = parse_questions(paragraphs)
    appendix = parse_appendix(paragraphs)

    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "questions.json").write_text(
        json.dumps(questions, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (args.output / "appendix.json").write_text(
        json.dumps(appendix, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    print(f"questions={len(questions)}")
    print(
        "appendix="
        + ", ".join(f"{name}:{len(items)}" for name, items in appendix.items())
    )


if __name__ == "__main__":
    main()
