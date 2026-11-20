import test from "node:test";
import assert from "node:assert/strict";
import { cleanLine, graphemes, lineLimits, maskLine } from "../shared/chat.js";

const family = "👨‍👩‍👧‍👦";

test("손님이 적은 말은 보이는 글자만 남기고 다듬는다", () => {
  const table = [
    ["안녕하세요", "안녕하세요", "그대로"],
    ["  국물이   진하네요  ", "국물이 진하네요", "앞뒤 공백을 떼고 사이 공백은 하나로"],
    ["첫 줄\n둘째 줄\t셋째", "첫 줄 둘째 줄 셋째", "줄바꿈과 탭은 공백"],
    ["전각　공백 과 넓은 공백", "전각 공백 과 넓은 공백", "모든 공백 문자는 공백 하나"],
    ["a\u0000b\u0007c\u001b[31m", "abc[31m", "제어 문자를 지운다"],
    ["보​이‌지⁠않﻿는", "보이지않는", "폭 없는 글자를 지운다"],
    ["뒤‮집⁦기⁩", "뒤집기", "글 방향을 바꾸는 글자를 지운다"],
    ["ㅤㅤᅟᅠﾠ⠀", "", "빈칸으로 보이는 글자뿐이면 할 말이 없다"],
    ["  \n\t ", "", "공백뿐이면 할 말이 없다"],
    ["", "", "빈 말"],
    ["\ud83d 반쪽 \udc00", "반쪽", "짝 없는 대리 문자를 지운다"],
    ["é", "é", "같은 글자는 한 가지 모양(NFC)으로"],
    ["ㅋㅋㅋ ㅎㅎ", "ㅋㅋㅋ ㅎㅎ", "낱자모는 건드리지 않는다"],
    [`${family} 가족`, `${family} 가족`, "이모지를 잇는 글자는 남긴다"],
    ["👩🏽‍🚀 우주", "👩🏽‍🚀 우주", "피부색이 붙은 이모지도 이어 둔다"],
    ["가‍나", "가나", "이모지 사이가 아닌 이음 글자는 지운다"],
    ["z" + "\u0301".repeat(40) + "a  b", "\u017a\u0301\u0301a b", "글자에 쌓은 기호는 둘까지만 남긴다"],
    [("\u1100".repeat(11) + "가").repeat(16), "", "첫소리 자모를 줄줄이 붙인 글자는 통째로 뺀다"],
    ["가" + "\u1100".repeat(11) + "가나", "가나", "붙인 글자만 빼고 나머지는 남긴다"],
    ["hi 👩🏽‍❤️‍💋‍👨🏿 bye", "hi 👩🏽‍❤️‍💋‍👨🏿 bye", "여러 사람이 이어진 긴 이모지도 한 글자다"],
    ["\ufe0f\ufe0f\ufe0f", "", "보이지 않는 글자뿐이면 할 말이 없다"],
    ["\u034f", "", "보이지 않는 이음 기호"],
    ["\u0301", "", "기댈 글자가 없는 기호"],
    [" \u17b5\u180b \u{e0100}\u{16fe4} ", "", "여러 문자 체계의 보이지 않는 기호"],
    ["가\ufe0f나", "가\ufe0f나", "보이는 글자가 있으면 말이다"],
    ["<b>굵게</b> http://example.com", "<b>굵게</b> http://example.com", "꺾쇠와 주소는 글자일 뿐이다"],
  ];
  for (const [typed, heard, why] of table) {
    assert.equal(cleanLine(typed), heard, why);
    assert.equal(cleanLine(heard), heard, why + ": 다시 다듬어도 그대로");
  }
  for (const value of [undefined, null, 7, {}, ["말"]])
    assert.equal(cleanLine(value), "", "글이 아니면 할 말이 없다");
});

test("말은 글자 경계에서 60자로 자른다", () => {
  const count = (text) => graphemes(text).length;
  const table = [
    ["가".repeat(60), 60, "꼭 60자"],
    ["가".repeat(61), 60, "61자"],
    ["가".repeat(500), 60, "아주 긴 말"],
    [family.repeat(80), 24, "긴 이모지는 600바이트 안에서만"],
    ["é".repeat(70), 60, "합쳐지는 글자는 한 글자로 센다"],
    ["🇰🇷".repeat(61), 60, "국기 하나가 한 글자"],
  ];
  for (const [typed, length, why] of table) {
    const heard = cleanLine(typed);
    assert.equal(count(heard), length, why);
    assert.ok(typed.normalize("NFC").startsWith(heard), why + ": 글자 중간에서 끊지 않는다");
  }
  assert.equal(cleanLine("가".repeat(59) + " 나"), "가".repeat(59), "자른 끝의 공백은 뗀다");
  assert.equal(cleanLine("가".repeat(59) + family + "나"), "가".repeat(59) + family);
  assert.equal(lineLimits.length, 60);
  for (const worst of [family.repeat(80), '"'.repeat(80), "\\".repeat(80), "가".repeat(80)]) {
    const message = JSON.stringify({ type: "say", text: cleanLine(worst) });
    assert.ok(new TextEncoder().encode(message).length < 1024, "말 한 줄은 메시지 한도 안에 든다");
  }
});

test("다듬은 말을 다시 다듬어도 그대로다", () => {
  const typed = [
    "  씨발  진짜 ",
    "가".repeat(80),
    family.repeat(80),
    "아 시발 shit",
    "보​이‍지",
    "\u110a\u200b\u1175발",
    "\u1100\u200d\u1161",
    "\u1100" + "\u1100".repeat(11) + "가" + "\u1161",
    "\u0958\u0301\u0301",
    ("a" + "\u0301".repeat(12)).repeat(24),
    "가 \u0301 나",
    "가".repeat(59) + " \u0301나",
    "가".repeat(57) + " 시발점",
    "병신씨발",
    "bitchshit",
    "씹씹새할",
    "\u1100개새끼" + "가".repeat(58),
  ];
  for (const line of typed) {
    const once = cleanLine(line);
    assert.equal(cleanLine(once), once, JSON.stringify(line));
  }
});

test("심한 말은 별표로 가린다", () => {
  const table = [
    ["씨발", "**"],
    ["아 씨발 진짜", "아 ** 진짜"],
    ["씨.발", "***", "사이에 기호를 넣어도"],
    ["씨~!발", "****"],
    ["씨‍발", "**", "폭 없는 글자를 넣어도"],
    ["ㅅㅂ 뭐야", "** 뭐야"],
    ["병신아", "**아"],
    ["개새끼", "***"],
    ["아 시발", "아 **", "낱말 첫머리의 시발"],
    ["시발시발", "****"],
    ["씨바 뭐야", "** 뭐야"],
    ["짱깨", "**", "혐오 표현"],
    ["fuck", "****"],
    ["FUCK you", "**** you", "대소문자를 가리지 않는다"],
    ["fuuuck", "******"],
    ["f*ck", "****"],
    ["motherfucker", "mother****er"],
    ["shit", "****"],
    ["bullshit", "********"],
    ["you bitch", "you *****"],
    ["라멘 fucking 맛있다", "라멘 ****ing 맛있다", "한글 사이의 영어도"],
    ["씨발 뭐야", "** 뭐야", "낱말 첫머리의 씨발"],
    ["아 병신 같네", "아 ** 같네"],
    ["지랄하네", "**하네"],
    ["ㅋㅋ 씨팔", "ㅋㅋ **"],
    ["개색기야", "***야", "낱말 첫머리의 바꿔 적은 말"],
    ["이 개새끼가", "이 ***가"],
    ["야이개새끼야", "야이***야", "또렷이 적은 말은 낱말 안에서도"],
    ["ㅅㅂㅅㅂ", "****"],
    ["아 ㅈㄹ", "아 **"],
    ["shit!", "****!"],
    ["shitty", "****ty"],
  ];
  for (const [typed, shown, why] of table) {
    assert.equal(maskLine(typed), shown, why ?? typed);
    assert.equal(cleanLine(shown), shown, typed + ": 가린 말을 다시 다듬어도 그대로");
  }
});

test("흔한 말은 심한 말과 닮았어도 가리지 않는다", () => {
  const plain = [
    "다시 발견했어요",
    "다시발견",
    "시발점",
    "시발역에서 타요",
    "아저씨 바보",
    "아저씨바보",
    "면을 꼭꼭 씹어 드세요",
    "보지 마세요",
    "자지 말고 기다려요",
    "꿈을 좇다",
    "새끼 고양이",
    "18번 버스",
    "shiitake 버섯",
    "shitake",
    "ashita mata",
    "shita",
    "fukuoka ramen",
    "spicy miso",
    "cocktail",
    "pussycat",
    "Scunthorpe",
    "country",
    "class assignment",
    "Dick Van Dyke",
    "막차가 11시발이라 먼저 갈게요",
    "7시발 버스 타야 해요",
    "오늘 요리 솜씨발휘 좀 했어요",
    "아저씨발음이 좋으시네요",
    "질병신고는 어디서 해요",
    "동창녀석이랑 왔어요",
    "다시팔아요",
    "먼지랄 것도 없네요",
    "무지개색기름",
    "ㄱㅅㅂㄴㄷ",
    "ㅇㅈㄹㅇ",
    "shite kudasai",
    "shitsurei shimasu",
    "tteok gook please",
  ];
  for (const line of plain) assert.equal(maskLine(line), line, line);
});

test("폭 없는 글자로 낱자를 떼어 적어도 합쳐진 글자로 듣고 가린다", () => {
  const table = [
    ["\u110a\u200b\u1175발", "**", "씨를 낱자 둘로 떼고 사이에 폭 없는 글자"],
    ["\u110a\u1175\u200b\u1107\u200d\u1161\u11af", "**", "모든 낱자를 뗀 말"],
    ["아 \u1109\u200b\u1175발", "아 **"],
  ];
  for (const [typed, heard, why] of table) assert.equal(cleanLine(typed), heard, why ?? typed);
});

test("가린 말은 글자 수가 그대로다", () => {
  for (const typed of ["씨발 진짜", "개새끼야", "fuck this shit", "아 시발"])
    assert.equal(graphemes(maskLine(typed)).length, graphemes(typed).length, typed);
  assert.equal(cleanLine("  씨발   진짜  "), "** 진짜", "다듬은 뒤에 가린다");
});
